import { SCORING } from '@bal/shared';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GraficoDelRecorrido, type PuntoDelRecorrido } from './GraficoDelRecorrido.js';
import { COLOR_DE_MODALIDAD } from './paleta.js';

/**
 * Gráfico del recorrido (`FE-51`, decisión 7 de la Fase 11; `FE-59`, Fase 12).
 *
 * Barras: el % de cada blanco, **pintadas por modalidad**. Línea (opcional): el
 * % acumulado, en tinta neutra punteada para no confundirse con ninguna
 * modalidad. Las dos en el mismo eje (0-100 %). El orden es el que le pasan.
 */

afterEach(cleanup);

const puntos: PuntoDelRecorrido[] = [
  { index: 5, modality: 'campo', pct: 83.33, pctAcumulado: 83.33 },
  { index: 6, modality: '3d', pct: 50, pctAcumulado: 66.67 },
  { index: 1, modality: 'sala', pct: 100, pctAcumulado: 77.78 },
];

/** Los del torneo: sin acumulado, y un blanco que nadie tiró. */
const delTorneo: PuntoDelRecorrido[] = [
  { index: 1, modality: '3d', pct: 62.5 },
  { index: 2, modality: '3d', pct: null },
  { index: 3, modality: 'campo', pct: 40 },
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

  it('tiene leyenda de la línea y una descripción para lector de pantalla', () => {
    render(<GraficoDelRecorrido puntos={puntos} />);

    expect(screen.getByText('% acumulado')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /3 blancos.*termina en 77.78%/ })).toBeInTheDocument();
  });

  it('sin blancos tirados no dibuja nada', () => {
    const { container } = render(<GraficoDelRecorrido puntos={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  describe('FE-59: barras por modalidad', () => {
    it('cada barra lleva el color de su modalidad, en los dos temas', () => {
      render(<GraficoDelRecorrido puntos={puntos} />);

      const [campo, tresD] = screen.getAllByTestId('barra-de-blanco');
      expect(campo).toHaveAttribute('data-chip', 'modalidad');
      expect(campo?.getAttribute('style')).toContain(COLOR_DE_MODALIDAD.campo.claro);
      expect(campo?.getAttribute('style')).toContain(COLOR_DE_MODALIDAD.campo.oscuro);
      expect(tresD?.getAttribute('style')).toContain(COLOR_DE_MODALIDAD['3d'].claro);
    });

    it('la leyenda nombra, con su ícono, sólo las modalidades que aparecen', () => {
      render(<GraficoDelRecorrido puntos={delTorneo} />);

      const leyenda = screen.getByTestId('leyenda-del-recorrido');
      const items = within(leyenda).getAllByRole('listitem');
      expect(items.map((i) => i.textContent)).toEqual([SCORING.campo.label, SCORING['3d'].label]);
      for (const i of items) expect(i.querySelector('svg')).not.toBeNull();
    });

    it('sin acumulado no hay línea ni su leyenda', () => {
      const { container } = render(<GraficoDelRecorrido puntos={delTorneo} />);

      expect(container.querySelector('polyline')).toBeNull();
      expect(screen.queryByText('% acumulado')).toBeNull();
    });

    it('un blanco sin % queda en su lugar, sin barra, y lo dice', () => {
      render(<GraficoDelRecorrido puntos={delTorneo} />);

      const barras = screen.getAllByTestId('barra-de-blanco');
      expect(barras).toHaveLength(3);
      expect(barras[1]?.querySelector('path')).toBeNull();
      expect(screen.getByText('Blanco 2 · 3D: sin tirar')).toBeInTheDocument();
    });

    it('la línea del acumulado no usa un color de serie: tinta neutra punteada', () => {
      const { container } = render(<GraficoDelRecorrido puntos={puntos} />);

      const linea = container.querySelector('polyline');
      expect(linea).toHaveAttribute('stroke', 'var(--ink)');
      expect(linea).toHaveAttribute('stroke-dasharray');
    });
  });

  /**
   * `FE-76`, decisiones 7 y 8 de la Fase 14: el promedio de su categoría, blanco a blanco, sobre el
   * mismo eje. Línea continua de tinta apagada, para no confundirse con el acumulado (punteado).
   */
  describe('la línea de referencia (promedio de la categoría)', () => {
    const conReferencia: PuntoDelRecorrido[] = [
      { index: 5, modality: 'campo', pct: 83.33, pctAcumulado: 83.33, pctReferencia: 70 },
      { index: 6, modality: '3d', pct: 50, pctAcumulado: 66.67, pctReferencia: null },
      { index: 1, modality: 'sala', pct: 100, pctAcumulado: 77.78, pctReferencia: 90 },
      { index: 2, modality: 'sala', pct: 40, pctAcumulado: 68.33, pctReferencia: 60 },
    ];

    it('sin referencia, el gráfico es el de siempre: una sola línea', () => {
      const { container } = render(<GraficoDelRecorrido puntos={puntos} />);

      expect(container.querySelectorAll('polyline')).toHaveLength(1);
      expect(screen.queryByTestId('linea-de-referencia')).toBeNull();
    });

    it('con referencia hay una segunda línea, continua y en tinta apagada, nombrada en la leyenda', () => {
      render(
        <GraficoDelRecorrido puntos={conReferencia} rotuloDeReferencia="Promedio de Recurvo" />,
      );

      const tramos = screen.getAllByTestId('linea-de-referencia');
      for (const t of tramos) {
        expect(t).toHaveAttribute('stroke', 'var(--ink-muted)');
        expect(t).not.toHaveAttribute('stroke-dasharray');
      }
      expect(
        within(screen.getByTestId('grafico-recorrido')).getByText('Promedio de Recurvo'),
      ).toBeInTheDocument();
    });

    it('un blanco sin promedio corta la línea en dos tramos', () => {
      render(<GraficoDelRecorrido puntos={conReferencia} rotuloDeReferencia="Promedio" />);

      // [5] | [1, 2]: el 6 no tiene promedio. Un tramo de un solo punto es sólo su marca.
      expect(screen.getAllByTestId('linea-de-referencia')).toHaveLength(1);
      expect(screen.getAllByTestId('marca-de-referencia')).toHaveLength(3);
    });

    it('cada blanco dice su promedio al pasar el mouse', () => {
      render(
        <GraficoDelRecorrido puntos={conReferencia} rotuloDeReferencia="Promedio de Recurvo" />,
      );

      expect(
        screen.getByText('Blanco 1 · 18 m: 100% · acumulado 77.78% · Promedio de Recurvo 90%'),
      ).toBeInTheDocument();
    });

    it('la descripción cuenta en cuántos blancos quedó arriba del promedio', () => {
      render(
        <GraficoDelRecorrido puntos={conReferencia} rotuloDeReferencia="Promedio de Recurvo" />,
      );

      // Arriba en el 5 y el 1; abajo en el 2; el 6 no tiene con qué compararse.
      expect(screen.getByRole('img').getAttribute('aria-label')).toContain(
        'Comparado con Promedio de Recurvo: quedó por arriba en 2 de 3 blancos.',
      );
    });
  });
});
