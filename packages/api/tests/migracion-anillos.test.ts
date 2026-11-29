import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrarAnillos } from '../src/db/migraciones.js';
import { COLLECTIONS } from '../src/db/types.js';
import { clearDb, startDb, stopDb } from './helpers.js';

/**
 * Backfill del 1er y 2do anillo (`BE-32`, Fase 11).
 *
 * Corre al arrancar, antes de servir: con el desempate nuevo (`SH-14`), un
 * participante sin `firstRingCount` haría `undefined - undefined` = `NaN` en el
 * comparador y el podio desempataría sólo por `M`. Los anillos se derivan **de
 * las flechas**, que son el dato crudo; nunca de otro rollup.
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

const scores = () => db.collection(COLLECTIONS.scores);
const participants = () => db.collection(COLLECTIONS.participants);
const standings = () => db.collection(COLLECTIONS.standings);

/** Un participante mínimo. `uk_torneo_archer` exige torneo y arquero propios. */
const participante = (_id: ObjectId, extra: Record<string, number> = {}) => ({
  _id,
  tournamentId: new ObjectId(),
  archerId: new ObjectId(),
  ...extra,
});

/** Un puntaje como los que había antes de la Fase 11: sin los campos de anillos. */
function puntajeViejo(
  participantId: ObjectId,
  targetIndex: number,
  modality: string,
  arrows: string[],
) {
  return { participantId, tournamentId: new ObjectId(), targetIndex, modality, arrows };
}

describe('migrarAnillos', () => {
  it('deriva los anillos de cada puntaje viejo desde sus flechas', async () => {
    const p = new ObjectId();
    await scores().insertMany([
      puntajeViejo(p, 1, 'sala', ['X', '10', '9']),
      puntajeViejo(p, 2, 'campo', ['6', '5', '5']),
      puntajeViejo(p, 3, '3d', ['11', '10']),
    ]);

    await migrarAnillos(db);

    const porBlanco = new Map(
      (await scores().find().toArray()).map((s) => [
        s.targetIndex,
        [s.firstRingCount, s.secondRingCount],
      ]),
    );
    expect(porBlanco.get(1)).toEqual([2, 1]);
    expect(porBlanco.get(2)).toEqual([1, 2]);
    expect(porBlanco.get(3)).toEqual([1, 1]);
  });

  it('suma los anillos de sus puntajes en cada participante viejo; sin puntajes, 0', async () => {
    const conPuntajes = new ObjectId();
    const sinPuntajes = new ObjectId();
    await participants().insertMany([participante(conPuntajes), participante(sinPuntajes)]);
    await scores().insertMany([
      puntajeViejo(conPuntajes, 1, 'sala', ['X', '10', '9']),
      puntajeViejo(conPuntajes, 2, 'campo', ['6', '5', '5']),
    ]);

    await migrarAnillos(db);

    const con = await participants().findOne({ _id: conPuntajes });
    const sin = await participants().findOne({ _id: sinPuntajes });
    expect([con?.firstRingCount, con?.secondRingCount]).toEqual([3, 3]);
    expect([sin?.firstRingCount, sin?.secondRingCount]).toEqual([0, 0]);
  });

  it('no toca lo que ya tiene los campos', async () => {
    const p = new ObjectId();
    // Valores a propósito distintos de lo que darían las flechas: si los pisara, se notaría.
    await scores().insertOne({
      ...puntajeViejo(p, 1, 'sala', ['X']),
      firstRingCount: 7,
      secondRingCount: 7,
    });
    await participants().insertOne(participante(p, { firstRingCount: 7, secondRingCount: 7 }));

    const r = await migrarAnillos(db);

    expect(r).toMatchObject({ scores: 0, participants: 0 });
    expect((await participants().findOne({ _id: p }))?.firstRingCount).toBe(7);
  });

  it('es idempotente: la segunda corrida no cambia nada', async () => {
    const p = new ObjectId();
    await participants().insertOne(participante(p));
    await scores().insertOne(puntajeViejo(p, 1, 'aire_libre', ['10', '9', '8', '7', 'M', 'M']));

    const primera = await migrarAnillos(db);
    const segunda = await migrarAnillos(db);

    expect(primera).toMatchObject({ scores: 1, participants: 1 });
    expect(segunda).toMatchObject({ scores: 0, participants: 0 });
  });

  it('avisa cuántos acumulados de la liga quedaron sin los anillos, para recalcularlos', async () => {
    await standings().insertMany([
      { archerId: new ObjectId(), totalX: 4 },
      { archerId: new ObjectId(), totalX: 0, totalFirstRing: 0, totalSecondRing: 0 },
    ]);

    expect((await migrarAnillos(db)).standingsSinAnillos).toBe(1);
  });
});
