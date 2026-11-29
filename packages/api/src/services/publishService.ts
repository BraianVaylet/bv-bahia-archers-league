/**
 * Publicar y despublicar un torneo.
 *
 * Publicar es lo que aplica los resultados a la liga. Ocurre en **una
 * transacción**: si el cálculo del ranking falla, el torneo no puede quedar
 * marcado como publicado.
 *
 * Ver `docs/ARCHITECTURE.md` §6.5.
 */

import {
  type ArcherStanding,
  applyTournamentToStandings,
  puedeArchivar,
  puedeDesarchivar,
  type Rankable,
  type TournamentContribution,
} from '@bal/shared';
import { type ClientSession, ObjectId } from 'mongodb';
import { iniciarSesion } from '../db/sesion.js';
import type { ParticipantDoc, TournamentDoc } from '../db/types.js';
import { env } from '../env.js';
import { AppError, notFound } from '../lib/errors.js';
import * as auditRepo from '../repositories/auditRepo.js';
import * as scoreRepo from '../repositories/scoreRepo.js';
import * as standingRepo from '../repositories/standingRepo.js';
import * as tournamentRepo from '../repositories/tournamentRepo.js';
import { transition } from './tournamentStateService.js';

const aRankable = (p: ParticipantDoc): Rankable => ({
  participantId: p._id.toHexString(),
  archerId: p.archerId.toHexString(),
  firstName: p.firstName,
  lastName: p.lastName,
  category: p.category,
  // `exactOptionalPropertyTypes`: la clave se omite en vez de llevar `undefined`.
  ...(p.sex ? { sex: p.sex } : {}),
  stake: p.stake,
  total: p.total,
  firstRingCount: p.firstRingCount,
  secondRingCount: p.secondRingCount,
  xCount: p.xCount,
  mCount: p.mCount,
  status: p.status,
});

const aContribucion = (
  torneo: TournamentDoc,
  miembros: readonly ParticipantDoc[],
): TournamentContribution => ({
  tournamentId: torneo._id.toHexString(),
  maxPossibleScore: torneo.maxPossibleScore,
  participants: miembros.map(aRankable),
});

/**
 * Recalcula el acumulado de la temporada desde **cero**, sobre todos los
 * torneos publicados.
 *
 * Recalcular en vez de sumar el delta hace que publicar sea **idempotente** y
 * que despublicar sea exacto: no hay forma de que un doble click aplique el
 * acumulado dos veces, ni de que revertir deje residuos.
 *
 * `bestN` es `LEAGUE_BEST_N` vigente: lo lee quien llama (acá abajo), no esta
 * función — es la que termina en `@bal/shared`, que no lee configuración.
 */
export async function recalcularTemporada(
  publicados: readonly TournamentDoc[],
  bestN: number,
): Promise<ArcherStanding[]> {
  // En orden cronológico: `bestNormalizedPct` se queda con el mejor, pero
  // `bestTournamentId` tiene que apuntar al primero que lo logró.
  const enOrden = [...publicados].sort((a, b) => a.date.getTime() - b.date.getTime());

  let acumulado: ArcherStanding[] = [];
  for (const torneo of enOrden) {
    const miembros = await tournamentRepo.listParticipants(torneo._id);
    acumulado = applyTournamentToStandings(acumulado, aContribucion(torneo, miembros), bestN);
  }

  return acumulado.filter((s) => s.tournamentsPlayed > 0);
}

async function conTransaccion<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = iniciarSesion();
  try {
    let resultado!: T;
    await session.withTransaction(async () => {
      resultado = await fn(session);
    });
    return resultado;
  } finally {
    await session.endSession();
  }
}

export interface PublishResult {
  readonly tournamentId: string;
  readonly status: string;
  readonly standingsUpdated: number;
}

export interface ReconcileStandingsResult {
  readonly seasons: number;
  readonly standings: number;
}

/**
 * Recalcula el acumulado de **todas** las temporadas con torneos publicados.
 *
 * Es la red de seguridad de `standings`, equivalente a lo que `db:reconcile`
 * hace con los rollups de `participants`. Hace falta cada vez que cambia **el
 * significado** de un campo del acumulado y no sólo su valor: los documentos
 * escritos antes del cambio siguen ahí, con la forma vieja, y ninguna
 * publicación futura los toca si nadie vuelve a publicar esa temporada.
 *
 * Fue lo que pasó con «mejor de 2»: `topNPcts` no existía.
 */
export async function reconcileStandings(): Promise<ReconcileStandingsResult> {
  // Los que suman: sin los archivados (`BE-26`), o `db:reconcile` los volvería a meter.
  const publicados = await tournamentRepo.listQueSuman();
  const bestN = env().LEAGUE_BEST_N;

  const porTemporada = new Map<string, TournamentDoc[]>();
  for (const t of publicados) {
    const clave = t.seasonId.toHexString();
    const grupo = porTemporada.get(clave);
    if (grupo) grupo.push(t);
    else porTemporada.set(clave, [t]);
  }

  let total = 0;
  for (const [seasonId, torneos] of porTemporada) {
    const acumulado = await recalcularTemporada(torneos, bestN);
    await conTransaccion((session) =>
      standingRepo.replaceSeason(new ObjectId(seasonId), acumulado, session),
    );
    total += acumulado.length;
  }

  return { seasons: porTemporada.size, standings: total };
}

/**
 * Participantes cuyo puntaje ya no es el que firmaron.
 *
 * `SIGNATURE_MISMATCH` se evalúa en el cierre de cada patrulla y nunca más. Lo
 * que cambie después —una corrección a mano en la base, un script, un bug— no
 * lo ve nadie, y publicar es el último punto antes de que el resultado sea
 * oficial. Las firmas desbloqueadas por el admin también cuentan: guardan el
 * hash del momento del desbloqueo, justamente para esto.
 */
async function firmadosAlterados(tournamentId: ObjectId): Promise<ParticipantDoc[]> {
  const firmados = (await tournamentRepo.listParticipants(tournamentId)).filter(
    (m) => m.signature !== null,
  );
  const actuales = await Promise.all(firmados.map((m) => scoreRepo.scorecardHashOf(m)));

  return firmados.filter((m, i) => m.signature?.scorecardHash !== actuales[i]);
}

/**
 * `completado` → `publicado`.
 *
 * @throws {AppError} `INVALID_STATE_TRANSITION` si el torneo no está completado.
 * @throws {AppError} `SIGNATURE_MISMATCH` si algún puntaje cambió después de firmarse.
 */
export async function publish(tournamentId: ObjectId, actorId: ObjectId): Promise<PublishResult> {
  const torneo = await tournamentRepo.findById(tournamentId);
  if (!torneo) throw notFound();

  if (torneo.status !== 'completado') {
    throw new AppError('INVALID_STATE_TRANSITION', {
      message: 'Sólo se puede publicar un torneo completado.',
      details: { status: torneo.status },
    });
  }

  const alterados = await firmadosAlterados(tournamentId);
  if (alterados.length > 0) {
    throw new AppError('SIGNATURE_MISMATCH', {
      message: `No se puede publicar: el puntaje de ${alterados
        .map((m) => `${m.lastName}, ${m.firstName}`)
        .join('; ')} cambió después de firmarse.`,
      details: { participantIds: alterados.map((m) => m._id.toHexString()) },
    });
  }

  return conTransaccion(async (session) => {
    const actualizado = await transition(
      tournamentId,
      'publicado',
      { publishedAt: new Date(), publishedBy: actorId },
      session,
    );

    // Con la `session`: el torneo recién pasó a `publicado` dentro de esta transacción.
    const publicados = await tournamentRepo.listQueSuman(torneo.seasonId, session);

    const acumulado = await recalcularTemporada(publicados, env().LEAGUE_BEST_N);
    await standingRepo.replaceSeason(torneo.seasonId, acumulado, session);

    await auditRepo.record(
      {
        actorType: 'admin',
        actorId,
        action: 'tournament.publish',
        entity: 'tournament',
        entityId: tournamentId,
        meta: { standings: acumulado.length },
      },
      session,
    );

    return {
      tournamentId: tournamentId.toHexString(),
      status: actualizado.status,
      standingsUpdated: acumulado.length,
    };
  });
}

/**
 * `publicado` → `completado`. Escape de emergencia ante un error grave.
 *
 * Revierte el impacto en la liga recalculando la temporada **sin** este torneo.
 * Queda en el audit log.
 */
export async function unpublish(
  tournamentId: ObjectId,
  actorId: ObjectId,
  reason: string,
): Promise<PublishResult> {
  const torneo = await tournamentRepo.findById(tournamentId);
  if (!torneo) throw notFound();

  if (torneo.status !== 'publicado') {
    throw new AppError('INVALID_STATE_TRANSITION', {
      message: 'Ese torneo no está publicado.',
    });
  }

  return conTransaccion(async (session) => {
    const actualizado = await transition(
      tournamentId,
      'completado',
      // Un `completado` archivado no tiene sentido: despublicar lo desarchiva (`BE-26`).
      { publishedAt: null, publishedBy: null, archivedAt: null, archivedBy: null },
      session,
    );

    // Con la `session`: el torneo ya dejó de estar publicado dentro de esta transacción.
    const publicados = await tournamentRepo.listQueSuman(torneo.seasonId, session);

    const acumulado = await recalcularTemporada(publicados, env().LEAGUE_BEST_N);
    await standingRepo.replaceSeason(torneo.seasonId, acumulado, session);

    await auditRepo.record(
      {
        actorType: 'admin',
        actorId,
        action: 'tournament.unpublish',
        entity: 'tournament',
        entityId: tournamentId,
        meta: { reason, standings: acumulado.length },
      },
      session,
    );

    return {
      tournamentId: tournamentId.toHexString(),
      status: actualizado.status,
      standingsUpdated: acumulado.length,
    };
  });
}

/**
 * Archiva o desarchiva un torneo publicado (`BE-26`, decisiones 4, 5 y 6 de la Fase 9).
 *
 * **No cambia el estado**: sigue `publicado`. Lo que cambia es si suma al ranking de la temporada
 * —se recalcula entera, igual que al publicar— y si se ve en la landing (`resultadosVisibles`).
 * Se puede revertir: desarchivar lo devuelve y el ranking queda como estaba.
 *
 * @throws {AppError} `NOT_FOUND` si el torneo no existe.
 * @throws {AppError} `INVALID_STATE_TRANSITION` si no está publicado, o ya estaba como se pide.
 */
async function cambiarArchivo(
  tournamentId: ObjectId,
  archivar: boolean,
  actorId: ObjectId,
  reason: string,
): Promise<PublishResult> {
  const torneo = await tournamentRepo.findById(tournamentId);
  if (!torneo) throw notFound();

  const permitido = archivar
    ? puedeArchivar(torneo.status, Boolean(torneo.archivedAt))
    : puedeDesarchivar(torneo.status, Boolean(torneo.archivedAt));
  if (!permitido) throw noSePuedeArchivar(archivar);

  return conTransaccion(async (session) => {
    // Condicionado al estado: si cambió entre la lectura y acá (dos toques), no hace nada.
    const actualizado = await tournamentRepo.marcarArchivado(
      tournamentId,
      archivar,
      actorId,
      session,
    );
    if (!actualizado) throw noSePuedeArchivar(archivar);

    const publicados = await tournamentRepo.listQueSuman(torneo.seasonId, session);
    const acumulado = await recalcularTemporada(publicados, env().LEAGUE_BEST_N);
    await standingRepo.replaceSeason(torneo.seasonId, acumulado, session);

    await auditRepo.record(
      {
        actorType: 'admin',
        actorId,
        action: archivar ? 'tournament.archive' : 'tournament.unarchive',
        entity: 'tournament',
        entityId: tournamentId,
        meta: { reason, standings: acumulado.length },
      },
      session,
    );

    return {
      tournamentId: tournamentId.toHexString(),
      status: actualizado.status,
      standingsUpdated: acumulado.length,
    };
  });
}

const noSePuedeArchivar = (archivar: boolean) =>
  new AppError('INVALID_STATE_TRANSITION', {
    message: archivar
      ? 'Sólo se archiva un torneo publicado que no esté archivado.'
      : 'Ese torneo no está archivado.',
  });

export const archive = (tournamentId: ObjectId, actorId: ObjectId, reason: string) =>
  cambiarArchivo(tournamentId, true, actorId, reason);

export const unarchive = (tournamentId: ObjectId, actorId: ObjectId, reason: string) =>
  cambiarArchivo(tournamentId, false, actorId, reason);
