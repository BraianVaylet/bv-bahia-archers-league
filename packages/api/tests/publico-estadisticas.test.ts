import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, participants, scores, tournaments } from '../src/db/client.js';
import type { ParticipantDoc, ScoreDoc, TournamentDoc } from '../src/db/types.js';
import { resetEnvCache } from '../src/env.js';
import { clearDb, cliente, startDb, stopDb, testEnvRaw } from './helpers.js';

/**
 * Estadísticas públicas de un torneo (`BE-37`) y el promedio de la categoría en
 * la tarjeta (`BE-38`), Fase 12.
 *
 * Las estadísticas son **sólo agregados**: ningún id, nombre ni puntaje
 * individual. Y, como todo lo que lleva puntajes, un torneo sin publicar o
 * archivado responde 404.
 */

beforeAll(async () => {
  Object.assign(process.env, testEnvRaw());
  resetEnvCache();
  await startDb();
}, 120_000);

afterAll(async () => {
  await stopDb();
});

beforeEach(async () => {
  await clearDb(getDb());
});

const NOMBRES = ['Gómez', 'Pérez', 'Sosa', 'Ruiz', 'Vera'];

/**
 * Un torneo de dos blancos (3D de 3 flechas, máx 33; campo de 3, máx 18) con
 * tres recurvos que sumaron, un compuesto ausente y un recurvo activo con 0
 * puntos (`SH-19`: se toma como que no participó).
 */
async function sembrar(
  estado: { status?: TournamentDoc['status']; archivedAt?: Date | null } = {},
) {
  const tournamentId = new ObjectId();
  const patrolId = new ObjectId();
  await tournaments().insertOne({
    _id: tournamentId,
    name: 'Fecha 1',
    date: new Date(Date.UTC(2026, 10, 1)),
    status: estado.status ?? 'publicado',
    archivedAt: estado.archivedAt ?? null,
    targets: [
      { index: 1, modality: '3d', arrows: 3, description: null },
      { index: 2, modality: 'campo', arrows: 3, description: null },
    ],
    maxPossibleScore: 51,
  } as unknown as TournamentDoc);

  // [categoría, estado, total 3D, total campo, normalizedPct]
  const filas = [
    ['recurvo', 'activo', 33, 18, 100],
    ['recurvo', 'activo', 0, 9, 17.65],
    ['recurvo', 'activo', 33, 0, 64.71],
    ['compuesto', 'ausente', 0, 0, 0],
    ['recurvo', 'activo', 0, 0, 0],
  ] as const;

  const ids = filas.map(() => new ObjectId());
  await participants().insertMany(
    filas.map(
      ([category, status, en3d, enCampo, normalizedPct], i) =>
        ({
          _id: ids[i],
          tournamentId,
          patrolId,
          archerId: new ObjectId(),
          firstName: 'Ana',
          lastName: NOMBRES[i],
          category,
          stake: 'azul',
          status,
          total: en3d + enCampo,
          normalizedPct,
        }) as unknown as ParticipantDoc,
    ),
  );
  await scores().insertMany(
    filas.flatMap(([, status, en3d, enCampo], i) =>
      status === 'ausente'
        ? []
        : (
            [
              [1, '3d', en3d],
              [2, 'campo', enCampo],
            ] as const
          ).map(
            ([targetIndex, modality, total]) =>
              ({
                _id: new ObjectId(),
                tournamentId,
                patrolId,
                participantId: ids[i],
                targetIndex,
                modality,
                arrows: [],
                total,
              }) as unknown as ScoreDoc,
          ),
    ),
  );

  return { tournamentId: tournamentId.toHexString(), ids: ids.map((id) => id.toHexString()) };
}

const estadisticas = (id: string) => cliente().get(`/api/public/tournaments/${id}/estadisticas`);

describe('GET /api/public/tournaments/:id/estadisticas', () => {
  it('da los % promedio por modalidad, categoría y blanco', async () => {
    const { tournamentId } = await sembrar();

    const res = await estadisticas(tournamentId);
    expect(res.status).toBe(200);
    const { estadisticas: e } = (await res.json()) as {
      estadisticas: {
        porModalidad: unknown[];
        porCategoriaYModalidad: unknown[];
        porBlanco: unknown[];
        porCategoriaYBlanco: { category: string }[];
      };
    };

    // 3D: 100, 0, 100 → 66,67. Campo: 100, 50, 0 → 50. Ni el compuesto ausente ni el recurvo
    // con 0 puntos entran (`SH-19`).
    expect(e.porModalidad).toEqual([
      { modality: 'campo', pct: 50, arqueros: 3 },
      { modality: '3d', pct: 66.67, arqueros: 3 },
    ]);
    expect(e.porBlanco).toEqual([
      { index: 1, modality: '3d', pct: 66.67, tiraron: 3 },
      { index: 2, modality: 'campo', pct: 50, tiraron: 3 },
    ]);
    expect(e.porCategoriaYBlanco.map((c) => c.category)).toEqual(['recurvo']);
    expect(e.porCategoriaYModalidad).toHaveLength(2);
  });

  it('no trae ids, nombres ni puntajes de nadie', async () => {
    const { tournamentId, ids } = await sembrar();

    const cuerpo = await (await estadisticas(tournamentId)).text();

    for (const id of ids) expect(cuerpo).not.toContain(id);
    for (const nombre of NOMBRES) expect(cuerpo).not.toContain(nombre);
    expect(cuerpo).not.toContain('participantId');
  });

  it('un torneo sin publicar no expone estadísticas', async () => {
    const { tournamentId } = await sembrar({ status: 'en_proceso' });
    expect((await estadisticas(tournamentId)).status).toBe(404);
  });

  it('un torneo archivado tampoco', async () => {
    const { tournamentId } = await sembrar({ archivedAt: new Date() });
    expect((await estadisticas(tournamentId)).status).toBe(404);
  });

  it('un torneo que no existe, 404 igual que uno sin publicar', async () => {
    expect((await estadisticas(new ObjectId().toHexString())).status).toBe(404);
  });
});

describe('tarjeta: promedio de la categoría (BE-38)', () => {
  const tarjeta = async (tournamentId: string, participantId: string) => {
    const res = await cliente().get(
      `/api/public/tournaments/${tournamentId}/participants/${participantId}`,
    );
    expect(res.status).toBe(200);
    return ((await res.json()) as { scorecard: { categoria: unknown } }).scorecard.categoria;
  };

  it('lleva el promedio de su categoría, él incluido, y si quedó arriba o abajo', async () => {
    const { tournamentId, ids } = await sembrar();

    // Recurvos: 100, 17,65 y 64,71 → 60,79; el de 0 puntos no entra (`SH-19`). El primero queda
    // 39,21 arriba.
    expect(await tarjeta(tournamentId, ids[0] as string)).toEqual({
      promedio: 60.79,
      diferencia: 39.21,
      sentido: 'arriba',
      arqueros: 3,
    });
    expect(await tarjeta(tournamentId, ids[1] as string)).toMatchObject({ sentido: 'abajo' });
  });

  it('el único activo de su categoría no tiene con quién compararse', async () => {
    const { tournamentId, ids } = await sembrar();
    // Se pasa el compuesto a activo: el otro compuesto no existe.
    await participants().updateOne(
      { _id: new ObjectId(ids[3]) },
      { $set: { status: 'activo', total: 20, normalizedPct: 40 } },
    );

    expect(await tarjeta(tournamentId, ids[3] as string)).toMatchObject({
      sentido: 'unico',
      arqueros: 1,
    });
  });

  it('`SH-19`: el arquero con 0 puntos no se compara, y ve el promedio de los demás', async () => {
    const { tournamentId, ids } = await sembrar();

    expect(await tarjeta(tournamentId, ids[4] as string)).toEqual({
      promedio: 60.79,
      diferencia: 0,
      sentido: 'sin-puntaje',
      arqueros: 3,
    });
  });
});

describe('tarjeta: promedio de la categoría en cada blanco (BE-42)', () => {
  it('trae el % de su categoría blanco a blanco, el mismo de «Estadísticas», y nada más', async () => {
    const { tournamentId, ids } = await sembrar();

    const res = await cliente().get(
      `/api/public/tournaments/${tournamentId}/participants/${ids[0] as string}`,
    );
    const { scorecard } = (await res.json()) as {
      scorecard: { categoriaPorBlanco: Record<string, unknown>[] };
    };

    // Recurvos que cuentan: 33/33, 0/33 y 33/33 en el 3D (66,67 %); 18/18, 9/18 y 0/18 en el campo
    // (50 %). El de 0 puntos no entra (`SH-19`) y el compuesto ausente tampoco.
    expect(scorecard.categoriaPorBlanco).toEqual([
      { index: 1, pct: 66.67 },
      { index: 2, pct: 50 },
    ]);

    const general = (await (await estadisticas(tournamentId)).json()) as {
      estadisticas: { porCategoriaYBlanco: { category: string; blancos: { pct: number }[] }[] };
    };
    const recurvo = general.estadisticas.porCategoriaYBlanco.find((g) => g.category === 'recurvo');
    expect(scorecard.categoriaPorBlanco.map((b) => b.pct)).toEqual(
      recurvo?.blancos.map((b) => b.pct),
    );
  });
});

describe('tarjeta: qué se tiró en cada blanco', () => {
  it('trae los blancos con su descripción, cara, distancia y animal, y nada más', async () => {
    const { tournamentId, ids } = await sembrar();
    await tournaments().updateOne(
      { _id: new ObjectId(tournamentId) },
      {
        $set: {
          'targets.0.animal': { id: 'a1', nombre: 'Ciervo' },
          'targets.1.cara': 'triple',
          'targets.1.tipoDeDistancia': 'desconocida',
          'targets.1.description': 'Bajada larga',
        },
      },
    );

    const res = await cliente().get(
      `/api/public/tournaments/${tournamentId}/participants/${ids[0] as string}`,
    );
    const { scorecard } = (await res.json()) as {
      scorecard: { targets: Record<string, unknown>[] };
    };

    expect(scorecard.targets).toEqual([
      {
        index: 1,
        modality: '3d',
        description: null,
        cara: null,
        tipoDeDistancia: null,
        animal: { nombre: 'Ciervo' },
      },
      {
        index: 2,
        modality: 'campo',
        description: 'Bajada larga',
        cara: 'triple',
        tipoDeDistancia: 'desconocida',
        animal: null,
      },
    ]);
  });
});
