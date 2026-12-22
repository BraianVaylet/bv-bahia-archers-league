/**
 * Hándicap v1 (`BE-44`, Fase 16). Orquesta: lee los torneos visibles y le pasa las fechas al motor
 * de `@bal/shared/handicap`. **No guarda nada**: se calcula en cada lectura, así que publicar,
 * corregir o archivar un torneo ya lo actualiza.
 *
 * Ver `docs/handicap/HANDICAP_V1.md`.
 */

import {
  calcularHandicapV1,
  type FechaDeHandicap,
  type FichaDeHandicapV1,
  maximosPorModalidad,
  PARAMETROS_V1,
  type ParticipanteDeHandicap,
  type RespuestaDeHandicapV1,
} from '@bal/shared/handicap';
import { notFound } from '../../lib/errors.js';
import type { ParticipanteSinFirma } from '../../repositories/tournamentRepo.js';
import * as tournamentRepo from '../../repositories/tournamentRepo.js';

/** Lista blanca: ni sexo, ni pago, ni patrulla. */
const aParticipante = (p: ParticipanteSinFirma): ParticipanteDeHandicap => ({
  participantId: p._id.toHexString(),
  archerId: p.archerId.toHexString(),
  firstName: p.firstName,
  lastName: p.lastName,
  category: p.category,
  status: p.status,
  total: p.total,
  byModality: p.byModality,
});

/** Todos los torneos publicados y no archivados: la misma regla que el ranking. */
async function fechasVisibles(): Promise<FechaDeHandicap[]> {
  const torneos = await tournamentRepo.listQueSuman();
  const participantes = await tournamentRepo.listActiveParticipantsOf(torneos.map((t) => t._id));
  const porTorneo = new Map<string, ParticipanteDeHandicap[]>();
  for (const p of participantes) {
    const id = p.tournamentId.toHexString();
    const delTorneo = porTorneo.get(id);
    if (delTorneo) delTorneo.push(aParticipante(p));
    else porTorneo.set(id, [aParticipante(p)]);
  }

  return torneos.map((t) => ({
    id: t._id.toHexString(),
    nombre: t.name,
    fecha: t.date.toISOString(),
    maximos: maximosPorModalidad(t.targets),
    participantes: porTorneo.get(t._id.toHexString()) ?? [],
  }));
}

/**
 * El hándicap de cada arquero y el resultado de un torneo: el pedido, o el último.
 *
 * @throws {AppError} `NOT_FOUND` si el torneo pedido no está publicado o se archivó, sin distinguir.
 */
export async function handicapV1Publico(torneoId?: string): Promise<RespuestaDeHandicapV1> {
  const { arqueros, torneos } = calcularHandicapV1(await fechasVisibles());
  const torneo = torneoId ? torneos.find((t) => t.id === torneoId.toLowerCase()) : torneos[0];
  if (torneoId && !torneo) throw notFound();

  return {
    parametros: PARAMETROS_V1,
    arqueros,
    torneos: torneos.map(({ id, nombre, fecha }) => ({ id, nombre, fecha })),
    torneo: torneo ?? null,
  };
}

/**
 * El hándicap de un arquero, para su ficha (`BE-45`). Hacen falta los torneos de todos: el nivel
 * parte de la media de su categoría. Lo que se ahorra es mandar los demás al celular.
 */
export async function fichaDeHandicapV1(archerId: string): Promise<FichaDeHandicapV1> {
  const { arqueros } = calcularHandicapV1(await fechasVisibles());
  return {
    parametros: PARAMETROS_V1,
    handicaps: arqueros.filter((a) => a.archerId === archerId),
  };
}
