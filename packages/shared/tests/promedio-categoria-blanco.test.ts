import { describe, expect, it } from 'vitest';
import {
  type BlancoParaEstadisticas,
  conPromedioDeCategoria,
  estadisticasDelTorneo,
  type ParticipanteParaEstadisticas,
  type PuntajeParaEstadisticas,
  promedioDeCategoriaPorBlanco,
} from '../src/index.js';

/**
 * El promedio de su categoría en cada blanco, para la línea del gráfico de la tarjeta (`SH-22`,
 * decisión 7 de la Fase 14). **El mismo número** que «Cada blanco, por categoría» de la pestaña
 * «Estadísticas»: dos pantallas, una fórmula.
 */

const blancos: BlancoParaEstadisticas[] = [
  { index: 1, modality: 'sala', arrows: 3 },
  { index: 2, modality: '3d', arrows: 2 },
  { index: 3, modality: 'campo', arrows: 3 },
];
const participantes: ParticipanteParaEstadisticas[] = [
  { id: 'r1', category: 'recurvo', status: 'activo' },
  { id: 'r2', category: 'recurvo', status: 'activo' },
  { id: 'r0', category: 'recurvo', status: 'activo' },
  { id: 'c1', category: 'compuesto', status: 'activo' },
];
const puntaje = (participantId: string, targetIndex: number, total: number) => ({
  participantId,
  targetIndex,
  total,
});
const puntajes: PuntajeParaEstadisticas[] = [
  puntaje('r1', 1, 30),
  puntaje('r1', 2, 22),
  puntaje('r2', 1, 15),
  puntaje('r2', 2, 11),
  puntaje('r0', 1, 0),
  puntaje('c1', 1, 27),
  puntaje('c1', 3, 18),
];

describe('promedioDeCategoriaPorBlanco', () => {
  it('es el mismo número que «Cada blanco, por categoría»', () => {
    const esperado = estadisticasDelTorneo(
      blancos,
      participantes,
      puntajes,
    ).porCategoriaYBlanco.find((g) => g.category === 'recurvo')?.blancos;

    expect(promedioDeCategoriaPorBlanco(blancos, participantes, puntajes, 'recurvo')).toEqual(
      esperado,
    );
  });

  it('no mezcla otras categorías, y un arquero en 0 no entra (SH-19)', () => {
    const r = promedioDeCategoriaPorBlanco(blancos, participantes, puntajes, 'recurvo');
    // Blanco 1 de sala, máximo 30: r1 100 % y r2 50 %; r0 (0 puntos) no entra; c1 no es recurvo.
    expect(r.find((b) => b.index === 1)?.pct).toBe(75);
    // Blanco 3: nadie de la categoría lo tiró.
    expect(r.find((b) => b.index === 3)?.pct).toBeNull();
  });

  it('una categoría sin nadie que tiró da todos los blancos sin %', () => {
    const r = promedioDeCategoriaPorBlanco(blancos, participantes, puntajes, 'longbow');
    expect(r.map((b) => b.pct)).toEqual([null, null, null]);
  });
});

describe('conPromedioDeCategoria', () => {
  it('cada punto lleva el promedio de SU blanco, aunque el orden de tiro arranque en otro', () => {
    const evolucion = [
      { index: 3, modality: 'campo' as const, pct: 50, pctAcumulado: 50 },
      { index: 1, modality: 'sala' as const, pct: 90, pctAcumulado: 70 },
    ];
    const porBlanco = [
      { index: 1, modality: 'sala' as const, pct: 75, tiraron: 2 },
      { index: 3, modality: 'campo' as const, pct: null, tiraron: 0 },
    ];

    expect(conPromedioDeCategoria(evolucion, porBlanco).map((p) => p.pctCategoria)).toEqual([
      null,
      75,
    ]);
  });
});
