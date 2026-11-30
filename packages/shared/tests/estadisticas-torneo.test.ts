import { describe, expect, it } from 'vitest';
import {
  type BlancoParaEstadisticas,
  type BowCategory,
  compararConLaCategoria,
  cuentaParaEstadisticas,
  estadisticasDelTorneo,
  type ParticipanteParaEstadisticas,
  type PuntajeParaEstadisticas,
} from '../src/index.js';

/**
 * Estadísticas de puntaje de un torneo (`SH-17`, Fase 12).
 *
 * Lo que muestra la pestaña «Estadísticas»: cómo le fue al torneo en cada
 * modalidad, qué categoría rindió mejor en cuál, y qué blancos fueron fáciles
 * y cuáles difíciles, para todos y por categoría.
 *
 * Decisión 1: cada arquero pesa lo mismo, y su % se mide sobre los blancos que
 * tiró. Decisión 2: los blancos van por número, no en orden de tiro.
 *
 * Ver docs/DOMAIN_WA.md §10.
 */

// Recorrido de cuatro blancos: dos de 3D (máx 33 con 3 flechas) y dos de campo (máx 18).
const RECORRIDO: readonly BlancoParaEstadisticas[] = [
  { index: 1, modality: '3d', arrows: 3 },
  { index: 2, modality: '3d', arrows: 3 },
  { index: 3, modality: 'campo', arrows: 3 },
  { index: 4, modality: 'campo', arrows: 3 },
];

function arquero(
  id: string,
  category: BowCategory = 'recurvo',
  status: 'activo' | 'ausente' = 'activo',
): ParticipanteParaEstadisticas {
  return { id, category, status };
}

/** Los puntajes de un arquero, blanco por blanco: `[índice, total]`. */
function puntajes(
  participantId: string,
  ...totales: readonly (readonly [number, number])[]
): PuntajeParaEstadisticas[] {
  return totales.map(([targetIndex, total]) => ({ participantId, targetIndex, total }));
}

describe('estadisticasDelTorneo', () => {
  it('da el % promedio de todos los arqueros en cada modalidad', () => {
    // A: 3D 33+33 de 66 = 100 %; campo 9+9 de 36 = 50 %.
    // B: 3D 0+33 de 66 = 50 %;   campo 18+18 de 36 = 100 %.
    const e = estadisticasDelTorneo(
      RECORRIDO,
      [arquero('a'), arquero('b')],
      [
        ...puntajes('a', [1, 33], [2, 33], [3, 9], [4, 9]),
        ...puntajes('b', [1, 0], [2, 33], [3, 18], [4, 18]),
      ],
    );

    expect(e.porModalidad).toEqual([
      { modality: 'campo', pct: 75, arqueros: 2 },
      { modality: '3d', pct: 75, arqueros: 2 },
    ]);
  });

  it('da el % promedio de cada categoría en cada modalidad', () => {
    // Recurvo (a, b): 3D 100 y 50 → 75; campo 50 y 100 → 75.
    // Compuesto (c): 3D 0 %; campo 100 %.
    const e = estadisticasDelTorneo(
      RECORRIDO,
      [arquero('c', 'compuesto'), arquero('a'), arquero('b')],
      [
        ...puntajes('a', [1, 33], [2, 33], [3, 9], [4, 9]),
        ...puntajes('b', [1, 0], [2, 33], [3, 18], [4, 18]),
        ...puntajes('c', [1, 0], [2, 0], [3, 18], [4, 18]),
      ],
    );

    // Categorías en el orden de `BOW_CATEGORIES` (recurvo antes que compuesto).
    expect(e.porCategoriaYModalidad).toEqual([
      { category: 'recurvo', modality: 'campo', pct: 75, arqueros: 2 },
      { category: 'recurvo', modality: '3d', pct: 75, arqueros: 2 },
      { category: 'compuesto', modality: 'campo', pct: 100, arqueros: 1 },
      { category: 'compuesto', modality: '3d', pct: 0, arqueros: 1 },
    ]);
  });

  it('da el % promedio de cada blanco, por número de blanco', () => {
    // El blanco 4 no lo tiró nadie: queda en la lista, sin %, para que el
    // gráfico no corra los blancos de lugar.
    const e = estadisticasDelTorneo(
      RECORRIDO,
      [arquero('a'), arquero('b')],
      [
        // Desordenados a propósito: b arrancó en el 3.
        ...puntajes('b', [3, 9], [1, 0], [2, 11]),
        ...puntajes('a', [1, 33], [2, 22], [3, 18]),
      ],
    );

    expect(e.porBlanco).toEqual([
      { index: 1, modality: '3d', pct: 50, tiraron: 2 },
      { index: 2, modality: '3d', pct: 50, tiraron: 2 },
      { index: 3, modality: 'campo', pct: 75, tiraron: 2 },
      { index: 4, modality: 'campo', pct: null, tiraron: 0 },
    ]);
  });

  it('da el % de cada blanco por categoría, sólo para las categorías con arqueros', () => {
    const e = estadisticasDelTorneo(
      RECORRIDO,
      [arquero('a'), arquero('c', 'compuesto')],
      [
        ...puntajes('a', [1, 33], [2, 0], [3, 18], [4, 9]),
        ...puntajes('c', [1, 0], [2, 33], [3, 9], [4, 18]),
      ],
    );

    expect(e.porCategoriaYBlanco.map((c) => c.category)).toEqual(['recurvo', 'compuesto']);
    expect(e.porCategoriaYBlanco[1]).toEqual({
      category: 'compuesto',
      arqueros: 1,
      blancos: [
        { index: 1, modality: '3d', pct: 0, tiraron: 1 },
        { index: 2, modality: '3d', pct: 100, tiraron: 1 },
        { index: 3, modality: 'campo', pct: 50, tiraron: 1 },
        { index: 4, modality: 'campo', pct: 100, tiraron: 1 },
      ],
    });
  });

  describe('decisión 1: cada arquero pesa lo mismo, sobre lo que tiró', () => {
    it('un ausente no baja ningún promedio, aunque tenga puntajes viejos', () => {
      const e = estadisticasDelTorneo(
        RECORRIDO,
        [arquero('a'), arquero('z', 'recurvo', 'ausente')],
        [...puntajes('a', [1, 33], [3, 18]), ...puntajes('z', [1, 0], [3, 0])],
      );

      expect(e.porModalidad.map((m) => m.pct)).toEqual([100, 100]);
      expect(e.porBlanco[0]).toMatchObject({ pct: 100, tiraron: 1 });
      expect(e.porCategoriaYBlanco[0]?.arqueros).toBe(1);
    });

    it('un recorrido a medias no rinde de menos: los blancos sin tirar no suman máximo', () => {
      // a tiró sólo el blanco 1 de 3D (33 de 33). b, los dos (33 de 66).
      const e = estadisticasDelTorneo(
        RECORRIDO,
        [arquero('a'), arquero('b')],
        [...puntajes('a', [1, 33]), ...puntajes('b', [1, 33], [2, 0])],
      );

      // a 100 %, b 50 % → 75. Sumando puntos sobre máximos daría 66/99 = 66,67.
      expect(e.porModalidad).toEqual([{ modality: '3d', pct: 75, arqueros: 2 }]);
    });

    it('si todos completaron, coincide con sumar puntos sobre máximos', () => {
      const e = estadisticasDelTorneo(
        RECORRIDO,
        [arquero('a'), arquero('b'), arquero('c')],
        [
          ...puntajes('a', [1, 20], [2, 25]),
          ...puntajes('b', [1, 30], [2, 11]),
          ...puntajes('c', [1, 8], [2, 33]),
        ],
      );

      const sumado = Math.round(((20 + 25 + 30 + 11 + 8 + 33) / (66 * 3)) * 10_000) / 100;
      expect(e.porModalidad[0]?.pct).toBe(sumado);
    });

    it('un puntaje de un blanco que no está en el recorrido no cuenta', () => {
      const e = estadisticasDelTorneo(RECORRIDO, [arquero('a')], puntajes('a', [1, 33], [99, 0]));

      expect(e.porModalidad).toEqual([{ modality: '3d', pct: 100, arqueros: 1 }]);
      expect(e.porBlanco).toHaveLength(4);
    });
  });

  describe('`SH-19`: un arquero con 0 puntos no participó', () => {
    it('no baja el % de su modalidad, de su categoría ni de los blancos que anotó', () => {
      // z anotó todos sus blancos en 0 (o se cargó con 0): antes daba 0 % y bajaba todo a la mitad.
      const e = estadisticasDelTorneo(
        RECORRIDO,
        [arquero('a'), arquero('z')],
        [...puntajes('a', [1, 33], [3, 18]), ...puntajes('z', [1, 0], [3, 0])],
      );

      expect(e.porModalidad).toEqual([
        { modality: 'campo', pct: 100, arqueros: 1 },
        { modality: '3d', pct: 100, arqueros: 1 },
      ]);
      expect(e.porCategoriaYModalidad.every((c) => c.arqueros === 1 && c.pct === 100)).toBe(true);
      expect(e.porBlanco[0]).toEqual({ index: 1, modality: '3d', pct: 100, tiraron: 1 });
      expect(e.porCategoriaYBlanco[0]?.arqueros).toBe(1);
    });

    it('una categoría con un solo arquero en 0 no aparece', () => {
      const e = estadisticasDelTorneo(
        RECORRIDO,
        [arquero('a'), arquero('z', 'compuesto')],
        [...puntajes('a', [1, 33]), ...puntajes('z', [1, 0])],
      );

      expect(e.porCategoriaYModalidad.map((c) => c.category)).toEqual(['recurvo']);
      expect(e.porCategoriaYBlanco.map((c) => c.category)).toEqual(['recurvo']);
    });

    it('un 0 en un blanco de alguien que sumó en otros sí cuenta', () => {
      // a hizo 0 en el blanco 1 y 33 en el 2: su 0 es un dato real del blanco 1.
      const e = estadisticasDelTorneo(
        RECORRIDO,
        [arquero('a'), arquero('b')],
        [...puntajes('a', [1, 0], [2, 33]), ...puntajes('b', [1, 33], [2, 33])],
      );

      expect(e.porBlanco[0]).toEqual({ index: 1, modality: '3d', pct: 50, tiraron: 2 });
    });
  });

  it('sin puntajes, todo vacío salvo los blancos, que quedan sin %', () => {
    const e = estadisticasDelTorneo(RECORRIDO, [arquero('a')], []);

    expect(e.porModalidad).toEqual([]);
    expect(e.porCategoriaYModalidad).toEqual([]);
    expect(e.porCategoriaYBlanco).toEqual([]);
    expect(e.porBlanco.every((b) => b.pct === null && b.tiraron === 0)).toBe(true);
  });
});

/**
 * Quién cuenta para las estadísticas (`SH-19`, decisión 2 de la Fase 13).
 *
 * Un arquero con 0 puntos en el torneo se toma como que no participó: entraba con 0 % y bajaba el
 * promedio general y el de su categoría. Sigue en «Puntajes» y la liga no cambia; esto es sólo
 * para las estadísticas.
 */
describe('cuentaParaEstadisticas', () => {
  it('cuenta un activo que sumó puntos', () => {
    expect(cuentaParaEstadisticas({ status: 'activo', total: 1 })).toBe(true);
  });

  it('no cuenta un activo con 0 puntos', () => {
    expect(cuentaParaEstadisticas({ status: 'activo', total: 0 })).toBe(false);
  });

  it('no cuenta un ausente, aunque tenga puntos viejos', () => {
    expect(cuentaParaEstadisticas({ status: 'ausente', total: 50 })).toBe(false);
  });

  it('sin `status`, como en el ranking, es un activo', () => {
    expect(cuentaParaEstadisticas({ total: 10 })).toBe(true);
    expect(cuentaParaEstadisticas({ total: 0 })).toBe(false);
  });
});

/**
 * Comparación con el promedio de la categoría (`SH-18`, decisión 9 de la Fase 12).
 * La tarjeta del arquero dice si quedó arriba o abajo del promedio de su categoría.
 */
describe('compararConLaCategoria', () => {
  // El total sólo importa para saber si sumó puntos (`SH-19`): cualquier positivo sirve.
  const activo = (normalizedPct: number) => ({
    normalizedPct,
    total: Math.round(normalizedPct * 10),
    status: 'activo' as const,
  });

  it('arriba del promedio, en puntos porcentuales, contándose a sí mismo', () => {
    // Promedio de 80, 60 y 40 = 60. El propio 80 está incluido.
    expect(compararConLaCategoria(activo(80), [activo(80), activo(60), activo(40)])).toEqual({
      promedio: 60,
      diferencia: 20,
      sentido: 'arriba',
      arqueros: 3,
    });
  });

  it('abajo del promedio: diferencia negativa', () => {
    expect(compararConLaCategoria(activo(40), [activo(80), activo(60), activo(40)])).toMatchObject({
      diferencia: -20,
      sentido: 'abajo',
    });
  });

  it('«en el promedio» si la diferencia redondeada a entero es 0', () => {
    // Promedio 60,6; el propio 61 está 0,4 arriba: a la vista, «en el promedio».
    expect(compararConLaCategoria(activo(61), [activo(61), activo(60.2)])).toMatchObject({
      sentido: 'igual',
    });
    expect(compararConLaCategoria(activo(60.2), [activo(61), activo(60.2)])).toMatchObject({
      sentido: 'igual',
    });
  });

  it('medio punto se redondea igual hacia arriba que hacia abajo', () => {
    // Promedio 60,5: 61 queda 0,5 arriba y 60 queda 0,5 abajo. Los dos se ven como «1 punto».
    expect(compararConLaCategoria(activo(61), [activo(61), activo(60)])).toMatchObject({
      sentido: 'arriba',
    });
    expect(compararConLaCategoria(activo(60), [activo(61), activo(60)])).toMatchObject({
      sentido: 'abajo',
    });
  });

  it('único en su categoría: sin con quién compararse', () => {
    expect(compararConLaCategoria(activo(70), [activo(70)])).toEqual({
      promedio: 70,
      diferencia: 0,
      sentido: 'unico',
      arqueros: 1,
    });
  });

  it('los ausentes no cuentan en el promedio ni para dejar de ser único', () => {
    const ausente = { normalizedPct: 0, total: 0, status: 'ausente' as const };
    expect(compararConLaCategoria(activo(70), [activo(70), ausente])).toMatchObject({
      promedio: 70,
      sentido: 'unico',
      arqueros: 1,
    });
    expect(compararConLaCategoria(activo(80), [activo(80), activo(60), ausente])).toMatchObject({
      promedio: 70,
      arqueros: 2,
    });
  });

  it('`SH-19`: un compañero con 0 puntos no cuenta en el promedio ni para dejar de ser único', () => {
    const enCero = { normalizedPct: 0, total: 0, status: 'activo' as const };
    expect(compararConLaCategoria(activo(80), [activo(80), activo(60), enCero])).toMatchObject({
      promedio: 70,
      arqueros: 2,
    });
    expect(compararConLaCategoria(activo(70), [activo(70), enCero])).toMatchObject({
      sentido: 'unico',
      arqueros: 1,
    });
  });

  it('`SH-19`: el propio con 0 puntos no se compara: «sin-puntaje», con el promedio de los demás', () => {
    const enCero = { normalizedPct: 0, total: 0, status: 'activo' as const };
    expect(compararConLaCategoria(enCero, [enCero, activo(80), activo(60)])).toEqual({
      promedio: 70,
      diferencia: 0,
      sentido: 'sin-puntaje',
      arqueros: 2,
    });
  });

  it('una lista vacía no da NaN: queda como único', () => {
    expect(compararConLaCategoria(activo(70), [])).toEqual({
      promedio: 70,
      diferencia: 0,
      sentido: 'unico',
      arqueros: 0,
    });
  });
});
