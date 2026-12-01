/**
 * Catálogos con los valores del reglamento.
 *
 * Las tablas de acá se escriben **explícitas y legibles**, no generadas, para que
 * se puedan cotejar línea por línea contra `docs/DOMAIN_WA.md` y contra el
 * reglamento. Es el único lugar del sistema donde viven estos números.
 */

import {
  type BowCategory,
  DomainError,
  ELEVEN_TOKEN,
  MISS_TOKEN,
  type Modality,
  STAKES,
  type Stake,
  type StakeMap,
  X_TOKEN,
} from './domain.js';

// ── Modalidades ──────────────────────────────────────────────────────────────

export interface ModalityConfig {
  readonly key: Modality;
  readonly label: string;
  /** Flechas por blanco según el reglamento. El admin puede sobreescribirlo. */
  readonly defaultArrows: number;
  readonly maxPerArrow: number;
  /** Tokens válidos, en orden descendente de valor. `M` siempre último. */
  readonly scoringSet: readonly string[];
  /** Valor canónico de cada token del set. */
  readonly values: Readonly<Record<string, number>>;
  /** Token de desempate primario. */
  readonly innerToken: string;
  /** Tokens de desempate, en orden de prioridad. */
  readonly tiebreakTokens: readonly string[];
  /** Si la modalidad distingue X (solo sala y aire libre). */
  readonly hasX: boolean;
}

/** Set de valores compartido por sala y aire libre (cara WA de 10 anillos). */
const DIEZ_ANILLOS = {
  [X_TOKEN]: 10,
  '10': 10,
  '9': 9,
  '8': 8,
  '7': 7,
  '6': 6,
  '5': 5,
  '4': 4,
  '3': 3,
  '2': 2,
  '1': 1,
  [MISS_TOKEN]: 0,
} as const;

const DIEZ_ANILLOS_SET = [
  X_TOKEN,
  '10',
  '9',
  '8',
  '7',
  '6',
  '5',
  '4',
  '3',
  '2',
  '1',
  MISS_TOKEN,
] as const;

/** docs/DOMAIN_WA.md §1 — tabla de modalidades. */
export const SCORING: Readonly<Record<Modality, ModalityConfig>> = {
  sala: {
    key: 'sala',
    label: '18 m',
    defaultArrows: 3,
    maxPerArrow: 10,
    scoringSet: DIEZ_ANILLOS_SET,
    values: DIEZ_ANILLOS,
    innerToken: X_TOKEN,
    tiebreakTokens: [X_TOKEN, '10'],
    hasX: true,
  },

  aire_libre: {
    key: 'aire_libre',
    label: 'Aire libre',
    defaultArrows: 6,
    maxPerArrow: 10,
    scoringSet: DIEZ_ANILLOS_SET,
    values: DIEZ_ANILLOS,
    innerToken: X_TOKEN,
    tiebreakTokens: [X_TOKEN, '10'],
    hasX: true,
  },

  campo: {
    key: 'campo',
    label: 'Campo',
    defaultArrows: 3,
    maxPerArrow: 6,
    // Cara de campo: 6 (centro interior, amarillo) · 5 (centro exterior,
    // amarillo) · 4 a 1 (anillas negras) · M. No existe un «X6»: el centro
    // ya es el 6, y es el que cuenta como inner y desempata primero.
    scoringSet: ['6', '5', '4', '3', '2', '1', MISS_TOKEN],
    values: {
      '6': 6,
      '5': 5,
      '4': 4,
      '3': 3,
      '2': 2,
      '1': 1,
      [MISS_TOKEN]: 0,
    },
    innerToken: '6',
    tiebreakTokens: ['6', '5'],
    hasX: false,
  },

  '3d': {
    key: '3d',
    label: '3D',
    defaultArrows: 2,
    maxPerArrow: 11,
    scoringSet: [ELEVEN_TOKEN, '10', '8', '5', MISS_TOKEN],
    values: {
      [ELEVEN_TOKEN]: 11,
      '10': 10,
      '8': 8,
      '5': 5,
      [MISS_TOKEN]: 0,
    },
    innerToken: ELEVEN_TOKEN,
    tiebreakTokens: [ELEVEN_TOKEN, '10'],
    hasX: false,
  },
};

// ── Datos descriptivos del blanco (`SH-20`, Fase 13) ─────────────────────────
//
// Opcionales y sin efecto en el puntaje ni en el máximo: dicen qué hay en el puesto, no cuánto
// vale una flecha. La cara y la distancia son de los blancos de campo; el animal, de los de 3D
// (vive en un catálogo del admin, no acá). Ver `docs/DOMAIN_WA.md` §1, «Cara, distancia y animal».

/** La cara de un blanco de campo: triple spot o una de diámetro único. */
export const CARAS_DE_CAMPO = ['triple', '40', '60', '80'] as const;
export type CaraDeCampo = (typeof CARAS_DE_CAMPO)[number];

export const CARA_DE_CAMPO_INFO: Readonly<Record<CaraDeCampo, { readonly label: string }>> = {
  triple: { label: 'Triple spot' },
  '40': { label: '40 cm' },
  '60': { label: '60 cm' },
  '80': { label: '80 cm' },
};

/** Si el arquero sabe a qué distancia tira (marcada) o la tiene que estimar. */
export const TIPOS_DE_DISTANCIA = ['conocida', 'desconocida'] as const;
export type TipoDeDistancia = (typeof TIPOS_DE_DISTANCIA)[number];

export const TIPO_DE_DISTANCIA_INFO: Readonly<Record<TipoDeDistancia, { readonly label: string }>> =
  {
    conocida: { label: 'Distancia conocida' },
    desconocida: { label: 'Distancia desconocida' },
  };

/** Rango de flechas por blanco que el admin puede configurar. */
export const MIN_ARROWS_PER_TARGET = 1;
export const MAX_ARROWS_PER_TARGET = 12;

/** Restricción `H1`: tamaño de patrulla. Ver `docs/DOMAIN_WA.md` §5. */
export const MIN_PATROL_SIZE = 2;
export const MAX_PATROL_SIZE = 4;

// ── Categorías ───────────────────────────────────────────────────────────────

export interface CategoryInfo {
  readonly key: BowCategory;
  readonly label: string;
  /** Orden de presentación, 1-based. */
  readonly sort: number;
  /**
   * `false` para `escuela` y `principiantes`. Sostiene la restricción H3:
   * ninguna patrulla puede ser 100% no-senior. Ver `docs/DOMAIN_WA.md` §5.
   */
  readonly senior: boolean;
}

export const CATEGORY_INFO: Readonly<Record<BowCategory, CategoryInfo>> = {
  recurvo: { key: 'recurvo', label: 'Recurvo', sort: 1, senior: true },
  compuesto: { key: 'compuesto', label: 'Compuesto', sort: 2, senior: true },
  cazador: { key: 'cazador', label: 'Cazador', sort: 3, senior: true },
  raso: { key: 'raso', label: 'Raso', sort: 4, senior: true },
  tradicional: { key: 'tradicional', label: 'Tradicional', sort: 5, senior: true },
  longbow: { key: 'longbow', label: 'Longbow', sort: 6, senior: true },
  escuela: { key: 'escuela', label: 'Escuela', sort: 7, senior: false },
  // «Principiantes» (13 caracteres) no entra en el límite de 11 de las
  // etiquetas de categoría (docs/DESIGN_SYSTEM.md, ver tests/etiquetas.test.ts).
  // La clave de dominio sigue siendo `principiantes`; sólo la etiqueta se acorta.
  principiantes: { key: 'principiantes', label: 'Iniciación', sort: 8, senior: false },
};

/** `true` si la categoría no es senior (`escuela` o `principiantes`). */
export function isEscuela(category: BowCategory): boolean {
  return !CATEGORY_INFO[category].senior;
}

// ── Estacas ──────────────────────────────────────────────────────────────────

/** docs/DOMAIN_WA.md §4 — mapeo por defecto, editable por torneo. */
export const DEFAULT_STAKE_MAP: StakeMap = {
  roja: ['recurvo', 'compuesto', 'cazador'],
  azul: ['raso', 'tradicional', 'longbow'],
  amarilla: ['escuela'],
  naranja: ['principiantes'],
};

/**
 * Estaca que le corresponde a una categoría.
 *
 * @throws {DomainError} `STAKE_MAP_INCOMPLETE` si el mapeo no cubre la categoría.
 */
export function stakeForCategory(
  category: BowCategory,
  stakeMap: StakeMap = DEFAULT_STAKE_MAP,
): Stake {
  for (const stake of STAKES) {
    if (stakeMap[stake].includes(category)) {
      return stake;
    }
  }

  throw new DomainError(
    'STAKE_MAP_INCOMPLETE',
    `El mapeo de estacas no cubre la categoría "${category}".`,
  );
}

// ── Ranking de liga ──────────────────────────────────────────────────────────
//
// El tamaño del promedio de «mejor de N» (y el mínimo de torneos para
// clasificar, que es el mismo número) no vive acá: es `LEAGUE_BEST_N`, una
// variable de entorno que el API inyecta como parámetro en `@bal/shared/league.ts`.
// Ver `docs/DOMAIN_WA.md` §9 y `docs/CONFIG.md` §2.
