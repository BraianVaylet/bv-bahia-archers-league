/**
 * Lo común a todos los sistemas de hándicap (`SH-27`, Fase 16).
 *
 * El hándicap es un **módulo removible**: se prende por variable de entorno y se puede borrar sin
 * migrar datos. Pueden convivir varios sistemas; cada uno recibe estas fechas y no lee nada más.
 *
 * Ver `docs/handicap/HANDICAP_V1.md`.
 */

import type { BowCategory, Modality } from '../domain.js';
import { maxTargetScore } from '../scoring.js';

/** Los sistemas que existen. Cuáles se muestran lo decide `HANDICAP_SISTEMAS`. */
export const SISTEMAS_DE_HANDICAP = ['v1'] as const;

export type SistemaDeHandicap = (typeof SISTEMAS_DE_HANDICAP)[number];

export interface ParticipanteDeHandicap {
  readonly participantId: string;
  readonly archerId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly status: 'activo' | 'ausente';
  readonly total: number;
  /** Los puntos en cada modalidad, ya derivados por el servidor. */
  readonly byModality: Readonly<Record<Modality, number>>;
}

/** Un torneo publicado, en lo que necesita cualquier sistema. */
export interface FechaDeHandicap {
  readonly id: string;
  readonly nombre: string;
  /** ISO 8601. */
  readonly fecha: string;
  /** El máximo posible de cada modalidad. Sólo las del recorrido. */
  readonly maximos: Readonly<Partial<Record<Modality, number>>>;
  readonly participantes: readonly ParticipanteDeHandicap[];
}

/** El máximo de cada modalidad de un recorrido. Sólo las que tiene. */
export function maximosPorModalidad(
  blancos: readonly { readonly modality: Modality; readonly arrows: number }[],
): Partial<Record<Modality, number>> {
  const maximos: Partial<Record<Modality, number>> = {};
  for (const { modality, arrows } of blancos) {
    maximos[modality] = (maximos[modality] ?? 0) + maxTargetScore(modality, arrows);
  }
  return maximos;
}
