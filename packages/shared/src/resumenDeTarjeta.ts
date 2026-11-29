/**
 * Resumen de la tarjeta de un arquero (`SH-15`, Fase 11).
 *
 * Lo que la landing muestra arriba de «Flechas por blanco»: el recorrido entero
 * y cada modalidad con puntaje, %, 1er anillo, 2do anillo, `X` y `M`, para que
 * el arquero vea cómo le fue en cada una.
 *
 * Trabaja sobre las filas de `armarTarjetaDePuntajes`, que ya derivó el valor
 * de cada flecha en el servidor. Los anillos se cuentan con `validateTargetScore`,
 * la misma cuenta que guarda los rollups (`BE-32`).
 *
 * Ver `docs/DOMAIN_WA.md` §10.
 */

import { SCORING } from './constants.js';
import { MODALITIES, type Modality } from './domain.js';
import { normalizedPct } from './league.js';
import { validateTargetScore } from './scoring.js';
import type { FilaDeTarjeta } from './tarjeta.js';

export interface ResumenDeAnillos {
  /** Blancos tirados. Los que quedaron sin puntaje no cuentan. */
  readonly targets: number;
  readonly total: number;
  /** Máximo de los blancos tirados: un recorrido a medias no rinde de menos. */
  readonly maxPossible: number;
  readonly pct: number;
  readonly firstRingCount: number;
  readonly secondRingCount: number;
  /** `null` si no hubo blancos de 18 m ni aire libre: la `X` sólo existe ahí. */
  readonly xCount: number | null;
  readonly mCount: number;
}

export interface ResumenDeModalidad extends ResumenDeAnillos {
  readonly modality: Modality;
}

/** Un blanco en el gráfico del recorrido (decisión 7 de la Fase 11). */
export interface PuntoDeRecorrido {
  /** Número del blanco: es lo que rotula el eje. */
  readonly index: number;
  readonly modality: Modality;
  /** Puntaje del blanco sobre su máximo. */
  readonly pct: number;
  /** De lo tirado hasta este blanco inclusive. El último coincide con el % general. */
  readonly pctAcumulado: number;
}

export interface ResumenDeTarjeta {
  readonly general: ResumenDeAnillos;
  /** En el orden en que se tiró, desde el blanco de inicio de la patrulla. Sólo blancos tirados. */
  readonly evolucion: readonly PuntoDeRecorrido[];
  /** Una por modalidad tirada, en el orden canónico (`MODALITIES`), no en el del recorrido. */
  readonly porModalidad: readonly ResumenDeModalidad[];
}

const EN_CERO: ResumenDeAnillos = {
  targets: 0,
  total: 0,
  maxPossible: 0,
  pct: 0,
  firstRingCount: 0,
  secondRingCount: 0,
  xCount: null,
  mCount: 0,
};

/** Suma un blanco tirado a un resumen. */
function sumar(r: ResumenDeAnillos, f: FilaDeTarjeta, tokens: readonly string[]): ResumenDeAnillos {
  const c = validateTargetScore(f.modality, tokens.length, tokens);
  // Las filas salen de `armarTarjetaDePuntajes`, que ya validó cada token.
  if (!c.ok) return r;

  const total = r.total + f.total;
  const maxPossible = r.maxPossible + f.maxTotal;
  return {
    targets: r.targets + 1,
    total,
    maxPossible,
    pct: normalizedPct(total, maxPossible),
    firstRingCount: r.firstRingCount + c.value.firstRingCount,
    secondRingCount: r.secondRingCount + c.value.secondRingCount,
    // La `X` existe o no según la modalidad; sumar un 0 de campo la haría aparecer.
    xCount: SCORING[f.modality].hasX ? (r.xCount ?? 0) + c.value.xCount : r.xCount,
    mCount: r.mCount + c.value.mCount,
  };
}

/**
 * Las filas en el orden en que se tiraron: el recorrido rotado para que empiece
 * en el blanco de inicio. Si ese blanco no está (un dato viejo), arranca por el primero.
 */
function enOrdenDeTiro(filas: readonly FilaDeTarjeta[], blancoDeInicio: number) {
  const desde = Math.max(
    filas.findIndex((f) => f.index === blancoDeInicio),
    0,
  );
  return [...filas.slice(desde), ...filas.slice(0, desde)];
}

function evolucionDe(filas: readonly FilaDeTarjeta[], blancoDeInicio: number): PuntoDeRecorrido[] {
  let total = 0;
  let maximo = 0;
  return enOrdenDeTiro(filas, blancoDeInicio).flatMap((f) => {
    if (f.arrows === null) return [];
    total += f.total;
    maximo += f.maxTotal;
    return [
      {
        index: f.index,
        modality: f.modality,
        pct: normalizedPct(f.total, f.maxTotal),
        pctAcumulado: normalizedPct(total, maximo),
      },
    ];
  });
}

/**
 * @param filas Las de `armarTarjetaDePuntajes`, en el orden del recorrido.
 * @param blancoDeInicio Número del blanco donde arrancó la patrulla (1-based).
 */
export function resumenDeTarjeta(
  filas: readonly FilaDeTarjeta[],
  blancoDeInicio: number,
): ResumenDeTarjeta {
  let general = EN_CERO;
  const porModalidad = new Map<Modality, ResumenDeAnillos>();

  for (const f of filas) {
    if (f.arrows === null) continue;
    const tokens = f.arrows.map((a) => a.token);
    general = sumar(general, f, tokens);
    porModalidad.set(f.modality, sumar(porModalidad.get(f.modality) ?? EN_CERO, f, tokens));
  }

  return {
    general,
    evolucion: evolucionDe(filas, blancoDeInicio),
    porModalidad: MODALITIES.flatMap((modality) => {
      const r = porModalidad.get(modality);
      return r ? [{ modality, ...r }] : [];
    }),
  };
}
