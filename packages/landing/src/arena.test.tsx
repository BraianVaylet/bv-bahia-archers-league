import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArenaPage } from './pages/Arena.js';
import { ScorecardPage } from './pages/Scorecard.js';
import { TournamentPage } from './pages/Tournaments.js';

/**
 * Arena (`FE-82`..`FE-84`, Fase 15): dos arqueros del mismo torneo, cara a cara.
 *
 * Se simula el fetch a nivel de red, como en `scorecard.test.tsx`: así el test también cubre que la
 * pantalla pegue al detalle del torneo y a las dos tarjetas públicas.
 */

const DETALLE = '/api/public/tournaments/t1';
const TARJETA = (p: string) => `/api/public/tournaments/t1/participants/${p}`;

let respuestas: Record<string, { status?: number; json: unknown }>;

beforeEach(() => {
  respuestas = {};
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const r = respuestas[url];
      if (!r) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { message: 'No se encontró lo que buscabas.' } }), {
            status: 404,
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify(r.json), { status: r.status ?? 200 }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const resultado = (id: string, lastName: string, category: string) => ({
  id,
  firstName: 'Ana',
  lastName,
  category,
  total: 0,
  normalizedPct: 0,
  firstRingCount: 0,
  secondRingCount: 0,
  xCount: 0,
  mCount: 0,
});

function detalle(o: Record<string, unknown> = {}) {
  return {
    tournament: {
      id: 't1',
      name: '3ª fecha',
      date: '2026-08-08',
      description: '',
      status: 'publicado',
      payment: { required: false, amount: 0 },
      targets: [],
      maxPossibleScore: 44,
      patrols: [],
      results: [
        resultado('p1', 'Pérez', 'recurvo'),
        resultado('p2', 'Gómez', 'recurvo'),
        resultado('p3', 'Díaz', 'compuesto'),
      ],
      ...o,
    },
  };
}

const flecha = (token: string, value: number) => ({ token, value });

/** Dos blancos 3D de dos flechas: máximo 22 cada uno. */
function tarjeta(lastName: string, o: Record<string, unknown> = {}) {
  return {
    scorecard: {
      tournament: { id: 't1', name: '3ª fecha', date: '2026-08-08' },
      archer: { firstName: 'Ana', lastName, category: 'recurvo', stake: 'azul' },
      total: 29,
      maxTotal: 44,
      normalizedPct: 65.91,
      xCount: 0,
      mCount: 1,
      firstRingCount: 1,
      secondRingCount: 1,
      startTargetIndex: 1,
      rows: [
        {
          index: 1,
          modality: '3d',
          arrows: [flecha('11', 11), flecha('8', 8)],
          total: 19,
          maxTotal: 22,
        },
        {
          index: 2,
          modality: '3d',
          arrows: [flecha('10', 10), flecha('M', 0)],
          total: 10,
          maxTotal: 22,
        },
      ],
      ...o,
    },
  };
}

function DondeEstoy() {
  const { search } = useLocation();
  return <output data-testid="busqueda">{search}</output>;
}

function renderArena(ruta = '/torneos/t1/arena') {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route
          path="/torneos/:id/arena"
          element={
            <>
              <ArenaPage />
              <DondeEstoy />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

const selectorA = () => screen.findByRole('combobox', { name: 'Arquero A' });
const selectorB = () => screen.getByRole('combobox', { name: 'Arquero B' });

describe('Arena: los selectores', () => {
  it('un torneo sin publicar no ofrece comparar', async () => {
    respuestas[DETALLE] = { json: detalle({ status: 'en_proceso', results: undefined }) };
    renderArena();

    expect(await screen.findByTestId('arena-sin-publicar')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('B lista sólo a los de la categoría de A, sin A', async () => {
    respuestas[DETALLE] = { json: detalle() };
    renderArena();

    fireEvent.change(await selectorA(), { target: { value: 'p1' } });

    const opciones = within(selectorB())
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(opciones).toEqual(['Elegí un arquero', 'Gómez, Ana']);
  });

  it('si A cambia de categoría, B se vacía', async () => {
    respuestas[DETALLE] = { json: detalle() };
    renderArena();

    fireEvent.change(await selectorA(), { target: { value: 'p1' } });
    fireEvent.change(selectorB(), { target: { value: 'p2' } });
    fireEvent.change(await selectorA(), { target: { value: 'p3' } });

    expect(selectorB()).toHaveValue('');
  });

  it('en una categoría con un solo arquero, B lo dice y «Comparar» no se habilita', async () => {
    respuestas[DETALLE] = { json: detalle() };
    renderArena();

    fireEvent.change(await selectorA(), { target: { value: 'p3' } });

    expect(selectorB()).toBeDisabled();
    expect(within(selectorB()).getByRole('option')).toHaveTextContent('Nadie más en Compuesto');
    expect(screen.getByRole('button', { name: 'Comparar' })).toBeDisabled();
  });

  it('«Comparar» escribe los dos en la URL y compara', async () => {
    respuestas[DETALLE] = { json: detalle() };
    respuestas[TARJETA('p1')] = { json: tarjeta('Pérez') };
    respuestas[TARJETA('p2')] = { json: tarjeta('Gómez') };
    renderArena();

    fireEvent.change(await selectorA(), { target: { value: 'p1' } });
    fireEvent.change(selectorB(), { target: { value: 'p2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Comparar' }));

    expect(screen.getByTestId('busqueda')).toHaveTextContent('?a=p1&b=p2');
    expect(await screen.findByTestId('duelo')).toBeInTheDocument();
  });
});

describe('Arena: la URL', () => {
  it('abrir con los dos en la URL ya compara', async () => {
    respuestas[DETALLE] = { json: detalle() };
    respuestas[TARJETA('p1')] = { json: tarjeta('Pérez') };
    respuestas[TARJETA('p2')] = { json: tarjeta('Gómez') };
    renderArena('/torneos/t1/arena?a=p1&b=p2');

    expect(await screen.findByTestId('duelo')).toBeInTheDocument();
    expect(await selectorA()).toHaveValue('p1');
    expect(selectorB()).toHaveValue('p2');
  });

  it('un B de otra categoría se descarta con aviso, sin comparar', async () => {
    respuestas[DETALLE] = { json: detalle() };
    renderArena('/torneos/t1/arena?a=p1&b=p3');

    expect(await screen.findByTestId('aviso-de-arena')).toHaveTextContent(
      'Díaz, Ana es de Compuesto',
    );
    expect(screen.queryByTestId('duelo')).not.toBeInTheDocument();
    expect(selectorB()).toHaveValue('');
  });

  it('un id que no es del torneo no rompe la página', async () => {
    respuestas[DETALLE] = { json: detalle() };
    renderArena('/torneos/t1/arena?a=cualquiera&b=p2');

    expect(await screen.findByTestId('aviso-de-arena')).toHaveTextContent('arquero A del link');
    expect(await selectorA()).toHaveValue('');
  });

  it('si una tarjeta no llega, dice de quién y ofrece reintentar', async () => {
    respuestas[DETALLE] = { json: detalle() };
    respuestas[TARJETA('p1')] = { json: tarjeta('Pérez') };
    respuestas[TARJETA('p2')] = { status: 500, json: { error: { message: 'Error' } } };
    renderArena('/torneos/t1/arena?a=p1&b=p2');

    expect(await screen.findByRole('alert')).toHaveTextContent('La tarjeta de Ana Gómez');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.queryByTestId('duelo')).not.toBeInTheDocument();
  });
});

describe('Arena: la comparación', () => {
  async function comparar() {
    respuestas[DETALLE] = { json: detalle() };
    // Pérez: 29 (65,91 %), 1 M. Gómez: 40 (90,91 %), 0 M.
    respuestas[TARJETA('p1')] = { json: tarjeta('Pérez') };
    respuestas[TARJETA('p2')] = {
      json: tarjeta('Gómez', {
        total: 40,
        normalizedPct: 90.91,
        mCount: 0,
        firstRingCount: 2,
        secondRingCount: 0,
        rows: [
          {
            index: 1,
            modality: '3d',
            arrows: [flecha('10', 10), flecha('10', 10)],
            total: 20,
            maxTotal: 22,
          },
          {
            index: 2,
            modality: '3d',
            arrows: [flecha('10', 10), flecha('10', 10)],
            total: 20,
            maxTotal: 22,
          },
        ],
      }),
    };
    renderArena('/torneos/t1/arena?a=p1&b=p2');
    return screen.findByTestId('duelo');
  }

  it('cada fila marca a quien quedó arriba, con una frase para el lector de pantalla', async () => {
    const duelo = await comparar();

    const puntaje = duelo.querySelector('[data-clave="puntaje"]') as HTMLElement;
    expect(puntaje).toHaveAttribute('data-mejor', 'b');
    expect(within(puntaje).getByText(/Mejor: Ana Gómez/)).toBeInTheDocument();
    // `M`: menos es mejor.
    expect(duelo.querySelector('[data-clave="m"]')).toHaveAttribute('data-mejor', 'b');
    // 2°: Pérez tiene 1, Gómez 0.
    expect(duelo.querySelector('[data-clave="segundo"]')).toHaveAttribute('data-mejor', 'a');
  });

  it('sin blancos de 18 m ni aire libre no hay fila de X', async () => {
    const duelo = await comparar();

    expect(duelo.querySelector('[data-clave="x"]')).toBeNull();
  });

  it('el marcador cuenta las filas que ganó cada uno', async () => {
    await comparar();

    const marcador = screen.getByTestId('marcador-texto');
    // Pérez: 2°. Gómez: puntaje, %, Máx, M, el más fácil y el más difícil. Sin X ni modalidades.
    expect(marcador).toHaveTextContent(/Ana Pérez quedó arriba en 1 de 7 comparaciones/);
    expect(marcador).toHaveTextContent(/Ana Gómez, en 6/);
  });

  it('blanco a blanco: una fila por blanco y el conteo', async () => {
    await comparar();

    const seccion = screen.getByTestId('blanco-a-blanco');
    expect(seccion).toHaveTextContent('Ana Pérez ganó 0 blancos; Ana Gómez, 2; sin empates.');
    expect(within(screen.getByTestId('tabla-blanco-a-blanco')).getAllByRole('row')).toHaveLength(3);
  });

  it('la carrera: dos líneas nombradas en la leyenda y quién fue adelante', async () => {
    await comparar();

    const seccion = screen.getByTestId('la-carrera');
    // Pérez 86,36 % → 65,91 %; Gómez 90,91 % → 90,91 %: Gómez adelante en los dos.
    expect(seccion).toHaveTextContent(
      'Ana Pérez fue adelante en 0 de 2 blancos; Ana Gómez, en 2; sin empates.',
    );
    expect(
      within(screen.getByTestId('leyenda-de-la-carrera')).getAllByRole('listitem'),
    ).toHaveLength(2);
    expect(screen.getByTestId('grafico-de-la-carrera')).toHaveAccessibleName(
      /La carrera\. Ana Pérez fue adelante/,
    );
    expect(within(screen.getByTestId('tabla-de-la-carrera')).getAllByRole('row')).toHaveLength(3);
  });

  it('flechas lado a lado: plegado, con las flechas de los dos y quién ganó cada blanco', async () => {
    await comparar();

    const seccion = screen.getByTestId('flechas-lado-a-lado');
    expect(seccion.querySelector('details')).not.toHaveAttribute('open');
    const blanco1 = screen.getByTestId('flechas-blanco-1');
    // Blanco 1: Pérez 19 (11, 8), Gómez 20 (10, 10).
    expect(blanco1).toHaveAttribute('data-mejor', 'b');
    expect(
      within(blanco1).getByRole('list', { name: 'Flechas de Ana Pérez' }).children,
    ).toHaveLength(2);
    expect(
      within(blanco1).getByRole('list', { name: 'Flechas de Ana Gómez' }).children,
    ).toHaveLength(2);
    expect(within(blanco1).getByText('Lo ganó Ana Gómez.')).toBeInTheDocument();
  });

  it('flechas lado a lado: seis flechas de aire libre por lado entran en su columna', async () => {
    const seis = (t: string) => Array.from({ length: 6 }, () => flecha(t, Number(t)));
    const filas = (t: string) => [
      { index: 1, modality: 'aire_libre', arrows: seis(t), total: 6 * Number(t), maxTotal: 60 },
    ];
    respuestas[DETALLE] = { json: detalle() };
    respuestas[TARJETA('p1')] = { json: tarjeta('Pérez', { rows: filas('9') }) };
    respuestas[TARJETA('p2')] = { json: tarjeta('Gómez', { rows: filas('8') }) };
    renderArena('/torneos/t1/arena?a=p1&b=p2');

    const blanco1 = await screen.findByTestId('flechas-blanco-1');
    const lista = within(blanco1).getByRole('list', { name: 'Flechas de Ana Pérez' });
    expect(lista.children).toHaveLength(6);
    // Se parten en renglones: nunca empujan la columna de al lado.
    expect(lista).toHaveClass('flex-wrap');
    expect(blanco1).toHaveAttribute('data-mejor', 'a');
  });

  it('el título de la pestaña dice quiénes y dónde', async () => {
    await comparar();

    expect(document.title).toContain('Pérez vs. Gómez · 3ª fecha');
  });
});

describe('Arena: los accesos (FE-85)', () => {
  function renderEn(ruta: string, path: string, pagina: ReactNode) {
    render(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path={path} element={pagina} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('la página de un torneo publicado lleva a Arena', async () => {
    respuestas[DETALLE] = { json: detalle() };
    renderEn('/torneos/t1', '/torneos/:id', <TournamentPage />);

    expect(await screen.findByTestId('acceso-arena')).toHaveAttribute('href', '/torneos/t1/arena');
  });

  it('un torneo sin publicar no ofrece Arena', async () => {
    respuestas[DETALLE] = { json: detalle({ status: 'en_proceso', results: undefined }) };
    renderEn('/torneos/t1', '/torneos/:id', <TournamentPage />);

    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByTestId('acceso-arena')).not.toBeInTheDocument();
  });

  it('«Comparar con…» de la tarjeta abre Arena con ese arquero como A', async () => {
    respuestas[TARJETA('p1')] = { json: tarjeta('Pérez') };
    renderEn(
      '/torneos/t1/participantes/p1',
      '/torneos/:id/participantes/:participantId',
      <ScorecardPage />,
    );

    expect(await screen.findByTestId('comparar-con')).toHaveAttribute(
      'href',
      '/torneos/t1/arena?a=p1',
    );
  });
});
