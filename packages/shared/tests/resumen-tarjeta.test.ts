import { describe, expect, it } from 'vitest';
import { type FilaDeTarjeta, type Modality, resumenDeTarjeta, tokenValue } from '../src/index.js';

/**
 * Resumen de la tarjeta de un arquero (`SH-15`, Fase 11).
 *
 * Lo que la landing muestra arriba de «Flechas por blanco»: el recorrido entero
 * y cada modalidad con puntaje, %, 1er anillo, 2do anillo, X y M, y la
 * evolución blanco a blanco en el orden en que se tiró (decisión 7).
 *
 * Ver docs/DOMAIN_WA.md §10.
 */

const MAXIMO_POR_FLECHA: Record<Modality, number> = {
  sala: 10,
  aire_libre: 10,
  campo: 6,
  '3d': 11,
};

/** Una fila de tarjeta tal como la arma `armarTarjetaDePuntajes`. `null`: blanco sin tirar. */
function fila(
  index: number,
  modality: Modality,
  flechas: string[] | null,
  cantidad = flechas?.length ?? 3,
): FilaDeTarjeta {
  const arrows = flechas?.map((token) => ({ token, value: tokenValue(modality, token) })) ?? null;
  return {
    index,
    modality,
    arrows,
    total: (arrows ?? []).reduce((n, f) => n + f.value, 0),
    maxTotal: MAXIMO_POR_FLECHA[modality] * cantidad,
  };
}

describe('resumenDeTarjeta', () => {
  it('resume el recorrido entero: puntaje, %, anillos, X y M', () => {
    const r = resumenDeTarjeta(
      [fila(1, 'sala', ['X', '10', '9']), fila(2, 'sala', ['9', '8', 'M'])],
      1,
    );

    expect(r.general).toEqual({
      targets: 2,
      total: 46,
      maxPossible: 60,
      pct: 76.67,
      firstRingCount: 2,
      secondRingCount: 2,
      xCount: 1,
      mCount: 1,
    });
  });

  it('multitarget: una entrada por modalidad, en orden canónico, que suman el general', () => {
    const r = resumenDeTarjeta(
      [
        fila(1, '3d', ['11', '10'], 2),
        fila(2, 'sala', ['X', '9', 'M']),
        fila(3, 'campo', ['6', '5', '5']),
        fila(4, '3d', ['8', 'M'], 2),
      ],
      1,
    );

    expect(r.porModalidad.map((m) => [m.modality, m.targets, m.total])).toEqual([
      ['sala', 1, 19],
      ['campo', 1, 16],
      ['3d', 2, 29],
    ]);
    const suma = (campo: 'total' | 'firstRingCount' | 'secondRingCount' | 'mCount') =>
      r.porModalidad.reduce((n, m) => n + m[campo], 0);
    expect(suma('total')).toBe(r.general.total);
    expect(suma('firstRingCount')).toBe(r.general.firstRingCount);
    expect(suma('secondRingCount')).toBe(r.general.secondRingCount);
    expect(suma('mCount')).toBe(r.general.mCount);
  });

  it('la X sólo existe en 18 m y aire libre: en las demás modalidades es null', () => {
    const r = resumenDeTarjeta(
      [fila(1, 'campo', ['6', '6', '6']), fila(2, 'aire_libre', ['X', 'X', '9'])],
      1,
    );

    expect(r.porModalidad.map((m) => [m.modality, m.xCount])).toEqual([
      ['aire_libre', 2],
      ['campo', null],
    ]);
    expect(r.general.xCount).toBe(2);
    expect(resumenDeTarjeta([fila(1, '3d', ['11', '11'], 2)], 1).general.xCount).toBeNull();
  });

  describe('evolución', () => {
    const recorrido = (sinTirar: number[] = []) =>
      [1, 2, 3, 4, 5, 6, 7, 8].map((i) =>
        fila(i, 'campo', sinTirar.includes(i) ? null : ['6', '5', '4']),
      );

    it('va en el orden en que se tiró: arrancando en el 5 de 8, 5…8 y después 1…4', () => {
      const r = resumenDeTarjeta(recorrido(), 5);
      expect(r.evolucion.map((p) => p.index)).toEqual([5, 6, 7, 8, 1, 2, 3, 4]);
    });

    it('cada punto lleva la modalidad, el % del blanco y el % acumulado', () => {
      const r = resumenDeTarjeta(
        [fila(1, '3d', ['11', '11'], 2), fila(2, 'campo', ['6', 'M', 'M'])],
        1,
      );
      expect(r.evolucion).toEqual([
        { index: 1, modality: '3d', pct: 100, pctAcumulado: 100 },
        // 22 + 6 de 22 + 18.
        { index: 2, modality: 'campo', pct: 33.33, pctAcumulado: 70 },
      ]);
    });

    it('los blancos sin tirar no entran; el último acumulado es el % general', () => {
      const r = resumenDeTarjeta(recorrido([2, 7]), 7);
      expect(r.evolucion.map((p) => p.index)).toEqual([8, 1, 3, 4, 5, 6]);
      expect(r.evolucion.at(-1)?.pctAcumulado).toBe(r.general.pct);
    });

    it('un blanco de inicio que no está en el recorrido no rompe: arranca por el primero', () => {
      expect(resumenDeTarjeta(recorrido(), 99).evolucion[0]?.index).toBe(1);
    });
  });
});
