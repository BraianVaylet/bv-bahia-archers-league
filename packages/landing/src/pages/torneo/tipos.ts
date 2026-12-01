/**
 * Lo que manda `GET /api/public/tournaments/:id`, para la página del torneo y sus pestañas
 * (`FE-57`). Aparte de `Tournaments.tsx` para que el panel de estadísticas, que se carga bajo
 * demanda, no arrastre la página entera a su chunk.
 */

import type { BlancoDescrito, BowCategory, SCORING, TournamentStatus } from '@bal/shared';

/**
 * Un blanco del recorrido, como lo manda el detalle público. Desde `BE-41` puede traer su cara, su
 * distancia o su animal (`BlancoDescrito`); un torneo de antes no los trae.
 */
export interface BlancoDelTorneo extends BlancoDescrito {
  readonly index: number;
  readonly modality: keyof typeof SCORING;
  readonly arrows: number;
  readonly description?: string | null;
}

export interface Resultado {
  /**
   * La participación en este torneo: con esto se abre la tarjeta de puntajes.
   *
   * Opcional: una respuesta vieja en caché no lo trae, y el podio no puede
   * quedar roto por eso. Sin id, el nombre se muestra sin enlace.
   */
  readonly id?: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly total: number;
  readonly normalizedPct: number;
  /** 1er y 2do anillo: desempatan el podio (`SH-14`) y son sus columnas (`FE-50`). */
  readonly firstRingCount: number;
  readonly secondRingCount: number;
  /** Sólo dice algo si el torneo tiene blancos de 18 m o aire libre (decisión 8). */
  readonly xCount: number;
  readonly mCount: number;
}

export interface TorneoDetalle {
  readonly id: string;
  readonly name: string;
  readonly date: string;
  readonly description: string;
  /** Link de pre-inscripción (`BE-27`). Opcional: una respuesta vieja en caché no lo trae. */
  readonly registrationUrl?: string | null;
  readonly status: TournamentStatus;
  readonly payment: { readonly required: boolean; readonly amount: number };
  readonly targets: readonly BlancoDelTorneo[];
  readonly maxPossibleScore: number;
  /**
   * De una próxima fecha (`BE-29`) no vienen ni el estado ni el avance de la patrulla, ni la estaca
   * de cada miembro: la lista blanca es nombre, apellido y categoría.
   */
  readonly patrols: readonly {
    number: number;
    startTargetIndex: number;
    status?: TournamentStatus;
    targetsCompleted?: number;
    members: readonly {
      firstName: string;
      lastName: string;
      category: BowCategory;
      stake?: string;
      /** Unidad y lado: sólo en proceso o publicado. Dan la letra del arquero (`FE-79`). */
      unit?: string;
      position?: string;
    }[];
  }[];
  readonly results?: readonly Resultado[];
}
