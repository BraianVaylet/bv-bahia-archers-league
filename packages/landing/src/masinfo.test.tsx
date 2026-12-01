import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ComoSeArmaElRanking } from './components/Explicaciones.js';
import { MasInfo } from './components/MasInfo.js';
import { ComoSeJuega } from './components/portada/Secciones.js';

/**
 * «Más info» (`FE-66`, Fase 13): el texto largo de una sección, plegado debajo del corto.
 *
 * Plegado por defecto —quien ya sabe no tiene por qué leerlo de nuevo—, pero **en el DOM**: lo lee
 * el buscador y un lector de pantalla lo encuentra. Se abre con el dedo y con el teclado, y el
 * disparador llega a 44 px (regla 9).
 */
afterEach(() => {
  cleanup();
});

describe('MasInfo', () => {
  it('arranca plegado, con el contenido ya en el DOM', () => {
    render(<MasInfo>El ranking promedia los mejores torneos.</MasInfo>);

    const detalle = screen.getByText('Más info').closest('details');
    expect(detalle).not.toBeNull();
    expect(detalle).not.toHaveAttribute('open');
    expect(screen.getByText('El ranking promedia los mejores torneos.')).toBeInTheDocument();
  });

  it('se abre y se cierra tocando el disparador', () => {
    render(<MasInfo>Detalle</MasInfo>);
    const disparador = screen.getByText('Más info');
    const detalle = disparador.closest('details') as HTMLDetailsElement;

    fireEvent.click(disparador);
    expect(detalle.open).toBe(true);
    fireEvent.click(disparador);
    expect(detalle.open).toBe(false);
  });

  it('el disparador es un summary de 44 px, alcanzable con el teclado', () => {
    render(<MasInfo>Detalle</MasInfo>);
    const disparador = screen.getByText('Más info').closest('summary');

    expect(disparador).not.toBeNull();
    expect(disparador?.className).toContain('min-h-[44px]');
  });

  it('acepta otro rótulo para el disparador', () => {
    render(<MasInfo rotulo="¿Cómo se calcula?">Detalle</MasInfo>);

    expect(screen.getByText('¿Cómo se calcula?').closest('summary')).not.toBeNull();
  });
});

describe('textos de la landing (FE-66)', () => {
  it('cada paso de «Cómo se juega» tiene su detalle plegado', () => {
    render(<ComoSeJuega />);

    const pasos = screen.getAllByRole('listitem');
    expect(pasos).toHaveLength(3);
    for (const paso of pasos) {
      expect(paso.querySelector('details:not([open]) summary')).toHaveTextContent('Más info');
    }
  });

  /** El ranking promedia N torneos, con N configurable (`LEAGUE_BEST_N`): el texto no lo fija. */
  it('la explicación del ranking no escribe cuántos torneos promedia', () => {
    render(<ComoSeArmaElRanking />);

    const texto =
      screen.getByText('¿Cómo se arma el ranking?').closest('details')?.textContent ?? '';
    expect(texto).toMatch(/porcentaje/);
    expect(texto).not.toMatch(/(?:^|\s)(dos|tres|cuatro|[2-9])\s+(mejores|torneos|fechas)/);
  });
});
