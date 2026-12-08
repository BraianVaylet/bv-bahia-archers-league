import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArchersPage } from './pages/Archers.js';

/**
 * Sección «Arqueros» (`FE-52`, Fase 11): todos los que tienen al menos un
 * torneo publicado, con buscador y filtro por categoría.
 */

const RUTA = '/api/public/archers';

const arqueros = [
  {
    id: 'a1',
    firstName: 'Juan',
    lastName: 'Pérez',
    category: 'raso',
    tournamentsPlayed: 5,
    lastTournamentDate: '2026-09-01T00:00:00.000Z',
  },
  {
    id: 'a2',
    firstName: 'Ana',
    lastName: 'Gómez',
    category: 'recurvo',
    tournamentsPlayed: 1,
    lastTournamentDate: '2026-05-01T00:00:00.000Z',
  },
];

let lista: unknown[];

beforeEach(() => {
  lista = arqueros;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url === RUTA
          ? new Response(JSON.stringify({ archers: lista }), { status: 200 })
          : new Response('{}', { status: 404 }),
      ),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderListado() {
  render(
    <MemoryRouter initialEntries={['/arqueros']}>
      <Routes>
        <Route path="/arqueros" element={<ArchersPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const tarjetas = () => screen.queryAllByTestId(/^arquero-/);

describe('ArchersPage', () => {
  it('lista cada arquero con su categoría y sus torneos, y lleva a su ficha', async () => {
    renderListado();

    const juan = await screen.findByTestId('arquero-a1');
    expect(juan).toHaveTextContent('Raso');
    expect(juan).toHaveTextContent('5 torneos');
    expect(within(juan).getByRole('link', { name: /Pérez, Juan/ })).toHaveAttribute(
      'href',
      '/arqueros/a1',
    );
    expect(screen.getByTestId('arquero-a2')).toHaveTextContent('1 torneo');
  });

  it('busca por nombre sin importar tildes ni mayúsculas', async () => {
    renderListado();
    await screen.findByTestId('arquero-a1');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar arquero' }), {
      target: { value: 'perez' },
    });

    expect(tarjetas().map((t) => t.getAttribute('data-testid'))).toEqual(['arquero-a1']);
  });

  it('filtra por categoría', async () => {
    renderListado();
    await screen.findByTestId('arquero-a1');

    fireEvent.change(screen.getByRole('combobox', { name: 'Categoría' }), {
      target: { value: 'recurvo' },
    });

    expect(tarjetas().map((t) => t.getAttribute('data-testid'))).toEqual(['arquero-a2']);
  });

  it('al volver al listado desde la ficha, recuerda la categoría y la búsqueda', async () => {
    render(
      <MemoryRouter initialEntries={['/arqueros']}>
        <Routes>
          <Route path="/arqueros" element={<ArchersPage />} />
          <Route path="/arqueros/:id" element={<Link to="/arqueros">Volver al listado</Link>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByTestId('arquero-a1');
    fireEvent.change(screen.getByRole('combobox', { name: 'Categoría' }), {
      target: { value: 'recurvo' },
    });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar arquero' }), {
      target: { value: 'gom' },
    });

    fireEvent.click(within(screen.getByTestId('arquero-a2')).getByRole('link'));
    fireEvent.click(await screen.findByRole('link', { name: 'Volver al listado' }));

    await screen.findByTestId('arquero-a2');
    expect(screen.getByRole('combobox', { name: 'Categoría' })).toHaveValue('recurvo');
    expect(screen.getByRole('searchbox', { name: 'Buscar arquero' })).toHaveValue('gom');
    expect(tarjetas().map((t) => t.getAttribute('data-testid'))).toEqual(['arquero-a2']);
  });

  it('una categoría recordada que ya no está en el listado no filtra', async () => {
    sessionStorage.setItem('bal:filtro:landing:arqueros:categoria', JSON.stringify('longbow'));
    renderListado();

    await screen.findByTestId('arquero-a1');
    expect(screen.getByRole('combobox', { name: 'Categoría' })).toHaveValue('');
    expect(tarjetas()).toHaveLength(2);
  });

  it('sin coincidencias lo dice, y sin arqueros también', async () => {
    renderListado();
    await screen.findByTestId('arquero-a1');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar arquero' }), {
      target: { value: 'zzz' },
    });
    expect(screen.getByText('Ningún arquero coincide con la búsqueda.')).toBeInTheDocument();

    cleanup();
    lista = [];
    renderListado();
    expect(
      await screen.findByText('Todavía no hay arqueros con torneos publicados.'),
    ).toBeInTheDocument();
  });
});
