import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { scores, tournaments } from '../src/db/client.js';
import { seed } from '../src/db/seed.js';
import type { ScoreDoc } from '../src/db/types.js';
import { resetEnvCache } from '../src/env.js';
import { resetBloqueos } from '../src/lib/bloqueoDeIngreso.js';
import { resetRateLimits } from '../src/middleware/rateLimit.js';
import {
  adminListo,
  type Cliente,
  clearDb,
  cliente,
  crearArqueros,
  crearTemporada,
  escenarioDeSync,
  recorridoDeReferencia,
  startDb,
  stopDb,
  testEnv,
  testEnvRaw,
} from './helpers.js';

/**
 * Cara, distancia y animal del blanco, guardados y expuestos (`BE-41`, Fase 13).
 *
 * El dominio (`SH-20`) ya los valida; acá el servidor los guarda. Del animal llega sólo el id: el
 * nombre lo copia el servidor desde el catálogo (decisión 5), y tiene que estar activo. Son
 * descriptivos, así que se editan aunque el blanco ya tenga puntajes (decisión 3).
 */

let db: Db;

beforeAll(async () => {
  Object.assign(process.env, testEnvRaw());
  resetEnvCache();
  db = await startDb();
}, 120_000);

afterAll(async () => {
  await stopDb();
});

afterEach(() => {
  resetRateLimits();
  resetBloqueos();
});

beforeEach(async () => {
  await clearDb(db);
  await seed(db, testEnv());
});

interface Blanco {
  readonly index: number;
  readonly modality: string;
  readonly arrows: number;
  readonly cara?: string | null;
  readonly tipoDeDistancia?: string | null;
  readonly animal?: { readonly id: string; readonly nombre: string } | null;
}

async function animal(c: Cliente, nombre: string): Promise<string> {
  const res = await c.post('/api/admin/animals', { nombre });
  return ((await res.json()) as { animal: { id: string } }).animal.id;
}

/** El recorrido de referencia con un 3D (blanco 1) y un campo (blanco 7) descritos. */
function recorridoDescrito(animalId: string) {
  return recorridoDeReferencia().map((b) =>
    b.index === 1
      ? { ...b, animalId }
      : b.index === 7
        ? { ...b, cara: 'triple', tipoDeDistancia: 'desconocida' }
        : b,
  );
}

async function torneoCon(c: Cliente, targets: unknown[]) {
  const seasonId = await crearTemporada(c);
  const archerIds = await crearArqueros(c, [['raso', 4]]);
  return c.post('/api/admin/tournaments', {
    seasonId,
    name: 'Fecha con 3D',
    date: '2026-08-08',
    targets,
    archerIds,
  });
}

async function blancosDe(c: Cliente, tournamentId: string): Promise<Blanco[]> {
  const res = await c.get(`/api/admin/tournaments/${tournamentId}`);
  return ((await res.json()) as { tournament: { targets: Blanco[] } }).tournament.targets;
}

describe('cara, distancia y animal del blanco (BE-41)', () => {
  it('guarda la cara y la distancia de un campo y el animal de un 3D, con el nombre del catálogo', async () => {
    const c = await adminListo();
    const ciervo = await animal(c, 'Ciervo');

    const res = await torneoCon(c, recorridoDescrito(ciervo));
    expect(res.status).toBe(201);
    const { id } = ((await res.json()) as { tournament: { id: string } }).tournament;

    const blancos = await blancosDe(c, id);
    expect(blancos[0]).toMatchObject({ animal: { id: ciervo, nombre: 'Ciervo' }, cara: null });
    expect(blancos[6]).toMatchObject({
      cara: 'triple',
      tipoDeDistancia: 'desconocida',
      animal: null,
    });
    expect(blancos[13]).toMatchObject({ cara: null, tipoDeDistancia: null, animal: null });
  });

  it('renombrar el animal no reescribe el torneo: cada blanco tiene su copia', async () => {
    const c = await adminListo();
    const ciervo = await animal(c, 'Cierbo');
    const { id } = (
      (await (await torneoCon(c, recorridoDescrito(ciervo))).json()) as {
        tournament: { id: string };
      }
    ).tournament;

    await c.patch(`/api/admin/animals/${ciervo}`, { nombre: 'Ciervo' });

    expect((await blancosDe(c, id))[0]?.animal?.nombre).toBe('Cierbo');
  });

  it.each([
    [
      'archivado',
      async (c: Cliente) => {
        const oso = await animal(c, 'Oso');
        await c.post(`/api/admin/animals/${oso}/archive`);
        return oso;
      },
    ],
    ['que no existe', async () => new ObjectId().toHexString()],
  ])('un animal %s no se puede elegir', async (_caso, elegir) => {
    const c = await adminListo();
    const animalId = await elegir(c);

    const res = await torneoCon(c, recorridoDescrito(animalId));

    expect(res.status).toBe(409);
    const { error } = (await res.json()) as {
      error: { code: string; details: { targetIndex: number } };
    };
    expect(error.code).toBe('ANIMAL_NOT_AVAILABLE');
    expect(error.details.targetIndex).toBe(1);
  });

  it('un animal que se archivó después sigue en el blanco si se reenvía el recorrido', async () => {
    const c = await adminListo();
    const oso = await animal(c, 'Oso');
    const { id } = (
      (await (await torneoCon(c, recorridoDescrito(oso))).json()) as {
        tournament: { id: string };
      }
    ).tournament;
    await c.post(`/api/admin/animals/${oso}/archive`);

    // Se edita otro dato del recorrido y el blanco 1 vuelve con el mismo animal.
    const otra = recorridoDescrito(oso).map((b) => (b.index === 7 ? { ...b, cara: '60' } : b));
    const res = await c.patch(`/api/admin/tournaments/${id}`, { targets: otra });

    expect(res.status).toBe(200);
    const blancos = await blancosDe(c, id);
    expect(blancos[0]?.animal).toEqual({ id: oso, nombre: 'Oso' });
    expect(blancos[6]?.cara).toBe('60');
  });

  describe('con el torneo en proceso y el blanco ya tirado', () => {
    async function enProcesoConPuntajes(c: Cliente, ciervo: string) {
      const { id } = (
        (await (await torneoCon(c, recorridoDescrito(ciervo))).json()) as {
          tournament: { id: string };
        }
      ).tournament;
      await c.post(`/api/admin/tournaments/${id}/start`);
      // Un puntaje en el blanco 1 lo bloquea (`blancosBloqueados` cuenta los de cada blanco).
      await scores().insertOne({
        _id: new ObjectId(),
        tournamentId: new ObjectId(id),
        targetIndex: 1,
      } as unknown as ScoreDoc);
      return id;
    }

    it('cambiar el animal se puede: es descriptivo (decisión 3)', async () => {
      const c = await adminListo();
      const ciervo = await animal(c, 'Ciervo');
      const jabali = await animal(c, 'Jabalí');
      const id = await enProcesoConPuntajes(c, ciervo);

      const res = await c.patch(`/api/admin/tournaments/${id}`, {
        targets: recorridoDescrito(jabali),
      });

      expect(res.status).toBe(200);
      expect((await blancosDe(c, id))[0]?.animal).toEqual({ id: jabali, nombre: 'Jabalí' });
    });

    it('cambiar las flechas sigue bloqueado', async () => {
      const c = await adminListo();
      const ciervo = await animal(c, 'Ciervo');
      const id = await enProcesoConPuntajes(c, ciervo);

      const res = await c.patch(`/api/admin/tournaments/${id}`, {
        targets: recorridoDescrito(ciervo).map((b) => (b.index === 1 ? { ...b, arrows: 3 } : b)),
      });

      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('TARGET_LOCKED');
    });

    // `BE-43`, decisión 5 de la Fase 14: la descripción es texto libre, no cambia ningún número.
    it('cambiar la descripción también se puede', async () => {
      const c = await adminListo();
      const ciervo = await animal(c, 'Ciervo');
      const id = await enProcesoConPuntajes(c, ciervo);

      const res = await c.patch(`/api/admin/tournaments/${id}`, {
        targets: recorridoDescrito(ciervo).map((b) =>
          b.index === 1 ? { ...b, description: 'Detrás del sauce' } : b,
        ),
      });

      expect(res.status).toBe(200);
      expect((await blancosDe(c, id))[0]?.description).toBe('Detrás del sauce');
    });
  });

  /**
   * `BE-43`, decisión 4 de la Fase 14: un torneo ya jugado edita lo descriptivo —nombre,
   * descripción y de cada blanco descripción, cara, distancia y animal— y nada que cambie un número.
   * El estado se fuerza en la base: lo que se prueba es la regla, no el camino hasta publicar.
   */
  describe('con el torneo publicado', () => {
    async function publicado(c: Cliente, ciervo: string) {
      const { id } = (
        (await (await torneoCon(c, recorridoDescrito(ciervo))).json()) as {
          tournament: { id: string };
        }
      ).tournament;
      await tournaments().updateOne({ _id: new ObjectId(id) }, { $set: { status: 'publicado' } });
      return id;
    }

    it('se renombra y se cambia el animal de un blanco, y la landing lo muestra', async () => {
      const c = await adminListo();
      const ciervo = await animal(c, 'Ciervo');
      const jabali = await animal(c, 'Jabalí');
      const id = await publicado(c, ciervo);

      const res = await c.patch(`/api/admin/tournaments/${id}`, {
        name: 'Fecha con 3D (corregida)',
        description: 'Se completó después',
        targets: recorridoDescrito(jabali),
      });

      expect(res.status).toBe(200);
      const publico = await cliente().get(`/api/public/tournaments/${id}`);
      const { tournament } = (await publico.json()) as {
        tournament: { name: string; description: string; targets: Blanco[] };
      };
      expect(tournament.name).toBe('Fecha con 3D (corregida)');
      expect(tournament.description).toBe('Se completó después');
      expect(tournament.targets[0]?.animal).toEqual({ id: jabali, nombre: 'Jabalí' });
    });

    it('cambiar flechas o agregar un blanco se rechaza nombrando cada blanco, sin tocar nada', async () => {
      const c = await adminListo();
      const ciervo = await animal(c, 'Ciervo');
      const id = await publicado(c, ciervo);
      const antes = await tournaments().findOne({ _id: new ObjectId(id) });

      const targets = [
        ...recorridoDescrito(ciervo).map((b) => (b.index === 2 ? { ...b, arrows: 3 } : b)),
        { index: 15, modality: 'sala', arrows: 3, description: null },
      ];
      const res = await c.patch(`/api/admin/tournaments/${id}`, { name: 'No queda', targets });

      expect(res.status).toBe(409);
      const { error } = (await res.json()) as {
        error: { code: string; details?: { cambios?: unknown } };
      };
      expect(error.code).toBe('TARGET_STRUCTURE_LOCKED');
      expect(error.details?.cambios).toEqual([
        { index: 2, cambio: 'flechas' },
        { index: 15, cambio: 'agregado' },
      ]);
      expect(await tournaments().findOne({ _id: new ObjectId(id) })).toEqual(antes);
    });

    it('la fecha no se edita', async () => {
      const c = await adminListo();
      const ciervo = await animal(c, 'Ciervo');
      const id = await publicado(c, ciervo);

      const res = await c.patch(`/api/admin/tournaments/${id}`, { date: '2026-08-09' });

      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
        'FIELD_NOT_EDITABLE',
      );
    });
  });

  describe('salen en el detalle público y en el recorrido de WAFL', () => {
    it('el detalle público trae los tres datos', async () => {
      const c = await adminListo();
      const ciervo = await animal(c, 'Ciervo');
      const { id } = (
        (await (await torneoCon(c, recorridoDescrito(ciervo))).json()) as {
          tournament: { id: string };
        }
      ).tournament;

      // En proceso: un torneo sin iniciar sólo tiene detalle público como próxima fecha (futura).
      await c.post(`/api/admin/tournaments/${id}/start`);

      const res = await cliente().get(`/api/public/tournaments/${id}`);
      const { targets } = ((await res.json()) as { tournament: { targets: Blanco[] } }).tournament;

      expect(targets[0]?.animal).toEqual({ id: ciervo, nombre: 'Ciervo' });
      expect(targets[6]).toMatchObject({ cara: 'triple', tipoDeDistancia: 'desconocida' });
    });

    it('el líder de patrulla los recibe en su recorrido', async () => {
      const e = await escenarioDeSync();
      const ciervo = await animal(e.admin, 'Ciervo');
      // Con el torneo en proceso y sin puntajes, el recorrido se puede editar entero.
      const res = await e.admin.patch(`/api/admin/tournaments/${e.tournamentId}`, {
        targets: recorridoDescrito(ciervo),
      });
      expect(res.status).toBe(200);

      const bundle = (await (await e.lider.get('/api/wafl/bundle')).json()) as {
        tournament: { targets: Blanco[] };
      };
      const porIndice = new Map(bundle.tournament.targets.map((b) => [b.index, b]));

      expect(porIndice.get(1)?.animal).toEqual({ id: ciervo, nombre: 'Ciervo' });
      expect(porIndice.get(7)).toMatchObject({ cara: 'triple', tipoDeDistancia: 'desconocida' });
    });
  });
});
