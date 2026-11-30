import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { archers, getDb, participants, scores, tournaments } from '../src/db/client.js';
import type { ParticipantDoc, TournamentDoc } from '../src/db/types.js';
import { resetEnvCache } from '../src/env.js';
import * as tournamentRepo from '../src/repositories/tournamentRepo.js';
import { clearDb, cliente, startDb, stopDb, testEnvRaw } from './helpers.js';

/**
 * Sección pública «Arqueros» (`BE-34`, `BE-35`, Fase 11).
 *
 * Sólo aparece quien tenga al menos un torneo **publicado y no archivado**
 * (decisión 3): el padrón del club no sale para afuera. Todo lo que se muestra
 * sale del snapshot de `participants`, nunca del padrón: ni DNI, ni sexo, ni
 * estado de alta.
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

const S1 = new ObjectId();

async function torneo(o: Partial<TournamentDoc> = {}): Promise<ObjectId> {
  const _id = new ObjectId();
  await tournaments().insertOne({
    _id,
    seasonId: S1,
    name: `Fecha ${_id.toHexString().slice(-4)}`,
    date: new Date('2026-05-01'),
    status: 'publicado',
    archivedAt: null,
    description: '',
    payment: { required: false, amount: 0 },
    targets: [
      { index: 1, modality: 'sala', arrows: 3, description: null },
      { index: 2, modality: 'campo', arrows: 3, description: null },
    ],
    maxPossibleScore: 48,
    stakeMap: { roja: [], azul: ['raso'], amarilla: [], naranja: [] },
    ...o,
  } as TournamentDoc);
  return _id;
}

async function participa(
  tournamentId: ObjectId,
  archerId: ObjectId,
  o: Partial<ParticipantDoc> = {},
): Promise<ObjectId> {
  const _id = new ObjectId();
  await participants().insertOne({
    _id,
    tournamentId,
    patrolId: new ObjectId(),
    archerId,
    firstName: 'Ana',
    lastName: 'Gómez',
    category: 'raso',
    sex: 'femenino',
    stake: 'azul',
    unit: 'A',
    position: 'izquierda',
    total: 30,
    innerCount: 0,
    xCount: 1,
    tenCount: 0,
    mCount: 0,
    firstRingCount: 2,
    secondRingCount: 1,
    targetsCompleted: 2,
    normalizedPct: 62.5,
    byModality: { sala: 19, aire_libre: 0, campo: 11, '3d': 0 },
    status: 'activo',
    paid: true,
    signature: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...o,
  } as ParticipantDoc);
  return _id;
}

interface ArqueroDelListado {
  readonly [clave: string]: unknown;
  readonly id: string;
  readonly lastName: string;
}

const listado = async () =>
  ((await (await cliente().get('/api/public/archers')).json()) as { archers: ArqueroDelListado[] })
    .archers;

describe('GET /api/public/archers', () => {
  it('lista sólo a quien tiene un torneo publicado y no archivado', async () => {
    const [visible, archivado, enProceso] = await Promise.all([
      torneo(),
      torneo({ archivedAt: new Date() }),
      torneo({ status: 'en_proceso' }),
    ]);
    const ana = new ObjectId();
    const beto = new ObjectId();
    const caro = new ObjectId();
    await participa(visible, ana, { lastName: 'Gómez' });
    await participa(archivado, beto, { lastName: 'Bravo' });
    await participa(enProceso, caro, { lastName: 'Cano' });
    // Aprobado en el padrón, sin torneos: tampoco.
    await archers().insertOne({
      _id: new ObjectId(),
      firstName: 'Dani',
      lastName: 'Díaz',
    } as never);

    expect((await listado()).map((a) => a.lastName)).toEqual(['Gómez']);
  });

  it('por arquero: categoría de su último torneo, cuántos jugó y cuándo fue el último', async () => {
    const viejo = await torneo({ date: new Date('2026-03-01') });
    const nuevo = await torneo({ date: new Date('2026-09-01') });
    const ana = new ObjectId();
    await participa(viejo, ana, { category: 'escuela' });
    await participa(nuevo, ana, { category: 'raso' });

    const [a] = await listado();
    expect(a).toEqual({
      id: ana.toHexString(),
      firstName: 'Ana',
      lastName: 'Gómez',
      category: 'raso',
      tournamentsPlayed: 2,
      lastTournamentDate: '2026-09-01T00:00:00.000Z',
    });
  });

  it('no saca DNI, sexo, pago ni nada que no esté en la lista blanca', async () => {
    await participa(await torneo(), new ObjectId());
    const crudo = await (await cliente().get('/api/public/archers')).text();
    expect(crudo).not.toMatch(/dni|"sex"|femenino|paid|registrationStatus|patrolId|signature/i);
  });

  it('ordena por apellido y nombre', async () => {
    const t = await torneo();
    await participa(t, new ObjectId(), { lastName: 'Zapata' });
    await participa(t, new ObjectId(), { lastName: 'Álvarez' });
    expect((await listado()).map((a) => a.lastName)).toEqual(['Álvarez', 'Zapata']);
  });
});

async function anota(
  participantId: ObjectId,
  tournamentId: ObjectId,
  targetIndex: number,
  modality: 'sala' | 'campo',
  arrows: string[],
) {
  await scores().insertOne({
    _id: new ObjectId(),
    tournamentId,
    patrolId: new ObjectId(),
    participantId,
    targetIndex,
    modality,
    arrows,
    total: 0,
    innerCount: 0,
    xCount: 0,
    tenCount: 0,
    mCount: 0,
    firstRingCount: 0,
    secondRingCount: 0,
    clientUpdatedAt: new Date(),
    lastOpId: 'op',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

interface Ficha {
  archer: {
    id: string;
    lastName: string;
    category: string;
    ficha: {
      torneos: number;
      podios: { oro: number; plata: number; bronce: number };
      porModalidad: {
        modality: string;
        total: number;
        maxPossible: number;
        firstRingCount: number;
        secondRingCount: number;
        xCount: number | null;
        mCount: number;
      }[];
    };
    torneos: { tournamentId: string; participantId: string; position: number; pct: number }[];
  };
}

const fichaDe = (id: ObjectId) => cliente().get(`/api/public/archers/${id.toHexString()}`);

describe('GET /api/public/archers/:id', () => {
  it('sin torneos publicados y no archivados no hay ficha', async () => {
    const ana = new ObjectId();
    await participa(await torneo({ archivedAt: new Date() }), ana);
    await participa(await torneo({ status: 'en_proceso' }), ana);
    expect((await fichaDe(ana)).status).toBe(404);
  });

  it('cuenta los podios con el puesto en su categoría; un empate es puesto compartido', async () => {
    const ana = new ObjectId();
    const gano = await torneo({ date: new Date('2026-03-01') });
    await participa(gano, ana, { total: 40 });
    await participa(gano, new ObjectId(), { lastName: 'Otro', total: 30 });

    const empato = await torneo({ date: new Date('2026-04-01') });
    await participa(empato, new ObjectId(), { lastName: 'Primero', total: 50 });
    await participa(empato, ana, { total: 40, firstRingCount: 2, secondRingCount: 1 });
    await participa(empato, new ObjectId(), {
      lastName: 'Empate',
      total: 40,
      firstRingCount: 2,
      secondRingCount: 1,
    });
    // De otra categoría: no cuenta para su puesto.
    await participa(empato, new ObjectId(), {
      lastName: 'Recurvo',
      category: 'recurvo',
      total: 99,
    });

    const { archer } = (await (await fichaDe(ana)).json()) as Ficha;
    expect(archer.ficha.podios).toEqual({ oro: 1, plata: 1, bronce: 0 });
    // La lista va del más nuevo al más viejo: el de abril (2º) primero.
    expect(archer.torneos.map((t) => t.position)).toEqual([2, 1]);
  });

  it('arma cada modalidad desde las flechas guardadas', async () => {
    const ana = new ObjectId();
    const t = await torneo();
    const pid = await participa(t, ana);
    await anota(pid, t, 1, 'sala', ['X', '10', '9']);
    await anota(pid, t, 2, 'campo', ['6', '5', 'M']);

    const { archer } = (await (await fichaDe(ana)).json()) as Ficha;
    expect(archer.ficha.porModalidad).toEqual([
      expect.objectContaining({
        modality: 'sala',
        total: 29,
        maxPossible: 30,
        firstRingCount: 2,
        secondRingCount: 1,
        xCount: 1,
        mCount: 0,
      }),
      expect.objectContaining({
        modality: 'campo',
        total: 11,
        maxPossible: 18,
        firstRingCount: 1,
        secondRingCount: 1,
        xCount: null,
        mCount: 1,
      }),
    ]);
    // Cada torneo lleva con qué se abre su tarjeta.
    expect(archer.torneos[0]?.participantId).toBe(pid.toHexString());
  });

  /**
   * `BE-39`: un torneo con 0 puntos cuenta como jugado y sigue en la lista, pero no entra en el
   * acumulado de cada modalidad (`SH-19`). El servicio ya le pasaba `total` al dominio: esto lo
   * fija para que nadie lo saque de la entrada.
   */
  it('un torneo en 0 sigue en la lista pero no suma al acumulado de la modalidad', async () => {
    const ana = new ObjectId();
    const conPuntos = await torneo({ date: new Date('2026-05-01') });
    const enCero = await torneo({ date: new Date('2026-06-01') });
    const pid = await participa(conPuntos, ana);
    const pidCero = await participa(enCero, ana, { total: 0, normalizedPct: 0, xCount: 0 });
    await anota(pid, conPuntos, 1, 'sala', ['X', '10', '9']);
    await anota(pid, conPuntos, 2, 'campo', ['6', '5', 'M']);
    await anota(pidCero, enCero, 1, 'sala', ['M', 'M', 'M']);
    await anota(pidCero, enCero, 2, 'campo', ['M', 'M', 'M']);

    const { archer } = (await (await fichaDe(ana)).json()) as Ficha;
    expect(archer.ficha.torneos).toBe(2);
    expect(archer.torneos).toHaveLength(2);
    // Sólo el torneo que sumó: con el de 0, sala daría 29 de 60 y campo 11 de 36, con 7 M.
    expect(archer.ficha.porModalidad).toEqual([
      expect.objectContaining({ modality: 'sala', total: 29, maxPossible: 30, mCount: 0 }),
      expect.objectContaining({ modality: 'campo', total: 11, maxPossible: 18, mCount: 1 }),
    ]);
  });

  it('una flecha corrupta en un torneo no tumba la ficha: ese torneo queda sin desglose', async () => {
    const ana = new ObjectId();
    const t = await torneo();
    const pid = await participa(t, ana);
    // `X6` existió en campo y se retiró; puede quedar en datos viejos.
    await anota(pid, t, 2, 'campo', ['X6', '5', 'M']);

    const res = await fichaDe(ana);
    expect(res.status).toBe(200);
    expect(((await res.json()) as Ficha).archer.ficha.torneos).toBe(1);
  });

  it('no saca DNI, sexo, pago ni ids internos de patrulla', async () => {
    const ana = new ObjectId();
    await participa(await torneo(), ana);
    const crudo = await (await fichaDe(ana)).text();
    expect(crudo).not.toMatch(/dni|"sex"|femenino|paid|registrationStatus|patrolId|signature/i);
  });
});

/**
 * Rendimiento (2026-11-29, después del deploy): el listado y la ficha tardaban ~1,5 s en
 * producción. Cada participante trae su firma (un PNG en base64) y era el 96 % de los bytes
 * que viajaban desde Mongo, sin que ninguna de las dos pantallas la use.
 */
describe('las consultas de «Arqueros» no traen la firma', () => {
  const firma = { pngDataUrl: `data:image/png;base64,${'A'.repeat(20_000)}`, signedAt: new Date() };

  it('ni la de los participantes de varios torneos ni la de las participaciones de un arquero', async () => {
    const t = await torneo();
    const ana = new ObjectId();
    await participa(t, ana, { signature: firma as never });

    const [deTorneos] = await tournamentRepo.listActiveParticipantsOf([t]);
    const [delArquero] = await tournamentRepo.listParticipationsOfArcher(ana);

    expect(Object.keys(deTorneos ?? {})).not.toContain('signature');
    expect(Object.keys(delArquero ?? {})).not.toContain('signature');
    // Lo que sí usan, sigue.
    expect(deTorneos).toMatchObject({ lastName: 'Gómez', total: 30, firstRingCount: 2 });
  });
});
