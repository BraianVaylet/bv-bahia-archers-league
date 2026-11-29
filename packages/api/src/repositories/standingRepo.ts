/**
 * Acceso a `standings` — el ranking de liga materializado.
 *
 * Se recalcula al publicar, no en cada visita a la landing: publicar es una
 * operación rara (una por mes) y la landing es lo que más tráfico recibe.
 * Ver `docs/ARCHITECTURE.md` §5, decisión 4.
 */

import type { ArcherStanding, Sex } from '@bal/shared';
import { type ClientSession, ObjectId } from 'mongodb';
import { standings } from '../db/client.js';
import type { StandingDoc } from '../db/types.js';

export function listBySeason(seasonId: ObjectId): Promise<StandingDoc[]> {
  return standings().find({ seasonId }).toArray();
}

/** Todo el histórico de un arquero, en todas las temporadas. */
export function listByArcher(archerId: ObjectId): Promise<StandingDoc[]> {
  return standings().find({ archerId }).sort({ updatedAt: -1 }).toArray();
}

/**
 * Lleva el `sex` del padrón a todos los acumulados del arquero, en todas las
 * temporadas: es lo que decide si entra a Femenino o a Masculino. Va junto con
 * `tournamentRepo.setSexOfArcher`, que es la fuente de la que se recalcula.
 */
export async function setSexOfArcher(
  archerId: ObjectId,
  sex: Sex | null,
  session: ClientSession,
): Promise<void> {
  await standings().updateMany(
    { archerId, sex: { $ne: sex } },
    { $set: { sex, updatedAt: new Date() } },
    { session },
  );
}

export const toDomain = (doc: StandingDoc): ArcherStanding => ({
  archerId: doc.archerId.toHexString(),
  firstName: doc.firstName,
  lastName: doc.lastName,
  category: doc.category,
  // `exactOptionalPropertyTypes`: la clave se omite en vez de llevar `undefined`.
  ...(doc.sex ? { sex: doc.sex } : {}),
  tournamentsPlayed: doc.tournamentsPlayed,
  bestNormalizedPct: doc.bestNormalizedPct,
  bestRawScore: doc.bestRawScore,
  bestTournamentId: doc.bestTournamentId?.toHexString() ?? null,
  // Los acumulados escritos antes de «mejor de N» no tienen el campo. Se leen
  // como vacío en vez de romper; `db:reconcile` los recalcula.
  topNPcts: doc.topNPcts ?? [],
  totalX: doc.totalX,
  // Los acumulados de antes de la Fase 11 no tienen los anillos: al arrancar,
  // `migrarAnillos` los detecta y el servidor recalcula la liga (`index.ts`).
  totalFirstRing: doc.totalFirstRing ?? 0,
  totalSecondRing: doc.totalSecondRing ?? 0,
  totalM: doc.totalM,
});

/** Reemplaza el acumulado de la temporada. Dentro de la transacción de publicación. */
export async function replaceSeason(
  seasonId: ObjectId,
  nuevos: readonly ArcherStanding[],
  session: ClientSession,
): Promise<void> {
  await standings().deleteMany({ seasonId }, { session });

  if (nuevos.length === 0) return;

  await standings().insertMany(
    nuevos.map((s) => ({
      seasonId,
      category: s.category,
      archerId: new ObjectId(s.archerId),
      firstName: s.firstName,
      lastName: s.lastName,
      sex: s.sex ?? null,
      tournamentsPlayed: s.tournamentsPlayed,
      bestNormalizedPct: s.bestNormalizedPct,
      bestRawScore: s.bestRawScore,
      bestTournamentId: s.bestTournamentId ? new ObjectId(s.bestTournamentId) : null,
      topNPcts: [...s.topNPcts],
      totalX: s.totalX,
      totalFirstRing: s.totalFirstRing,
      totalSecondRing: s.totalSecondRing,
      totalM: s.totalM,
      updatedAt: new Date(),
    })) as StandingDoc[],
    { session },
  );
}
