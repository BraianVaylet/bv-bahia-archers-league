/**
 * Tarjeta de puntajes de un arquero, para la landing.
 *
 * Orquesta: lee, valida que se pueda mostrar y serializa. **La cuenta no se
 * hace acá**: el valor de cada flecha y los totales los deriva
 * `armarTarjetaDePuntajes`, en `@bal/shared`.
 *
 * Ver `docs/FUNCTIONAL.md` §5.3.
 */

import { armarTarjetaDePuntajes, compararConLaCategoria, resultadosVisibles } from '@bal/shared';
import type { ObjectId } from 'mongodb';
import { notFound } from '../lib/errors.js';
import * as patrolRepo from '../repositories/patrolRepo.js';
import * as scoreRepo from '../repositories/scoreRepo.js';
import * as tournamentRepo from '../repositories/tournamentRepo.js';

/**
 * @throws {AppError} `NOT_FOUND` en cualquiera de estos casos, **sin
 *   distinguirlos**: el torneo no existe o no está publicado, el participante no
 *   existe, es de otro torneo o estuvo ausente. Distinguirlos le diría a quien
 *   sondea qué ids existen. Un torneo sin publicar no expone ningún puntaje.
 */
export async function tarjetaDeParticipante(tournamentId: ObjectId, participantId: ObjectId) {
  const torneo = await tournamentRepo.findById(tournamentId);
  // Publicado y no archivado (`BE-26`): la misma regla que el detalle y la ficha.
  if (!torneo || !resultadosVisibles(torneo)) throw notFound();

  const participante = await scoreRepo.findParticipant(participantId);
  if (!participante?.tournamentId.equals(torneo._id) || participante.status !== 'activo') {
    throw notFound();
  }

  // La categoría va en el mismo `Promise.all`: sin otra ida a Mongo en serie (`BE-38`).
  const [puntajes, patrulla, deSuCategoria] = await Promise.all([
    scoreRepo.listScoresOfParticipant(participante._id),
    patrolRepo.findById(participante.patrolId),
    tournamentRepo.listPctsDeCategoria(torneo._id, participante.category),
  ]);
  const tarjeta = armarTarjetaDePuntajes(torneo.targets, puntajes);

  // Lista blanca, campo por campo: el participante tiene la firma, si pagó y el
  // `archerId`, y nada de eso sale por una ruta sin sesión.
  return {
    tournament: {
      id: torneo._id.toHexString(),
      name: torneo.name,
      date: torneo.date,
    },
    archer: {
      firstName: participante.firstName,
      lastName: participante.lastName,
      category: participante.category,
      stake: participante.stake,
    },
    total: tarjeta.total,
    maxTotal: tarjeta.maxTotal,
    normalizedPct: participante.normalizedPct,
    xCount: participante.xCount,
    mCount: participante.mCount,
    firstRingCount: participante.firstRingCount,
    secondRingCount: participante.secondRingCount,
    // Desde dónde arrancó su patrulla: ordena el gráfico como se tiró (decisión 7 de la
    // Fase 11). Ya es público en el detalle del torneo. Sin patrulla, el recorrido en orden.
    startTargetIndex: patrulla?.startTargetIndex ?? 1,
    // Cómo quedó respecto de su categoría (decisión 9 de la Fase 12): sólo el promedio y la
    // diferencia, nunca el % de los demás. Con 0 puntos no se compara (`BE-39`).
    categoria: compararConLaCategoria(participante, deSuCategoria),
    rows: tarjeta.rows,
  };
}
