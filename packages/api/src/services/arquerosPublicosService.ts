/**
 * Sección pública «Arqueros» (`BE-34`, `BE-35`, Fase 11).
 *
 * Orquesta: lee los torneos visibles y sus participaciones, y serializa por
 * lista blanca. **Sólo aparece quien tenga al menos un torneo publicado y no
 * archivado** (decisión 3): el padrón del club no sale para afuera. Todo sale
 * del snapshot de `participants`, nunca del padrón: ni DNI, ni sexo, ni estado
 * de alta, ni pago.
 *
 * Ver `docs/FUNCTIONAL.md` §5 y `docs/SECURITY.md` §15.
 */

import {
  armarTarjetaDePuntajes,
  bestNAvgPct,
  comparePersonName,
  DomainError,
  fichaHistorica,
  type ModalidadEnTorneo,
  normalizedPct,
  type ParticipacionHistorica,
  type Rankable,
  rankByCategory,
  resumenDeTarjeta,
} from '@bal/shared';
import type { ObjectId } from 'mongodb';
import type { ParticipantDoc, ScoreDoc, TournamentDoc } from '../db/types.js';
import { notFound } from '../lib/errors.js';
import * as scoreRepo from '../repositories/scoreRepo.js';
import * as standingRepo from '../repositories/standingRepo.js';
import type { ParticipanteSinFirma } from '../repositories/tournamentRepo.js';
import * as tournamentRepo from '../repositories/tournamentRepo.js';

export interface ArqueroDelListado {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  /** La de su último torneo: un arquero puede cambiar de categoría con los años. */
  readonly category: ParticipantDoc['category'];
  readonly tournamentsPlayed: number;
  readonly lastTournamentDate: Date;
}

/** Todos los arqueros con al menos un torneo visible, por apellido y nombre. */
export async function listadoPublico(): Promise<{ archers: ArqueroDelListado[] }> {
  // Publicados y no archivados: la misma regla que el ranking y el detalle.
  const torneos = await tournamentRepo.listQueSuman();
  const fechaDe = new Map(torneos.map((t) => [t._id.toHexString(), t.date]));
  const participaciones = await tournamentRepo.listActiveParticipantsOf(torneos.map((t) => t._id));

  const porArquero = new Map<
    string,
    { ultima: ParticipanteSinFirma; fecha: Date; torneos: number }
  >();
  for (const p of participaciones) {
    const fecha = fechaDe.get(p.tournamentId.toHexString());
    if (!fecha) continue;
    const clave = p.archerId.toHexString();
    const actual = porArquero.get(clave);
    if (!actual) {
      porArquero.set(clave, { ultima: p, fecha, torneos: 1 });
      continue;
    }
    actual.torneos++;
    if (fecha > actual.fecha) {
      actual.ultima = p;
      actual.fecha = fecha;
    }
  }

  const archers = [...porArquero.entries()]
    .map(([id, a]) => ({
      id,
      firstName: a.ultima.firstName,
      lastName: a.ultima.lastName,
      category: a.ultima.category,
      tournamentsPlayed: a.torneos,
      lastTournamentDate: a.fecha,
    }))
    .sort(comparePersonName);

  return { archers };
}

// ── Ficha histórica (`BE-35`) ────────────────────────────────────────────────

const aRankable = (p: ParticipanteSinFirma): Rankable => ({
  participantId: p._id.toHexString(),
  archerId: p.archerId.toHexString(),
  firstName: p.firstName,
  lastName: p.lastName,
  category: p.category,
  stake: p.stake,
  total: p.total,
  firstRingCount: p.firstRingCount,
  secondRingCount: p.secondRingCount,
  xCount: p.xCount,
  mCount: p.mCount,
  status: p.status,
});

/** Su puesto en su categoría de ese torneo: el mismo `rankByCategory` del podio. */
function puestoEnSuCategoria(
  propia: ParticipanteSinFirma,
  delTorneo: readonly ParticipanteSinFirma[],
): number {
  const podio = rankByCategory(delTorneo.map(aRankable))[propia.category] ?? [];
  return podio.find((e) => e.entry.participantId === propia._id.toHexString())?.position ?? 0;
}

/**
 * Cada modalidad que tiró en el torneo, desde sus flechas: la misma cuenta que su tarjeta
 * (`armarTarjetaDePuntajes` + `resumenDeTarjeta`).
 *
 * Una flecha que ya no es válida —un `X6` de campo de antes de retirarlo— hace tirar a la
 * tarjeta. Acá ese torneo queda **sin desglose** en vez de tumbar la ficha entera.
 */
function modalidadesDe(
  torneo: TournamentDoc,
  puntajes: readonly Pick<ScoreDoc, 'targetIndex' | 'arrows'>[],
): ModalidadEnTorneo[] {
  try {
    const { rows } = armarTarjetaDePuntajes(torneo.targets, puntajes);
    return resumenDeTarjeta(rows, 1).porModalidad.map((m) => ({ ...m, xCount: m.xCount ?? 0 }));
  } catch (error) {
    if (error instanceof DomainError) return [];
    throw error;
  }
}

/**
 * La ficha de un arquero: toda su carrera en torneos publicados y no archivados.
 *
 * Se calcula al leer. Si con el padrón real el p95 pasa de 300 ms, se materializa el puesto al
 * publicar (tarea aparte, ver `BE-35` en el plan).
 *
 * @throws {AppError} `NOT_FOUND` si no tiene ningún torneo visible: el padrón no sale para afuera.
 */
export async function fichaHistoricaPublica(archerId: ObjectId) {
  // En paralelo: no dependen entre sí, y cada ida y vuelta a Mongo cuesta ~195 ms en producción.
  const [todasLasPropias, torneosVisibles] = await Promise.all([
    tournamentRepo.listParticipationsOfArcher(archerId),
    tournamentRepo.listQueSuman(),
  ]);
  const propias = todasLasPropias.filter((p) => p.status === 'activo');
  const visibles = new Map(torneosVisibles.map((t) => [t._id.toHexString(), t]));
  const conTorneo = propias.flatMap((p) => {
    const torneo = visibles.get(p.tournamentId.toHexString());
    return torneo ? [{ p, torneo }] : [];
  });
  if (conTorneo.length === 0) throw notFound();

  const [todos, puntajes, temporadas] = await Promise.all([
    tournamentRepo.listActiveParticipantsOf(conTorneo.map(({ torneo }) => torneo._id)),
    scoreRepo.listScoresOfParticipants(conTorneo.map(({ p }) => p._id)),
    standingRepo.listByArcher(archerId),
  ]);

  const participaciones = conTorneo.map(({ p, torneo }) => ({
    participantId: p._id.toHexString(),
    entrada: {
      tournamentId: torneo._id.toHexString(),
      tournamentName: torneo.name,
      date: torneo.date.toISOString().slice(0, 10),
      seasonId: torneo.seasonId.toHexString(),
      category: p.category,
      position: puestoEnSuCategoria(
        p,
        todos.filter((x) => x.tournamentId.equals(torneo._id)),
      ),
      total: p.total,
      maxPossibleScore: torneo.maxPossibleScore,
      firstRingCount: p.firstRingCount,
      secondRingCount: p.secondRingCount,
      xCount: p.xCount,
      mCount: p.mCount,
      porModalidad: modalidadesDe(
        torneo,
        puntajes.filter((s) => s.participantId.equals(p._id)),
      ),
    } satisfies ParticipacionHistorica,
  }));

  const ficha = fichaHistorica(participaciones.map((x) => x.entrada));
  const porFechaDesc = [...participaciones].sort((a, b) =>
    b.entrada.date.localeCompare(a.entrada.date),
  );
  const ultima = porFechaDesc[0]?.entrada;
  const persona = conTorneo[0]?.p;

  return {
    archer: {
      id: archerId.toHexString(),
      firstName: persona?.firstName ?? '',
      lastName: persona?.lastName ?? '',
      category: ultima?.category ?? persona?.category,
      ficha,
      // El más nuevo primero: es una lista para leer, no una serie.
      torneos: porFechaDesc.map(({ participantId, entrada }) => ({
        tournamentId: entrada.tournamentId,
        participantId,
        name: entrada.tournamentName,
        date: entrada.date,
        seasonId: entrada.seasonId,
        category: entrada.category,
        position: entrada.position,
        total: entrada.total,
        maxPossibleScore: entrada.maxPossibleScore,
        pct: normalizedPct(entrada.total, entrada.maxPossibleScore),
      })),
      // «Por temporada» (decisión 4): lo que mostraba la ficha hasta la Fase 11.
      seasons: temporadas.map((t) => ({
        seasonId: t.seasonId.toHexString(),
        category: t.category,
        tournamentsPlayed: t.tournamentsPlayed,
        bestNormalizedPct: t.bestNormalizedPct,
        bestRawScore: t.bestRawScore,
        bestNAvgPct: bestNAvgPct(standingRepo.toDomain(t)),
        totalX: t.totalX,
        totalFirstRing: t.totalFirstRing ?? 0,
        totalSecondRing: t.totalSecondRing ?? 0,
        totalM: t.totalM,
      })),
    },
  };
}
