/**
 * Arena (`SH-25`, Fase 15): el torneo de dos arqueros, cara a cara.
 *
 * Lo que la landing muestra en dos columnas: cada dato de la tarjeta de los dos
 * y, en cada fila, quién quedó arriba. Trabaja sobre lo que ya derivó el
 * servidor (regla 1): ningún valor de flecha se calcula acá.
 *
 * Ver `docs/DOMAIN_WA.md` §10 y la Fase 15 de `docs/ACTION_PLAN.md`.
 */

import { SCORING } from './constants.js';
import { type BowCategory, MODALITIES, type Modality } from './domain.js';
import {
  type ComparacionConLaCategoria,
  type ExtremosDelRecorrido,
  extremosDelRecorrido,
  type PctDeBlanco,
} from './estadisticasDelTorneo.js';
import { normalizedPct } from './league.js';
import { resumenDeTarjeta } from './resumenDeTarjeta.js';
import type { FilaDeTarjeta } from './tarjeta.js';

/**
 * De qué lado de la pantalla está cada arquero. **No** es la letra de la patrulla
 * (`letraDelArquero`): A siempre a la izquierda, B a la derecha (decisión 8).
 */
export type LadoDeArena = 'a' | 'b';

export type RechazoDeArena = 'MISMO_ARQUERO' | 'CATEGORIAS_DISTINTAS';

/** Dos distintos de la misma categoría: tiran desde la misma estaca (decisión 1). */
export function puedenEnfrentarse(
  a: { readonly id: string; readonly category: BowCategory },
  b: { readonly id: string; readonly category: BowCategory },
): { readonly ok: true } | { readonly ok: false; readonly code: RechazoDeArena } {
  if (a.id === b.id) return { ok: false, code: 'MISMO_ARQUERO' };
  if (a.category !== b.category) return { ok: false, code: 'CATEGORIAS_DISTINTAS' };
  return { ok: true };
}

// ── La comparación ───────────────────────────────────────────────────────────

/** Un arquero tal como lo arma la landing desde su tarjeta pública (`tarjetaService`). */
export interface ArqueroEnArena {
  readonly id: string;
  readonly category: BowCategory;
  readonly total: number;
  readonly normalizedPct: number;
  readonly firstRingCount: number;
  readonly secondRingCount: number;
  readonly xCount: number;
  readonly mCount: number;
  /** Cómo quedó respecto del promedio de su categoría. `null` si la tarjeta no lo trae. */
  readonly categoria: ComparacionConLaCategoria | null;
  /** Donde arrancó su patrulla: ordena «La carrera» como se tiró (`FE-86`). */
  readonly blancoDeInicio: number;
  /** Las de `armarTarjetaDePuntajes`, en el orden del recorrido. */
  readonly rows: readonly FilaDeTarjeta[];
}

/** Quién quedó arriba en una fila. `null`: a alguno le falta el dato y la fila no cuenta. */
export type MejorEnArena = LadoDeArena | 'empate' | null;

export type ClaveDeFila =
  | 'puntaje'
  | 'porcentaje'
  | 'maximo'
  | 'segundo'
  | 'x'
  | 'm'
  | 'categoria'
  | 'facil'
  | 'dificil'
  | 'modalidad';

export interface FilaDeArena {
  readonly clave: ClaveDeFila;
  readonly a: number | null;
  readonly b: number | null;
  readonly mejor: MejorEnArena;
  /** En «por modalidad»: de cuál es la fila. */
  readonly modality?: Modality;
  /** En el más fácil y el más difícil: el número del blanco de cada uno. */
  readonly blancos?: { readonly a: number | null; readonly b: number | null };
}

export type ClaveDeSeccion = 'resumen' | 'categoria' | 'extremos' | 'modalidad';

export interface SeccionDeArena {
  readonly clave: ClaveDeSeccion;
  readonly filas: readonly FilaDeArena[];
}

/** Cuántas filas quedó arriba cada uno (decisión 4): un marcador, no un ganador. */
export interface MarcadorDeArena {
  readonly a: number;
  readonly b: number;
  readonly empates: number;
}

export interface ComparacionEnArena {
  readonly secciones: readonly SeccionDeArena[];
  readonly marcador: MarcadorDeArena;
}

/**
 * Para qué lado es mejor cada dato (decisión 6). Una tabla cerrada: sumar una fila sin decidir su
 * dirección no compila.
 */
const MAS_ES_MEJOR: Record<ClaveDeFila, boolean> = {
  puntaje: true,
  porcentaje: true,
  maximo: true,
  segundo: true,
  x: true,
  m: false,
  categoria: true,
  // Se compara el `%` del blanco: en el más difícil, más alto es «al que menos se le complicó».
  facil: true,
  dificil: true,
  modalidad: true,
};

function quienQuedoArriba(clave: ClaveDeFila, a: number | null, b: number | null): MejorEnArena {
  if (a === null || b === null) return null;
  if (a === b) return 'empate';
  return a > b === MAS_ES_MEJOR[clave] ? 'a' : 'b';
}

function filaDeArena(clave: ClaveDeFila, a: number | null, b: number | null): FilaDeArena {
  return { clave, a, b, mejor: quienQuedoArriba(clave, a, b) };
}

/**
 * Puntos de `%` sobre (o bajo) el promedio de su categoría. Con 0 puntos no participó (`SH-19`):
 * no hay diferencia que comparar.
 */
function frenteASuCategoria(arquero: ArqueroEnArena): number | null {
  const c = arquero.categoria;
  return c && c.sentido !== 'sin-puntaje' ? c.diferencia : null;
}

/** Los blancos de un arquero con su `%`: los sin tirar quedan sin `%`. */
function pctPorBlanco(arquero: ArqueroEnArena): PctDeBlanco[] {
  return arquero.rows.map((f) => ({
    index: f.index,
    modality: f.modality,
    pct: f.arrows === null ? null : normalizedPct(f.total, f.maxTotal),
    tiraron: f.arrows === null ? 0 : 1,
  }));
}

/** La misma cuenta que «Estadísticas» (`SH-21`), sobre los blancos de un solo arquero. */
function extremosDelArquero(arquero: ArqueroEnArena): ExtremosDelRecorrido | null {
  return extremosDelRecorrido(pctPorBlanco(arquero));
}

/** El `%` de cada modalidad que tiró, con la cuenta de la tarjeta (`resumenDeTarjeta`). */
function pctPorModalidad(arquero: ArqueroEnArena): Map<Modality, number> {
  // El blanco de inicio sólo ordena la evolución: acá no importa.
  return new Map(resumenDeTarjeta(arquero.rows, 1).porModalidad.map((m) => [m.modality, m.pct]));
}

function conX(arquero: ArqueroEnArena): boolean {
  return arquero.rows.some((f) => SCORING[f.modality].hasX);
}

function seccionResumen(a: ArqueroEnArena, b: ArqueroEnArena): SeccionDeArena {
  return {
    clave: 'resumen',
    filas: [
      filaDeArena('puntaje', a.total, b.total),
      filaDeArena('porcentaje', a.normalizedPct, b.normalizedPct),
      filaDeArena('maximo', a.firstRingCount, b.firstRingCount),
      filaDeArena('segundo', a.secondRingCount, b.secondRingCount),
      // La `X` sólo existe en 18 m y aire libre: sin esos blancos, la fila no aplica (decisión 6).
      ...(conX(a) || conX(b) ? [filaDeArena('x', a.xCount, b.xCount)] : []),
      filaDeArena('m', a.mCount, b.mCount),
    ],
  };
}

function seccionCategoria(a: ArqueroEnArena, b: ArqueroEnArena): SeccionDeArena | null {
  if (!a.categoria && !b.categoria) return null;
  return {
    clave: 'categoria',
    filas: [filaDeArena('categoria', frenteASuCategoria(a), frenteASuCategoria(b))],
  };
}

function seccionExtremos(a: ArqueroEnArena, b: ArqueroEnArena): SeccionDeArena | null {
  const ea = extremosDelArquero(a);
  const eb = extremosDelArquero(b);
  if (!ea && !eb) return null;
  return {
    clave: 'extremos',
    filas: (['facil', 'dificil'] as const).map((clave) => ({
      ...filaDeArena(clave, ea?.[clave].pct ?? null, eb?.[clave].pct ?? null),
      blancos: { a: ea?.[clave].index ?? null, b: eb?.[clave].index ?? null },
    })),
  };
}

/** Sólo las modalidades que tiraron los dos; con una sola, la fila repetiría el `%` general. */
function seccionModalidad(a: ArqueroEnArena, b: ArqueroEnArena): SeccionDeArena | null {
  const pa = pctPorModalidad(a);
  const pb = pctPorModalidad(b);
  const enComun = MODALITIES.filter((m) => pa.has(m) && pb.has(m));
  if (enComun.length < 2) return null;
  return {
    clave: 'modalidad',
    filas: enComun.map((modality) => ({
      modality,
      ...filaDeArena('modalidad', pa.get(modality) ?? null, pb.get(modality) ?? null),
    })),
  };
}

/**
 * El torneo de dos arqueros fila por fila, en el orden de la pantalla: resumen, frente a su
 * categoría, el más fácil y el más difícil, y por modalidad. Una sección que no aplica no viene.
 * No verifica `puedenEnfrentarse`: eso lo decide quien elige a los dos.
 */
export function compararEnArena(a: ArqueroEnArena, b: ArqueroEnArena): ComparacionEnArena {
  const secciones = [
    seccionResumen(a, b),
    seccionCategoria(a, b),
    seccionExtremos(a, b),
    seccionModalidad(a, b),
  ].filter((s): s is SeccionDeArena => s !== null);
  return { secciones, marcador: marcadorDe(secciones) };
}

/** Lo que no tiene ganador (a alguno le falta el dato) no cuenta para nadie. */
function contar(mejores: readonly MejorEnArena[]): MarcadorDeArena {
  const cuantas = (mejor: MejorEnArena) => mejores.filter((m) => m === mejor).length;
  return { a: cuantas('a'), b: cuantas('b'), empates: cuantas('empate') };
}

function marcadorDe(secciones: readonly SeccionDeArena[]): MarcadorDeArena {
  return contar(secciones.flatMap((s) => s.filas.map((f) => f.mejor)));
}

// ── Blanco a blanco (`SH-26`) ────────────────────────────────────────────────

export interface BlancoEnArena {
  readonly index: number;
  readonly modality: Modality;
  /** `null` si ese arquero no lo tiró. */
  readonly pctA: number | null;
  readonly pctB: number | null;
  /** Puntos de `%` de A sobre B (negativo: B le sacó). `null` si alguno no lo tiró. */
  readonly diferencia: number | null;
  readonly mejor: MejorEnArena;
}

export interface BlancoABlanco {
  /** Uno por blanco del recorrido, por número. */
  readonly blancos: readonly BlancoEnArena[];
  /** Blancos que ganó cada uno. Sólo entre los que tiraron los dos. */
  readonly ganados: MarcadorDeArena;
}

/**
 * Los dos recorridos blanco por blanco (decisión 9). Se empareja **por número de blanco**: dos
 * compañeros de categoría pueden haber arrancado en blancos distintos.
 */
export function blancoABlanco(a: ArqueroEnArena, b: ArqueroEnArena): BlancoABlanco {
  const deB = new Map(pctPorBlanco(b).map((x) => [x.index, x.pct]));
  const blancos = [...pctPorBlanco(a)]
    .sort((x, y) => x.index - y.index)
    .map((x): BlancoEnArena => {
      const pctB = deB.get(x.index) ?? null;
      return {
        index: x.index,
        modality: x.modality,
        pctA: x.pct,
        pctB,
        diferencia: x.pct === null || pctB === null ? null : redondear(x.pct - pctB),
        mejor: quienQuedoArriba('porcentaje', x.pct, pctB),
      };
    });
  return { blancos, ganados: contar(blancos.map((x) => x.mejor)) };
}

/** Dos decimales, como `normalizedPct`. */
function redondear(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── La carrera (`FE-86`) ─────────────────────────────────────────────────────

export interface PuntoDeLaCarrera {
  /** Cuántos blancos llevaba tirados: 1.º, 2.º, … */
  readonly paso: number;
  /** El `%` acumulado de cada uno a esa altura de su recorrido. `null` si ya no le quedaban blancos. */
  readonly pctA: number | null;
  readonly pctB: number | null;
  /** Quién iba adelante a esa altura. `null` si a alguno ya no le quedaban blancos. */
  readonly adelante: MejorEnArena;
}

export interface LaCarrera {
  readonly puntos: readonly PuntoDeLaCarrera[];
  /** En cuántos pasos iba adelante cada uno. */
  readonly adelante: MarcadorDeArena;
}

/**
 * Cómo iba cada uno **a la misma altura de su recorrido**: el `%` acumulado después de su 1.º, 2.º,
 * … blanco tirado, cada uno en su orden de tiro (`evolucion` de `resumenDeTarjeta`). No se empareja
 * por número de blanco: dos compañeros de categoría pueden haber arrancado en blancos distintos.
 */
export function laCarrera(a: ArqueroEnArena, b: ArqueroEnArena): LaCarrera {
  const ea = resumenDeTarjeta(a.rows, a.blancoDeInicio).evolucion;
  const eb = resumenDeTarjeta(b.rows, b.blancoDeInicio).evolucion;
  const puntos = Array.from({ length: Math.max(ea.length, eb.length) }, (_, i) => {
    const pctA = ea[i]?.pctAcumulado ?? null;
    const pctB = eb[i]?.pctAcumulado ?? null;
    return { paso: i + 1, pctA, pctB, adelante: quienQuedoArriba('porcentaje', pctA, pctB) };
  });
  return { puntos, adelante: contar(puntos.map((p) => p.adelante)) };
}
