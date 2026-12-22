/**
 * Lo que todavía le falta a un arquero (`FE-92`): cómo se dice, y el enlace a la explicación. Lo usan
 * la lista, el resultado de la fecha y la ficha.
 */

import { type Modality, SCORING } from '@bal/shared';
import type { LoQueFalta, NivelPorModalidad } from '@bal/shared/handicap';
import { conUnDecimal } from './formato.js';

/** La sección de `ComoSeCalcula` que lo explica en detalle. */
export const ID_DE_QUE_HACE_FALTA = 'que-hace-falta';

export const CLASES_DE_ENLACE =
  'inline-flex min-h-[44px] items-center self-start font-medium text-[var(--nock-text)] underline underline-offset-2';

/** El nombre en medio de una frase: «campo», «aire libre». «3D» y «18 m» quedan igual. */
export const enFrase = (m: Modality): string => {
  const { label } = SCORING[m];
  return label.charAt(0).toLowerCase() + label.slice(1);
};

/** «Todavía no tiró campo», «Todavía no tiró aire libre, campo ni 3D». */
export function noTiro(modalidades: readonly Modality[]): string {
  const nombres = modalidades.map(enFrase);
  const ultimo = nombres.pop();
  const lista = nombres.length > 0 ? `${nombres.join(', ')} ni ${ultimo}` : ultimo;
  return `Todavía no tiró ${lista}`;
}

export const faltanFechas = (n: number): string =>
  n === 1 ? 'Le falta 1 fecha' : `Le faltan ${n} fechas`;

/** Por qué no tiene puesto, en una línea. */
export const porQueNoTienePuesto = ({ fechas, modalidades }: LoQueFalta): string =>
  [fechas > 0 && faltanFechas(fechas), modalidades.length > 0 && noTiro(modalidades)]
    .filter(Boolean)
    .join(' · ');

/** Tiene números propios: tiró esa modalidad al menos una vez. */
export const yaLaTiro = (n: NivelPorModalidad): boolean => n.porcentajes.length > 0;

/**
 * Qué se usa hasta que la tire. Sin `nivel`, tampoco la tiró nadie de su categoría, y el cálculo
 * toma el promedio de las otras.
 */
export const mientrasTanto = (n: NivelPorModalidad | undefined): string =>
  n
    ? `Por ahora usamos la media de su categoría: ${conUnDecimal(n.handicap)}.`
    : 'Por ahora usamos el promedio de las otras modalidades.';
