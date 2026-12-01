import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PasoRecorrido } from './crear/PasoRecorrido.js';
import { PasoRevision } from './crear/PasoRevision.js';
import { type BlancoBorrador, blancoNuevo, borradorVacio } from './wizard.js';

/**
 * Cara, distancia y animal al armar el recorrido (`FE-69`, Fase 13).
 *
 * Campo: cara y tipo de distancia. 3D: el animal, de los activos del catálogo (más el que el blanco
 * ya tenga, aunque se haya archivado). «Aplicar a todos» para no cargar blanco por blanco.
 */

type Manejador = () => { status?: number; json: unknown };
let rutas: Record<string, Manejador>;
let ultimo: BlancoBorrador[];

const CATALOGO = [
  { id: 'a1', nombre: 'Ciervo', activo: true },
  { id: 'a2', nombre: 'Jabalí', activo: true },
  { id: 'a3', nombre: 'Oso', activo: false },
];

beforeEach(() => {
  rutas = { 'GET /api/admin/animals': () => ({ json: { animals: CATALOGO } }) };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const manejador = rutas[`${init?.method ?? 'GET'} ${url}`];
      if (!manejador) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { message: 'no' } }), { status: 404 }),
        );
      }
      const { status = 200, json } = manejador();
      return Promise.resolve(new Response(JSON.stringify(json), { status }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** `PasoRecorrido` es controlado: el arnés guarda el estado, como el wizard. */
function Arnes({ inicial }: { readonly inicial: BlancoBorrador[] }) {
  const [blancos, setBlancos] = useState(inicial);
  ultimo = blancos;
  return <PasoRecorrido blancos={blancos} onCambio={setBlancos} />;
}

const elegir = (etiqueta: string, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });

describe('PasoRecorrido · cara, distancia y animal (FE-69)', () => {
  it('un blanco de campo tiene cara y distancia; uno de sala, ninguno de los tres', () => {
    render(<Arnes inicial={[blancoNuevo(1, 'campo'), blancoNuevo(2, 'sala')]} />);

    elegir('Cara del blanco 1', 'triple');
    elegir('Distancia del blanco 1', 'desconocida');

    expect(ultimo[0]).toMatchObject({ cara: 'triple', tipoDeDistancia: 'desconocida' });
    const sala = screen.getByTestId('blanco-2');
    expect(within(sala).queryByLabelText(/Cara|Distancia|Animal/)).toBeNull();
  });

  it('un 3D elige el animal entre los activos, y guarda su nombre para mostrarlo', async () => {
    render(<Arnes inicial={[blancoNuevo(1, '3d')]} />);

    const selector = await screen.findByLabelText('Animal del blanco 1');
    await within(selector).findByRole('option', { name: 'Ciervo' });
    expect(within(selector).queryByRole('option', { name: /Oso/ })).toBeNull();

    elegir('Animal del blanco 1', 'a2');
    expect(ultimo[0]?.animal).toEqual({ id: 'a2', nombre: 'Jabalí' });

    elegir('Animal del blanco 1', '');
    expect(ultimo[0]?.animal).toBeNull();
  });

  it('el animal que el blanco ya tenía se ve aunque esté archivado', async () => {
    render(<Arnes inicial={[{ ...blancoNuevo(1, '3d'), animal: { id: 'a3', nombre: 'Oso' } }]} />);

    const selector = await screen.findByLabelText('Animal del blanco 1');
    expect(selector).toHaveValue('a3');
    expect(within(selector).getByRole('option', { name: 'Oso (archivado)' })).toBeInTheDocument();
  });

  it('sin animales en el catálogo, lo dice', async () => {
    rutas['GET /api/admin/animals'] = () => ({ json: { animals: [] } });
    render(<Arnes inicial={[blancoNuevo(1, '3d')]} />);

    expect(await screen.findByText(/No hay animales cargados/)).toBeInTheDocument();
  });

  it('cambiar de campo a 3D borra la cara', () => {
    render(<Arnes inicial={[{ ...blancoNuevo(1, 'campo'), cara: '40' }]} />);

    elegir('Modalidad', '3d');

    expect(ultimo[0]).toMatchObject({ modality: '3d', cara: null, tipoDeDistancia: null });
  });

  it('«aplicar a todos» pone la misma cara y distancia en todos los de campo', () => {
    render(
      <Arnes inicial={[blancoNuevo(1, 'campo'), blancoNuevo(2, '3d'), blancoNuevo(3, 'campo')]} />,
    );

    const todos = screen.getByTestId('aplicar-a-campo');
    fireEvent.change(within(todos).getByLabelText('Cara'), { target: { value: '60' } });
    fireEvent.change(within(todos).getByLabelText('Distancia'), { target: { value: 'conocida' } });
    fireEvent.click(
      within(todos).getByRole('button', { name: /Aplicar a los 2 blancos de campo/ }),
    );

    expect(ultimo.map((b) => b.cara)).toEqual(['60', null, '60']);
    expect(ultimo.map((b) => b.tipoDeDistancia)).toEqual(['conocida', null, 'conocida']);
  });

  it('«aplicar a todos» pone el mismo animal en todos los 3D', async () => {
    render(
      <Arnes inicial={[blancoNuevo(1, '3d'), blancoNuevo(2, '3d'), blancoNuevo(3, 'sala')]} />,
    );

    const todos = await screen.findByTestId('aplicar-a-3d');
    const selector = within(todos).getByLabelText('Animal');
    await within(selector).findByRole('option', { name: 'Ciervo' });
    fireEvent.change(selector, { target: { value: 'a1' } });
    fireEvent.click(within(todos).getByRole('button', { name: /Aplicar a los 2 blancos 3D/ }));

    expect(ultimo.map((b) => b.animal?.nombre ?? null)).toEqual(['Ciervo', 'Ciervo', null]);
  });

  it('con un solo blanco de una modalidad no ofrece «aplicar a todos»', () => {
    render(<Arnes inicial={[blancoNuevo(1, 'campo'), blancoNuevo(2, 'sala')]} />);

    expect(screen.queryByTestId('aplicar-a-campo')).toBeNull();
  });
});

describe('PasoRevision · cara, distancia y animal (FE-69)', () => {
  it('cada blanco del resumen dice sus datos', () => {
    render(
      <PasoRevision
        borrador={{
          ...borradorVacio(),
          blancos: [
            { ...blancoNuevo(1, '3d'), animal: { id: 'a1', nombre: 'Ciervo' } },
            { ...blancoNuevo(2, 'campo'), cara: 'triple', tipoDeDistancia: 'conocida' },
            blancoNuevo(3, 'sala'),
          ],
        }}
        onIrA={vi.fn()}
      />,
    );

    const blancos = screen.getByTestId('revision-blancos');
    expect(within(blancos).getByText(/1\. 3D ×2 · Ciervo/)).toBeInTheDocument();
    expect(
      within(blancos).getByText(/2\. Campo ×3 · Triple spot · Distancia conocida/),
    ).toBeInTheDocument();
    expect(within(blancos).getByText(/^3\. 18 m ×3$/)).toBeInTheDocument();
  });
});
