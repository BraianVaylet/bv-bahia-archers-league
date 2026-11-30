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
 * rinde de menos, y un ausente no entra.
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
  const activos = new Set(participantes.filter((p) => p.status === 'activo').map((p) => p.id));

  // participante → modalidad → acumulado
  const porArquero = new Map<string, Map<Modality, Acumulado>>();
  // blanco → participante → % de ese blanco
  const porBlancoYArquero = new Map<number, Map<string, number>>();
  for (const s of puntajes) {
    const blanco = blancoPorIndice.get(s.targetIndex);
    if (!blanco || !activos.has(s.participantId)) continue;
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
  readonly status: 'activo' | 'ausente';
}

export interface ComparacionConLaCategoria {
  /** Promedio de los % de la categoría, **incluido el propio arquero** (decisión 9). */
  readonly promedio: number;
  /** Puntos porcentuales sobre (positivo) o bajo (negativo) el promedio. */
  readonly diferencia: number;
  /** `unico` si no hay otro activo en la categoría. `igual` si la diferencia redondeada a entero es 0: es lo que se ve en pantalla. */
  readonly sentido: 'arriba' | 'abajo' | 'igual' | 'unico';
  /** Arqueros activos de la categoría, contando al propio. */
  readonly arqueros: number;
}

/**
 * Cómo quedó un arquero respecto del promedio de su categoría en el torneo.
 *
 * @param pctPropio El `normalizedPct` del arquero.
 * @param categoria Todos los de su categoría en el torneo, **él incluido**.
 */
export function compararConLaCategoria(
  pctPropio: number,
  categoria: readonly CompanieroDeCategoria[],
): ComparacionConLaCategoria {
  const pcts = categoria.filter((c) => c.status === 'activo').map((c) => c.normalizedPct);
  // Sin nadie con quién promediar (no debería pasar: el propio va en la lista), no se inventa un NaN.
  const prom = pcts.length > 0 ? promedio(pcts) : pctPropio;
  const diferencia = redondear(pctPropio - prom);
  // Se redondea el valor absoluto: `Math.round(-0.5)` da `-0` y `Math.round(0.5)` da 1, y
  // medio punto tiene que verse igual de los dos lados.
  const puntos = Math.round(Math.abs(diferencia));
  const sentido =
    pcts.length <= 1 ? 'unico' : puntos === 0 ? 'igual' : diferencia > 0 ? 'arriba' : 'abajo';
  return { promedio: prom, diferencia, sentido, arqueros: pcts.length };
}
