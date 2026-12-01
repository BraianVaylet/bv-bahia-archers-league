/**
 * Pago de la inscripción.
 *
 * **Un monto único por torneo.** El pago de cada arquero es un booleano y nada
 * más: el monto vive en el torneo y lo lee el servidor de la base. El cliente
 * nunca manda una cifra, ni al marcar un pago ni al pedir la recaudación.
 * Ver `docs/SECURITY.md` §2.
 *
 * La recaudación **se deriva** —pagos × monto— en vez de acumularse. Un total
 * guardado puede quedar desfasado de los pagos que lo componen; uno derivado no.
 */

import type { BowCategory } from '@bal/shared';
import type { ObjectId } from 'mongodb';
import { AppError, notFound } from '../lib/errors.js';
import * as auditRepo from '../repositories/auditRepo.js';
import * as scoreRepo from '../repositories/scoreRepo.js';
import * as tournamentRepo from '../repositories/tournamentRepo.js';

export interface PaymentSummary {
  readonly payment: { required: boolean; amount: number };
  readonly paidCount: number;
  /** Cantidad de pagos × monto del torneo. */
  readonly collected: number;
  readonly participants: readonly {
    id: string;
    firstName: string;
    lastName: string;
    category: BowCategory;
    patrolNumber: number;
    paid: boolean;
  }[];
}

/** Estado de los pagos de un torneo, con la recaudación derivada. */
/**
 * Lo que recaudó un torneo: pagos × monto, **si cobra**. Un torneo que dejó de cobrar recauda cero
 * aunque tenga pagos marcados y el monto guardado (`FE-71`, decisión 8 de la Fase 13): los pagos
 * quedan para cuando se reactive el cobro, pero no son plata que entró.
 */
function recaudado(payment: { required: boolean; amount: number }, pagados: number): number {
  return payment.required ? pagados * payment.amount : 0;
}

export async function summary(tournamentId: ObjectId): Promise<PaymentSummary> {
  const torneo = await tournamentRepo.findById(tournamentId);
  if (!torneo) throw notFound();

  const [miembros, patrullas] = await Promise.all([
    tournamentRepo.listParticipants(tournamentId),
    tournamentRepo.listPatrols(tournamentId),
  ]);

  const numeroDePatrulla = new Map(patrullas.map((p) => [p._id.toHexString(), p.number]));
  const pagados = miembros.filter((m) => m.paid);

  return {
    payment: torneo.payment,
    paidCount: pagados.length,
    collected: recaudado(torneo.payment, pagados.length),
    participants: miembros.map((m) => ({
      id: m._id.toHexString(),
      firstName: m.firstName,
      lastName: m.lastName,
      category: m.category,
      patrolNumber: numeroDePatrulla.get(m.patrolId.toHexString()) ?? 0,
      paid: m.paid,
    })),
  };
}

/**
 * Marca o desmarca el pago de un arquero.
 *
 * Se puede desmarcar: cobrar de más también es un error que hay que poder
 * corregir, y bloquear la vuelta atrás obligaría a tocar la base a mano.
 *
 * @throws {AppError} `NOT_FOUND` si el participante no existe.
 * @throws {AppError} `PAYMENT_NOT_REQUIRED` si su torneo no cobra inscripción (`FE-71`).
 */
export async function setPaid(
  participantId: ObjectId,
  paid: boolean,
  actorId: ObjectId,
  ip: string | null,
): Promise<{ paid: boolean }> {
  // `FE-71`: en un torneo que no cobra no hay pagos que marcar. La pantalla ya no lo ofrece; esto
  // lo cierra también por fuera de ella.
  const participante = await scoreRepo.findParticipant(participantId);
  if (!participante) throw notFound();
  const torneo = await tournamentRepo.findById(participante.tournamentId);
  if (!torneo) throw notFound();
  if (!torneo.payment.required) throw new AppError('PAYMENT_NOT_REQUIRED');

  const doc = await tournamentRepo.setParticipantPaid(participantId, paid);
  if (!doc) throw notFound();

  // Es plata: queda qué se dejó marcado y en qué torneo, para poder reconstruir
  // una recaudación que no cierra.
  await auditRepo.record({
    actorType: 'admin',
    actorId,
    action: 'payment.set',
    entity: 'participant',
    entityId: participantId,
    meta: { paid: doc.paid, tournamentId: doc.tournamentId.toHexString() },
    ip,
  });

  return { paid: doc.paid };
}

export interface SeasonCollection {
  readonly collected: number;
  readonly tournaments: readonly {
    readonly id: string;
    readonly name: string;
    readonly date: Date;
    readonly amount: number;
    readonly paidCount: number;
    readonly participantCount: number;
    readonly collected: number;
  }[];
}

/**
 * Lo recaudado en toda la temporada, torneo por torneo.
 *
 * El total **se deriva de la lista** en vez de contarse aparte: dos números que
 * dicen lo mismo son dos números que pueden discrepar, y el que discrepa es
 * siempre el que se mira.
 *
 * Va bajo `/admin`: cuánto entró es información del club, no del ranking.
 */
export async function seasonCollection(seasonId: ObjectId): Promise<SeasonCollection> {
  const torneos = await tournamentRepo.list({ seasonId });

  const detalle = await Promise.all(
    torneos.map(async (t) => {
      // Por el repositorio, no con una consulta suelta: ninguna query a Mongo
      // vive fuera de `repositories/`. Es la regla 3 de `CLAUDE.md`.
      const miembros = await tournamentRepo.listParticipants(t._id);
      const pagados = miembros.filter((m) => m.paid).length;

      return {
        id: t._id.toHexString(),
        name: t.name,
        date: t.date,
        amount: t.payment.amount,
        paidCount: pagados,
        participantCount: t.participantCount,
        collected: recaudado(t.payment, pagados),
      };
    }),
  );

  return {
    collected: detalle.reduce((n, t) => n + t.collected, 0),
    tournaments: detalle,
  };
}
