/**
 * La letra de cada arquero de la patrulla y el nombre de cada turno (`SH-23`, Fase 14).
 *
 * La letra es el **lugar** del arquero, no su orden en la lista: `A` y `B` tiran en el primer
 * turno, `C` y `D` en el segundo; `A` y `C` a la izquierda, `B` y `D` a la derecha. Por eso una
 * patrulla de tres puede ser `A`, `C`, `D` (el primer turno es de un solo arquero): el lugar vacío
 * es la `B`.
 *
 * Por dentro la unidad sigue siendo `A`/`B` (`Unit`); en pantalla se llama «turno AB» y
 * «turno CD», para que «el arquero B» nunca conviva con «la unidad A» (decisión 1 de la Fase 14).
 *
 * Ver `docs/DOMAIN_WA.md` §5.
 */

import type { BowCategory, Position, Unit } from './domain.js';

export const LETRAS_DE_PATRULLA = ['A', 'B', 'C', 'D'] as const;

export type LetraDePatrulla = (typeof LETRAS_DE_PATRULLA)[number];

const LETRA: Readonly<Record<Unit, Readonly<Record<Position, LetraDePatrulla>>>> = {
  A: { izquierda: 'A', derecha: 'B' },
  B: { izquierda: 'C', derecha: 'D' },
};

/** El nombre de cada unidad en pantalla: las letras que tiran en ella. */
export const ROTULO_DE_TURNO: Readonly<Record<Unit, string>> = {
  A: 'Turno AB',
  B: 'Turno CD',
};

/** El lugar del arquero en la patrulla, derivado de su unidad y su lado. */
export function letraDelArquero(unit: Unit, position: Position): LetraDePatrulla {
  return LETRA[unit][position];
}

export interface LugarEnLaPatrulla {
  readonly letra: LetraDePatrulla;
  readonly turno: string;
}

/**
 * Letra y turno a partir de lo que viene guardado (IndexedDB, respuestas HTTP), donde unidad y lado
 * llegan como texto. Un valor desconocido da `null`: mejor no mostrar una letra que mostrar una que
 * manda al arquero al lugar equivocado.
 */
export function lugarEnLaPatrulla(unit: string, position: string): LugarEnLaPatrulla | null {
  if (!(unit === 'A' || unit === 'B')) return null;
  if (!(position === 'izquierda' || position === 'derecha')) return null;
  return { letra: letraDelArquero(unit, position), turno: ROTULO_DE_TURNO[unit] };
}

/**
 * Cuántos de la lista, en orden, tiran en el primer turno, cuando una patrulla se arma o se
 * reacomoda a mano (`FE-81`).
 *
 * La misma regla que el armado automático: cada turno es de **una sola categoría** (`H2`). Si los
 * dos primeros comparten categoría tiran juntos; si no, el primero tira solo. Con cuatro van dos
 * siempre, porque el segundo turno no puede llevar tres: si los dos primeros no coinciden, el
 * validador lo marca y el admin reordena.
 */
export function cuantosEnElPrimerTurno(categorias: readonly BowCategory[]): number {
  if (categorias.length <= 1) return categorias.length;
  if (categorias.length >= 4) return 2;
  return categorias[0] === categorias[1] ? 2 : 1;
}
