import { describe, expect, it } from 'vitest';
import { datosDelBlanco } from '../src/index.js';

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
