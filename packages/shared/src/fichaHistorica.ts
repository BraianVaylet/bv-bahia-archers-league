/**
 * Ficha histórica de un arquero (`SH-16`, Fase 11).
 *
 * Toda la carrera, no una temporada: es lo que se ve en `/arqueros/:id`. Sale
 * de lo que dejó cada torneo **publicado y no archivado** donde participó; el
 * backend lee y arma la entrada, esta función hace todas las cuentas.
 *
 * - **Podio** es quedar 1º, 2º o 3º **en su categoría** (decisión 6). Un puesto
 *   compartido cuenta: dos segundos son dos platas.
 * - Un torneo con **0 puntos** cuenta como jugado (y su puesto, como en la
 *   liga) pero no entra en ninguna cuenta: marcas, anillos, modalidades ni
 *   evolución (`SH-19`, `cuentaParaEstadisticas`).
 * - Lo mejor se mide en **porcentaje**: el bruto premiaría al recorrido más
 *   largo (`DOMAIN_WA.md` §9). El mejor bruto se muestra igual, porque es el
 *   número que el arquero recuerda.
 *
 * Ver `docs/DOMAIN_WA.md` §10.
 */

import { SCORING } from './constants.js';
import { type BowCategory, MODALITIES, type Modality } from './domain.js';
import { cuentaParaEstadisticas } from './estadisticasDelTorneo.js';
import { normalizedPct } from './league.js';
import { compareText } from './text.js';

/** Lo que dejó una modalidad en un torneo: sólo las que el arquero tiró. */
export interface ModalidadEnTorneo {
  readonly modality: Modality;
  readonly targets: number;
  readonly total: number;
  readonly maxPossible: number;
  readonly firstRingCount: number;
  readonly secondRingCount: number;
  readonly xCount: number;
  readonly mCount: number;
}

/** Un torneo publicado donde participó. */
export interface ParticipacionHistorica {
  readonly tournamentId: string;
  readonly tournamentName: string;
  /** ISO `YYYY-MM-DD`. Ordena la evolución. */
  readonly date: string;
  readonly seasonId: string;
  readonly category: BowCategory;
  /** Puesto en su categoría, 1-based y compartido ante empate. */
  readonly position: number;
  readonly total: number;
  readonly maxPossibleScore: number;
  readonly firstRingCount: number;
  readonly secondRingCount: number;
  readonly xCount: number;
  readonly mCount: number;
  readonly porModalidad: readonly ModalidadEnTorneo[];
}

export interface Podios {
  readonly oro: number;
  readonly plata: number;
  readonly bronce: number;
}

/** Una marca: en qué torneo, con cuánto y qué porcentaje. */
export interface Marca {
  readonly tournamentId: string;
  readonly tournamentName: string;
  readonly total: number;
  readonly pct: number;
}

export interface Conteos {
  readonly firstRingCount: number;
  readonly secondRingCount: number;
  readonly xCount: number;
  readonly mCount: number;
}

/** Una modalidad en toda la carrera. */
export interface ModalidadHistorica {
  readonly modality: Modality;
  /** Torneos en los que tiró al menos un blanco de esta modalidad. */
  readonly torneos: number;
  readonly targets: number;
  readonly total: number;
  readonly maxPossible: number;
  /** De todos los blancos de la modalidad juntos. */
  readonly pct: number;
  /** El mejor % de la modalidad en un solo torneo, y cuál fue. */
  readonly mejorPct: number;
  readonly mejorTournamentId: string;
  readonly firstRingCount: number;
  readonly secondRingCount: number;
  /** `null` fuera de 18 m y aire libre: la `X` no existe ahí, no es un cero. */
  readonly xCount: number | null;
  readonly mCount: number;
}

/** Un punto de la evolución: el % de un torneo (general o de una modalidad). */
export interface PuntoDeCarrera {
  readonly tournamentId: string;
  readonly tournamentName: string;
  readonly date: string;
  readonly pct: number;
}

export interface FichaHistorica {
  readonly torneos: number;
  readonly temporadas: number;
  readonly podios: Podios;
  /** Lo que ordena: el mejor porcentaje de un torneo. `null` sin torneos. */
  readonly mejorPct: Marca | null;
  /** El puntaje bruto más alto, el que el arquero recuerda. `null` sin torneos. */
  readonly mejorPuntaje: Marca | null;
  readonly totales: Conteos;
  /** En el orden canónico (`MODALITIES`), sólo las que tiró. */
  readonly porModalidad: readonly ModalidadHistorica[];
  /** El % de cada torneo, de la fecha más vieja a la más nueva. */
  readonly evolucion: readonly PuntoDeCarrera[];
  /** El % de cada modalidad en cada torneo donde la tiró. Sin clave si nunca la tiró. */
  readonly evolucionPorModalidad: Partial<Record<Modality, readonly PuntoDeCarrera[]>>;
}

/**
 * De la fecha más vieja a la más nueva; dos torneos el mismo día, por id, para
 * que dos llamadas con los mismos datos den siempre el mismo orden.
 */
export function porFecha<T extends { date: string; tournamentId: string }>(a: T, b: T): number {
  return compareText(a.date, b.date) || compareText(a.tournamentId, b.tournamentId);
}

const marca = (p: ParticipacionHistorica): Marca => ({
  tournamentId: p.tournamentId,
  tournamentName: p.tournamentName,
  total: p.total,
  pct: normalizedPct(p.total, p.maxPossibleScore),
});

/** La mejor según `valor`. A igual valor, la primera vez que lo logró. */
function mejorSegun(ordenadas: readonly Marca[], valor: (m: Marca) => number): Marca | null {
  let mejor: Marca | null = null;
  for (const m of ordenadas) {
    if (mejor === null || valor(m) > valor(mejor)) mejor = m;
  }
  return mejor;
}

function porModalidad(ordenadas: readonly ParticipacionHistorica[]): ModalidadHistorica[] {
  return MODALITIES.flatMap((modality) => {
    const tiradas = ordenadas.flatMap((p) =>
      p.porModalidad.filter((m) => m.modality === modality).map((m) => ({ p, m })),
    );
    if (tiradas.length === 0) return [];

    const sumar = (campo: keyof Omit<ModalidadEnTorneo, 'modality'>) =>
      tiradas.reduce((n, { m }) => n + m[campo], 0);
    let mejor = tiradas[0];
    for (const t of tiradas) {
      if (
        mejor &&
        normalizedPct(t.m.total, t.m.maxPossible) >
          normalizedPct(mejor.m.total, mejor.m.maxPossible)
      ) {
        mejor = t;
      }
    }

    return [
      {
        modality,
        torneos: new Set(tiradas.map(({ p }) => p.tournamentId)).size,
        targets: sumar('targets'),
        total: sumar('total'),
        maxPossible: sumar('maxPossible'),
        pct: normalizedPct(sumar('total'), sumar('maxPossible')),
        mejorPct: mejor ? normalizedPct(mejor.m.total, mejor.m.maxPossible) : 0,
        mejorTournamentId: mejor?.p.tournamentId ?? '',
        firstRingCount: sumar('firstRingCount'),
        secondRingCount: sumar('secondRingCount'),
        xCount: SCORING[modality].hasX ? sumar('xCount') : null,
        mCount: sumar('mCount'),
      },
    ];
  });
}

const punto = (p: ParticipacionHistorica, total: number, maximo: number): PuntoDeCarrera => ({
  tournamentId: p.tournamentId,
  tournamentName: p.tournamentName,
  date: p.date,
  pct: normalizedPct(total, maximo),
});

function evolucionPorModalidad(ordenadas: readonly ParticipacionHistorica[]) {
  const evolucion: Partial<Record<Modality, PuntoDeCarrera[]>> = {};
  for (const p of ordenadas) {
    for (const m of p.porModalidad) {
      const serie = evolucion[m.modality] ?? [];
      serie.push(punto(p, m.total, m.maxPossible));
      evolucion[m.modality] = serie;
    }
  }
  return evolucion;
}

export function fichaHistorica(participaciones: readonly ParticipacionHistorica[]): FichaHistorica {
  // Torneos, temporadas y podios salen de todas: son hechos de «Puntajes» y de la liga. Las cuentas
  // (marcas, anillos, modalidades, evolución), sólo de los torneos donde sumó puntos (`SH-19`).
  const puesto = (p: number) => participaciones.filter((x) => x.position === p).length;
  const conPuntos = participaciones.filter(cuentaParaEstadisticas);
  const ordenadas = [...conPuntos].sort(porFecha);
  const marcas = ordenadas.map(marca);
  const sumar = (campo: keyof Conteos) => conPuntos.reduce((n, p) => n + p[campo], 0);

  return {
    torneos: participaciones.length,
    temporadas: new Set(participaciones.map((p) => p.seasonId)).size,
    podios: { oro: puesto(1), plata: puesto(2), bronce: puesto(3) },
    mejorPct: mejorSegun(marcas, (m) => m.pct),
    mejorPuntaje: mejorSegun(marcas, (m) => m.total),
    totales: {
      firstRingCount: sumar('firstRingCount'),
      secondRingCount: sumar('secondRingCount'),
      xCount: sumar('xCount'),
      mCount: sumar('mCount'),
    },
    porModalidad: porModalidad(ordenadas),
    evolucion: ordenadas.map((p) => punto(p, p.total, p.maxPossibleScore)),
    evolucionPorModalidad: evolucionPorModalidad(ordenadas),
  };
}
