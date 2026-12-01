/**
 * Estadísticas de puntaje de un torneo (`SH-17`, Fase 12).
 *
 * Lo que muestra la pestaña «Estadísticas» de la landing: cómo le fue al
 * torneo en cada modalidad, qué categoría rindió mejor en cuál, y qué blancos
 * fueron fáciles y cuáles difíciles.
 *
 * **Cada arquero pesa lo mismo** (decisión 1): primero se saca el % de cada
 * uno —su puntaje sobre el máximo de los blancos **que tiró**, como en
 * `resumenDeTarjeta`— y después se promedian esos %. Un recorrido a medias no
 * rinde de menos, y un ausente no entra. Tampoco un arquero con 0 puntos en el
 * torneo (`SH-19`, `cuentaParaEstadisticas`): se toma como que no participó.
 *
 * Trabaja sobre los `total` de cada puntaje, que ya derivó el servidor desde
 * las flechas (regla 1). El máximo de cada blanco sale de `maxTargetScore`.
 *
 * Ver `docs/DOMAIN_WA.md` §10.
 */

import { BOW_CATEGORIES, type BowCategory, MODALITIES, type Modality } from './domain.js';
import { maxTargetScore } from './scoring.js';

export interface BlancoParaEstadisticas {
  readonly index: number;
  readonly modality: Modality;
  readonly arrows: number;
}

export interface ParticipanteParaEstadisticas {
  readonly id: string;
  readonly category: BowCategory;
  readonly status: 'activo' | 'ausente';
}

export interface PuntajeParaEstadisticas {
  readonly participantId: string;
  readonly targetIndex: number;
  readonly total: number;
}

export interface PctDeModalidad {
  readonly modality: Modality;
  /** Promedio de los % de los arqueros que tiraron al menos un blanco de la modalidad. */
  readonly pct: number;
  readonly arqueros: number;
}

export interface PctDeCategoriaYModalidad extends PctDeModalidad {
  readonly category: BowCategory;
}

export interface PctDeBlanco {
  readonly index: number;
  readonly modality: Modality;
  /** `null` si nadie lo tiró: el blanco queda en su lugar del gráfico, sin barra. */
  readonly pct: number | null;
  readonly tiraron: number;
}

export interface EstadisticasDelTorneo {
  /** En el orden canónico (`MODALITIES`), sólo las modalidades que alguien tiró. */
  readonly porModalidad: readonly PctDeModalidad[];
  /** Por categoría (orden de `BOW_CATEGORIES`) y dentro, por modalidad. Sin combinaciones vacías. */
  readonly porCategoriaYModalidad: readonly PctDeCategoriaYModalidad[];
  /** Un elemento por blanco del recorrido, por número de blanco (decisión 2). */
  readonly porBlanco: readonly PctDeBlanco[];
  /** Lo mismo, por categoría (orden de `BOW_CATEGORIES`). Sólo categorías con alguien que tiró. */
  readonly porCategoriaYBlanco: readonly BlancosDeCategoria[];
}

export interface BlancosDeCategoria {
  readonly category: BowCategory;
  /** Arqueros de la categoría que tiraron al menos un blanco. */
  readonly arqueros: number;
  readonly blancos: readonly PctDeBlanco[];
}

/**
 * Quién entra en las estadísticas (`SH-19`, decisión 2 de la Fase 13): un activo que **sumó
 * puntos**. Con 0 puntos se toma como que no participó —entraba con 0 % y arruinaba el promedio
 * general y el de su categoría—. Sigue en «Puntajes» con su 0, y el podio y la liga no cambian:
 * esto vale sólo para las estadísticas (las del torneo, el promedio de la categoría en la tarjeta
 * y la ficha histórica).
 *
 * Sin `status` es un activo, como en `ranking.ts`. Un 0 en **un blanco** de alguien que sumó en
 * otros es un dato real y cuenta: el predicado mira el total del torneo, no el de cada blanco.
 */
export function cuentaParaEstadisticas(p: {
  readonly status?: 'activo' | 'ausente';
  readonly total: number;
}): boolean {
  return p.status !== 'ausente' && p.total > 0;
}

/** Dos decimales, como `normalizedPct`. */
function redondear(n: number): number {
  return Math.round(n * 100) / 100;
}

function promedio(valores: readonly number[]): number {
  return redondear(valores.reduce((s, v) => s + v, 0) / valores.length);
}

/** Puntos y máximo de un arquero en una modalidad, sobre los blancos que tiró. */
interface Acumulado {
  readonly total: number;
  readonly maximo: number;
}

export function estadisticasDelTorneo(
  blancos: readonly BlancoParaEstadisticas[],
  participantes: readonly ParticipanteParaEstadisticas[],
  puntajes: readonly PuntajeParaEstadisticas[],
): EstadisticasDelTorneo {
  const blancoPorIndice = new Map(blancos.map((b) => [b.index, b]));

  // El total del torneo de cada uno, de los blancos del recorrido: decide si cuenta (`SH-19`).
  const totalDe = new Map<string, number>();
  for (const s of puntajes) {
    if (!blancoPorIndice.has(s.targetIndex)) continue;
    totalDe.set(s.participantId, (totalDe.get(s.participantId) ?? 0) + s.total);
  }
  const cuentan = new Set(
    participantes
      .filter((p) => cuentaParaEstadisticas({ status: p.status, total: totalDe.get(p.id) ?? 0 }))
      .map((p) => p.id),
  );

  // participante → modalidad → acumulado
  const porArquero = new Map<string, Map<Modality, Acumulado>>();
  // blanco → participante → % de ese blanco
  const porBlancoYArquero = new Map<number, Map<string, number>>();
  for (const s of puntajes) {
    const blanco = blancoPorIndice.get(s.targetIndex);
    if (!blanco || !cuentan.has(s.participantId)) continue;
    const maximo = maxTargetScore(blanco.modality, blanco.arrows);
    const delBlanco = porBlancoYArquero.get(blanco.index) ?? new Map<string, number>();
    if (maximo > 0) delBlanco.set(s.participantId, (s.total / maximo) * 100);
    porBlancoYArquero.set(blanco.index, delBlanco);

    const delArquero = porArquero.get(s.participantId) ?? new Map<Modality, Acumulado>();
    const previo = delArquero.get(blanco.modality) ?? { total: 0, maximo: 0 };
    delArquero.set(blanco.modality, {
      total: previo.total + s.total,
      maximo: previo.maximo + maximo,
    });
    porArquero.set(s.participantId, delArquero);
  }

  /** El % promedio de cada modalidad entre los arqueros dados. */
  const pctsPorModalidad = (ids: readonly string[]): PctDeModalidad[] =>
    MODALITIES.flatMap((modality) => {
      const pcts = ids.flatMap((id) => {
        const a = porArquero.get(id)?.get(modality);
        return a && a.maximo > 0 ? [(a.total / a.maximo) * 100] : [];
      });
      return pcts.length > 0 ? [{ modality, pct: promedio(pcts), arqueros: pcts.length }] : [];
    });

  /** El % promedio de cada blanco entre los arqueros dados. */
  const pctsPorBlanco = (ids: readonly string[]): PctDeBlanco[] =>
    [...blancos]
      .sort((a, b) => a.index - b.index)
      .map((b) => {
        const delBlanco = porBlancoYArquero.get(b.index);
        const pcts = ids.flatMap((id) => {
          const pct = delBlanco?.get(id);
          return pct === undefined ? [] : [pct];
        });
        return {
          index: b.index,
          modality: b.modality,
          pct: pcts.length > 0 ? promedio(pcts) : null,
          tiraron: pcts.length,
        };
      });

  // Sólo quien tiró algo: un activo sin puntajes no es un arquero de la estadística.
  const idsDe = (category: BowCategory) =>
    participantes.filter((p) => p.category === category && porArquero.has(p.id)).map((p) => p.id);

  const porModalidad = pctsPorModalidad([...porArquero.keys()]);
  const porCategoriaYModalidad = BOW_CATEGORIES.flatMap((category) =>
    pctsPorModalidad(idsDe(category)).map((m) => ({ category, ...m })),
  );

  const porBlanco = pctsPorBlanco([...porArquero.keys()]);

  const porCategoriaYBlanco = BOW_CATEGORIES.flatMap((category) => {
    const ids = idsDe(category);
    return ids.length > 0 ? [{ category, arqueros: ids.length, blancos: pctsPorBlanco(ids) }] : [];
  });

  return { porModalidad, porCategoriaYModalidad, porBlanco, porCategoriaYBlanco };
}

// ── Comparación con la categoría (`SH-18`) ───────────────────────────────────

export interface CompanieroDeCategoria {
  readonly normalizedPct: number;
  /** El puntaje del torneo: con 0 no cuenta (`SH-19`). */
  readonly total: number;
  readonly status: 'activo' | 'ausente';
}

export interface ComparacionConLaCategoria {
  /** Promedio de los % de la categoría, **incluido el propio arquero** (decisión 9). */
  readonly promedio: number;
  /** Puntos porcentuales sobre (positivo) o bajo (negativo) el promedio. */
  readonly diferencia: number;
  /**
   * `unico` si no hay otro que cuente en la categoría. `igual` si la diferencia redondeada a entero
   * es 0: es lo que se ve en pantalla. `sin-puntaje` si el propio hizo 0 (`SH-19`): no participó,
   * y `promedio` es el de los demás.
   */
  readonly sentido: 'arriba' | 'abajo' | 'igual' | 'unico' | 'sin-puntaje';
  /** Arqueros de la categoría que cuentan (`cuentaParaEstadisticas`), contando al propio. */
  readonly arqueros: number;
}

/**
 * Cómo quedó un arquero respecto del promedio de su categoría en el torneo.
 *
 * @param propio El arquero: su `normalizedPct` y su puntaje del torneo.
 * @param categoria Todos los de su categoría en el torneo, **él incluido**.
 */
export function compararConLaCategoria(
  propio: Pick<CompanieroDeCategoria, 'normalizedPct' | 'total'>,
  categoria: readonly CompanieroDeCategoria[],
): ComparacionConLaCategoria {
  const pctPropio = propio.normalizedPct;
  const pcts = categoria.filter(cuentaParaEstadisticas).map((c) => c.normalizedPct);
  // Sin nadie con quién promediar (no debería pasar: el propio va en la lista), no se inventa un NaN.
  const prom = pcts.length > 0 ? promedio(pcts) : pctPropio;

  // Con 0 puntos no participó (`SH-19`): se informa el promedio de los demás, sin indicador.
  if (!cuentaParaEstadisticas(propio)) {
    return { promedio: prom, diferencia: 0, sentido: 'sin-puntaje', arqueros: pcts.length };
  }

  const diferencia = redondear(pctPropio - prom);
  // Se redondea el valor absoluto: `Math.round(-0.5)` da `-0` y `Math.round(0.5)` da 1, y
  // medio punto tiene que verse igual de los dos lados.
  const puntos = Math.round(Math.abs(diferencia));
  const sentido =
    pcts.length <= 1 ? 'unico' : puntos === 0 ? 'igual' : diferencia > 0 ? 'arriba' : 'abajo';
  return { promedio: prom, diferencia, sentido, arqueros: pcts.length };
}

/** Un blanco que alguien tiró: tiene `%`. */
export type BlancoTirado = PctDeBlanco & { readonly pct: number };

export interface ExtremosDelRecorrido {
  readonly facil: BlancoTirado;
  readonly dificil: BlancoTirado;
}

/**
 * El blanco más fácil (el de `%` promedio más alto) y el más difícil (`SH-21`, decisión 6 de la
 * Fase 14). Sin `%` (nadie lo tiró) no cuenta; con menos de dos tirados, `null`; un empate lo gana el
 * de número más bajo.
 */
export function extremosDelRecorrido(blancos: readonly PctDeBlanco[]): ExtremosDelRecorrido | null {
  // Por número de blanco: así un empate lo gana el más bajo, sea cual sea el orden recibido.
  const tirados = blancos
    .filter((x): x is BlancoTirado => x.pct !== null)
    .sort((x, y) => x.index - y.index);
  // Con uno solo, el más fácil y el más difícil serían el mismo: no compara nada.
  if (tirados.length < 2) return null;
  return {
    facil: tirados.reduce((a, x) => (x.pct > a.pct ? x : a)),
    dificil: tirados.reduce((a, x) => (x.pct < a.pct ? x : a)),
  };
}

// ── El promedio de la categoría blanco a blanco (`SH-22`) ────────────────────

/**
 * El `%` promedio de una categoría en cada blanco, para la línea del gráfico de la tarjeta
 * (`SH-22`, decisión 7 de la Fase 14). Es **la misma cuenta** que «Cada blanco, por categoría»
 * (`porCategoriaYBlanco`): quienes cuentan para estadísticas (`SH-19`), el propio arquero incluido.
 * Una categoría sin nadie que tiró da todos los blancos sin `%`.
 */
export function promedioDeCategoriaPorBlanco(
  blancos: readonly BlancoParaEstadisticas[],
  participantes: readonly ParticipanteParaEstadisticas[],
  puntajes: readonly PuntajeParaEstadisticas[],
  category: BowCategory,
): readonly PctDeBlanco[] {
  const deLaCategoria = participantes.filter((p) => p.category === category);
  const grupo = estadisticasDelTorneo(blancos, deLaCategoria, puntajes).porCategoriaYBlanco.find(
    (g) => g.category === category,
  );
  return (
    grupo?.blancos ??
    [...blancos]
      .sort((a, b) => a.index - b.index)
      .map((b) => ({ index: b.index, modality: b.modality, pct: null, tiraron: 0 }))
  );
}

/**
 * Le pone a cada punto de la evolución el promedio de su categoría **en ese blanco** (`SH-22`).
 * Se empareja por número de blanco: la evolución va en orden de tiro, que en la tarjeta arranca en
 * el blanco de inicio de la patrulla. Un blanco que nadie de la categoría tiró queda en `null`.
 */
export function conPromedioDeCategoria<T extends { readonly index: number }>(
  evolucion: readonly T[],
  porBlanco: readonly { readonly index: number; readonly pct: number | null }[],
): (T & { readonly pctCategoria: number | null })[] {
  const pctDe = new Map(porBlanco.map((b) => [b.index, b.pct]));
  return evolucion.map((p) => ({ ...p, pctCategoria: pctDe.get(p.index) ?? null }));
}
