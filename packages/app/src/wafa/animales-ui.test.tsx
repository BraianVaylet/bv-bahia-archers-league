import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimalesPage } from './pages/Animales.js';

/**
 * Sección «Animales» de WAFA (`FE-68`, Fase 13).
 *
 * El catálogo que alimenta el selector de animal de los blancos 3D (`BE-40`). Un animal no se
 * borra: se archiva y se puede reactivar (decisión 6). Los errores del servidor —un nombre
 * repetido— se muestran como los manda, sin traducirlos acá.
 */

type Manejador = (body: unknown) => { status?: number; json: unknown };

let rutas: Record<string, Manejador>;
let llamadas: { method: string; url: string; body: unknown }[];
let catalogo: { id: string; nombre: string; activo: boolean }[];

beforeEach(() => {
  llamadas = [];
  catalogo = [
    { id: 'a1', nombre: 'Ciervo', activo: true },
    { id: 'a2', nombre: 'Jabalí', activo: true },
    { id: 'a3', nombre: 'Oso', activo: false },
  ];
  rutas = {
    'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
    'GET /api/admin/animals': () => ({ json: { animals: catalogo } }),
  };

  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      llamadas.push({ method, url, body });

      const manejador = rutas[`${method} ${url}`];
      if (!manejador) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'no' } }), {
            status: 404,
          }),
        );
      }
      const { status = 200, json } = manejador(body);
      return Promise.resolve(new Response(JSON.stringify(json), { status }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderPantalla() {
  render(
    <MemoryRouter>
      <AnimalesPage onVolver={vi.fn()} />
    </MemoryRouter>,
  );
}

const pedidos = (method: string, url: string) =>
  llamadas.filter((l) => l.method === method && l.url === url);

describe('AnimalesPage (FE-68)', () => {
  it('lista los activos y, aparte, los archivados', async () => {
    renderPantalla();

    const activos = await screen.findByTestId('animales-activos');
    expect(
      within(activos)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringContaining('Ciervo'), expect.stringContaining('Jabalí')]);
    const archivados = screen.getByTestId('animales-archivados');
    expect(within(archivados).getByText('Oso')).toBeInTheDocument();
  });

  it('da de alta un animal y vuelve a pedir la lista', async () => {
    rutas['POST /api/admin/animals'] = (body) => {
      catalogo = [
        ...catalogo,
        { id: 'a4', nombre: (body as { nombre: string }).nombre, activo: true },
      ];
      return { status: 201, json: { animal: catalogo.at(-1) } };
    };
    renderPantalla();
    await screen.findByTestId('animales-activos');

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: '  Lobo ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

    expect(await within(screen.getByTestId('animales-activos')).findByText('Lobo')).toBeVisible();
    expect(pedidos('POST', '/api/admin/animals')[0]?.body).toEqual({ nombre: 'Lobo' });
  });

  it('un nombre repetido muestra el error del servidor y no borra lo escrito', async () => {
    rutas['POST /api/admin/animals'] = () => ({
      status: 409,
      json: { error: { code: 'ANIMAL_DUPLICATE', message: 'Ya hay un animal con ese nombre.' } },
    });
    renderPantalla();
    await screen.findByTestId('animales-activos');

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'ciervo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un animal con ese nombre.');
    expect(screen.getByLabelText('Nombre')).toHaveValue('ciervo');
  });

  it('archivar lo pasa a los archivados, y reactivar lo devuelve', async () => {
    rutas['POST /api/admin/animals/a2/archive'] = () => {
      catalogo = catalogo.map((a) => (a.id === 'a2' ? { ...a, activo: false } : a));
      return { json: { animal: catalogo[1] } };
    };
    rutas['POST /api/admin/animals/a3/restore'] = () => {
      catalogo = catalogo.map((a) => (a.id === 'a3' ? { ...a, activo: true } : a));
      return { json: { animal: catalogo[2] } };
    };
    renderPantalla();
    const activos = await screen.findByTestId('animales-activos');

    fireEvent.click(within(activos).getByRole('button', { name: 'Archivar Jabalí' }));
    await waitFor(() => {
      expect(within(screen.getByTestId('animales-archivados')).getByText('Jabalí')).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Reactivar Oso' }));
    await waitFor(() => {
      expect(within(screen.getByTestId('animales-activos')).getByText('Oso')).toBeVisible();
    });
  });

  it('renombra en el lugar', async () => {
    rutas['PATCH /api/admin/animals/a1'] = (body) => {
      catalogo = catalogo.map((a) =>
        a.id === 'a1' ? { ...a, nombre: (body as { nombre: string }).nombre } : a,
      );
      return { json: { animal: catalogo[0] } };
    };
    renderPantalla();
    const activos = await screen.findByTestId('animales-activos');

    fireEvent.click(within(activos).getByRole('button', { name: 'Renombrar Ciervo' }));
    const campo = screen.getByLabelText('Nuevo nombre de Ciervo');
    fireEvent.change(campo, { target: { value: 'Ciervo colorado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await within(activos).findByText('Ciervo colorado')).toBeVisible();
    expect(pedidos('PATCH', '/api/admin/animals/a1')[0]?.body).toEqual({
      nombre: 'Ciervo colorado',
    });
  });

  it('sin animales lo dice, y explica para qué sirven', async () => {
    catalogo = [];
    renderPantalla();

    expect(await screen.findByText(/Todavía no hay animales/)).toBeInTheDocument();
    expect(screen.getByText(/blancos 3D/)).toBeInTheDocument();
  });
});
