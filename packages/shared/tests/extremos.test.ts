import { describe, expect, it } from 'vitest';
import { extremosDelRecorrido, type PctDeBlanco } from '../src/index.js';

/**
 * El blanco más fácil y el más difícil (`SH-21`, decisión 6 de la Fase 14).
 *
 * Lo usan la sección «Cada blanco» y, por categoría, «Cada blanco, por categoría». Vivía en el
 * componente de la landing: una regla del dominio fuera de `@bal/shared` (regla 2).
 */

const b = (index: number, pct: number | null): PctDeBlanco => ({
  index,
  modality: 'sala',
  pct,
  tiraron: pct === null ? 0 : 3,
});

describe('extremosDelRecorrido', () => {
  it('el de % más alto es el más fácil y el de % más bajo, el más difícil', () => {
    const r = extremosDelRecorrido([b(1, 60), b(2, 85), b(3, 40)]);
    expect(r?.facil.index).toBe(2);
    expect(r?.dificil.index).toBe(3);
  });

  it('con menos de dos blancos tirados no hay extremos: uno solo no compara nada', () => {
    expect(extremosDelRecorrido([b(1, 70), b(2, null)])).toBeNull();
    expect(extremosDelRecorrido([])).toBeNull();
  });

  it('un blanco que nadie tiró no es el más difícil', () => {
    const r = extremosDelRecorrido([b(1, 60), b(2, null), b(3, 80)]);
    expect(r?.dificil.index).toBe(1);
  });

  it('un empate lo gana el de número más bajo, en los dos extremos', () => {
    const r = extremosDelRecorrido([b(4, 50), b(2, 90), b(3, 50), b(1, 90)]);
    expect(r?.facil.index).toBe(1);
    expect(r?.dificil.index).toBe(3);
  });
});
