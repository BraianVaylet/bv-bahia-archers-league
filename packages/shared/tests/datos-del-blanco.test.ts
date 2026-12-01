import { describe, expect, it } from 'vitest';
import { datosDelBlanco, queSeTiroEnElBlanco } from '../src/index.js';

/**
 * Cómo se nombran la cara, la distancia y el animal de un blanco en pantalla (`FE-70`, Fase 13).
 *
 * La landing y WAFL muestran lo mismo, con las mismas palabras: sale de acá. Cada dato en su
 * renglón, en el orden en que se lee al llegar al puesto.
 */
describe('datosDelBlanco', () => {
  it('un campo: la cara y el tipo de distancia, con sus rótulos', () => {
    expect(
      datosDelBlanco({ modality: 'campo', cara: 'triple', tipoDeDistancia: 'desconocida' }),
    ).toEqual(['Triple spot', 'Distancia desconocida']);
    expect(datosDelBlanco({ modality: 'campo', cara: '60', tipoDeDistancia: null })).toEqual([
      '60 cm',
    ]);
  });

  it('un 3D: el nombre del animal', () => {
    expect(datosDelBlanco({ modality: '3d', animal: { id: 'a1', nombre: 'Ciervo' } })).toEqual([
      'Ciervo',
    ]);
  });

  it('sin datos —o un torneo de antes, sin los campos—, nada', () => {
    expect(datosDelBlanco({ modality: 'campo' })).toEqual([]);
    expect(datosDelBlanco({ modality: '3d', animal: null })).toEqual([]);
    expect(datosDelBlanco({ modality: 'sala' })).toEqual([]);
  });

  it('un dato de otra modalidad no se muestra, aunque llegue', () => {
    expect(datosDelBlanco({ modality: '3d', cara: '40' })).toEqual([]);
    expect(datosDelBlanco({ modality: 'campo', animal: { id: 'a1', nombre: 'Oso' } })).toEqual([]);
  });
});

/**
 * Qué se tiró en un blanco, en una línea (pedido del autor, 2026-12-01): para que el arquero asocie
 * el número de blanco con lo que recuerda —«el ciervo», «el triple de la bajada»—. Junta el animal o
 * la cara y la distancia con la descripción libre, que en los torneos de antes era donde iba el
 * animal.
 */
describe('queSeTiroEnElBlanco', () => {
  it('el animal de un 3D', () => {
    expect(queSeTiroEnElBlanco({ modality: '3d', animal: { nombre: 'Ciervo' } })).toBe('Ciervo');
  });

  it('la cara y la distancia de un campo, y la descripción después', () => {
    expect(
      queSeTiroEnElBlanco({
        modality: 'campo',
        cara: 'triple',
        tipoDeDistancia: 'desconocida',
        description: 'Bajada larga',
      }),
    ).toBe('Triple spot · Distancia desconocida · Bajada larga');
  });

  it('un torneo de antes: sólo la descripción', () => {
    expect(queSeTiroEnElBlanco({ modality: '3d', description: '  Jabalí ' })).toBe('Jabalí');
  });

  it('no repite el animal si la descripción dice lo mismo', () => {
    expect(
      queSeTiroEnElBlanco({ modality: '3d', animal: { nombre: 'Jabalí' }, description: 'jabalí' }),
    ).toBe('Jabalí');
  });

  it('sin ningún dato, null', () => {
    expect(queSeTiroEnElBlanco({ modality: 'sala', description: null })).toBeNull();
    expect(queSeTiroEnElBlanco({ modality: 'sala', description: '   ' })).toBeNull();
  });
});
