/**
 * Hándicap v1: el promedio de las últimas fechas (`SH-27`, Fase 16).
 *
 * Recorre los torneos en orden y lleva, por arquero y categoría, sus porcentajes ajustados. Cada
 * torneo usa **sólo los anteriores**: agregar uno no mueve las tablas viejas, y por eso no hace
 * falta guardar nada.
 *
 * Las reglas, en palabras, están en `docs/handicap/HANDICAP_V1.md`.
 */

import { CATEGORY_INFO } from '../../constants.js';
import { type BowCategory, MODALITIES, type Modality } from '../../domain.js';
import { cuentaParaEstadisticas } from '../../estadisticasDelTorneo.js';
import { asignarPosiciones } from '../../ranking.js';
import { comparePersonName, compareText } from '../../text.js';
import type { FechaDeHandicap, ParticipanteDeHandicap } from '../contrato.js';
import { PARAMETROS_V1, type ParametrosV1 } from './parametros.js';

/** Escuela e Iniciación compiten aparte: mejoran más rápido de lo que el hándicap las sigue. */
export type TablaDeHandicap = 'general' | 'formativas';

export interface NivelPorModalidad {
  readonly modality: Modality;
  readonly mediaDeCategoria: number;
  /** Los que entran en el nivel, ya ajustados, del más viejo al más nuevo. */
  readonly porcentajes: readonly number[];
  readonly nivel: number;
  /** `100 − nivel`. */
  readonly handicap: number;
  /** El nivel hubiera bajado más, pero lo frenó el tope. */
  readonly conTope: boolean;
}

export interface HandicapDeArquero {
  readonly archerId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly tabla: TablaDeHandicap;
  /** Cuántas fechas disputó en esta categoría. */
  readonly fechas: number;
  readonly provisorio: boolean;
  /** Ponderado por el recorrido de la última fecha, con un decimal. */
  readonly handicap: number;
  readonly modalidades: readonly NivelPorModalidad[];
}

/** Lo que le falta a un arquero para tener puesto en una fecha (`SH-28`). */
export interface LoQueFalta {
  /** Cuántas fechas más tiene que disputar. 0 si ya llegó. */
  readonly fechas: number;
  /** Las del recorrido que nunca tiró. Vacía si ya tiró las que dan la mitad de los puntos. */
  readonly modalidades: readonly Modality[];
}

export interface FilaDeHandicap {
  readonly participantId: string;
  readonly archerId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly tabla: TablaDeHandicap;
  readonly hizo: number;
  /** `null` si ni él ni su categoría tenían historia. */
  readonly esperado: number | null;
  readonly diferencia: number | null;
  readonly ayuda: number | null;
  readonly total: number | null;
  readonly provisorio: boolean;
  /** `null` si cumple las condiciones para tener puesto. */
  readonly falta: LoQueFalta | null;
  /** `null` mientras es provisorio. */
  readonly puesto: number | null;
  readonly empate: boolean;
}

export interface TorneoConHandicap {
  readonly id: string;
  readonly nombre: string;
  readonly fecha: string;
  readonly maximo: number;
  /** Puntos de porcentaje que se le restaron a cada modalidad. Negativo: fecha difícil. */
  readonly ajustes: Readonly<Partial<Record<Modality, number>>>;
  readonly filas: readonly FilaDeHandicap[];
}

export interface HandicapV1 {
  /** Del hándicap más bajo al más alto. */
  readonly arqueros: readonly HandicapDeArquero[];
  /** El más nuevo primero. */
  readonly torneos: readonly TorneoConHandicap[];
}

/** Lo que responde `GET /api/public/handicap/v1`. */
export interface RespuestaDeHandicapV1 {
  readonly parametros: ParametrosV1;
  readonly arqueros: readonly HandicapDeArquero[];
  readonly torneos: readonly Pick<TorneoConHandicap, 'id' | 'nombre' | 'fecha'>[];
  /** El pedido, o el último. `null` si no hay ninguno publicado. */
  readonly torneo: TorneoConHandicap | null;
}

/** Lo que responde `GET /api/public/handicap/v1/arqueros/:id`: lo que muestra la ficha. */
export interface FichaDeHandicapV1 {
  readonly parametros: ParametrosV1;
  /** Uno por categoría en la que compitió. Vacía si no tiene torneos que cuenten. */
  readonly handicaps: readonly HandicapDeArquero[];
}

type Niveles = Readonly<Partial<Record<Modality, NivelPorModalidad>>>;

/** La historia de un arquero en una categoría. Si cambia de categoría, es otra historia. */
interface Historia {
  readonly archerId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly fechas: number;
  readonly porcentajes: Readonly<Partial<Record<Modality, readonly number[]>>>;
  readonly niveles: Niveles;
}

type Historias = ReadonlyMap<string, Historia>;
type Medias = ReadonlyMap<string, number>;

const claveDe = (a: { readonly archerId: string; readonly category: BowCategory }) =>
  `${a.archerId}|${a.category}`;

const claveDeMedia = (category: BowCategory, modality: Modality) => `${category}|${modality}`;

const sumar = (xs: readonly number[]) => xs.reduce((n, x) => n + x, 0);
const promedio = (xs: readonly number[]) => sumar(xs) / xs.length;

const tablaDe = (category: BowCategory): TablaDeHandicap =>
  CATEGORY_INFO[category].senior ? 'general' : 'formativas';

/** El porcentaje de una modalidad en una fecha: los puntos sobre el máximo. */
const porcentajeEn = (p: ParticipanteDeHandicap, m: Modality, maximo: number) =>
  (100 * p.byModality[m]) / maximo;

/**
 * Los puntos de ayuda: una parte de lo que falta para el máximo, sin decimales.
 *
 * `esperado` es el redondeado, el mismo que se muestra: así la cuenta se puede rehacer a mano.
 */
export function puntosDeAyuda(
  maximo: number,
  esperado: number,
  p: ParametrosV1 = PARAMETROS_V1,
): number {
  return Math.floor((p.porcentajeDeAyuda * (maximo - esperado)) / 100);
}

/** La media de cada categoría en cada modalidad: el promedio de los promedios de sus arqueros. */
function mediasDeCategoria(historias: Historias, p: ParametrosV1): Medias {
  const promedios = new Map<string, number[]>();
  for (const h of historias.values()) {
    for (const m of MODALITIES) {
      const propios = h.porcentajes[m];
      if (!propios) continue;
      const clave = claveDeMedia(h.category, m);
      const grupo = promedios.get(clave) ?? [];
      promedios.set(clave, [...grupo, promedio(propios.slice(-p.ventana))]);
    }
  }
  return new Map([...promedios].map(([clave, xs]) => [clave, promedio(xs)]));
}

/** El nivel en cada modalidad que tiró él o alguien de su categoría. */
function nivelesDe(
  category: BowCategory,
  porcentajes: Historia['porcentajes'],
  medias: Medias,
  p: ParametrosV1,
  /** Los niveles de la fecha anterior, sólo si ya rige el tope. */
  anteriores: Niveles = {},
): Niveles {
  const niveles: Partial<Record<Modality, NivelPorModalidad>> = {};
  for (const modality of MODALITIES) {
    const mediaDeCategoria = medias.get(claveDeMedia(category, modality));
    if (mediaDeCategoria === undefined) continue;

    const propios = (porcentajes[modality] ?? []).slice(-p.ventana);
    const calculado = (mediaDeCategoria + sumar(propios)) / (1 + propios.length);
    const anterior = anteriores[modality];
    const piso = anterior ? anterior.nivel - p.topeDeSuba : Number.NEGATIVE_INFINITY;
    const nivel = Math.max(calculado, piso);

    niveles[modality] = {
      modality,
      mediaDeCategoria,
      porcentajes: propios,
      nivel,
      handicap: 100 - nivel,
      conTope: nivel > calculado,
    };
  }
  return niveles;
}

/** El nivel en una modalidad; si nadie de su categoría la tiró, el promedio de las otras. */
function nivelEn(niveles: Niveles, modality: Modality): number | null {
  const propio = niveles[modality];
  if (propio) return propio.nivel;
  const otros = Object.values(niveles).map((n) => n.nivel);
  return otros.length > 0 ? promedio(otros) : null;
}

/** Los puntos que se esperan en un recorrido, sin redondear. */
function esperadoEn(niveles: Niveles, maximos: FechaDeHandicap['maximos']): number | null {
  let puntos = 0;
  for (const m of MODALITIES) {
    const maximo = maximos[m];
    if (!maximo) continue;
    const nivel = nivelEn(niveles, m);
    if (nivel === null) return null;
    puntos += (nivel * maximo) / 100;
  }
  return puntos;
}

/**
 * Al entero, con el medio punto hacia arriba. El margen es por la coma flotante: un 80,5 calculado
 * como 80,49999999999999 daría 80, y a quien rehace la cuenta a mano le da 81.
 */
const redondear = (n: number) => Math.round(n + 1e-9);

const maximoDe = (maximos: FechaDeHandicap['maximos']) => sumar(Object.values(maximos));

/**
 * Cuánto más fácil o difícil estuvo la fecha en cada modalidad, igual para todos.
 *
 * Sólo miran los que ya la habían tirado: los demás no tienen con qué compararse.
 */
function ajustesDelDia(
  fecha: FechaDeHandicap,
  participantes: readonly ParticipanteDeHandicap[],
  historias: Historias,
  p: ParametrosV1,
): Partial<Record<Modality, number>> {
  const ajustes: Partial<Record<Modality, number>> = {};
  for (const m of MODALITIES) {
    const maximo = fecha.maximos[m];
    if (!maximo) continue;

    const diferencias = participantes.flatMap((x) => {
      const h = historias.get(claveDe(x));
      const nivel = h?.niveles[m]?.nivel;
      return h?.porcentajes[m] && nivel !== undefined ? [porcentajeEn(x, m, maximo) - nivel] : [];
    });
    ajustes[m] =
      diferencias.length >= p.minimoParaAjuste
        ? sumar(diferencias) / (diferencias.length + p.contraccionDelAjuste)
        : 0;
  }
  return ajustes;
}

/** Suma la fecha a las historias y recalcula el nivel de todos: la media de cada categoría cambió. */
function sumarFecha(
  historias: Historias,
  fecha: FechaDeHandicap,
  participantes: readonly ParticipanteDeHandicap[],
  ajustes: Readonly<Partial<Record<Modality, number>>>,
  p: ParametrosV1,
): Historias {
  const sumadas = new Map(historias);
  for (const x of participantes) {
    const previa = historias.get(claveDe(x));
    const porcentajes: Partial<Record<Modality, readonly number[]>> = { ...previa?.porcentajes };
    for (const m of MODALITIES) {
      const maximo = fecha.maximos[m];
      if (!maximo) continue;
      const ajustado = porcentajeEn(x, m, maximo) - (ajustes[m] ?? 0);
      porcentajes[m] = [...(porcentajes[m] ?? []), Math.min(100, Math.max(0, ajustado))];
    }
    sumadas.set(claveDe(x), {
      archerId: x.archerId,
      firstName: x.firstName,
      lastName: x.lastName,
      category: x.category,
      fechas: (previa?.fechas ?? 0) + 1,
      porcentajes,
      niveles: previa?.niveles ?? {},
    });
  }

  const medias = mediasDeCategoria(sumadas, p);
  return new Map(
    [...sumadas].map(([clave, h]) => {
      const anteriores = h.fechas >= p.minimoDeFechas ? h.niveles : {};
      return [
        clave,
        { ...h, niveles: nivelesDe(h.category, h.porcentajes, medias, p, anteriores) },
      ];
    }),
  );
}

type ConNombre = Pick<HandicapDeArquero, 'lastName' | 'firstName' | 'archerId' | 'category'>;

/** Por apellido, nombre y, al final, algo único: el orden no depende de cómo vino la entrada. */
const porNombre = (a: ConNombre, b: ConNombre) =>
  comparePersonName(a, b) || compareText(claveDe(a), claveDe(b));

/** De mayor a menor total; los que no tienen, al final, por lo que hicieron. */
const porTotal = (a: FilaDeHandicap, b: FilaDeHandicap) =>
  (b.total ?? -1) - (a.total ?? -1) || b.hizo - a.hizo || porNombre(a, b);

/** Da los puestos de cada tabla y deja a los provisorios al final. */
function conPuestos(filas: readonly FilaDeHandicap[]): FilaDeHandicap[] {
  const compiten = (['general', 'formativas'] as const).flatMap((tabla) =>
    asignarPosiciones(
      filas.filter((f) => f.tabla === tabla && !f.provisorio).sort(porTotal),
      (a, b) => (a.total ?? 0) - (b.total ?? 0),
    ).map(({ entry, position, tied }) => ({ ...entry, puesto: position, empate: tied })),
  );
  return [...compiten, ...filas.filter((f) => f.provisorio).sort(porTotal)];
}

/**
 * Las dos condiciones para tener puesto: las fechas, y haber tirado antes las modalidades que dan
 * la mitad de los puntos de hoy. Sin la segunda, quien sólo tiró sala competiría en campo con la
 * media de su categoría y nada suyo. Es la mitad y no todas para que un blanco suelto de una
 * modalidad rara no deje a nadie afuera.
 */
function loQueFalta(
  h: Historia | undefined,
  maximos: FechaDeHandicap['maximos'],
  p: ParametrosV1,
): LoQueFalta | null {
  const delRecorrido = MODALITIES.filter((m) => maximos[m]);
  const sinTirar = delRecorrido.filter((m) => !h?.porcentajes[m]);
  const tirados = maximoDe(maximos) - sumar(sinTirar.map((m) => maximos[m] ?? 0));
  const leAlcanza = 100 * tirados >= p.minimoDelRecorrido * maximoDe(maximos);

  const fechas = Math.max(0, p.minimoDeFechas - (h?.fechas ?? 0));
  const modalidades = leAlcanza ? [] : sinTirar;
  return fechas > 0 || modalidades.length > 0 ? { fechas, modalidades } : null;
}

function filasDe(
  fecha: FechaDeHandicap,
  participantes: readonly ParticipanteDeHandicap[],
  historias: Historias,
  p: ParametrosV1,
): FilaDeHandicap[] {
  const maximo = maximoDe(fecha.maximos);
  const medias = mediasDeCategoria(historias, p);

  return conPuestos(
    participantes.map((x) => {
      const h = historias.get(claveDe(x));
      const crudo = esperadoEn(h?.niveles ?? nivelesDe(x.category, {}, medias, p), fecha.maximos);
      const esperado = crudo === null ? null : redondear(crudo);
      const ayuda = esperado === null ? null : puntosDeAyuda(maximo, esperado, p);
      const falta = loQueFalta(h, fecha.maximos, p);
      return {
        participantId: x.participantId,
        archerId: x.archerId,
        firstName: x.firstName,
        lastName: x.lastName,
        category: x.category,
        tabla: tablaDe(x.category),
        hizo: x.total,
        esperado,
        diferencia: esperado === null ? null : x.total - esperado,
        ayuda,
        total: ayuda === null ? null : x.total + ayuda,
        provisorio: falta !== null,
        falta,
        puesto: null,
        empate: false,
      };
    }),
  );
}

function arqueroDe(
  h: Historia,
  maximos: FechaDeHandicap['maximos'],
  p: ParametrosV1,
): HandicapDeArquero {
  // Toda historia tiene al menos una fecha, así que siempre hay niveles.
  const nivelGeneral = (100 * (esperadoEn(h.niveles, maximos) ?? 0)) / maximoDe(maximos);
  return {
    archerId: h.archerId,
    firstName: h.firstName,
    lastName: h.lastName,
    category: h.category,
    tabla: tablaDe(h.category),
    fechas: h.fechas,
    provisorio: h.fechas < p.minimoDeFechas,
    handicap: Math.round((100 - nivelGeneral) * 10) / 10,
    modalidades: MODALITIES.flatMap((m) => h.niveles[m] ?? []),
  };
}

/** Calcula el hándicap vigente de cada arquero y la tabla de cada fecha. */
export function calcularHandicapV1(
  fechas: readonly FechaDeHandicap[],
  p: ParametrosV1 = PARAMETROS_V1,
): HandicapV1 {
  const enOrden = [...fechas].sort(
    (a, b) => compareText(a.fecha, b.fecha) || compareText(a.id, b.id),
  );

  let historias: Historias = new Map();
  const torneos: TorneoConHandicap[] = [];
  for (const fecha of enOrden) {
    const participantes = fecha.participantes.filter(cuentaParaEstadisticas);
    const ajustes = ajustesDelDia(fecha, participantes, historias, p);
    torneos.push({
      id: fecha.id,
      nombre: fecha.nombre,
      fecha: fecha.fecha,
      maximo: maximoDe(fecha.maximos),
      ajustes,
      filas: filasDe(fecha, participantes, historias, p),
    });
    historias = sumarFecha(historias, fecha, participantes, ajustes, p);
  }

  const ultimosMaximos = enOrden.at(-1)?.maximos ?? {};
  return {
    arqueros: [...historias.values()]
      .map((h) => arqueroDe(h, ultimosMaximos, p))
      .sort((a, b) => a.handicap - b.handicap || porNombre(a, b)),
    torneos: torneos.reverse(),
  };
}
