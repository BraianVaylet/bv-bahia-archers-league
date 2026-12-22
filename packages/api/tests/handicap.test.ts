import type { FichaDeHandicapV1, RespuestaDeHandicapV1 } from '@bal/shared/handicap';
import { ObjectId } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, participants, tournaments } from '../src/db/client.js';
import type { ParticipantDoc, TournamentDoc } from '../src/db/types.js';
import { EnvError, loadEnv, resetEnvCache } from '../src/env.js';
import { clearDb, cliente, startDb, stopDb, testEnvRaw } from './helpers.js';

/**
 * Hándicap v1: la ruta pública y su interruptor (`BE-44`, Fase 16).
 *
 * Las cuentas se prueban en `@bal/shared`. Acá se prueba qué torneos entran, qué datos salen y que
 * apagado no exista.
 */

function encender(sistemas: string) {
  Object.assign(process.env, testEnvRaw({ HANDICAP_SISTEMAS: sistemas }));
  resetEnvCache();
}

beforeAll(async () => {
  encender('v1');
  await startDb();
}, 120_000);

afterAll(async () => {
  await stopDb();
  delete process.env.HANDICAP_SISTEMAS;
  resetEnvCache();
});

beforeEach(async () => {
  await clearDb(getDb());
});

afterEach(() => encender('v1'));

async function torneo(dia: string, o: Partial<TournamentDoc> = {}): Promise<ObjectId> {
  const _id = new ObjectId();
  await tournaments().insertOne({
    _id,
    seasonId: new ObjectId(),
    name: `Fecha del ${dia}`,
    date: new Date(dia),
    status: 'publicado',
    archivedAt: null,
    description: '',
    payment: { required: false, amount: 0 },
    // Campo: 2 × 3 flechas × 6 = 36. Sala: 3 × 10 = 30.
    targets: [
      { index: 1, modality: 'campo', arrows: 3, description: null },
      { index: 2, modality: 'campo', arrows: 3, description: null },
      { index: 3, modality: 'sala', arrows: 3, description: null },
    ],
    maxPossibleScore: 66,
    stakeMap: { roja: [], azul: ['raso'], amarilla: [], naranja: [] },
    ...o,
  } as TournamentDoc);
  return _id;
}

async function participa(tournamentId: ObjectId, archerId: ObjectId, campo: number, sala: number) {
  await participants().insertOne({
    _id: new ObjectId(),
    tournamentId,
    patrolId: new ObjectId(),
    archerId,
    firstName: 'Ana',
    lastName: 'Gómez',
    category: 'raso',
    sex: 'femenino',
    total: campo + sala,
    byModality: { sala, aire_libre: 0, campo, '3d': 0 },
    status: 'activo',
    paid: true,
    signature: 'data:image/png;base64,AAAA',
    createdAt: new Date(),
    updatedAt: new Date(),
  } as unknown as ParticipantDoc);
}

const pedir = (consulta = '') => cliente().get(`/api/public/handicap/v1${consulta}`);
const leer = async (consulta = '') =>
  (await (await pedir(consulta)).json()) as RespuestaDeHandicapV1;

describe('HANDICAP_SISTEMAS', () => {
  it('vacía por omisión: el módulo nace apagado', () => {
    expect(loadEnv(testEnvRaw()).HANDICAP_SISTEMAS).toEqual([]);
    expect(loadEnv(testEnvRaw({ HANDICAP_SISTEMAS: '' })).HANDICAP_SISTEMAS).toEqual([]);
  });

  it('acepta una lista separada por comas, con espacios y sin repetidos', () => {
    expect(loadEnv(testEnvRaw({ HANDICAP_SISTEMAS: ' v1 , v1,' })).HANDICAP_SISTEMAS).toEqual([
      'v1',
    ]);
  });

  it('FALLA con un sistema que no existe', () => {
    expect(() => loadEnv(testEnvRaw({ HANDICAP_SISTEMAS: 'v9' }))).toThrow(EnvError);
  });
});

describe('GET /api/public/handicap/v1', () => {
  it('apagado, no existe', async () => {
    encender('');
    expect((await pedir()).status).toBe(404);
  });

  it('sin torneos publicados: listas vacías y ningún torneo', async () => {
    const res = await pedir();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ arqueros: [], torneos: [], torneo: null });
  });

  it('sin pedir uno, trae el último torneo y la lista de todos', async () => {
    const ana = new ObjectId();
    const mayo = await torneo('2026-05-01');
    const junio = await torneo('2026-06-01');
    await participa(mayo, ana, 18, 15);
    await participa(junio, ana, 18, 15);

    const r = await leer();
    expect(r.torneos).toEqual([
      {
        id: junio.toHexString(),
        nombre: 'Fecha del 2026-06-01',
        fecha: '2026-06-01T00:00:00.000Z',
      },
      { id: mayo.toHexString(), nombre: 'Fecha del 2026-05-01', fecha: '2026-05-01T00:00:00.000Z' },
    ]);
    expect(r.torneo).toMatchObject({ id: junio.toHexString(), maximo: 66 });
    // Venía de 50 % en las dos modalidades: se espera la mitad de 66.
    expect(r.torneo?.filas[0]).toMatchObject({ hizo: 33, esperado: 33, diferencia: 0 });
    expect(r.arqueros[0]).toMatchObject({ archerId: ana.toHexString(), handicap: 50, fechas: 2 });
    expect(r.parametros.ventana).toBe(6);
  });

  it('?torneo= trae ese', async () => {
    const mayo = await torneo('2026-05-01');
    await torneo('2026-06-01');
    await participa(mayo, new ObjectId(), 18, 15);

    expect((await leer(`?torneo=${mayo.toHexString()}`)).torneo?.id).toBe(mayo.toHexString());
  });

  it('sólo cuentan los publicados y no archivados', async () => {
    const ana = new ObjectId();
    const enProceso = await torneo('2026-05-01', { status: 'en_proceso' });
    const archivado = await torneo('2026-06-01', { archivedAt: new Date() });
    await participa(enProceso, ana, 18, 15);
    await participa(archivado, ana, 18, 15);

    expect(await leer()).toMatchObject({ arqueros: [], torneos: [], torneo: null });
    expect((await pedir(`?torneo=${enProceso.toHexString()}`)).status).toBe(404);
  });

  it('al archivar un torneo se recalcula sin él, y pedirlo da 404', async () => {
    const ana = new ObjectId();
    const mayo = await torneo('2026-05-01');
    const junio = await torneo('2026-06-01');
    await participa(mayo, ana, 9, 9);
    await participa(junio, ana, 18, 15);
    expect((await leer()).arqueros[0]?.fechas).toBe(2);

    await tournaments().updateOne({ _id: mayo }, { $set: { archivedAt: new Date() } });

    expect((await leer()).arqueros[0]).toMatchObject({ fechas: 1, handicap: 50 });
    expect((await pedir(`?torneo=${mayo.toHexString()}`)).status).toBe(404);
  });

  it.each(['?torneo=no-es-un-id', '?torneo[$ne]=x', '?otro=1'])('%s da 400', async (consulta) => {
    expect((await pedir(consulta)).status).toBe(400);
  });

  it('no expone datos personales ni del pago', async () => {
    await participa(await torneo('2026-05-01'), new ObjectId(), 18, 15);
    const cuerpo = await (await pedir()).text();
    expect(cuerpo).toMatch('Gómez');
    expect(cuerpo).not.toMatch(/"(dni|sex|paid|signature|patrolId|registrationStatus)"/);
  });

  it('se puede cachear, como el resto de lo público', async () => {
    expect((await pedir()).headers.get('cache-control')).toMatch('max-age=60');
  });
});

describe('GET /api/public/handicap/v1/arqueros/:id', () => {
  const ficha = (id: string) => cliente().get(`/api/public/handicap/v1/arqueros/${id}`);
  const leerFicha = async (id: ObjectId) =>
    (await (await ficha(id.toHexString())).json()) as FichaDeHandicapV1;

  it('trae sólo lo de ese arquero, con los parámetros', async () => {
    const ana = new ObjectId();
    const mayo = await torneo('2026-05-01');
    await participa(mayo, ana, 18, 15);
    await participa(mayo, new ObjectId(), 9, 15);

    const r = await leerFicha(ana);
    expect(r.handicaps).toHaveLength(1);
    expect(r.handicaps[0]).toMatchObject({ archerId: ana.toHexString(), fechas: 1 });
    expect(r.handicaps[0]?.modalidades.map((m) => m.modality)).toEqual(['sala', 'campo']);
    expect(r.parametros.minimoDeFechas).toBe(3);
    // Es el mismo número que el de la lista.
    const enLaLista = (await leer()).arqueros.find((a) => a.archerId === ana.toHexString());
    expect(r.handicaps[0]).toEqual(enLaLista);
  });

  it('sin torneos que cuenten, la lista viene vacía: no dice si el arquero existe', async () => {
    expect((await leerFicha(new ObjectId())).handicaps).toEqual([]);
  });

  it('un id que no es un id da 404, como en la ficha, y apagado no existe', async () => {
    expect((await ficha('zz')).status).toBe(404);
    encender('');
    expect((await ficha(new ObjectId().toHexString())).status).toBe(404);
  });

  it('se puede cachear', async () => {
    const res = await ficha(new ObjectId().toHexString());
    expect(res.headers.get('cache-control')).toMatch('max-age=60');
  });
});
