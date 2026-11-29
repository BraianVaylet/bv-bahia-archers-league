import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GraficoDelRecorrido, type PuntoDelRecorrido } from './GraficoDelRecorrido.js';

/**
 * Gráfico del recorrido de un arquero (`FE-51`, decisión 7 de la Fase 11).
 *
 * Barras: el % de cada blanco. Línea: el % acumulado. Los dos en el mismo eje
 * (0-100 %): nunca dos escalas. El orden es el que le pasan, que es el de tiro.
 */

afterEach(cleanup);

const puntos: PuntoDelRecorrido[] = [
  { index: 5, etiqueta: 'Campo', pct: 83.33, pctAcumulado: 83.33 },
  { index: 6, etiqueta: '3D', pct: 50, pctAcumulado: 66.67 },
  { index: 1, etiqueta: '18 m', pct: 100, pctAcumulado: 77.78 },
];

describe('GraficoDelRecorrido', () => {
  it('dibuja una barra por blanco, en el orden recibido, rotulada con su número', () => {
    render(<GraficoDelRecorrido puntos={puntos} />);

    const barras = screen.getAllByTestId('barra-de-blanco');
    expect(barras.map((b) => b.getAttribute('data-blanco'))).toEqual(['5', '6', '1']);
  });

  it('cada blanco explica su dato al pasar el mouse', () => {
    render(<GraficoDelRecorrido puntos={puntos} />);
    expect(screen.getByText('Blanco 6 · 3D: 50% · acumulado 66.67%')).toBeInTheDocument();
  });

  it('tiene leyenda de las dos series y una descripción para lector de pantalla', () => {
    render(<GraficoDelRecorrido puntos={puntos} />);

    expect(screen.getByText('% del blanco')).toBeInTheDocument();
    expect(screen.getByText('% acumulado')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /3 blancos.*termina en 77.78%/ })).toBeInTheDocument();
  });

  it('sin blancos tirados no dibuja nada', () => {
    const { container } = render(<GraficoDelRecorrido puntos={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
