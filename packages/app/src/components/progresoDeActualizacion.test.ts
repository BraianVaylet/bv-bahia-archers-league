import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DURACION_DE_INSTALACION_MS,
  ESPERA_DE_RECARGA_MS,
  guardarMarcaDeActualizacion,
  huellaDeVersion,
  progresoSimulado,
  tomarMarcaDeActualizacion,
} from './progresoDeActualizacion.js';

/**
 * Las piezas puras de la actualización con progreso (`FE-55`).
 *
 * El progreso es **simulado**: el service worker nuevo ya está instalado cuando aparece el aviso,
 * y lo que falta (activarlo y recargar) dura menos de un segundo. La barra existe para que el
 * usuario vea que algo pasa; lo que se prueba acá es que **nunca mienta en la forma**: no
 * retrocede, no se pasa de 100 y llega a 100 en el tiempo prometido.
 */

afterEach(() => {
  sessionStorage.clear();
  document.head.innerHTML = '';
  vi.restoreAllMocks();
});

describe('progresoSimulado', () => {
  it('arranca en 0 y llega a 100 justo en la duración', () => {
    expect(progresoSimulado(0)).toBe(0);
    expect(progresoSimulado(DURACION_DE_INSTALACION_MS)).toBe(100);
  });

  it('nunca retrocede', () => {
    let anterior = -1;
    for (let ms = 0; ms <= DURACION_DE_INSTALACION_MS; ms += 50) {
      const actual = progresoSimulado(ms);
      expect(actual).toBeGreaterThanOrEqual(anterior);
      anterior = actual;
    }
  });

  it('no se sale de 0..100, ni antes de empezar ni después de terminar', () => {
    expect(progresoSimulado(-500)).toBe(0);
    expect(progresoSimulado(DURACION_DE_INSTALACION_MS * 3)).toBe(100);
  });

  it('devuelve enteros: es lo que se lee en pantalla', () => {
    for (let ms = 0; ms <= DURACION_DE_INSTALACION_MS; ms += 137) {
      expect(Number.isInteger(progresoSimulado(ms))).toBe(true);
    }
  });

  /** Un 100 % que aparece antes de tiempo deja al usuario mirando una barra llena que no hace nada. */
  it('no llega a 100 antes de la duración', () => {
    expect(progresoSimulado(DURACION_DE_INSTALACION_MS - 100)).toBeLessThan(100);
  });

  it('la duración se siente como instalar, no como esperar: entre 2 y 4 segundos', () => {
    expect(DURACION_DE_INSTALACION_MS).toBeGreaterThanOrEqual(2000);
    expect(DURACION_DE_INSTALACION_MS).toBeLessThanOrEqual(4000);
  });

  it('se espera bastante más que la instalación antes de dar la recarga por fallida', () => {
    expect(ESPERA_DE_RECARGA_MS).toBeGreaterThanOrEqual(5000);
  });
});

describe('huellaDeVersion', () => {
  it('es el script del build: cambia con cada versión porque lleva el hash', () => {
    document.head.innerHTML = '<script type="module" src="/assets/index-a1b2c3.js"></script>';
    expect(huellaDeVersion()).toBe('/assets/index-a1b2c3.js');
  });

  it('sin script de módulo, vacía', () => {
    expect(huellaDeVersion()).toBe('');
  });
});

describe('marca de actualización', () => {
  it('lo que se guarda antes de recargar se lee una sola vez', () => {
    guardarMarcaDeActualizacion('/assets/index-viejo.js');

    expect(tomarMarcaDeActualizacion()).toBe('/assets/index-viejo.js');
    expect(tomarMarcaDeActualizacion()).toBeNull();
  });

  it('sin marca, null', () => {
    expect(tomarMarcaDeActualizacion()).toBeNull();
  });

  /** Ventana privada, almacenamiento bloqueado: la actualización sigue, sólo se pierde el aviso. */
  it('si sessionStorage tira, no rompe nada', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });

    expect(() => guardarMarcaDeActualizacion('x')).not.toThrow();
    expect(tomarMarcaDeActualizacion()).toBeNull();
  });
});
