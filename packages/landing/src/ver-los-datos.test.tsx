import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { VerLosDatos } from './components/VerLosDatos.js';

/**
 * «Ver los datos» (`FE-75`, Fase 14): la tabla de un gráfico, plegada debajo.
 *
 * El disparador era texto plano y no se notaba que se podía tocar. Ahora se ve como un botón
 * secundario —borde, ícono de tabla, chevron que gira— y dice qué hace en cada estado. Sigue siendo
 * un `<details>` nativo: se abre con el teclado y sin JavaScript, y la tabla está en el DOM.
 */
afterEach(() => {
  cleanup();
});

const tabla = (
  <table>
    <tbody>
      <tr>
        <td>Blanco 1</td>
      </tr>
    </tbody>
  </table>
);

describe('VerLosDatos', () => {
  it('arranca plegado, con la tabla ya en el DOM', () => {
    render(<VerLosDatos>{tabla}</VerLosDatos>);

    const detalle = screen.getByText('Ver los datos en tabla').closest('details');
    expect(detalle).not.toHaveAttribute('open');
    expect(screen.getByText('Blanco 1')).toBeInTheDocument();
  });

  it('se abre y se cierra tocando el disparador', () => {
    render(<VerLosDatos>{tabla}</VerLosDatos>);
    const disparador = screen.getByText('Ver los datos en tabla').closest('summary') as HTMLElement;
    const detalle = disparador.closest('details') as HTMLDetailsElement;

    fireEvent.click(disparador);
    expect(detalle.open).toBe(true);
    fireEvent.click(disparador);
    expect(detalle.open).toBe(false);
  });

  it('el disparador se ve como un botón de 44 px, con borde', () => {
    render(<VerLosDatos>{tabla}</VerLosDatos>);
    const disparador = screen.getByText('Ver los datos en tabla').closest('summary');

    expect(disparador?.className).toContain('min-h-[44px]');
    expect(disparador?.className).toContain('border');
  });

  it('abierto dice «Ocultar la tabla»; plegado, «Ver los datos en tabla»', () => {
    render(<VerLosDatos>{tabla}</VerLosDatos>);

    // El cambio es de CSS (`group-open`): jsdom no lo aplica, así que se mira la clase.
    expect(screen.getByText('Ver los datos en tabla').className).toContain('group-open:hidden');
    expect(screen.getByText('Ocultar la tabla').className).toContain('group-open:inline');
  });
});
