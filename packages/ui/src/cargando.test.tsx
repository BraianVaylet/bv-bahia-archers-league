import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Cargando, DEMORA_DE_CARGA_MS } from './Cargando.js';
import { EsqueletoDeTabla, EsqueletoDeTarjetas } from './Esqueletos.js';

/**
 * El indicador de carga único de WAFA, WAFL y la landing (`FE-65`).
 *
 * Lo que se prueba es lo que decide si ayuda o estorba: **no aparece** en una carga rápida
 * —la caché del service worker, una lectura de IndexedDB—, dice **qué** se está cargando, se
 * anuncia a un lector de pantalla y el esqueleto no se lee como contenido.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Avanza el reloj dentro de `act`, para que el `setState` del temporizador se aplique. */
function esperar(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe('Cargando', () => {
  it('antes de la demora no muestra nada, pero la región ya existe', () => {
    render(<Cargando texto="Cargando los torneos…" />);

    // La región vive desde el primer render: un lector de pantalla sólo anuncia los cambios de
    // una región que ya conocía.
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    expect(screen.queryByText('Cargando los torneos…')).toBeNull();
  });

  it('pasada la demora dice qué se está cargando', () => {
    render(<Cargando texto="Cargando los torneos…" />);
    esperar(DEMORA_DE_CARGA_MS);

    expect(screen.getByRole('status').textContent).toContain('Cargando los torneos…');
  });

  it('la demora es corta: entre 200 y 300 ms', () => {
    expect(DEMORA_DE_CARGA_MS).toBeGreaterThanOrEqual(200);
    expect(DEMORA_DE_CARGA_MS).toBeLessThanOrEqual(300);
  });

  it('si se desmonta antes de la demora, no queda nada pendiente', () => {
    const { unmount } = render(<Cargando texto="Cargando el torneo…" />);
    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('la forma lista dibuja tarjetas fantasma ocultas para el lector', () => {
    render(<Cargando texto="Cargando el padrón…" forma="lista" filas={4} />);
    esperar(DEMORA_DE_CARGA_MS);

    const esqueleto = screen.getByTestId('esqueleto');
    expect(esqueleto.getAttribute('aria-hidden')).toBe('true');
    expect(esqueleto.children).toHaveLength(4);
  });

  it('la forma línea es sólo el texto, sin esqueleto', () => {
    render(<Cargando texto="Cargando la recaudación…" forma="linea" />);
    esperar(DEMORA_DE_CARGA_MS);

    expect(screen.queryByTestId('esqueleto')).toBeNull();
    expect(screen.getByText('Cargando la recaudación…')).toBeTruthy();
  });

  it('el pulso del esqueleto es sólo con movimiento permitido', () => {
    render(<Cargando texto="Cargando el torneo…" forma="detalle" />);
    esperar(DEMORA_DE_CARGA_MS);

    // `motion-safe:` de Tailwind: con `prefers-reduced-motion: reduce` no hay animación.
    expect(screen.getByTestId('esqueleto').className).toContain('motion-safe:animate-pulse');
  });
});

describe('Cargando · esqueletos de la landing (`FE-65`)', () => {
  it('un esqueleto propio reemplaza al de la forma', () => {
    render(<Cargando texto="Cargando…" forma="lista" esqueleto={<EsqueletoDeTabla filas={2} />} />);
    esperar(DEMORA_DE_CARGA_MS);

    expect(screen.getAllByTestId('esqueleto')).toHaveLength(1);
    expect(screen.getByTestId('esqueleto').querySelectorAll('[data-fila]')).toHaveLength(2);
  });

  it('el esqueleto propio también espera la demora', () => {
    render(<Cargando texto="Cargando…" esqueleto={<EsqueletoDeTabla filas={2} />} />);

    expect(screen.queryByTestId('esqueleto')).toBeNull();
  });

  it('la forma tabla dibuja un renglón fantasma por fila, oculto para el lector', () => {
    render(<Cargando texto="Cargando el ranking…" esqueleto={<EsqueletoDeTabla filas={5} />} />);
    esperar(DEMORA_DE_CARGA_MS);

    const esqueleto = screen.getByTestId('esqueleto');
    expect(esqueleto.getAttribute('aria-hidden')).toBe('true');
    expect(esqueleto.querySelectorAll('[data-fila]')).toHaveLength(5);
    expect(screen.getByRole('status').textContent).toContain('Cargando el ranking…');
  });

  it('la forma tarjetas es una grilla, como las listas de torneos y arqueros', () => {
    render(
      <Cargando texto="Cargando los torneos…" esqueleto={<EsqueletoDeTarjetas filas={6} />} />,
    );
    esperar(DEMORA_DE_CARGA_MS);

    const esqueleto = screen.getByTestId('esqueleto');
    expect(esqueleto.className).toContain('grid');
    expect(esqueleto.children).toHaveLength(6);
  });

  it('las formas nuevas también pulsan sólo con movimiento permitido', () => {
    for (const Forma of [EsqueletoDeTabla, EsqueletoDeTarjetas]) {
      const { unmount } = render(<Cargando texto="Cargando…" esqueleto={<Forma filas={2} />} />);
      esperar(DEMORA_DE_CARGA_MS);
      expect(screen.getByTestId('esqueleto').className).toContain('motion-safe:animate-pulse');
      unmount();
    }
  });
});
