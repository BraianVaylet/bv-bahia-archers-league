import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { esBooleano, esTexto, esUnoDe, useFiltroRecordado } from './filtroRecordado.js';

/**
 * Los filtros de las listas se recuerdan por pestaña del navegador: al volver a la pantalla, el
 * filtro sigue donde lo dejaste.
 */

afterEach(() => {
  vi.restoreAllMocks();
});

const usar = (clave: string, inicial = '') =>
  renderHook(({ k }) => useFiltroRecordado(k, inicial, esTexto), { initialProps: { k: clave } });

describe('useFiltroRecordado', () => {
  it('arranca en el valor inicial', () => {
    const { result } = usar('a');
    expect(result.current[0]).toBe('');
  });

  it('al volver a montar con la misma clave, recuerda lo elegido', () => {
    const primero = usar('a');
    act(() => primero.result.current[1]('recurvo'));
    expect(primero.result.current[0]).toBe('recurvo');
    primero.unmount();

    const segundo = usar('a');
    expect(segundo.result.current[0]).toBe('recurvo');
  });

  it('un valor guardado que no es válido vuelve al inicial', () => {
    sessionStorage.setItem('bal:filtro:a', JSON.stringify(42));
    expect(usar('a', 'x').result.current[0]).toBe('x');
  });

  it('un JSON roto guardado vuelve al inicial', () => {
    sessionStorage.setItem('bal:filtro:a', '{no es json');
    expect(usar('a', 'x').result.current[0]).toBe('x');
  });

  it('dos claves son independientes', () => {
    const a = usar('a');
    act(() => a.result.current[1]('uno'));
    expect(usar('b').result.current[0]).toBe('');
  });

  it('si cambia la clave, lee lo recordado de la nueva', () => {
    sessionStorage.setItem('bal:filtro:b', JSON.stringify('de-b'));
    const { result, rerender } = usar('a');
    expect(result.current[0]).toBe('');
    rerender({ k: 'b' });
    expect(result.current[0]).toBe('de-b');
  });

  it('sin sessionStorage sigue andando en memoria y no tira', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    const { result } = usar('a');
    expect(result.current[0]).toBe('');
    act(() => result.current[1]('en memoria'));
    expect(result.current[0]).toBe('en memoria');
  });

  it('el setter es estable entre renders', () => {
    const { result, rerender } = usar('a');
    const antes = result.current[1];
    act(() => result.current[1]('algo'));
    rerender({ k: 'a' });
    expect(result.current[1]).toBe(antes);
  });
});

describe('validadores', () => {
  it('esTexto y esBooleano', () => {
    expect(esTexto('x')).toBe(true);
    expect(esTexto(1)).toBe(false);
    expect(esBooleano(false)).toBe(true);
    expect(esBooleano('false')).toBe(false);
  });

  it('esUnoDe acepta sólo las opciones dadas', () => {
    const esVista = esUnoDe(['general', 'femenino'] as const);
    expect(esVista('femenino')).toBe(true);
    expect(esVista('otra')).toBe(false);
    expect(esVista(null)).toBe(false);
  });
});
