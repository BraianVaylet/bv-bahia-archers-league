import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LeyendaDeAnillos } from './components/LeyendaDeAnillos.js';

/**
 * Leyenda del 1er y 2do anillo (`FE-49`, decisión 9 de la Fase 11).
 *
 * Los términos son nuevos para el arquero: «X» y «10» los conocía, «1er anillo»
 * no. La leyenda se arma desde `SCORING` vía `tokensDeAnillo`, así que ningún
 * valor está escrito a mano acá ni en el componente.
 */

afterEach(cleanup);

const fila = (modalidad: string) => screen.getByRole('row', { name: new RegExp(`^${modalidad}`) });

describe('LeyendaDeAnillos', () => {
  it('se abre desde una pregunta', () => {
    render(<LeyendaDeAnillos modalidades={['campo']} />);
    expect(screen.getByText('¿Qué es el 1er y el 2do anillo?')).toBeInTheDocument();
  });

  it('muestra una fila por modalidad del torneo, con lo que cae en cada anillo', () => {
    render(<LeyendaDeAnillos modalidades={['campo', '3d']} />);

    expect(
      within(fila('Campo'))
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['6', '5']);
    expect(
      within(fila('3D'))
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['11', '10']);
    expect(screen.queryByRole('row', { name: /^18 m/ })).not.toBeInTheDocument();
  });

  it('en 18 m la X y el 10 son 1er anillo, y avisa que la X se cuenta aparte', () => {
    render(<LeyendaDeAnillos modalidades={['sala']} />);

    expect(
      within(fila('18 m'))
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['X o 10', '9']);
    expect(screen.getByTestId('nota-x')).toHaveTextContent(/sólo existe en 18 m y aire libre/);
  });

  it('sin blancos de 18 m ni aire libre no habla de la X', () => {
    render(<LeyendaDeAnillos modalidades={['campo', '3d']} />);
    expect(screen.queryByTestId('nota-x')).not.toBeInTheDocument();
  });
});
