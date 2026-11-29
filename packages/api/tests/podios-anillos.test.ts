import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { podiosQueCambian } from '../src/db/podiosAnillos.js';
import { COLLECTIONS } from '../src/db/types.js';
import { clearDb, startDb, stopDb } from './helpers.js';

/**
 * Qué podios publicados cambian con el desempate por anillos (`BE-32`).
 *
 * Es de **sólo lectura**: se corre contra producción antes de deployar, para
 * avisarle al club. Compara el criterio viejo (inner → 10 → M, con los rollups
 * guardados) contra el nuevo (1er anillo → 2do anillo → M, derivado de las
 * flechas, porque producción todavía no tiene los campos).
 */

let db: Db;

beforeAll(async () => {
  db = await startDb();
}, 120_000);

afterAll(async () => {
  await stopDb();
});

beforeEach(async () => {
  await clearDb(db);
});

/** Un torneo publicado de un blanco de 18 m a 4 flechas, con un puntaje por arquero. */
async function torneoCon(
  nombre: string,
  arqueros: { apellido: string; flechas: string[]; inner: number; dieces: number }[],
  extra: Record<string, unknown> = {},
) {
  const tournamentId = new ObjectId();
  await db.collection(COLLECTIONS.tournaments).insertOne({
    _id: tournamentId,
    name: nombre,
    date: new Date('2026-10-01'),
    status: 'publicado',
    archivedAt: null,
    ...extra,
  });

  for (const a of arqueros) {
    const participantId = new ObjectId();
    const total = a.flechas.reduce((n, f) => n + (f === 'X' ? 10 : f === 'M' ? 0 : Number(f)), 0);
    await db.collection(COLLECTIONS.participants).insertOne({
      _id: participantId,
      tournamentId,
      archerId: new ObjectId(),
      firstName: 'Nombre',
      lastName: a.apellido,
      category: 'raso',
      stake: 'azul',
      status: 'activo',
      total,
      innerCount: a.inner,
      tenCount: a.dieces,
      mCount: 0,
    });
    await db.collection(COLLECTIONS.scores).insertOne({
      participantId,
      tournamentId,
      targetIndex: 1,
      modality: 'sala',
      arrows: a.flechas,
    });
  }
}

// Mismo total (36) y mismo 1er anillo (2). `masX` gana con el criterio viejo por
// tener más X; `mas9` gana con el nuevo por tener un 9.
const masX = { apellido: 'MasX', flechas: ['X', 'X', '8', '8'], inner: 2, dieces: 2 };
const mas9 = { apellido: 'Mas9', flechas: ['X', '10', '9', '7'], inner: 1, dieces: 2 };

describe('podiosQueCambian', () => {
  it('lista a los arqueros que cambian de puesto, con el puesto viejo y el nuevo', async () => {
    await torneoCon('Copa Otoño', [masX, mas9]);

    const cambios = await podiosQueCambian(db);

    expect(cambios).toEqual([
      expect.objectContaining({
        torneo: 'Copa Otoño',
        categoria: 'raso',
        arquero: 'Mas9, Nombre',
        antes: 2,
        despues: 1,
      }),
      expect.objectContaining({
        torneo: 'Copa Otoño',
        categoria: 'raso',
        arquero: 'MasX, Nombre',
        antes: 1,
        despues: 2,
      }),
    ]);
  });

  it('un podio que no cambia no aparece', async () => {
    await torneoCon('Sin empates', [
      { apellido: 'Primero', flechas: ['X', 'X', 'X', 'X'], inner: 4, dieces: 4 },
      { apellido: 'Segundo', flechas: ['9', '9', '9', '9'], inner: 0, dieces: 0 },
    ]);

    expect(await podiosQueCambian(db)).toEqual([]);
  });

  it('ignora los torneos archivados y los sin publicar', async () => {
    await torneoCon('Archivado', [masX, mas9], { archivedAt: new Date() });
    await torneoCon('En proceso', [masX, mas9], { status: 'en_proceso' });

    expect(await podiosQueCambian(db)).toEqual([]);
  });

  it('no escribe nada', async () => {
    await torneoCon('Copa Otoño', [masX, mas9]);

    await podiosQueCambian(db);

    expect(
      await db.collection(COLLECTIONS.scores).countDocuments({ firstRingCount: { $exists: true } }),
    ).toBe(0);
    expect(
      await db
        .collection(COLLECTIONS.participants)
        .countDocuments({ firstRingCount: { $exists: true } }),
    ).toBe(0);
  });
});
