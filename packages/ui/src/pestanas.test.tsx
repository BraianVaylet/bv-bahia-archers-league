import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Pestañas } from './Pestañas.js';

/**
 * Pestañas compartidas (`FE-56`, Fase 12): el patrón de WAI-ARIA.
 *
 * Una sola pestaña entra en el orden de `Tab` (la elegida); las flechas, Inicio
 * y Fin mueven entre pestañas y las activan. Cada pestaña apunta a su panel.
 */

afterEach(cleanup);

const OPCIONES = [
  { clave: 'puntajes', texto: 'Puntajes' },
  { clave: 'informacion', texto: 'Información' },
  { clave: 'estadisticas', texto: 'Estadísticas' },
] as const;

function Prueba({ inicial = 'puntajes' }: { readonly inicial?: string }) {
  const [elegida, setElegida] = useState(inicial);
  return (
    <>
      <Pestañas
        etiqueta="Secciones del torneo"
        idBase="torneo"
        opciones={OPCIONES}
        elegida={elegida}
        onElegir={setElegida}
      />
      <p data-testid="elegida">{elegida}</p>
    </>
  );
}

describe('Pestañas', () => {
  it('una lista de pestañas con nombre, y la elegida marcada', () => {
    render(<Prueba inicial="informacion" />);

    expect(screen.getByRole('tablist', { name: 'Secciones del torneo' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Información' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'Puntajes' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
  });

  it('cada pestaña apunta a su panel por id', () => {
    render(<Prueba />);

    const tab = screen.getByRole('tab', { name: 'Estadísticas' });
    expect(tab).toHaveAttribute('id', 'torneo-pestana-estadisticas');
    expect(tab).toHaveAttribute('aria-controls', 'torneo-panel-estadisticas');
  });

  it('sólo la elegida entra en el orden de Tab', () => {
    render(<Prueba />);

    expect(screen.getByRole('tab', { name: 'Puntajes' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Información' })).toHaveAttribute('tabindex', '-1');
  });

  it('las flechas mueven el foco y activan, dando la vuelta en los extremos', () => {
    render(<Prueba />);
    const puntajes = screen.getByRole('tab', { name: 'Puntajes' });

    fireEvent.keyDown(puntajes, { key: 'ArrowRight' });
    expect(screen.getByTestId('elegida')).toHaveTextContent('informacion');
    expect(screen.getByRole('tab', { name: 'Información' })).toHaveFocus();

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Información' }), { key: 'ArrowLeft' });
    fireEvent.keyDown(puntajes, { key: 'ArrowLeft' });
    expect(screen.getByTestId('elegida')).toHaveTextContent('estadisticas');
  });

  it('Inicio y Fin van a la primera y a la última', () => {
    render(<Prueba inicial="informacion" />);
    const info = screen.getByRole('tab', { name: 'Información' });

    fireEvent.keyDown(info, { key: 'End' });
    expect(screen.getByTestId('elegida')).toHaveTextContent('estadisticas');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Estadísticas' }), { key: 'Home' });
    expect(screen.getByTestId('elegida')).toHaveTextContent('puntajes');
  });

  it('un clic elige', () => {
    render(<Prueba />);

    fireEvent.click(screen.getByRole('tab', { name: 'Estadísticas' }));
    expect(screen.getByTestId('elegida')).toHaveTextContent('estadisticas');
  });
});
