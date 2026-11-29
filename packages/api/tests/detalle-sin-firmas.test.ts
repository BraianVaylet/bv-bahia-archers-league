import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, participants } from '../src/db/client.js';
import type { ParticipantDoc } from '../src/db/types.js';
import { resetEnvCache } from '../src/env.js';
import * as tournamentRepo from '../src/repositories/tournamentRepo.js';
import { clearDb, startDb, stopDb, testEnvRaw } from './helpers.js';

/**
 * El detalle público de un torneo, sin las firmas (2026-11-29).
 *
 * En producción tardaba ~1,4 s: leía los participantes enteros y cada uno trae su firma, un PNG
 * en base64 que es el 96 % de sus bytes. El detalle público nunca la muestra (sí el de admin,
 * que dice quién firmó: ese sigue leyendo el documento entero).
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

describe('listParticipantsSinFirma', () => {
  it('trae los participantes del torneo sin la firma', async () => {
    const tournamentId = new ObjectId();
    await participants().insertOne({
      _id: new ObjectId(),
      tournamentId,
      archerId: new ObjectId(),
      lastName: 'Gómez',
      total: 30,
      signature: {
        pngDataUrl: `data:image/png;base64,${'A'.repeat(20_000)}`,
        signedAt: new Date(),
      },
    } as unknown as ParticipantDoc);
    // De otro torneo: no viene.
    await participants().insertOne({
      _id: new ObjectId(),
      tournamentId: new ObjectId(),
      archerId: new ObjectId(),
      lastName: 'Otro',
    } as unknown as ParticipantDoc);

    const lista = await tournamentRepo.listParticipantsSinFirma(tournamentId);

    expect(lista.map((p) => p.lastName)).toEqual(['Gómez']);
    expect(Object.keys(lista[0] ?? {})).not.toContain('signature');
  });
});
