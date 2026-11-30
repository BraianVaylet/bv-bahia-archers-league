import { cleanup, render, screen } from '@testing-library/react';
import type React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArcherPage } from './pages/Archer.js';
import { ArchersPage } from './pages/Archers.js';
import { HomePage } from './pages/Home.js';
import { RankingPage } from './pages/Ranking.js';
import { ScorecardPage } from './pages/Scorecard.js';
import { TournamentPage, TournamentsPage } from './pages/Tournaments.js';

/**
 * Estados de carga de la landing (`FE-65`).
 *
 * En producción cada consulta a Mongo cuesta ~190 ms y una página hace varias: antes se veía un
 * «Cargando…» gris suelto. Ahora cada espera dice **qué** está cargando y dibuja un esqueleto con
 * la forma de lo que llega —tarjetas, tabla, detalle—, así nada salta cuando llegan los datos.
 *
 * Todas las respuestas quedan colgadas (salvo las que la página necesita para *empezar* a pedir):
 * es la única forma de mirar el estado intermedio. El indicador espera 250 ms antes de aparecer
 * (una carga rápida no parpadea), por eso se busca con `findBy`.
 */

/** Rutas que sí responden; el resto no responde nunca. */
let responden: Record<string, unknown>;

beforeEach(() => {
  responden = {};
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (Object.hasOwn(responden, url)) {
        return Promise.resolve(new Response(JSON.stringify(responden[url]), { status: 200 }));
      }
      return new Promise(() => {});
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderEn(elemento: React.ReactNode, ruta: string, patron: string) {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path={patron} element={elemento} />
      </Routes>
    </MemoryRouter>,
  );
}

/** El indicador con su texto y su esqueleto, oculto para el lector de pantalla. */
async function esperarCarga(texto: string) {
  const mensaje = await screen.findByText(texto);
  const region = mensaje.closest('[role="status"]');
  expect(region).not.toBeNull();
  const esqueleto = region?.querySelector('[data-testid="esqueleto"]');
  expect(esqueleto?.getAttribute('aria-hidden')).toBe('true');
  return esqueleto as HTMLElement;
}

const TEMPORADA = { id: 's1', name: 'Liga 2026', status: 'activa' };

describe('Carga de la landing (`FE-65`)', () => {
  it('nadie dice «Cargando…» a secas', async () => {
    renderEn(<TournamentsPage />, '/torneos', '/torneos');
    await esperarCarga('Cargando los torneos…');

    expect(screen.queryByText('Cargando…')).toBeNull();
  });

  it('el listado de torneos dibuja la grilla de tarjetas', async () => {
    renderEn(<TournamentsPage />, '/torneos', '/torneos');

    const esqueleto = await esperarCarga('Cargando los torneos…');
    expect(esqueleto.className).toContain('grid');
  });

  it('el detalle del torneo dibuja la forma de un detalle', async () => {
    renderEn(<TournamentPage />, '/torneos/t1', '/torneos/:id');

    await esperarCarga('Cargando el torneo…');
  });

  it('la tarjeta del arquero dice que carga la tarjeta', async () => {
    renderEn(
      <ScorecardPage />,
      '/torneos/t1/participantes/p1',
      '/torneos/:id/participantes/:participantId',
    );

    await esperarCarga('Cargando la tarjeta…');
  });

  it('el listado de arqueros dibuja la grilla de tarjetas', async () => {
    renderEn(<ArchersPage />, '/arqueros', '/arqueros');

    const esqueleto = await esperarCarga('Cargando los arqueros…');
    expect(esqueleto.className).toContain('grid');
  });

  it('la ficha del arquero dice que carga la ficha', async () => {
    renderEn(<ArcherPage />, '/arqueros/a1', '/arqueros/:id');

    await esperarCarga('Cargando la ficha…');
  });

  it('el ranking dibuja renglones de tabla', async () => {
    responden['/api/public/seasons'] = { seasons: [TEMPORADA] };
    renderEn(<RankingPage />, '/ranking', '/ranking');

    const esqueleto = await esperarCarga('Cargando el ranking…');
    expect(esqueleto.querySelectorAll('[data-fila]').length).toBeGreaterThan(0);
  });

  /**
   * El ranking necesita la temporada para saber qué pedir. Mientras llegan las temporadas la
   * página quedaba en blanco —el título y el pie—: lo encontró la verificación en el navegador.
   */
  it('el ranking muestra la carga mientras todavía llegan las temporadas', async () => {
    renderEn(<RankingPage />, '/ranking', '/ranking');

    await esperarCarga('Cargando el ranking…');
  });

  it('en la portada, las fechas y el ranking cargan cada uno con su forma', async () => {
    responden['/api/public/seasons'] = { seasons: [TEMPORADA] };
    renderEn(<HomePage foto={null} />, '/', '/');

    const fechas = await esperarCarga('Cargando las fechas…');
    expect(fechas.className).toContain('grid');

    const ranking = await esperarCarga('Cargando el ranking…');
    expect(ranking.querySelectorAll('[data-fila]').length).toBeGreaterThan(0);
  });
});
