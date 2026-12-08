import { CATEGORY_INFO, SCORING } from '@bal/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Encabezado } from './components/ui.js';
import { ArcherPage } from './pages/Archer.js';
import { ArcherRegisterPage } from './pages/ArcherRegister.js';
import { HomePage } from './pages/Home.js';
import { RankingPage } from './pages/Ranking.js';
import { TournamentPage, TournamentsPage } from './pages/Tournaments.js';

/**
 * Sitio público (FE-17..FE-20).
 *
 * Se simula el fetch a nivel de red, no el cliente: así los tests también
 * cubren que cada pantalla pegue a la ruta correcta con sus parámetros.
 */

/** Una ruta que **nunca responde**, para poder mirar el estado intermedio. */
const NUNCA = Symbol('nunca responde');

type Manejador = () => { status?: number; json: unknown } | typeof NUNCA;

let rutas: Record<string, Manejador>;
let llamadas: string[];

function servidor(nuevas: Record<string, Manejador>) {
  rutas = { ...rutas, ...nuevas };
}

beforeEach(() => {
  rutas = {};
  llamadas = [];

  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      llamadas.push(url);
      const manejador = rutas[url];

      if (!manejador) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { message: 'No se encontró.' } }), { status: 404 }),
        );
      }

      const respuesta = manejador();
      if (respuesta === NUNCA) return new Promise(() => {});

      const { status = 200, json } = respuesta;
      return Promise.resolve(new Response(JSON.stringify(json), { status }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const arquero = (o: Record<string, unknown> = {}) => ({
  archerId: 'a1',
  firstName: 'Juan',
  lastName: 'Pérez',
  tournamentsPlayed: 3,
  bestNormalizedPct: 84.5,
  bestRawScore: 279,
  bestNAvgPct: 81.2,
  position: 1,
  tied: false,
  ...o,
});

function renderEn(elemento: React.ReactNode, ruta = '/', patron = '/') {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path={patron} element={elemento} />
      </Routes>
    </MemoryRouter>,
  );
}

// ── FE-18 · Introducción ─────────────────────────────────────────────────────

describe('HomePage', () => {
  /**
   * Se compara el `pathname` y no el `href` entero: en desarrollo el enlace es
   * absoluto —los dos frontends corren en puertos distintos— y en producción es
   * relativo. Lo que tiene que valer en los dos casos es a dónde apunta.
   */
  const destino = (a: Element | null | undefined) =>
    new URL(a?.getAttribute('href') ?? '', window.location.href).pathname;

  /**
   * **«Ingresar» no está en el cuerpo de la portada** (`REF7-5` / `L-4`, decisión 2 de `ref-7`).
   * Vive en el encabezado, en todas las páginas: un botón verde gigante en el medio le hablaba a
   * quien menos lo necesita, porque el líder ya tiene la PWA instalada. Lo cubre
   * `navegacion.test.tsx`, que monta el sitio entero.
   */
  it('el cuerpo de la portada no tiene un acceso propio a la app', () => {
    renderEn(<HomePage />);

    const aLaApp = screen.queryAllByRole('link').filter((a) => destino(a).startsWith('/app'));
    expect(aLaApp).toEqual([]);
  });

  /**
   * **Una sola puerta.** Los dos accesos por rol se fueron: quién sos lo
   * pregunta la app, que ya tiene esa pantalla. Si vuelven, la landing vuelve a
   * tener que mantener el nombre de cada rol en un segundo lugar.
   */
  it('no ofrece un acceso por rol', () => {
    renderEn(<HomePage />);

    expect(screen.queryByText('Administración')).toBeNull();
    expect(screen.queryByText(/Anotar puntajes/)).toBeNull();
    expect(screen.queryByText(/Para líderes de patrulla/)).toBeNull();
  });
});

// ── REF7-6 · Portada ─────────────────────────────────────────────────────────

describe('HomePage · portada nueva', () => {
  const temporadas = {
    seasons: [{ id: 's1', name: 'Liga 2026', status: 'activa', startsAt: '2026-01-01' }],
  };
  const listado = (tournaments: unknown[]) => ({ json: { tournaments } });
  const torneo = (o: Record<string, unknown> = {}) => ({
    id: 'p1',
    name: '2ª fecha',
    date: '2026-07-12',
    status: 'publicado',
    targetCount: 6,
    participantCount: 8,
    modalities: [{ modality: 'campo', count: 6, pct: 100 }],
    ...o,
  });
  const detalle = {
    id: 'c1',
    name: '3ª fecha · Sierra de la Ventana',
    status: 'en_proceso',
    targets: Array.from({ length: 6 }, (_, i) => ({ index: i + 1, modality: 'campo', arrows: 3 })),
    patrols: [
      { number: 1, startTargetIndex: 0, status: 'en_curso', targetsCompleted: 6, members: [] },
      { number: 2, startTargetIndex: 2, status: 'en_curso', targetsCompleted: 2, members: [] },
      { number: 3, startTargetIndex: 4, status: 'en_curso', targetsCompleted: 0, members: [] },
    ],
  };
  const ranking = (ranked: unknown[]) => ({
    json: {
      bestN: 2,
      categories: [
        {
          category: 'recurvo',
          general: { ranked, notYetEligible: [] },
          femenino: { ranked: [], notYetEligible: [] },
          masculino: { ranked: [], notYetEligible: [] },
        },
      ],
    },
  });

  function conDatos(o: Record<string, Manejador> = {}) {
    servidor({
      '/api/public/seasons': () => ({ json: temporadas }),
      '/api/public/tournaments': () => listado([torneo()]),
      '/api/public/rankings?seasonId=s1': () => ranking([arquero()]),
      ...o,
    });
  }

  it('el hero dice qué es la liga y lleva al ranking y a los torneos', async () => {
    conDatos();
    renderEn(<HomePage />);

    expect(
      // `\s` y no un espacio: entre «Bahía» y «Blanca» va un `&nbsp;`, para que no se separen.
      screen.getByRole('heading', { level: 1, name: /^La liga de arquería de Bahía\sBlanca\.$/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver el ranking/ })).toHaveAttribute(
      'href',
      '/ranking',
    );
    expect(
      within(screen.getByTestId('accesos-computadora')).getByRole('link', { name: 'Torneos' }),
    ).toHaveAttribute('href', '/torneos');
    expect(await screen.findByText('Temporada 2026 · Bahía Blanca')).toBeInTheDocument();
  });

  /**
   * Pedido del autor, 2026-12-01: en el celular, tres accesos —Torneos, Ranking y Arqueros— en vez
   * de «Ver el ranking» y «Torneos». En la computadora sigue como estaba. jsdom no aplica media
   * queries: se mira qué bloque se oculta en cada ancho.
   */
  it('en el celular el hero ofrece Torneos, Ranking y Arqueros; en la computadora, los dos de siempre', async () => {
    conDatos();
    renderEn(<HomePage />);

    const celular = within(screen.getByTestId('accesos-celular'));
    expect(
      celular.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')]),
    ).toEqual([
      ['Torneos', '/torneos'],
      ['Ranking', '/ranking'],
      ['Arqueros', '/arqueros'],
    ]);
    expect(screen.getByTestId('accesos-celular').className).toContain('min-[760px]:hidden');

    const computadora = screen.getByTestId('accesos-computadora');
    expect(computadora.className).toContain('max-[759px]:hidden');
    expect(within(computadora).getByRole('link', { name: /Ver el ranking/ })).toBeInTheDocument();
  });

  it('con un torneo en curso, la tarjeta muestra su avance y lleva a seguirlo', async () => {
    conDatos({
      '/api/public/tournaments': () =>
        listado([torneo(), torneo({ id: 'c1', name: detalle.name, status: 'en_proceso' })]),
      // Como la API de verdad: el detalle viene envuelto en `tournament`.
      '/api/public/tournaments/c1': () => ({ json: { tournament: detalle } }),
    });
    renderEn(<HomePage />);

    const tarjeta = await screen.findByTestId('tarjeta-destacada');
    expect(tarjeta).toHaveAttribute('href', '/torneos/c1');
    expect(tarjeta).toHaveTextContent('En curso');
    expect(tarjeta).toHaveTextContent(detalle.name);
    expect(await within(tarjeta).findByText('3 patrullas en el recorrido')).toBeInTheDocument();
    expect(
      within(tarjeta).getByRole('img', { name: '8 de 18 blancos cargados' }),
    ).toBeInTheDocument();
  });

  /*
    `FE-41`, devolución de la prueba 1: «mientras el torneo se ejecutaba no se veía en la landing».
    Quien tenía la portada abierta desde antes de largar no lo veía nunca: la portada pedía el
    listado una sola vez. Ahora lo vuelve a pedir al volver a la pestaña (y cada minuto mientras se
    ve), en silencio: lo que ya se ve no pasa por «cargando».
  */
  it('un torneo que larga con la portada abierta aparece al volver a la pestaña, sin recargar', async () => {
    let largo = false;
    conDatos({
      '/api/public/tournaments': () =>
        listado(
          largo
            ? [torneo(), torneo({ id: 'c1', name: detalle.name, status: 'en_proceso' })]
            : [torneo()],
        ),
      '/api/public/tournaments/c1': () => ({ json: { tournament: detalle } }),
    });
    renderEn(<HomePage />);
    expect(await screen.findByTestId('tarjeta-destacada')).toHaveAttribute('href', '/torneos/p1');

    // El admin largó el torneo desde WAFA. El que mira vuelve a la pestaña.
    largo = true;
    fireEvent(document, new Event('visibilitychange'));

    await waitFor(() =>
      expect(screen.getByTestId('tarjeta-destacada')).toHaveAttribute('href', '/torneos/c1'),
    );
    expect(screen.getByTestId('tarjeta-destacada')).toHaveTextContent('En curso');
  });

  it('el avance del torneo en curso también se actualiza al volver a la pestaña', async () => {
    let completados = 0;
    conDatos({
      '/api/public/tournaments': () =>
        listado([torneo({ id: 'c1', name: detalle.name, status: 'en_proceso' })]),
      '/api/public/tournaments/c1': () => ({
        json: {
          tournament: {
            ...detalle,
            patrols: [{ ...detalle.patrols[0], targetsCompleted: completados }],
          },
        },
      }),
    });
    renderEn(<HomePage />);
    const tarjeta = await screen.findByTestId('tarjeta-destacada');
    expect(
      await within(tarjeta).findByRole('img', { name: '0 de 6 blancos cargados' }),
    ).toBeDefined();

    completados = 4;
    fireEvent(document, new Event('visibilitychange'));

    expect(
      await within(tarjeta).findByRole('img', { name: '4 de 6 blancos cargados' }),
    ).toBeDefined();
  });

  it('sin torneo en curso, la tarjeta es la última fecha publicada', async () => {
    conDatos();
    renderEn(<HomePage />);

    const tarjeta = await screen.findByTestId('tarjeta-destacada');
    expect(tarjeta).toHaveAttribute('href', '/torneos/p1');
    expect(tarjeta).toHaveTextContent('Resultados oficiales');
    expect(tarjeta).toHaveTextContent('Ver podios');
  });

  it('sin torneos no hay tarjeta, y la sección lo dice', async () => {
    conDatos({ '/api/public/tournaments': () => listado([]) });
    renderEn(<HomePage />);

    expect(
      await screen.findByText('Todavía no hay fechas publicadas esta temporada.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('tarjeta-destacada')).toBeNull();
    expect(
      within(screen.getByTestId('seccion-torneos')).getByRole('link', { name: /Sumate al padrón/ }),
    ).toHaveAttribute('href', '/alta');
  });

  it('la sección de torneos muestra hasta tres y lleva al listado completo', async () => {
    conDatos({
      '/api/public/tournaments': () =>
        listado([1, 2, 3, 4].map((n) => torneo({ id: `p${n}`, name: `Fecha ${n}` }))),
    });
    renderEn(<HomePage />);

    const seccion = await screen.findByTestId('seccion-torneos');
    await within(seccion).findByTestId('torneo-p1');
    expect(within(seccion).getAllByTestId(/^torneo-/)).toHaveLength(3);
    expect(within(seccion).getByRole('link', { name: /Ver todas/ })).toHaveAttribute(
      'href',
      '/torneos',
    );
  });

  it('el ranking muestra el top 5 de la categoría, sin oro, plata ni bronce', async () => {
    const seis = [1, 2, 3, 4, 5, 6].map((n) =>
      arquero({ archerId: `a${n}`, lastName: `Apellido${n}`, position: n, bestNAvgPct: 90 - n }),
    );
    conDatos({ '/api/public/rankings?seasonId=s1': () => ranking(seis) });
    renderEn(<HomePage />);

    const seccion = await screen.findByTestId('seccion-ranking');
    await within(seccion).findByText(/Apellido1/);
    expect(within(seccion).getAllByRole('row').slice(1)).toHaveLength(5);
    expect(within(seccion).queryByText(/Apellido6/)).toBeNull();
    expect(within(seccion).getByText('89,00')).toBeInTheDocument();
    expect(within(seccion).getByRole('link', { name: /Apellido1/ })).toHaveAttribute(
      'href',
      '/arqueros/a1',
    );
    // Las estacas son amarilla y naranja: el podio no usa medallas de color.
    expect(seccion.textContent).not.toMatch(/🥇|🥈|🥉/);
    // Las pestañas cambian la tabla sin navegar: botones con `aria-pressed`.
    expect(
      within(seccion).getByRole('button', {
        name: new RegExp(CATEGORY_INFO.recurvo.label),
        pressed: true,
      }),
    ).toBeInTheDocument();
  });

  it('con el ranking vacío lo dice, sin tabla', async () => {
    conDatos({ '/api/public/rankings?seasonId=s1': () => ranking([]) });
    renderEn(<HomePage />);

    const seccion = await screen.findByTestId('seccion-ranking');
    expect(
      await within(seccion).findByText('Todavía no hay resultados publicados esta temporada.'),
    ).toBeInTheDocument();
    expect(within(seccion).queryByRole('table')).toBeNull();
  });

  it('si una sección falla, el resto de la portada se ve igual', async () => {
    conDatos({
      '/api/public/rankings?seasonId=s1': () => ({
        status: 500,
        json: { error: { message: 'Algo salió mal.' } },
      }),
    });
    renderEn(<HomePage />);

    const seccion = await screen.findByTestId('seccion-ranking');
    expect(await within(seccion).findByRole('alert')).toBeInTheDocument();
    expect(await screen.findByTestId('torneo-p1')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('las modalidades muestran los valores de flecha de su set', () => {
    conDatos();
    renderEn(<HomePage />);

    const seccion = screen.getByTestId('seccion-modalidades');
    for (const m of ['sala', 'aire_libre', 'campo', '3d'] as const) {
      const tarjeta = within(seccion).getByTestId(`modalidad-${m}`);
      const fichas = [...tarjeta.querySelectorAll('[data-ficha]')].map((f) => f.textContent);
      expect(fichas[0]).toBe(SCORING[m].scoringSet[0]);
      expect(fichas.at(-1)).toBe(SCORING[m].scoringSet.at(-1));
    }
  });

  it('invita a sumarse al padrón', () => {
    conDatos();
    renderEn(<HomePage />);

    expect(screen.getByRole('link', { name: /Sumarme al padrón/ })).toHaveAttribute(
      'href',
      '/alta',
    );
  });

  /** Ningún pedido espera a otro que no necesita, y ninguno bloquea el hero. */
  it('pide torneos y temporadas en paralelo, y el hero no espera a ninguno', () => {
    servidor({
      '/api/public/seasons': () => NUNCA,
      '/api/public/tournaments': () => NUNCA,
    });
    renderEn(<HomePage />);

    expect(llamadas).toEqual(
      expect.arrayContaining(['/api/public/seasons', '/api/public/tournaments']),
    );
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('sin foto, el hero queda en una columna y no se rompe', () => {
    conDatos();
    renderEn(<HomePage foto={null} />);

    expect(
      within(screen.getByTestId('hero')).queryByRole('img', { hidden: true, name: '' }),
    ).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });
});

// ── FE-18 · Ranking ──────────────────────────────────────────────────────────

describe('RankingPage', () => {
  /**
   * Toma `{category, ranked, notYetEligible}` —la forma simple que usan los
   * tests— y la envuelve en `general` (`BE-21`): `femenino`/`masculino` van
   * vacíos porque esta pantalla todavía no los usa, eso es `FE-28`.
   */
  const conTemporada = (
    categoriasSimples: { category: string; ranked: unknown[]; notYetEligible: unknown[] }[],
    bestN = 2,
  ) => {
    const vacia = { ranked: [], notYetEligible: [] };
    const categories = categoriasSimples.map(({ category, ranked, notYetEligible }) => ({
      category,
      general: { ranked, notYetEligible },
      femenino: vacia,
      masculino: vacia,
    }));

    servidor({
      '/api/public/seasons': () => ({
        json: { seasons: [{ id: 's1', name: 'Liga 2026', status: 'activa' }] },
      }),
      '/api/public/rankings?seasonId=s1': () => ({ json: { bestN, categories } }),
    });
  };

  it('muestra el ranking de cada categoría', async () => {
    conTemporada([
      { category: 'raso', ranked: [arquero()], notYetEligible: [] },
      {
        category: 'longbow',
        ranked: [arquero({ archerId: 'a2', lastName: 'Gómez' })],
        notYetEligible: [],
      },
    ]);
    renderEn(<RankingPage />, '/ranking', '/ranking');

    expect(await screen.findByTestId('cat-raso')).toHaveTextContent('Raso');
    expect(screen.getByTestId('cat-longbow')).toHaveTextContent('Longbow');
    expect(screen.getByTestId('fila-Pérez')).toHaveTextContent('81.2%');
    expect(screen.getByTestId('fila-Pérez')).toHaveTextContent('84.5%');
  });

  // `N` es `LEAGUE_BEST_N` y lo manda el servidor: la columna no puede decir «N» literal
  // ni un número fijo. Con 3, que no es el default de 2, se ve que lo lee.
  it('la columna y la celda dicen el N vigente que manda el servidor', async () => {
    conTemporada([{ category: 'raso', ranked: [arquero()], notYetEligible: [] }], 3);
    renderEn(<RankingPage />, '/ranking', '/ranking');

    const cat = await screen.findByTestId('cat-raso');
    expect(within(cat).getByRole('columnheader', { name: 'Mejor de 3' })).toBeInTheDocument();
    // En móvil la fila es tarjeta y la etiqueta sale de `data-etiqueta` (`::before`).
    const fila = screen.getByTestId('fila-Pérez');
    expect(fila.querySelector('[data-etiqueta="Mejor de 3"]')).not.toBeNull();
    expect(cat.querySelector('[data-etiqueta="Mejor de N"]')).toBeNull();
    expect(cat).not.toHaveTextContent('Mejor de N');
  });

  it('arranca en la primera temporada sin que haya que elegirla', async () => {
    conTemporada([{ category: 'raso', ranked: [arquero()], notYetEligible: [] }]);
    renderEn(<RankingPage />, '/ranking', '/ranking');

    await screen.findByTestId('cat-raso');
    expect(llamadas.some((u) => u.includes('seasonId=s1'))).toBe(true);
  });

  // Esconderlos haría creer que se perdió su resultado.
  it('los que no llegan al mínimo van aparte, CON la explicación', async () => {
    conTemporada([
      {
        category: 'raso',
        ranked: [arquero()],
        notYetEligible: [arquero({ archerId: 'a9', lastName: 'Díaz', tournamentsPlayed: 1 })],
      },
    ]);
    renderEn(<RankingPage />, '/ranking', '/ranking');

    expect(await screen.findByText(/1 con menos de 2 torneos/)).toBeDefined();
    expect(screen.getByTestId('pendiente-Díaz')).toHaveTextContent('1 torneo');
    expect(screen.getByText(/cuentan apenas lleguen/)).toBeDefined();
  });

  it('una categoría sin nadie clasificado lo dice', async () => {
    conTemporada([{ category: 'raso', ranked: [], notYetEligible: [arquero()] }]);
    renderEn(<RankingPage />, '/ranking', '/ranking');

    expect(await screen.findByText(/Nadie llegó todavía al mínimo/)).toBeDefined();
  });

  /**
   * Mientras llega el ranking nuevo **no se muestra el viejo**. Dejarlo puesto
   * haría leer los resultados de una temporada como si fueran de otra, que es
   * peor que no mostrar nada.
   */
  it('al cambiar de temporada vuelve a «Cargando», no deja lo anterior', async () => {
    conTemporada([{ category: 'raso', ranked: [arquero()], notYetEligible: [] }]);
    servidor({
      '/api/public/seasons': () => ({
        json: {
          seasons: [
            { id: 's1', name: 'Liga 2026', status: 'activa' },
            { id: 's2', name: 'Liga 2025', status: 'cerrada' },
          ],
        },
      }),
      // La de 2025 nunca responde: es la única forma de mirar el estado
      // intermedio. Con un error, la pantalla se limpiaría igual y el test
      // pasaría aunque no se reseteara nada.
      '/api/public/rankings?seasonId=s2': () => NUNCA,
    });

    renderEn(<RankingPage />, '/ranking', '/ranking');
    expect(await screen.findByTestId('fila-Pérez')).toBeDefined();

    fireEvent.change(screen.getByLabelText('Temporada'), { target: { value: 's2' } });

    await waitFor(() => {
      expect(screen.queryByTestId('fila-Pérez')).toBeNull();
    });
    // El indicador espera 250 ms antes de verse (`FE-65`): se lo busca, no se lo toma al instante.
    expect(await screen.findByText('Cargando el ranking…')).toBeDefined();
  });

  it('sin temporadas lo dice en vez de dejar la pantalla vacía', async () => {
    servidor({ '/api/public/seasons': () => ({ json: { seasons: [] } }) });
    renderEn(<RankingPage />, '/ranking', '/ranking');

    expect(await screen.findByText(/Todavía no hay temporadas/)).toBeDefined();
  });

  describe('podios del ranking', () => {
    const conPuestos = (bestN = 2) =>
      conTemporada(
        [
          {
            category: 'raso',
            ranked: [
              arquero({ archerId: 'a1', lastName: 'Oro', position: 1 }),
              arquero({ archerId: 'a2', lastName: 'Plata', position: 2 }),
              arquero({ archerId: 'a3', lastName: 'Bronce', position: 3 }),
              arquero({ archerId: 'a4', lastName: 'Cuarto', position: 4 }),
            ],
            notYetEligible: [],
          },
        ],
        bestN,
      );

    /**
     * **Sin oro, plata ni bronce** (`REF7-8`, `DISENO.md` §5.1-4 y §5.2): el amarillo y el
     * naranja son colores de estaca, semántica reservada (regla 8), y la dirección visual evita
     * los emoji. Los tres primeros van en un círculo `--nock-soft`, con su número.
     */
    it('marca los tres primeros sin medallas de color', async () => {
      conPuestos();
      renderEn(<RankingPage />, '/ranking', '/ranking');

      for (const apellido of ['Oro', 'Plata', 'Bronce']) {
        const fila = await screen.findByTestId(`fila-${apellido}`);
        expect(fila.querySelector('[data-podio]')).not.toBeNull();
        expect(fila.textContent).not.toMatch(/🥇|🥈|🥉/);
      }
    });

    // Del cuarto en adelante no se marca: inventar un podio donde no lo hay sería decir algo
    // que no pasó.
    it('del cuarto en adelante no se marca', async () => {
      conPuestos();
      renderEn(<RankingPage />, '/ranking', '/ranking');

      await screen.findByTestId('fila-Oro');
      expect(screen.getByTestId('fila-Cuarto').querySelector('[data-podio]')).toBeNull();
    });

    /** El círculo no es el único portador: el puesto va escrito. Ver DESIGN_SYSTEM §10. */
    it('el puesto va escrito', async () => {
      conPuestos();
      renderEn(<RankingPage />, '/ranking', '/ranking');

      const fila = await screen.findByTestId('fila-Oro');
      expect(fila.querySelector('[data-podio]')).toHaveTextContent('1');
    });

    /**
     * La explicación dice el `bestN` vigente, no un «2» escrito a fuego —
     * con `bestN = 3` el texto tiene que decir 3, no 2.
     */
    it('explica el promedio de los bestN mejores porcentajes, con el N vigente', async () => {
      conPuestos(3);
      renderEn(<RankingPage />, '/ranking', '/ranking');

      await screen.findByTestId('fila-Oro');
      const explicacion = screen.getByTestId('como-se-calcula-mejor-de-n');

      expect(explicacion).toHaveTextContent(/promedio de los 3 mejores/i);
      expect(explicacion).toHaveTextContent(/al menos 3/);
    });

    /**
     * Cada categoría dentro de su tarjeta. Sueltas, siete categorías se leen
     * como una sola lista larga y las vacías parecen un renglón huérfano de la
     * de arriba.
     */
    it('cada categoría va en su propia tarjeta', async () => {
      conPuestos();
      renderEn(<RankingPage />, '/ranking', '/ranking');

      const seccion = await screen.findByTestId('cat-raso');
      expect(seccion.className).toMatch(/border/);
      expect(seccion.className).toMatch(/rounded/);
    });
  });

  // ── FE-28 · Pestañas General/Femenino/Masculino ──────────────────────────

  describe('pestañas de sexo', () => {
    const vacia: { ranked: unknown[]; notYetEligible: unknown[] } = {
      ranked: [],
      notYetEligible: [],
    };

    const conVistas = (
      general: { ranked: unknown[]; notYetEligible: unknown[] },
      femenino = vacia,
      masculino = vacia,
      bestN = 2,
    ) => {
      servidor({
        '/api/public/seasons': () => ({
          json: { seasons: [{ id: 's1', name: 'Liga 2026', status: 'activa' }] },
        }),
        '/api/public/rankings?seasonId=s1': () => ({
          json: { bestN, categories: [{ category: 'raso', general, femenino, masculino }] },
        }),
      });
    };

    it('arranca mostrando General', async () => {
      conVistas({ ranked: [arquero({ lastName: 'Gral' })], notYetEligible: [] });
      renderEn(<RankingPage />, '/ranking', '/ranking');

      expect(await screen.findByTestId('fila-Gral')).toBeDefined();
      expect(screen.getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true');
    });

    it('tocar «Femenino» muestra sólo ese ranking', async () => {
      conVistas(
        { ranked: [arquero({ lastName: 'Gral' })], notYetEligible: [] },
        { ranked: [arquero({ archerId: 'f1', lastName: 'Fem' })], notYetEligible: [] },
      );
      renderEn(<RankingPage />, '/ranking', '/ranking');
      await screen.findByTestId('fila-Gral');

      fireEvent.click(screen.getByRole('tab', { name: 'Femenino' }));

      expect(await screen.findByTestId('fila-Fem')).toBeDefined();
      expect(screen.queryByTestId('fila-Gral')).toBeNull();
    });

    it('tocar «Masculino» muestra sólo ese ranking', async () => {
      conVistas({ ranked: [arquero({ lastName: 'Gral' })], notYetEligible: [] }, vacia, {
        ranked: [arquero({ archerId: 'm1', lastName: 'Masc' })],
        notYetEligible: [],
      });
      renderEn(<RankingPage />, '/ranking', '/ranking');
      await screen.findByTestId('fila-Gral');

      fireEvent.click(screen.getByRole('tab', { name: 'Masculino' }));

      expect(await screen.findByTestId('fila-Masc')).toBeDefined();
      expect(screen.queryByTestId('fila-Gral')).toBeNull();
    });

    // El E2E existente busca la tarjeta por esta categoría; cambiar de
    // pestaña no puede moverle el testid.
    it('cambiar de pestaña no cambia el testid de la tarjeta de categoría', async () => {
      conVistas({ ranked: [arquero({ lastName: 'Gral' })], notYetEligible: [] });
      renderEn(<RankingPage />, '/ranking', '/ranking');
      await screen.findByTestId('cat-raso');

      fireEvent.click(screen.getByRole('tab', { name: 'Femenino' }));

      expect(await screen.findByTestId('cat-raso')).toBeDefined();
    });

    it('al volver a la pantalla recuerda la vista elegida', async () => {
      conVistas(
        { ranked: [arquero({ lastName: 'Gral' })], notYetEligible: [] },
        { ranked: [arquero({ archerId: 'f1', lastName: 'Fem' })], notYetEligible: [] },
      );
      renderEn(<RankingPage />, '/ranking', '/ranking');
      await screen.findByTestId('fila-Gral');
      fireEvent.click(screen.getByRole('tab', { name: 'Femenino' }));
      await screen.findByTestId('fila-Fem');
      cleanup();

      renderEn(<RankingPage />, '/ranking', '/ranking');

      expect(await screen.findByTestId('fila-Fem')).toBeDefined();
      expect(screen.getByRole('tab', { name: 'Femenino' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    it('una vista sin nadie clasificado lo dice, no deja la tabla vacía', async () => {
      conVistas({ ranked: [arquero({ lastName: 'Gral' })], notYetEligible: [] });
      renderEn(<RankingPage />, '/ranking', '/ranking');
      await screen.findByTestId('fila-Gral');

      fireEvent.click(screen.getByRole('tab', { name: 'Femenino' }));

      expect(await screen.findByText(/Nadie llegó todavía al mínimo/)).toBeDefined();
    });
  });
});

// ── FE-19 · Torneos ──────────────────────────────────────────────────────────

describe('TournamentsPage', () => {
  it('lista los torneos', async () => {
    servidor({
      '/api/public/tournaments': () => ({
        json: {
          tournaments: [
            {
              id: 't1',
              name: '3ª fecha',
              date: '2026-08-08',
              status: 'publicado',
              payment: { required: true, amount: 15000 },
              targetCount: 14,
              participantCount: 20,
            },
          ],
        },
      }),
    });
    renderEn(<TournamentsPage />, '/torneos', '/torneos');

    expect(await screen.findByTestId('torneo-t1')).toHaveTextContent('3ª fecha');
    expect(screen.getByTestId('torneo-t1')).toHaveTextContent('Blancos 14 · Arqueros 20');
  });

  it('sin torneos publicados lo dice', async () => {
    servidor({ '/api/public/tournaments': () => ({ json: { tournaments: [] } }) });
    renderEn(<TournamentsPage />, '/torneos', '/torneos');

    expect(await screen.findByText(/Todavía no hay torneos publicados/)).toBeDefined();
  });
});

describe('TournamentPage', () => {
  const detalle = (o: Record<string, unknown> = {}) => ({
    id: 't1',
    name: '3ª fecha',
    date: '2026-08-08',
    description: '',
    status: 'publicado',
    payment: { required: true, amount: 15000 },
    targets: [
      { index: 1, modality: '3d', arrows: 2 },
      { index: 2, modality: 'sala', arrows: 3 },
    ],
    maxPossibleScore: 52,
    patrols: [
      {
        number: 1,
        startTargetIndex: 1,
        status: 'cerrada',
        targetsCompleted: 2,
        members: [{ firstName: 'Juan', lastName: 'Pérez', category: 'raso', stake: 'azul' }],
      },
    ],
    ...o,
  });

  const renderDetalle = (vista?: string) =>
    renderEn(<TournamentPage />, `/torneos/t1${vista ? `?vista=${vista}` : ''}`, '/torneos/:id');

  /*
    `FE-43`, devolución de la prueba 1: «en los próximos torneos mostrar una página similar a la de
    torneos con el listado de inscriptos hasta el momento, las patrullas y los gráficos. Aclarar el
    estado del torneo». La API (`BE-29`) manda de cada miembro sólo nombre, apellido y categoría, y
    de cada patrulla el número y el blanco de inicio: ni avance ni estaca.
  */
  describe('una próxima fecha', () => {
    const proxima = (o: Record<string, unknown> = {}) => ({
      id: 't1',
      name: '4ª fecha · Nocturno',
      date: '2026-12-05',
      description: 'Se larga 20:30.',
      registrationUrl: 'https://forms.gle/AbCdEf123',
      status: 'sin_iniciar',
      payment: { required: true, amount: 15000 },
      targets: [
        { index: 1, modality: '3d', arrows: 2 },
        { index: 2, modality: 'sala', arrows: 3 },
        { index: 3, modality: 'campo', arrows: 3 },
      ],
      maxPossibleScore: 82,
      patrols: [
        {
          number: 1,
          startTargetIndex: 3,
          members: [
            { firstName: 'Juan', lastName: 'Pérez', category: 'raso' },
            { firstName: 'Ana', lastName: 'Gómez', category: 'recurvo' },
          ],
        },
        {
          number: 2,
          startTargetIndex: 1,
          members: [{ firstName: 'Luis', lastName: 'Díaz', category: 'raso' }],
        },
      ],
      ...o,
    });
    const conProxima = (o: Record<string, unknown> = {}) =>
      servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: proxima(o) } }) });

    it('dice claramente el estado: inscripción abierta, y que las patrullas pueden cambiar', async () => {
      conProxima();
      renderDetalle();

      expect(await screen.findByTestId('estado-torneo')).toHaveTextContent('Inscripción abierta');
      expect(screen.getByTestId('aviso-proxima')).toHaveTextContent(
        /las patrullas pueden cambiar/i,
      );
      // No es un torneo en curso, ni tiene resultados.
      expect(screen.queryByTestId('aviso-en-curso')).toBeNull();
      expect(screen.queryByText(/podio/i)).toBeNull();
    });

    it('lista a los inscriptos hasta el momento, con su categoría, por apellido', async () => {
      conProxima();
      renderDetalle();

      const inscriptos = await screen.findByRole('region', { name: /Inscriptos/ });
      expect(within(inscriptos).getByRole('heading')).toHaveTextContent('Inscriptos 3');
      const filas = within(inscriptos)
        .getAllByRole('listitem')
        .map((li) => li.textContent);
      expect(filas).toEqual([
        `Díaz, Luis${CATEGORY_INFO.raso.label}`,
        `Gómez, Ana${CATEGORY_INFO.recurvo.label}`,
        `Pérez, Juan${CATEGORY_INFO.raso.label}`,
      ]);
    });

    it('las patrullas dicen desde qué blanco arrancan, sin avance', async () => {
      conProxima();
      renderDetalle();

      const patrulla = await screen.findByTestId('patrulla-1');
      expect(patrulla).toHaveTextContent('Arranca en el blanco 3');
      expect(patrulla).not.toHaveTextContent(/de \d+ blancos/);
      expect(patrulla).toHaveTextContent('Pérez, Juan');
    });

    it('las tortas van en presente: el torneo todavía no se jugó', async () => {
      conProxima();
      // Desde `FE-57` las donas están en «Estadísticas».
      renderDetalle('estadisticas');

      expect(
        await screen.findByRole('heading', { level: 2, name: 'De qué está hecho' }),
      ).toBeDefined();
    });

    it('sin inscriptos todavía, lo dice en vez de mostrar listas vacías', async () => {
      conProxima({ patrols: [] });
      renderDetalle();

      expect(await screen.findByText('Todavía no hay inscriptos.')).toBeDefined();
      expect(screen.queryByRole('heading', { name: 'Patrullas' })).toBeNull();
    });

    it('ofrece pre-inscribirse', async () => {
      conProxima();
      renderDetalle();

      expect(await screen.findByRole('link', { name: /Pre-inscribirme/ })).toHaveAttribute(
        'href',
        'https://forms.gle/AbCdEf123',
      );
    });
  });

  // `FE-41`: el detalle de uno en curso se mantiene al día; el de uno publicado ya es definitivo.
  it.each([
    ['en curso, vuelve a pedirlo al volver a la pestaña', 'en_proceso', 2],
    ['publicado, no lo vuelve a pedir', 'publicado', 1],
  ])('un torneo %s', async (_nombre, status, pedidos) => {
    servidor({
      '/api/public/tournaments/t1': () => ({ json: { tournament: detalle({ status }) } }),
    });
    renderDetalle();
    await screen.findByRole('heading', { level: 1 });
    const delDetalle = () => llamadas.filter((u) => u === '/api/public/tournaments/t1').length;
    expect(delDetalle()).toBe(1);
    // Saber que está en curso es un render más: recién ahí se engancha el refresco.
    await new Promise((r) => setTimeout(r, 20));

    fireEvent(document, new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r, 50));

    expect(delDetalle()).toBe(pedidos);
  });

  /**
   * `startTargetIndex` es el **número** del blanco de inicio (1-based, como `targets[].index`) y el
   * anillo cuenta posiciones en la lista (0-based). Pasarlo directo corría el avance un blanco: una
   * patrulla que arrancó en el 3 y hizo dos aparecía con el 4 y el 5 completos.
   */
  it('el anillo de cada patrulla cuenta desde su blanco de inicio', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            status: 'en_proceso',
            targets: [1, 2, 3, 4, 5, 6].map((index) => ({ index, modality: 'campo', arrows: 3 })),
            patrols: [
              {
                number: 1,
                startTargetIndex: 3,
                status: 'en_curso',
                targetsCompleted: 2,
                members: [
                  { firstName: 'Juan', lastName: 'Pérez', category: 'raso', stake: 'azul' },
                ],
              },
            ],
          }),
        },
      }),
    });
    renderDetalle();

    const patrulla = await screen.findByTestId('patrulla-1');
    const completos = [...patrulla.querySelectorAll('[data-completo]')].map((s) =>
      Number(s.getAttribute('data-segmento')),
    );
    // Blancos 3 y 4 → posiciones 2 y 3.
    expect(completos).toEqual([2, 3]);
  });

  it('muestra el podio de un torneo publicado', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            // Vienen DESORDENADOS a propósito: si el test los recibiera ya
            // ordenados, no probaría que la pantalla los ordena.
            results: [
              {
                firstName: 'Ana',
                lastName: 'Gómez',
                category: 'raso',
                total: 40,
                normalizedPct: 76.92,
                firstRingCount: 1,
                secondRingCount: 2,
                mCount: 1,
              },
              {
                firstName: 'Juan',
                lastName: 'Pérez',
                category: 'raso',
                total: 45,
                normalizedPct: 86.54,
                firstRingCount: 3,
                secondRingCount: 4,
                mCount: 0,
              },
            ],
          }),
        },
      }),
    });
    renderDetalle();

    const podio = await screen.findByTestId('podio-raso');
    expect(podio).toHaveTextContent('86.54%');

    // El orden lo da `rankByCategory`, el mismo del servidor: el de 45 va
    // primero aunque haya llegado segundo en la respuesta.
    const filas = podio.querySelectorAll('tbody tr');
    expect(filas[0]?.textContent).toMatch(/Pérez/);
    expect(filas[1]?.textContent).toMatch(/Gómez/);
  });

  /**
   * Pedido del autor, 2026-12-01: una medalla al lado del nombre de los tres primeros de cada
   * categoría, para ver de un vistazo quién quedó en el podio. Un empate comparte la medalla.
   */
  it('los tres primeros de cada categoría llevan su medalla al lado del nombre', async () => {
    const r = (lastName: string, total: number, category = 'raso') => ({
      firstName: 'X',
      lastName,
      category,
      total,
      normalizedPct: total,
      firstRingCount: 1,
      secondRingCount: 1,
      mCount: 0,
    });
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            results: [
              r('Cuarto', 30),
              r('Primero', 50),
              r('SegundoA', 45),
              r('SegundoB', 45),
              r('Quinto', 20),
              r('Solo', 40, 'longbow'),
            ],
          }),
        },
      }),
    });
    renderDetalle();

    const medallaDe = (podio: HTMLElement, apellido: string) =>
      within(podio).getByText(new RegExp(apellido)).closest('tr')?.querySelector('[data-medalla]')
        ?.textContent ?? null;

    const raso = await screen.findByTestId('podio-raso');
    expect(medallaDe(raso, 'Primero')).toBe('🏅');
    // Empatados en el 2°: los dos con plata, y el siguiente es el 4°, sin medalla.
    expect(medallaDe(raso, 'SegundoA')).toBe('🥈');
    expect(medallaDe(raso, 'SegundoB')).toBe('🥈');
    expect(medallaDe(raso, 'Cuarto')).toBeNull();
    expect(medallaDe(raso, 'Quinto')).toBeNull();
    // Cada categoría tiene su podio.
    expect(medallaDe(screen.getByTestId('podio-longbow'), 'Solo')).toBe('🏅');
  });

  it('el bronce va al tercero', async () => {
    const r = (lastName: string, total: number) => ({
      firstName: 'X',
      lastName,
      category: 'raso',
      total,
      normalizedPct: total,
      firstRingCount: 1,
      secondRingCount: 1,
      mCount: 0,
    });
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: { tournament: detalle({ results: [r('Uno', 50), r('Dos', 40), r('Tres', 30)] }) },
      }),
    });
    renderDetalle();

    const raso = await screen.findByTestId('podio-raso');
    const medallas = [...raso.querySelectorAll('[data-medalla]')].map((m) => m.textContent);
    expect(medallas).toEqual(['🏅', '🥈', '🥉']);
  });

  // De los resultados se entra a cada arquero para ver flecha por flecha qué
  // sacó. El enlace usa el id de la participación que manda el servidor.
  it('cada arquero del podio lleva a su tarjeta de puntajes', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            results: [
              {
                id: 'p-juan',
                firstName: 'Juan',
                lastName: 'Pérez',
                category: 'raso',
                total: 45,
                normalizedPct: 86.54,
                firstRingCount: 3,
                xCount: 3,
                secondRingCount: 4,
                mCount: 0,
              },
              {
                id: 'p-ana',
                firstName: 'Ana',
                lastName: 'Gómez',
                category: 'raso',
                total: 40,
                normalizedPct: 76.92,
                firstRingCount: 1,
                xCount: 1,
                secondRingCount: 2,
                mCount: 1,
              },
            ],
          }),
        },
      }),
    });
    renderDetalle();

    const podio = await screen.findByTestId('podio-raso');

    expect(within(podio).getByRole('link', { name: /Pérez, Juan/ })).toHaveAttribute(
      'href',
      '/torneos/t1/participantes/p-juan',
    );
    expect(within(podio).getByRole('link', { name: /Gómez, Ana/ })).toHaveAttribute(
      'href',
      '/torneos/t1/participantes/p-ana',
    );
  });

  /** `FE-50`: lo que define el torneo, a la vista y no en una línea gris. */
  it('destaca la cantidad de blancos, el máximo y la mezcla de modalidades', async () => {
    servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: detalle() } }) });
    renderDetalle();

    const datos = await screen.findByTestId('datos-del-recorrido');
    expect(within(datos).getByText('Blancos').nextElementSibling).toHaveTextContent('2');
    expect(within(datos).getByText('Puntaje máximo').nextElementSibling).toHaveTextContent('52');
    // Desde `FE-61`, cada modalidad es un chip con su ícono: una por renglón de la lista.
    const mezcla = within(screen.getByTestId('mezcla-de-modalidades')).getAllByRole('listitem');
    expect(mezcla.map((m) => m.textContent)).toEqual(['1 de 18 m', '1 de 3D']);
  });

  it('un torneo de una sola modalidad no muestra la mezcla', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: { tournament: detalle({ targets: [{ index: 1, modality: '3d', arrows: 2 }] }) },
      }),
    });
    renderDetalle();

    await screen.findByTestId('datos-del-recorrido');
    expect(screen.queryByTestId('mezcla-de-modalidades')).not.toBeInTheDocument();
  });

  const resultado = (o: Record<string, unknown>) => ({
    firstName: 'Juan',
    lastName: 'Pérez',
    category: 'raso',
    total: 40,
    normalizedPct: 76.92,
    firstRingCount: 2,
    secondRingCount: 1,
    xCount: 1,
    mCount: 0,
    ...o,
  });

  const encabezados = (podio: HTMLElement) =>
    within(podio)
      .getAllByRole('columnheader')
      .map((h) => h.textContent);

  /** `FE-50`, decisiones 1 y 8: los anillos reemplazan a «X» y «10». */
  it('las columnas son puntaje, Máx, 2°, X, M y %', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: { tournament: detalle({ results: [resultado({})] }) },
      }),
    });
    renderDetalle();

    const podio = await screen.findByTestId('podio-raso');
    expect(encabezados(podio)).toEqual(['#', 'Arquero', 'Puntaje', 'Máx', '2°', 'X', 'M', '%']);
    // `FE-63`: los rótulos cortos llevan el nombre largo, para el que no los conoce.
    expect(within(podio).getByTitle('Flechas al máximo')).toHaveTextContent('Máx');
    expect(within(podio).getByTitle('Flechas al valor siguiente')).toHaveTextContent('2°');
    // En el celular la fila es tarjeta: etiquetas cortas, y el % se llama «Éxito» (pedido del
    // autor, 2026-12-01).
    for (const etiqueta of ['Máx', '2°', 'M', 'Éxito']) {
      expect(podio.querySelector(`[data-etiqueta="${etiqueta}"]`), etiqueta).not.toBeNull();
    }
    expect(podio.querySelector('[data-etiqueta="Flechas al máximo"]')).toBeNull();
    expect(podio.querySelector('[data-etiqueta="%"]')).toBeNull();
    // Multitarget con 18 m: la X lleva la aclaración.
    expect(
      within(podio).getByTitle('Sólo en los blancos de 18 m y aire libre'),
    ).toBeInTheDocument();
  });

  /**
   * `FE-67`, decisión 10 de la Fase 13: cada categoría era una tabla con anchos automáticos, y las
   * columnas no coincidían de una a la otra. Ahora comparten `table-layout: fixed` y los mismos
   * anchos. jsdom no calcula anchos: se prueba que las tablas declaren lo mismo; que se vean
   * alineadas se verifica en el navegador.
   */
  it('las tablas de todas las categorías declaran las mismas columnas', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            results: [
              resultado({}),
              resultado({
                firstName: 'Ana',
                lastName: 'Montes de Oca Larralde',
                category: 'recurvo',
              }),
            ],
          }),
        },
      }),
    });
    renderDetalle();

    const columnas = (podio: HTMLElement) => {
      const tabla = podio.querySelector('table');
      expect(tabla?.className).toContain('sm:table-fixed');
      return [...(tabla?.querySelectorAll('colgroup col') ?? [])].map((c) => c.className);
    };
    const raso = columnas(await screen.findByTestId('podio-raso'));
    const recurvo = columnas(screen.getByTestId('podio-recurvo'));

    // Una por encabezado (#, Arquero, Puntaje, Máx, 2°, X, M, %) y las mismas en las dos.
    expect(raso).toHaveLength(8);
    expect(recurvo).toEqual(raso);
  });

  it('un nombre largo se corta con «…» y el nombre entero queda en el title', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            results: [
              // Con enlace a la tarjeta (lo normal) y sin él (una respuesta vieja).
              resultado({ id: 'p1', firstName: 'Ana', lastName: 'Montes de Oca Larralde' }),
              resultado({ firstName: 'Eva', lastName: 'Fernández de la Fuente' }),
            ],
          }),
        },
      }),
    });
    renderDetalle();

    const podio = await screen.findByTestId('podio-raso');
    const seCorta = (el: HTMLElement) =>
      el.classList.contains('sm:truncate') || el.querySelector('[class~="sm:truncate"]') !== null;
    const conEnlace = within(podio).getByTitle('Montes de Oca Larralde, Ana');
    expect(conEnlace.tagName).toBe('A');
    expect(seCorta(conEnlace)).toBe(true);
    expect(seCorta(within(podio).getByTitle('Fernández de la Fuente, Eva'))).toBe(true);
  });

  it('sin blancos de 18 m ni aire libre no hay columna X', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            targets: [
              { index: 1, modality: '3d', arrows: 2 },
              { index: 2, modality: 'campo', arrows: 3 },
            ],
            results: [resultado({ xCount: 0 })],
          }),
        },
      }),
    });
    renderDetalle();

    const podio = await screen.findByTestId('podio-raso');
    expect(encabezados(podio)).toEqual(['#', 'Arquero', 'Puntaje', 'Máx', '2°', 'M', '%']);
  });

  /** `SH-14`: el podio de la landing desempata igual que el servidor. */
  it('a igual puntaje y 1er anillo, va primero el de más 2do anillo', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            results: [
              // «Álvarez» iría primero por orden alfabético: sólo el 2do anillo lo pone segundo.
              resultado({ lastName: 'Álvarez', secondRingCount: 1, xCount: 2 }),
              resultado({ lastName: 'Zapata', secondRingCount: 3, xCount: 0 }),
            ],
          }),
        },
      }),
    });
    renderDetalle();

    const filas = (await screen.findByTestId('podio-raso')).querySelectorAll('tbody tr');
    expect(filas[0]?.textContent).toMatch(/Zapata/);
    expect(filas[1]?.textContent).toMatch(/Álvarez/);
  });

  it('los resultados llevan la leyenda de los anillos', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: { tournament: detalle({ results: [resultado({})] }) },
      }),
    });
    renderDetalle();

    await screen.findByTestId('podio-raso');
    expect(screen.getByTestId('leyenda-anillos')).toHaveTextContent('¿Qué cuentan Máx y 2°?');
  });

  // Es una regla del backend —el endpoint no los manda— pero la pantalla lo
  // explica para que nadie crea que está rota.
  /** `FE-79`, Fase 14: la letra es el lugar del arquero (turno y lado). */
  it('cada arquero de la patrulla muestra su letra', async () => {
    const miembro = (lastName: string, unit: string, position: string) => ({
      firstName: 'X',
      lastName,
      category: 'raso',
      stake: 'azul',
      unit,
      position,
    });
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            status: 'en_proceso',
            results: undefined,
            patrols: [
              {
                number: 1,
                startTargetIndex: 1,
                status: 'en_curso',
                targetsCompleted: 0,
                members: [
                  miembro('Uno', 'A', 'izquierda'),
                  miembro('Dos', 'B', 'izquierda'),
                  miembro('Tres', 'B', 'derecha'),
                ],
              },
            ],
          }),
        },
      }),
    });
    renderDetalle();

    const patrulla = await screen.findByTestId('patrulla-1');
    const letras = [...patrulla.querySelectorAll('[data-letra]')].map((l) => l.textContent);
    expect(letras).toEqual(['A', 'C', 'D']);
  });

  it('un torneo EN CURSO muestra patrullas y avance, y NINGÚN puntaje', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: detalle({
            status: 'en_proceso',
            payment: { required: true, amount: 15000 },
            results: undefined,
          }),
        },
      }),
    });
    renderDetalle();

    expect(await screen.findByTestId('aviso-en-curso')).toHaveTextContent(
      /Los puntajes se publican cuando termina/,
    );
    expect(screen.getByTestId('patrulla-1')).toHaveTextContent('2 de 2 blancos');
    expect(screen.queryByTestId('podio-raso')).toBeNull();
  });

  /**
   * **Dos filas, no una** (`REF4-5`).
   *
   * Nombre, categoría y estaca en línea no entran a 320 px: el nombre se
   * truncaba a dos letras para hacerle lugar al chip de estaca, y saber quién
   * está en cada patrulla es justamente para lo que se mira esta pantalla.
   */
  it('el nombre va con la categoría, y la estaca en otra fila', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: { tournament: detalle({ status: 'en_proceso', results: undefined }) },
      }),
    });
    renderDetalle();

    const patrulla = await screen.findByTestId('patrulla-1');
    const nombre = within(patrulla).getByText(/Pérez/);
    const arriba = nombre.parentElement as HTMLElement;
    const miembro = nombre.closest('li') as HTMLElement;

    // El nombre y la categoría comparten línea.
    expect(arriba.textContent).toMatch(new RegExp(CATEGORY_INFO.raso.label));

    // La estaca está en el mismo miembro, pero NO en esa línea.
    expect(miembro.textContent ?? '').toMatch(/azul/i);
    expect(arriba.textContent ?? '').not.toMatch(/azul/i);

    /*
      Y el miembro apila, no alinea.

      Sin esto el test pasaba con la fila vuelta a una sola línea: el
      agrupamiento del DOM no cambia, cambia la dirección del flex. Lo destapó
      un control de mutación.
    */
    expect(miembro.className).toContain('flex-col');
  });

  /**
   * `FE-36`: el botón al formulario de pre-inscripción, si el admin lo cargó.
   *
   * Sale del sitio: otra pestaña, sin `window.opener` ni referer, y el dominio a la vista para que
   * se sepa adónde lleva antes de tocarlo.
   */
  describe('botón de pre-inscripción', () => {
    it('con link, ofrece pre-inscribirse en otra pestaña y dice a qué sitio lleva', async () => {
      servidor({
        '/api/public/tournaments/t1': () => ({
          json: { tournament: detalle({ registrationUrl: 'https://forms.gle/AbCdEf123' }) },
        }),
      });
      renderDetalle();

      const boton = await screen.findByRole('link', { name: /pre-inscribirme/i });
      expect(boton).toHaveAttribute('href', 'https://forms.gle/AbCdEf123');
      expect(boton).toHaveAttribute('target', '_blank');
      expect(boton.getAttribute('rel')?.split(' ')).toEqual(
        expect.arrayContaining(['noopener', 'noreferrer']),
      );
      expect(boton).toHaveAccessibleName(/otra pestaña/);
      expect(screen.getByText('forms.gle')).toBeDefined();
    });

    it('sin link no muestra nada: ni botón apagado ni aviso', async () => {
      servidor({
        '/api/public/tournaments/t1': () => ({
          json: { tournament: detalle({ registrationUrl: null }) },
        }),
      });
      renderDetalle();
      await screen.findByText('Estaca Azul');

      expect(screen.queryByRole('link', { name: /pre-inscribirme/i })).toBeNull();
    });

    /**
     * El servidor sólo guarda `https:` (`BE-27`). Si igual llegara otra cosa —una respuesta vieja en
     * caché, un proxy—, la landing no la convierte en enlace: un `javascript:` en un `href` corre.
     */
    it('un link que no es https no se dibuja', async () => {
      servidor({
        '/api/public/tournaments/t1': () => ({
          json: { tournament: detalle({ registrationUrl: 'javascript:alert(1)' }) },
        }),
      });
      renderDetalle();
      await screen.findByText('Estaca Azul');

      expect(screen.queryByRole('link', { name: /pre-inscribirme/i })).toBeNull();
    });
  });

  it('muestra la estaca con el nombre, no sólo el color', async () => {
    servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: detalle() } }) });
    renderDetalle();

    expect(await screen.findByText('Estaca Azul')).toBeDefined();
  });

  it('un torneo que no existe muestra el error y una salida', async () => {
    renderDetalle();

    expect(await screen.findByRole('alert')).toHaveTextContent('No se encontró.');
    expect(screen.getByText('Volver a los torneos')).toBeDefined();
  });

  // ── REF-7 · Ficha del torneo ───────────────────────────────────────────────

  it('resalta el estado con palabras, no sólo con un color', async () => {
    servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: detalle() } }) });
    renderDetalle();

    expect(await screen.findByTestId('estado-torneo')).toHaveTextContent(/Resultados oficiales/);
  });

  /**
   * **De qué estuvo hecho el torneo**, al final de la ficha.
   *
   * Los dos repartos salen de datos que ya venían en la respuesta —los blancos
   * con su modalidad y los miembros de cada patrulla con su categoría— así que
   * no hizo falta tocar el backend.
   */
  it('muestra las dos donas: modalidades y categorías', async () => {
    servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: detalle() } }) });
    renderDetalle('estadisticas');

    expect(await screen.findByTestId('torta-modalidades')).toBeDefined();
    expect(screen.getByTestId('torta-categorías')).toBeDefined();
  });

  /**
   * **El color no va solo.** Cada porción figura escrita con su nombre y su
   * porcentaje: un color sin nombre no dice nada a quien no distingue dos
   * verdes ni a quien no conoce el código de colores del proyecto.
   */
  it('cada porción lleva su nombre y su porcentaje', async () => {
    servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: detalle() } }) });
    renderDetalle('estadisticas');

    // Un blanco 3D y uno de sala: mitad y mitad.
    const torta = await screen.findByTestId('torta-modalidades');
    const bloque = torta.parentElement?.parentElement?.textContent ?? '';

    /*
      Las etiquetas se leen del catálogo, no se escriben acá.

      Estaba puesto a mano como «Sala» y `REF4-1` lo acortó a «18 m»: el test se
      rompió, que es la señal correcta — se estaba usando la etiqueta como
      identidad. Lo que importa es que **cada porción se nombre**, no con qué
      palabra.
    */
    expect(bloque).toContain(SCORING['3d'].label);
    expect(bloque).toContain(SCORING.sala.label);
    expect(bloque).toMatch(/50%/);
  });

  it('los porcentajes de cada dona suman 100', async () => {
    servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: detalle() } }) });
    renderDetalle('estadisticas');

    const torta = await screen.findByTestId('torta-modalidades');
    const bloque = torta.parentElement?.parentElement?.textContent ?? '';
    const pcts = [...bloque.matchAll(/(\d+)%/g)].map((m) => Number(m[1]));

    expect(pcts.reduce((n, x) => n + x, 0)).toBe(100);
  });

  it('muestra el valor de la inscripción formateado', async () => {
    servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: detalle() } }) });
    renderDetalle();

    expect(await screen.findByTestId('inscripcion')).toHaveTextContent('$ 15.000');
  });

  // Una lista suelta no deja ver que el recorrido ES una secuencia, que es
  // justo lo que hay que caminar.
  it('dibuja el recorrido con un blanco por caja, en orden', async () => {
    servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: detalle() } }) });
    renderDetalle();

    const diagrama = await screen.findByTestId('diagrama-recorrido');
    const cajas = within(diagrama).getAllByRole('listitem');

    expect(cajas.length).toBeGreaterThan(0);
    // Cada caja dice su número, su modalidad y sus flechas.
    expect(cajas[0]).toHaveTextContent(/1/);
    expect(cajas[0]).toHaveTextContent(/flecha/);
  });
});

// ── FE-57 · Página del torneo en pestañas ────────────────────────────────────

/** Un testigo de la URL, para ver qué queda en `?vista=`. */
function Ubicacion() {
  const { search } = useLocation();
  return <output data-testid="ubicacion">{search}</output>;
}

/**
 * Pestañas «Puntajes», «Información» y «Estadísticas» (`FE-57`, Fase 12).
 *
 * El encabezado queda arriba de las pestañas (decisión 3). Publicado abre en
 * «Puntajes»; en curso o próxima fecha no hay «Puntajes» y abre en
 * «Información» (decisión 4). La pestaña va en `?vista=` (decisión 5).
 */
describe('TournamentPage · pestañas', () => {
  const resultado = {
    id: 'p-juan',
    firstName: 'Juan',
    lastName: 'Pérez',
    category: 'raso',
    total: 45,
    normalizedPct: 86.54,
    firstRingCount: 3,
    secondRingCount: 4,
    xCount: 1,
    mCount: 0,
  };
  const torneo = (o: Record<string, unknown> = {}) => ({
    id: 't1',
    name: '3ª fecha',
    date: '2026-08-08',
    description: '',
    status: 'publicado',
    payment: { required: false, amount: 0 },
    targets: [
      { index: 1, modality: '3d', arrows: 2 },
      { index: 2, modality: 'sala', arrows: 3 },
    ],
    maxPossibleScore: 52,
    patrols: [
      {
        number: 1,
        startTargetIndex: 1,
        status: 'cerrada',
        targetsCompleted: 2,
        members: [{ firstName: 'Juan', lastName: 'Pérez', category: 'raso', stake: 'azul' }],
      },
    ],
    results: [resultado],
    ...o,
  });

  const abrir = (ruta = '/torneos/t1') =>
    renderEn(
      <>
        <TournamentPage />
        <Ubicacion />
      </>,
      ruta,
      '/torneos/:id',
    );
  const con = (o: Record<string, unknown> = {}) =>
    servidor({ '/api/public/tournaments/t1': () => ({ json: { tournament: torneo(o) } }) });

  it('un torneo publicado abre en «Puntajes», con el encabezado arriba', async () => {
    con();
    abrir();

    const puntajes = await screen.findByRole('tab', { name: 'Puntajes' });
    expect(puntajes).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Info' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Estadísticas' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '3ª fecha' })).toBeInTheDocument();
    expect(screen.getByTestId('datos-del-recorrido')).toBeInTheDocument();

    expect(screen.getByTestId('podio-raso')).toBeInTheDocument();
    expect(screen.queryByTestId('patrulla-1')).toBeNull();
    expect(screen.queryByTestId('diagrama-recorrido')).toBeNull();
  });

  it('«Información» muestra las patrullas y el recorrido, y lo deja en la URL', async () => {
    con();
    abrir();

    fireEvent.click(await screen.findByRole('tab', { name: 'Info' }));

    expect(screen.getByTestId('patrulla-1')).toBeInTheDocument();
    expect(screen.getByTestId('diagrama-recorrido')).toBeInTheDocument();
    expect(screen.queryByTestId('podio-raso')).toBeNull();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('?vista=informacion');
  });

  it('el panel visible está unido a su pestaña', async () => {
    con();
    abrir();

    const panel = await screen.findByRole('tabpanel');
    expect(panel).toHaveAttribute('aria-labelledby', 'torneo-pestana-puntajes');
    expect(panel).toHaveAttribute('id', 'torneo-panel-puntajes');
  });

  it('`?vista=estadisticas` abre directamente en «Estadísticas», con las donas', async () => {
    con();
    abrir('/torneos/t1?vista=estadisticas');

    expect(await screen.findByRole('tab', { name: 'Estadísticas' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await screen.findByTestId('torta-modalidades')).toBeInTheDocument();
    expect(screen.queryByTestId('podio-raso')).toBeNull();
  });

  it('una `?vista=` que no existe cae en la pestaña por defecto', async () => {
    con();
    abrir('/torneos/t1?vista=cualquiercosa');

    expect(await screen.findByRole('tab', { name: 'Puntajes' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('una próxima fecha no tiene «Puntajes» y abre en «Información»', async () => {
    con({
      status: 'sin_iniciar',
      results: undefined,
      patrols: [
        {
          number: 1,
          startTargetIndex: 1,
          members: [{ firstName: 'Juan', lastName: 'Pérez', category: 'raso' }],
        },
      ],
    });
    abrir('/torneos/t1?vista=puntajes');

    expect(await screen.findByRole('tab', { name: 'Info' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByRole('tab', { name: 'Puntajes' })).toBeNull();
    expect(screen.getByTestId('aviso-proxima')).toBeInTheDocument();
  });

  it('en curso: «Estadísticas» sólo trae las donas, sin pedir puntajes', async () => {
    con({ status: 'en_proceso', results: undefined });
    abrir('/torneos/t1?vista=estadisticas');

    expect(await screen.findByTestId('torta-modalidades')).toBeInTheDocument();
    expect(screen.getByText(/se ven cuando el torneo se publica/)).toBeInTheDocument();
    expect(llamadas.some((u) => u.includes('/estadisticas'))).toBe(false);
  });
});

// ── FE-58 · Puntajes: la fila entera abre la tarjeta ─────────────────────────

describe('TournamentPage · fila de resultados tocable', () => {
  const fila = (o: Record<string, unknown>) => ({
    category: 'raso',
    total: 40,
    normalizedPct: 76.92,
    firstRingCount: 1,
    secondRingCount: 2,
    xCount: 1,
    mCount: 0,
    ...o,
  });
  beforeEach(() => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: {
            id: 't1',
            name: '3ª fecha',
            date: '2026-08-08',
            description: '',
            status: 'publicado',
            payment: { required: false, amount: 0 },
            targets: [{ index: 1, modality: 'sala', arrows: 3 }],
            maxPossibleScore: 30,
            patrols: [],
            results: [
              fila({ id: 'p-juan', firstName: 'Juan', lastName: 'Pérez', total: 45 }),
              fila({ id: 'p-ana', firstName: 'Ana', lastName: 'Gómez' }),
            ],
          },
        },
      }),
    });
  });

  function abrir() {
    render(
      <MemoryRouter initialEntries={['/torneos/t1']}>
        <Routes>
          <Route path="/torneos/:id" element={<TournamentPage />} />
          <Route path="/torneos/:id/participantes/:pid" element={<p>Tarjeta abierta</p>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('tocar el puntaje, no sólo el nombre, abre la tarjeta del arquero', async () => {
    abrir();
    const podio = await screen.findByTestId('podio-raso');

    fireEvent.click(within(podio).getByText('45'));

    expect(await screen.findByText('Tarjeta abierta')).toBeInTheDocument();
  });

  it('cada fila sigue teniendo un solo enlace: el lector oye uno por arquero', async () => {
    abrir();
    const podio = await screen.findByTestId('podio-raso');

    for (const tr of podio.querySelectorAll('tbody tr')) {
      expect(within(tr as HTMLElement).getAllByRole('link')).toHaveLength(1);
    }
  });

  it('el encabezado de cada categoría lleva su ícono además del nombre', async () => {
    abrir();
    const podio = await screen.findByTestId('podio-raso');

    const titulo = within(podio).getByRole('heading', { name: CATEGORY_INFO.raso.label });
    expect(titulo.querySelector('svg')).not.toBeNull();
  });
});

// ── FE-61 · Información con iconos y colores ─────────────────────────────────

describe('TournamentPage · iconos de modalidad y categoría', () => {
  beforeEach(() => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: {
            id: 't1',
            name: '3ª fecha',
            date: '2026-08-08',
            description: '',
            status: 'en_proceso',
            payment: { required: false, amount: 0 },
            targets: [
              { index: 1, modality: '3d', arrows: 2 },
              { index: 2, modality: 'campo', arrows: 3 },
            ],
            maxPossibleScore: 40,
            patrols: [
              {
                number: 1,
                startTargetIndex: 1,
                status: 'en_proceso',
                targetsCompleted: 1,
                members: [
                  { firstName: 'Juan', lastName: 'Pérez', category: 'raso', stake: 'azul' },
                ],
              },
            ],
          },
        },
      }),
    });
  });

  it('la mezcla de modalidades del encabezado va en chips con su ícono', async () => {
    renderEn(<TournamentPage />, '/torneos/t1', '/torneos/:id');

    const mezcla = await screen.findByTestId('mezcla-de-modalidades');
    expect(mezcla.querySelectorAll('[data-chip="modalidad"] svg')).toHaveLength(2);
  });

  it('cada blanco del recorrido lleva el ícono de su modalidad y la nombra con texto', async () => {
    renderEn(<TournamentPage />, '/torneos/t1', '/torneos/:id');

    const cajas = within(await screen.findByTestId('diagrama-recorrido')).getAllByRole('listitem');
    expect(cajas[0]?.querySelector('svg')).not.toBeNull();
    expect(cajas[0]).toHaveTextContent(SCORING['3d'].label);
    expect(cajas[1]).toHaveTextContent(SCORING.campo.label);
  });

  /**
   * `FE-70`, Fase 13: la cara, la distancia y el animal del blanco, en texto, debajo de las
   * flechas. Un blanco sin datos —o de un torneo de antes— se ve como siempre.
   */
  it('cada blanco del recorrido muestra su cara, su distancia o su animal', async () => {
    servidor({
      '/api/public/tournaments/t1': () => ({
        json: {
          tournament: {
            id: 't1',
            name: '3ª fecha',
            date: '2026-08-08',
            description: '',
            status: 'en_proceso',
            payment: { required: false, amount: 0 },
            targets: [
              { index: 1, modality: '3d', arrows: 2, animal: { id: 'a1', nombre: 'Ciervo' } },
              {
                index: 2,
                modality: 'campo',
                arrows: 3,
                cara: 'triple',
                tipoDeDistancia: 'desconocida',
                animal: null,
              },
              { index: 3, modality: 'campo', arrows: 3 },
            ],
            maxPossibleScore: 58,
            patrols: [],
          },
        },
      }),
    });
    renderEn(<TournamentPage />, '/torneos/t1', '/torneos/:id');

    const cajas = within(await screen.findByTestId('diagrama-recorrido')).getAllByRole('listitem');
    expect(cajas[0]).toHaveTextContent('Ciervo');
    expect(cajas[1]).toHaveTextContent('Triple spot');
    expect(cajas[1]).toHaveTextContent('Distancia desconocida');
    expect(cajas[2]?.querySelector('[data-testid="datos-del-blanco"]')).toBeNull();
  });

  it('la categoría de cada miembro de la patrulla va con su ícono', async () => {
    renderEn(<TournamentPage />, '/torneos/t1', '/torneos/:id');

    const patrulla = await screen.findByTestId('patrulla-1');
    const chip = patrulla.querySelector('[data-chip="categoria"]');
    expect(chip).toHaveTextContent(CATEGORY_INFO.raso.label);
    expect(chip?.querySelector('svg')).not.toBeNull();
  });
});

// ── FE-60 · Pestaña «Estadísticas» ───────────────────────────────────────────

describe('TournamentPage · estadísticas de puntaje', () => {
  const blancos = [
    { index: 1, modality: '3d', arrows: 3 },
    { index: 2, modality: '3d', arrows: 3 },
    { index: 3, modality: 'campo', arrows: 3 },
  ];
  const torneo = (o: Record<string, unknown> = {}) => ({
    id: 't1',
    name: '3ª fecha',
    date: '2026-08-08',
    description: '',
    status: 'publicado',
    payment: { required: false, amount: 0 },
    targets: blancos,
    maxPossibleScore: 84,
    patrols: [],
    results: [],
    ...o,
  });
  const estadisticas = (o: Record<string, unknown> = {}) => ({
    porModalidad: [
      { modality: 'campo', pct: 55.5, arqueros: 3 },
      { modality: '3d', pct: 70.25, arqueros: 3 },
    ],
    porCategoriaYModalidad: [
      { category: 'recurvo', modality: 'campo', pct: 60, arqueros: 2 },
      { category: 'recurvo', modality: '3d', pct: 65, arqueros: 2 },
      { category: 'compuesto', modality: 'campo', pct: 46.5, arqueros: 1 },
      { category: 'compuesto', modality: '3d', pct: 80.75, arqueros: 1 },
    ],
    porBlanco: [
      { index: 1, modality: '3d', pct: 90, tiraron: 3 },
      { index: 2, modality: '3d', pct: 50.5, tiraron: 3 },
      { index: 3, modality: 'campo', pct: 55.5, tiraron: 3 },
    ],
    porCategoriaYBlanco: [
      {
        category: 'recurvo',
        arqueros: 2,
        blancos: [
          { index: 1, modality: '3d', pct: 85, tiraron: 2 },
          { index: 2, modality: '3d', pct: 45, tiraron: 2 },
          { index: 3, modality: 'campo', pct: 60, tiraron: 2 },
        ],
      },
      {
        category: 'compuesto',
        arqueros: 1,
        blancos: [
          { index: 1, modality: '3d', pct: 100, tiraron: 1 },
          { index: 2, modality: '3d', pct: 61.5, tiraron: 1 },
          { index: 3, modality: 'campo', pct: 46.5, tiraron: 1 },
        ],
      },
    ],
    ...o,
  });
  const con = (t: Record<string, unknown> = {}, e: Record<string, unknown> = {}) =>
    servidor({
      '/api/public/tournaments/t1': () => ({ json: { tournament: torneo(t) } }),
      '/api/public/tournaments/t1/estadisticas': () => ({
        json: { estadisticas: estadisticas(e) },
      }),
    });
  const abrir = () =>
    renderEn(<TournamentPage />, '/torneos/t1?vista=estadisticas', '/torneos/:id');

  it('multitarget: las cuatro secciones y las donas', async () => {
    con();
    abrir();

    expect(await screen.findByTestId('est-modalidades')).toBeInTheDocument();
    expect(screen.getByTestId('est-categoria-modalidad')).toBeInTheDocument();
    expect(screen.getByTestId('est-blancos')).toBeInTheDocument();
    expect(screen.getByTestId('est-por-categoria')).toBeInTheDocument();
    expect(screen.getByTestId('torta-modalidades')).toBeInTheDocument();
  });

  /**
   * `FE-64`, Fase 13: cada sección explica su número, plegado, en lenguaje de club. Y el panel dice
   * por qué falta alguien: los arqueros sin puntaje no entran (`SH-19`).
   */
  it('cada sección explica su porcentaje, plegado', async () => {
    con();
    abrir();

    await screen.findByTestId('est-modalidades');
    for (const id of [
      'est-modalidades',
      'est-categoria-modalidad',
      'est-blancos',
      'est-por-categoria',
    ]) {
      const explicacion = screen.getByTestId(id).querySelector('details');
      expect(explicacion, id).not.toBeNull();
      expect(explicacion, id).not.toHaveAttribute('open');
    }
    expect(screen.getByTestId('est-modalidades')).toHaveTextContent(/de cada 100 puntos/i);
    expect(screen.getByTestId('est-blancos')).toHaveTextContent(/fácil/);
    expect(
      screen.getByText(/Los arqueros sin puntaje no entran en las estadísticas/),
    ).toBeVisible();
  });

  it('cada modalidad con su ícono, su nombre y su % promedio', async () => {
    con();
    abrir();

    const seccion = await screen.findByTestId('est-modalidades');
    const filas = within(seccion).getAllByRole('listitem');
    expect(filas[0]).toHaveTextContent(SCORING.campo.label);
    expect(filas[0]).toHaveTextContent('55.5%');
    expect(filas[1]).toHaveTextContent('70.25%');
    expect(filas[0]?.querySelector('svg')).not.toBeNull();
  });

  it('marca, con texto, la categoría que rindió mejor en cada modalidad', async () => {
    con();
    abrir();

    const tabla = await screen.findByTestId('est-categoria-modalidad');
    // En campo, recurvo (60); en 3D, compuesto (80,75).
    const mejores = within(tabla).getAllByText('mejor');
    expect(mejores).toHaveLength(2);
    expect(mejores[0]?.closest('td')).toHaveTextContent('60%');
    expect(mejores[1]?.closest('td')).toHaveTextContent('80.75%');
  });

  /**
   * Pedido del autor, 2026-12-01: en la tabla de cada gráfico y en el más fácil y el más difícil,
   * qué se tiró en cada blanco, para asociar el número con lo que se recuerda del recorrido.
   */
  it('las tablas y los extremos dicen qué se tiró en cada blanco', async () => {
    con({
      targets: [
        { index: 1, modality: '3d', arrows: 2, animal: { id: 'a1', nombre: 'Ciervo' } },
        { index: 2, modality: '3d', arrows: 2, description: 'Jabalí' },
        { index: 3, modality: 'campo', arrows: 3, cara: 'triple', tipoDeDistancia: 'desconocida' },
      ],
    });
    abrir();

    const seccion = await screen.findByTestId('est-blancos');
    const filas = within(seccion).getAllByRole('row').slice(1);
    expect(filas[0]).toHaveTextContent('Ciervo');
    expect(filas[1]).toHaveTextContent('Jabalí');
    expect(filas[2]).toHaveTextContent('Triple spot · Distancia desconocida');
    expect(within(seccion).getByTestId('blanco-mas-facil')).toHaveTextContent('Ciervo');

    const porCategoria = screen.getByTestId('est-por-categoria');
    expect(within(porCategoria).getAllByRole('row')[1]).toHaveTextContent('Ciervo');
  });

  it('el gráfico de blancos va por número y dice el más fácil y el más difícil', async () => {
    con();
    abrir();

    const seccion = await screen.findByTestId('est-blancos');
    const barras = within(seccion).getAllByTestId('barra-de-blanco');
    expect(barras.map((b) => b.getAttribute('data-blanco'))).toEqual(['1', '2', '3']);
    expect(within(seccion).getByTestId('blanco-mas-facil')).toHaveTextContent('Blanco 1');
    expect(within(seccion).getByTestId('blanco-mas-dificil')).toHaveTextContent('Blanco 2');
  });

  it('por categoría: se elige con un chip y cambia el gráfico', async () => {
    con();
    abrir();

    const seccion = await screen.findByTestId('est-por-categoria');
    expect(within(seccion).getByText('Blanco 1 · 3D: 85%')).toBeInTheDocument();

    fireEvent.click(within(seccion).getByRole('button', { name: /Compuesto/ }));

    expect(within(seccion).getByRole('button', { name: /Compuesto/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(seccion).getByText('Blanco 1 · 3D: 100%')).toBeInTheDocument();
  });

  /** `FE-74`, Fase 14: el más fácil y el más difícil de cada categoría, como la general. */
  it('por categoría: el más fácil y el más difícil de la elegida, y cambian con el chip', async () => {
    con();
    abrir();

    const seccion = await screen.findByTestId('est-por-categoria');
    expect(within(seccion).getByTestId('blanco-mas-facil')).toHaveTextContent(
      /El más fácil para Recurvo.*Blanco 1.*85%/,
    );
    expect(within(seccion).getByTestId('blanco-mas-dificil')).toHaveTextContent(
      /El más difícil para Recurvo.*Blanco 2.*45%/,
    );

    fireEvent.click(within(seccion).getByRole('button', { name: /Compuesto/ }));

    expect(within(seccion).getByTestId('blanco-mas-facil')).toHaveTextContent(/Blanco 1.*100%/);
    expect(within(seccion).getByTestId('blanco-mas-dificil')).toHaveTextContent(/Blanco 3.*46.5%/);
  });

  it('una sola modalidad: sin la tabla de categoría y modalidad, y el % como dato', async () => {
    con(
      { targets: [{ index: 1, modality: '3d', arrows: 3 }] },
      {
        porModalidad: [{ modality: '3d', pct: 70.25, arqueros: 3 }],
        porCategoriaYModalidad: [{ category: 'recurvo', modality: '3d', pct: 70.25, arqueros: 3 }],
      },
    );
    abrir();

    const seccion = await screen.findByTestId('est-modalidades');
    expect(within(seccion).queryAllByRole('listitem')).toHaveLength(0);
    expect(seccion).toHaveTextContent('70.25%');
    expect(screen.queryByTestId('est-categoria-modalidad')).toBeNull();
  });

  it('una sola categoría: sin selector', async () => {
    con(
      {},
      {
        porCategoriaYBlanco: [
          {
            category: 'recurvo',
            arqueros: 2,
            blancos: [{ index: 1, modality: '3d', pct: 85, tiraron: 2 }],
          },
        ],
      },
    );
    abrir();

    const seccion = await screen.findByTestId('est-por-categoria');
    expect(within(seccion).queryAllByRole('button')).toHaveLength(0);
  });

  it('si falla, lo dice y deja reintentar; las donas se ven igual', async () => {
    let intentos = 0;
    servidor({
      '/api/public/tournaments/t1': () => ({ json: { tournament: torneo() } }),
      '/api/public/tournaments/t1/estadisticas': () => {
        intentos++;
        return intentos === 1
          ? { status: 500, json: { error: { message: 'Se cayó.' } } }
          : { json: { estadisticas: estadisticas() } };
      },
    });
    abrir();

    expect(await screen.findByTestId('torta-modalidades')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByTestId('est-modalidades')).toBeInTheDocument();
  });
});

// ── FE-20 · Ficha de arquero ─────────────────────────────────────────────────

describe('ArcherPage', () => {
  const renderFicha = () => renderEn(<ArcherPage />, '/arqueros/a1', '/arqueros/:id');

  const modalidad = (o: Record<string, unknown>) => ({
    modality: 'sala',
    torneos: 2,
    targets: 8,
    total: 220,
    maxPossible: 240,
    pct: 91.67,
    mejorPct: 95,
    mejorTournamentId: 't1',
    firstRingCount: 12,
    secondRingCount: 6,
    xCount: 4,
    mCount: 0,
    ...o,
  });

  /** La respuesta de `BE-35`, con lo que cada test quiera pisar. */
  const fichaDe = (o: Record<string, unknown> = {}) => ({
    json: {
      archer: {
        id: 'a1',
        firstName: 'Juan',
        lastName: 'Pérez',
        category: 'raso',
        ficha: {
          torneos: 3,
          temporadas: 2,
          podios: { oro: 1, plata: 2, bronce: 0 },
          mejorPct: { tournamentId: 't2', tournamentName: 'Corto', total: 90, pct: 90 },
          mejorPuntaje: { tournamentId: 't1', tournamentName: 'Largo', total: 300, pct: 75 },
          totales: { firstRingCount: 20, secondRingCount: 9, xCount: 4, mCount: 2 },
          porModalidad: [
            modalidad({}),
            modalidad({ modality: 'campo', pct: 70, mejorPct: 80, xCount: null, mCount: 2 }),
          ],
          evolucion: [
            { tournamentId: 't1', tournamentName: 'Largo', date: '2026-03-01', pct: 75 },
            { tournamentId: 't2', tournamentName: 'Corto', date: '2026-05-01', pct: 90 },
          ],
          evolucionPorModalidad: {
            sala: [
              { tournamentId: 't1', tournamentName: 'Largo', date: '2026-03-01', pct: 88 },
              { tournamentId: 't2', tournamentName: 'Corto', date: '2026-05-01', pct: 95 },
            ],
            campo: [
              { tournamentId: 't1', tournamentName: 'Largo', date: '2026-03-01', pct: 60 },
              { tournamentId: 't2', tournamentName: 'Corto', date: '2026-05-01', pct: 80 },
            ],
          },
        },
        torneos: [
          {
            tournamentId: 't2',
            participantId: 'p2',
            name: 'Corto',
            date: '2026-05-01',
            seasonId: 's1',
            category: 'raso',
            position: 1,
            total: 90,
            maxPossibleScore: 100,
            pct: 90,
          },
          {
            tournamentId: 't1',
            participantId: 'p1',
            name: 'Largo',
            date: '2026-03-01',
            seasonId: 's1',
            category: 'raso',
            position: 5,
            total: 300,
            maxPossibleScore: 400,
            pct: 75,
          },
        ],
        seasons: [
          {
            seasonId: 's1',
            category: 'raso',
            tournamentsPlayed: 3,
            bestNormalizedPct: 84.5,
            bestRawScore: 279,
            bestNAvgPct: 81.2,
            totalX: 15,
            totalFirstRing: 40,
            totalSecondRing: 22,
            totalM: 3,
          },
        ],
        ...o,
      },
    },
  });

  const valorDe = (el: HTMLElement, etiqueta: string) =>
    within(el).getByText(etiqueta, { selector: 'dt' }).nextElementSibling;

  /** `FE-53`: la carrera entera arriba, sin depender de una temporada. */
  it('arriba: temporadas, torneos, podios y las mejores marcas con su torneo', async () => {
    servidor({ '/api/public/archers/a1': () => fichaDe() });
    renderFicha();

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Pérez, Juan');
    const datos = screen.getByTestId('datos-de-carrera');
    expect(valorDe(datos, 'Temporadas')).toHaveTextContent('2');
    expect(valorDe(datos, 'Torneos')).toHaveTextContent('3');
    expect(valorDe(datos, 'Mejor %')).toHaveTextContent('90%');
    expect(valorDe(datos, 'Mejor %')).toHaveTextContent('Corto');
    expect(valorDe(datos, 'Mejor puntaje')).toHaveTextContent('300');
    expect(valorDe(datos, 'Mejor puntaje')).toHaveTextContent('Largo');
    // Cada medalla con su nombre: el emoji nunca va solo.
    expect(screen.getByLabelText('1 primer puesto')).toBeInTheDocument();
    expect(screen.getByLabelText('2 segundo puesto')).toBeInTheDocument();
    expect(screen.getByLabelText('0 tercer puesto')).toBeInTheDocument();
  });

  it('por modalidad explica qué es el porcentaje (`FE-64`)', async () => {
    servidor({ '/api/public/archers/a1': () => fichaDe() });
    renderFicha();

    const seccion = await screen.findByTestId('carrera-por-modalidad');
    const explicacion = seccion.querySelector('details');
    expect(explicacion).not.toBeNull();
    expect(explicacion).toHaveTextContent(/de cada 100 puntos/i);
  });

  it('por modalidad: % de toda la carrera, mejor % y anillos; la X sólo donde existe', async () => {
    servidor({ '/api/public/archers/a1': () => fichaDe() });
    renderFicha();

    const tabla = await screen.findByTestId('carrera-por-modalidad');
    const filas = within(tabla).getAllByRole('row').slice(1);
    expect(filas.map((f) => f.querySelector('td')?.textContent)).toEqual(['18 m', 'Campo']);
    expect(filas[0]).toHaveTextContent(/91\.67%.*95%.*12.*6.*4/);
    expect(within(filas[1] as HTMLElement).getByLabelText('No aplica')).toBeInTheDocument();
  });

  it('cada torneo lleva a su tarjeta, con el puesto y la medalla', async () => {
    servidor({ '/api/public/archers/a1': () => fichaDe() });
    renderFicha();

    const torneos = await screen.findByTestId('torneos-del-arquero');
    expect(within(torneos).getByRole('link', { name: /Corto/ })).toHaveAttribute(
      'href',
      '/torneos/t2/participantes/p2',
    );
    expect(within(torneos).getByLabelText('primer puesto')).toBeInTheDocument();
  });

  it('la evolución general, y por modalidad con un selector', async () => {
    servidor({ '/api/public/archers/a1': () => fichaDe() });
    renderFicha();

    const general = await screen.findByTestId('evolucion-general');
    expect(within(general).getByRole('img')).toHaveAccessibleName(/Largo: 75%.*Corto: 90%/);

    const porModalidad = screen.getByTestId('evolucion-por-modalidad');
    expect(within(porModalidad).getByRole('img')).toHaveAccessibleName(/Largo: 88%/);
    fireEvent.change(within(porModalidad).getByRole('combobox', { name: 'Modalidad' }), {
      target: { value: 'campo' },
    });
    expect(within(porModalidad).getByRole('img')).toHaveAccessibleName(/Largo: 60%.*Corto: 80%/);
  });

  it('con una sola modalidad no hay selector', async () => {
    servidor({
      '/api/public/archers/a1': () => {
        const r = fichaDe();
        const { ficha } = r.json.archer;
        // Sólo 18 m: la ficha no ofrece elegir modalidad.
        return fichaDe({
          ficha: {
            ...ficha,
            porModalidad: [modalidad({})],
            evolucionPorModalidad: { sala: ficha.evolucionPorModalidad.sala },
          },
        });
      },
    });
    renderFicha();

    await screen.findByTestId('carrera-por-modalidad');
    expect(screen.queryByRole('combobox', { name: 'Modalidad' })).not.toBeInTheDocument();
  });

  it('por temporada sigue mostrando lo del ranking', async () => {
    servidor({ '/api/public/archers/a1': () => fichaDe() });
    renderFicha();

    const temporada = await screen.findByTestId('temporada-s1');
    expect(temporada).toHaveTextContent('Raso');
    /*
      **El porcentaje y el bruto son dos datos, no uno.** El que ordena el ranking es el valor y el
      bruto va debajo, en chico.
    */
    expect(temporada).toHaveTextContent('81.2%');
    expect(temporada).toHaveTextContent('84.5%');
    expect(temporada).toHaveTextContent('279 puntos');
    expect(valorDe(temporada, 'Máx')).toHaveTextContent('40');
    expect(valorDe(temporada, '2°')).toHaveTextContent('22');
  });

  // El padrón del club no se filtra hacia afuera.
  it('un arquero sin torneos publicados no tiene ficha', async () => {
    renderFicha();

    expect(await screen.findByRole('alert')).toHaveTextContent('No se encontró.');
    expect(screen.getByText('Volver al ranking')).toBeDefined();
  });
});

// ── FE-27 · Alta pública de arquero ──────────────────────────────────────────

/**
 * Primera pantalla de la landing que escribe. No inscribe a nada: el
 * autoregistro queda `pendiente` de que el club lo apruebe (`BE-20`/`BE-22`).
 */
describe('ArcherRegisterPage', () => {
  const renderAlta = () => renderEn(<ArcherRegisterPage />, '/alta', '/alta');

  const completar = () => {
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Pérez' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText('DNI'), { target: { value: '30123456' } });
    fireEvent.click(screen.getByLabelText('Femenino'));
  };

  it('ofrece la categoría principiantes, con su etiqueta corta', () => {
    renderAlta();
    expect(screen.getByRole('option', { name: 'Iniciación' })).toBeDefined();
  });

  it('no manda nada al servidor si falta completar algo', async () => {
    renderAlta();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(await screen.findByRole('alert')).toBeDefined();
    expect(llamadas.some((u) => u.includes('/archers'))).toBe(false);
  });

  // Sin esto el foco se queda en «Enviar» y hay que ir a buscar a mano cuál
  // de los cinco campos falló.
  it('lleva el foco al primer campo vacío al fallar la validación', async () => {
    renderAlta();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    await screen.findByRole('alert');
    expect(screen.getByLabelText('Apellido')).toHaveFocus();
  });

  it('el alta exitosa dice que queda PENDIENTE, nunca que ya está anotado', async () => {
    servidor({
      '/api/public/archers': () => ({
        json: { archer: { id: 'a1', firstName: 'Ana', lastName: 'Pérez', category: 'raso' } },
      }),
    });
    renderAlta();
    completar();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    const confirmacion = await screen.findByRole('status');
    expect(confirmacion).toHaveTextContent(/pendiente/i);
    expect(confirmacion).toHaveTextContent('Pérez, Ana');
    expect(confirmacion.textContent ?? '').not.toMatch(/ya está(s)? anotad[oa]/i);
  });

  // El error del servidor se muestra tal cual, sin reinterpretarlo. Antes el caso
  // era el DNI repetido (409); desde `REF6-6` ese caso responde como un alta nueva
  // para no ser un oráculo, y el error que sí puede llegar es el del cupo por hora.
  it('un error del servidor se muestra tal cual lo manda', async () => {
    servidor({
      '/api/public/archers': () => ({
        status: 429,
        json: {
          error: { code: 'RATE_LIMITED', message: 'Demasiados intentos. Esperá un momento.' },
        },
      }),
    });
    renderAlta();
    completar();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Demasiados intentos. Esperá un momento.',
    );
  });

  /**
   * `REF6-6` / `S-6`. Un campo que ningún humano ve: un bot que rellena el
   * formulario entero lo rellena también, y el servidor descarta esa alta en
   * silencio. Tiene que ser invisible **y** inalcanzable —ni con Tab ni con un
   * lector de pantalla—, o a una persona real le anunciaría un campo sin sentido.
   */
  describe('el campo trampa', () => {
    const trampa = () => document.querySelector<HTMLInputElement>('input[name="sitioWeb"]');

    it('existe, pero un humano no puede verlo ni llegar a él', () => {
      renderAlta();
      const campo = trampa();

      expect(campo).not.toBeNull();
      // Fuera del árbol de accesibilidad, fuera del orden de tabulación y sin
      // autocompletado del navegador.
      expect(campo?.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(campo?.tabIndex).toBe(-1);
      expect(campo?.autocomplete).toBe('off');
      // Y no escondido con `hidden`/`display:none`: muchos bots saltean esos.
      expect(campo?.closest('[hidden]')).toBeNull();
      // Sin etiqueta que un lector de pantalla pudiera anunciar.
      expect(screen.queryByLabelText(/sitio/i)).toBeNull();
    });

    it('un humano lo deja vacío y el alta sale igual', async () => {
      servidor({
        '/api/public/archers': () => ({
          json: { archer: { id: 'a1', firstName: 'Ana', lastName: 'Pérez', category: 'raso' } },
        }),
      });
      renderAlta();
      completar();
      fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
      await screen.findByRole('status');

      const llamada = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/archers'));
      const cuerpo = JSON.parse(String(llamada?.[1]?.body)) as { sitioWeb?: string };
      expect(cuerpo.sitioWeb ?? '').toBe('');
    });

    it('si lo llena un bot, el valor viaja tal cual al servidor para que lo descarte', async () => {
      servidor({
        '/api/public/archers': () => ({
          json: { archer: { id: 'a1', firstName: 'Ana', lastName: 'Pérez', category: 'raso' } },
        }),
      });
      renderAlta();
      completar();
      const campo = trampa();
      if (!campo) throw new Error('el campo trampa tendría que existir');
      fireEvent.change(campo, { target: { value: 'http://ofertas.example' } });
      fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
      await screen.findByRole('status');

      const llamada = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/archers'));
      expect(JSON.parse(String(llamada?.[1]?.body))).toMatchObject({
        sitioWeb: 'http://ofertas.example',
      });
    });
  });

  it('el DNI filtra letras al tipear, y corta en 8 dígitos', () => {
    renderAlta();
    const dni = screen.getByLabelText('DNI') as HTMLInputElement;
    fireEvent.change(dni, { target: { value: '30ab123cd456xx99' } });
    expect(dni.value).toBe('30123456');
  });
});

// ── REF4-5 · El header ───────────────────────────────────────────────────────

describe('Encabezado', () => {
  /**
   * **En el header va sólo el logo de la liga.**
   *
   * El del CBA vive en el pie, junto al de la liga. Tenerlo también acá arriba
   * duplicaba la marca del club en la misma pantalla y comía el ancho que la
   * navegación necesita en un celular.
   */
  it('no lleva el escudo del CBA: ese vive en el pie', () => {
    renderEn(<Encabezado />);
    expect(screen.queryByAltText(/Círculo Bahiense/i)).toBeNull();
  });

  it('el nombre de la liga sigue estando escrito', () => {
    renderEn(<Encabezado />);
    expect(screen.getByText('Liga Bahiense')).toBeDefined();
  });

  /** La navegación no se pierde al reacomodar la marca. */
  it('conserva los dos accesos', () => {
    renderEn(<Encabezado />);

    expect(screen.getByRole('link', { name: 'Ranking' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Torneos' })).toBeDefined();
  });
});

// ── FE-38 · Próximas fechas ──────────────────────────────────────────────────

/**
 * Los torneos que vienen, para que los arqueros sepan qué se juega pronto (`FE-38`,
 * `FUNCTIONAL.md` §5.3). Sólo la convocatoria: fecha, nombre, qué se tira, cuánto sale y, si hay,
 * el botón para pre-anotarse. Sale de `GET /api/public/tournaments/upcoming` (`BE-28`).
 */
describe('Próximas fechas', () => {
  const proxima = (n: number, o: Record<string, unknown> = {}) => ({
    id: `u${n}`,
    name: `${n}ª fecha`,
    date: `2026-12-0${n}T00:00:00.000Z`,
    description: '',
    registrationUrl: null,
    payment: { required: true, amount: 15000 },
    targetCount: 14,
    participantCount: 9,
    modalities: [{ modality: '3d', count: 14, pct: 100 }],
    ...o,
  });
  const conProximas = (tournaments: unknown[]) =>
    servidor({ '/api/public/tournaments/upcoming': () => ({ json: { tournaments } }) });

  const seccion = () => screen.findByRole('region', { name: 'Próximas fechas' });

  it('la portada muestra las tres más cercanas', async () => {
    conProximas([1, 2, 3, 4].map((n) => proxima(n)));
    renderEn(<HomePage />);

    const lista = within(await seccion()).getAllByRole('listitem');
    expect(lista).toHaveLength(3);
    expect(lista[0]).toHaveTextContent('1ª fecha');
    expect(lista[2]).toHaveTextContent('3ª fecha');
  });

  it('cada tarjeta dice cuándo, qué se tira y cuánto sale', async () => {
    conProximas([proxima(5, { payment: { required: false, amount: 0 } })]);
    renderEn(<HomePage />);

    const tarjeta = within(await seccion()).getByRole('listitem');
    expect(tarjeta).toHaveTextContent('5');
    expect(tarjeta).toHaveTextContent('dic');
    // `FE-42`: rótulo primero, y cuántos se anotaron hasta ahora (decisión 1 de la Fase 10).
    expect(tarjeta).toHaveTextContent('Blancos 14 · Inscriptos 9 · Sin costo');
  });

  it('con costo, el monto va al final como las otras cifras', async () => {
    conProximas([proxima(5)]);
    renderEn(<HomePage />);

    const tarjeta = within(await seccion()).getByRole('listitem');
    expect(tarjeta).toHaveTextContent(/Blancos 14 · Inscriptos 9 · Inscripción \$\s?15\.000/);
  });

  it('una respuesta vieja sin inscriptos no rompe la tarjeta: no los menciona', async () => {
    conProximas([proxima(5, { participantCount: undefined })]);
    renderEn(<HomePage />);

    const tarjeta = within(await seccion()).getByRole('listitem');
    expect(tarjeta).toHaveTextContent('Blancos 14');
    expect(tarjeta).not.toHaveTextContent('Inscriptos');
  });

  // `FE-43`: de la tarjeta se entra a la página de la próxima fecha (inscriptos y patrullas).
  it('el nombre de la próxima fecha lleva a su página', async () => {
    conProximas([proxima(1)]);
    renderEn(<HomePage />);

    const tarjeta = within(await seccion()).getByRole('listitem');
    expect(within(tarjeta).getByRole('link', { name: '1ª fecha' })).toHaveAttribute(
      'href',
      '/torneos/u1',
    );
  });

  it('con link, la tarjeta ofrece pre-inscribirse', async () => {
    conProximas([proxima(1, { registrationUrl: 'https://forms.gle/AbCdEf123' })]);
    renderEn(<HomePage />);

    const boton = within(await seccion()).getByRole('link', { name: /pre-inscribirme/i });
    expect(boton).toHaveAttribute('href', 'https://forms.gle/AbCdEf123');
  });

  /** Sin próximas fechas la sección no aparece: un «no hay fechas» en la portada no informa nada. */
  it('sin próximas fechas, la sección no aparece', async () => {
    conProximas([]);
    renderEn(<HomePage />);
    await waitFor(() => expect(llamadas).toContain('/api/public/tournaments/upcoming'));

    expect(screen.queryByRole('region', { name: 'Próximas fechas' })).toBeNull();
  });

  /** Es un extra de la portada: si el pedido falla, se omite sin ensuciar el resto. */
  it('si el pedido falla, la sección no aparece y no muestra error', async () => {
    servidor({ '/api/public/tournaments/upcoming': () => ({ status: 500, json: {} }) });
    renderEn(<HomePage />);
    await waitFor(() => expect(llamadas).toContain('/api/public/tournaments/upcoming'));

    expect(screen.queryByRole('region', { name: 'Próximas fechas' })).toBeNull();
  });

  it('/torneos las muestra todas, arriba del listado', async () => {
    conProximas([1, 2, 3, 4].map((n) => proxima(n)));
    servidor({ '/api/public/tournaments': () => ({ json: { tournaments: [] } }) });
    renderEn(<TournamentsPage />, '/torneos', '/torneos');

    expect(within(await seccion()).getAllByRole('listitem')).toHaveLength(4);
  });
});
