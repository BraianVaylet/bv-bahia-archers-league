import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublishPage } from './pages/Publish.js';
import { TournamentPage } from './pages/Tournament.js';

/**
 * Detalle, seguimiento y publicación (FE-14 y FE-15).
 *
 * La lógica se prueba en `torneo.test.ts`; acá, que las pantallas la usen.
 */

const TORNEO = {
  id: 't1',
  name: '3ª fecha',
  date: '2026-08-08',
  status: 'en_proceso',
  targets: [1, 2, 3, 4].map((index) => ({ index, modality: 'sala', arrows: 3 })),
  maxPossibleScore: 120,
  participantCount: 4,
};

const participante = (o: Record<string, unknown> = {}) => ({
  id: 'x1',
  participantId: 'x1',
  archerId: 'a1',
  firstName: 'Juan',
  lastName: 'Pérez',
  category: 'raso',
  stake: 'azul',
  patrolNumber: 1,
  total: 100,
  normalizedPct: 83.33,
  firstRingCount: 5,
  secondRingCount: 8,
  xCount: 2,
  mCount: 1,
  targetsCompleted: 4,
  status: 'activo',
  signed: true,
  signatureUnlocked: false,
  ...o,
});

const PATRULLAS = [
  { id: 'y1', number: 1, status: 'en_curso', targetsCompleted: 2, members: [] },
  { id: 'y2', number: 2, status: 'en_curso', targetsCompleted: 4, members: [] },
];

type Manejador = (body: unknown) => { status?: number; json: unknown };

let rutas: Record<string, Manejador>;
let llamadas: { method: string; url: string; body: unknown }[];

function servidor(nuevas: Record<string, Manejador>) {
  rutas = { ...rutas, ...nuevas };
}

beforeEach(() => {
  llamadas = [];
  rutas = {
    'GET /api/admin/tournaments/t1': () => ({ json: { tournament: TORNEO } }),
    'GET /api/admin/tournaments/t1/patrols': () => ({ json: { patrols: PATRULLAS } }),
    'GET /api/admin/tournaments/t1/results': () => ({
      json: {
        maxPossibleScore: 120,
        participants: [
          participante(),
          participante({ id: 'x2', lastName: 'Gómez', total: 90, patrolNumber: 1, signed: false }),
        ],
      },
    }),
    'GET /api/admin/tournaments/t1/locked-targets': () => ({ json: { lockedTargets: [1, 2] } }),
    'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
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
  vi.restoreAllMocks();
});

function renderPantalla(
  Componente: typeof TournamentPage | typeof PublishPage,
  ruta = '/wafa/torneos/t1',
) {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path="/wafa/torneos/:id" element={<Componente onVolver={vi.fn()} />} />
        <Route path="/wafa/torneos/:id/publicar" element={<Componente onVolver={vi.fn()} />} />
      </Routes>
    </MemoryRouter>,
  );
}

// ── FE-14 · Detalle y seguimiento ────────────────────────────────────────────

describe('TournamentPage', () => {
  it('muestra el estado, la fecha y el máximo', async () => {
    renderPantalla(TournamentPage);

    // La fecha se escribe, no se muestra el ISO crudo. Y es el 8: la API la
    // manda como medianoche UTC, y formatearla en hora local daría el 7.
    expect(await screen.findByTestId('estado')).toHaveTextContent(
      'En proceso · 8 de agosto de 2026 · 4 arqueros · máximo 120',
    );
  });

  it('muestra el avance de cada patrulla', async () => {
    renderPantalla(TournamentPage);

    expect(await screen.findByTestId('avance-1')).toHaveTextContent('2 de 4 blancos');
    expect(screen.getByTestId('avance-2')).toHaveTextContent('4 de 4 blancos');

    const barra = screen.getAllByRole('progressbar')[0] as HTMLElement;
    expect(barra.getAttribute('aria-valuenow')).toBe('50');
  });

  it('dice quién falta firmar en cada patrulla', async () => {
    renderPantalla(TournamentPage);

    expect(await screen.findByText(/Falta la firma de Gómez/)).toBeDefined();
    expect(screen.getByTestId('avance-2')).toHaveTextContent('Todos firmaron.');
  });

  /** `FE-69`: el recorrido de la ficha dice la cara, la distancia o el animal de cada blanco. */
  it('cada blanco del recorrido muestra su cara, su distancia o su animal', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: {
          tournament: {
            ...TORNEO,
            targets: [
              {
                index: 1,
                modality: '3d',
                arrows: 2,
                description: null,
                animal: { id: 'a1', nombre: 'Ciervo' },
              },
              {
                index: 2,
                modality: 'campo',
                arrows: 3,
                description: null,
                cara: '80',
                tipoDeDistancia: null,
              },
            ],
          },
        },
      }),
    });
    renderPantalla(TournamentPage);

    expect(await screen.findByTestId('blanco-1')).toHaveTextContent('Ciervo');
    expect(screen.getByTestId('blanco-2')).toHaveTextContent('80 cm');
  });

  // Un blanco gris sin explicación parece un error de la app.
  it('un blanco con puntajes aparece bloqueado, con el motivo', async () => {
    renderPantalla(TournamentPage);

    expect(await screen.findByTestId('blanco-1')).toHaveTextContent(/Ya tiene puntajes cargados/);
    expect(screen.getByTestId('blanco-3')).not.toHaveTextContent(/Ya tiene puntajes/);
  });

  it('desbloquear una firma exige un motivo y lo manda al servidor', async () => {
    servidor({
      'POST /api/admin/participants/x2/signature/unlock': () => ({ json: { ok: true } }),
    });
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Desbloquear firma' }));

    const confirmar = screen.getByRole('button', { name: 'Desbloquear' });
    // Sin motivo no se puede: es lo que queda en el audit log.
    expect((confirmar as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/Por qué Gómez no firma/), {
      target: { value: 'Se fue antes de cerrar el circuito.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Desbloquear' }));

    await waitFor(() => {
      const post = llamadas.find((l) => l.url.includes('signature/unlock'));
      expect(post?.body).toEqual({ reason: 'Se fue antes de cerrar el circuito.' });
    });
  });

  it('sin iniciar ofrece iniciar, y no muestra avance todavía', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'sin_iniciar' } },
      }),
    });
    renderPantalla(TournamentPage);

    expect(await screen.findByRole('button', { name: 'Iniciar torneo' })).toBeDefined();
    expect(screen.queryByTestId('avance-1')).toBeNull();
  });

  it('iniciado el torneo, ya no se ofrece iniciarlo de nuevo', async () => {
    renderPantalla(TournamentPage);

    await screen.findByTestId('estado');
    expect(screen.queryByRole('button', { name: 'Iniciar torneo' })).toBeNull();
  });

  it('completado, ofrece revisar y publicar', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'completado' } },
      }),
    });
    renderPantalla(TournamentPage);

    expect(await screen.findByText('Revisar y publicar')).toBeDefined();
    // Y ya no se pueden desbloquear firmas: el torneo cerró.
    expect(screen.queryByRole('button', { name: 'Desbloquear firma' })).toBeNull();
  });
});

// ── FE-15 · Publicar ─────────────────────────────────────────────────────────

describe('PublishPage', () => {
  const completado = () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'completado' } },
      }),
    });
  };

  it('muestra el podio con el puntaje de cada arquero', async () => {
    completado();
    renderPantalla(PublishPage, '/wafa/torneos/t1/publicar');

    const podio = await screen.findByTestId('podio-raso');
    expect(podio).toHaveTextContent('Pérez');
    expect(podio).toHaveTextContent('Gómez');
    expect(podio).toHaveTextContent('100');
    expect(podio).toHaveTextContent('90');
  });

  it('un torneo en proceso NO se puede publicar, y lo explica', async () => {
    renderPantalla(PublishPage, '/wafa/torneos/t1/publicar');

    expect(await screen.findByRole('alert')).toHaveTextContent(/todas las patrullas cerradas/);
    expect((screen.getByRole('button', { name: 'Publicar' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('avisa de las firmas desbloqueadas sin frenar la publicación', async () => {
    completado();
    servidor({
      'GET /api/admin/tournaments/t1/results': () => ({
        json: {
          maxPossibleScore: 120,
          participants: [participante({ signatureUnlocked: true }), participante({ id: 'x2' })],
        },
      }),
    });
    renderPantalla(PublishPage, '/wafa/torneos/t1/publicar');

    /*
      Se espera **el texto** del aviso, no un rol.

      Antes esto era `findByRole('status')`, que asumía una sola región
      anunciada en la pantalla. Desde que el header tiene el indicador de
      conexión —que también es un `status`, y con razón: su cambio tiene que
      anunciarse— esa suposición dejó de valer, y peor: `findBy*` se resuelve
      con el primero que aparezca, así que el indicador satisfacía la espera y
      el test dejaba de aguardar al aviso.

      Esperar el contenido y después verificar que esté dentro de una región
      anunciada prueba las dos cosas sin depender de cuántas haya.
    */
    const aviso = await screen.findByText(/firmas desbloqueadas/);
    expect(aviso.closest('[role="status"]')).not.toBeNull();
    expect((screen.getByRole('button', { name: 'Publicar' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  // Publicar aplica los resultados a la liga: no puede pasar de un toque.
  it('publicar pide una confirmación aparte', async () => {
    completado();
    servidor({
      'POST /api/admin/tournaments/t1/publish': () => ({ json: { standingsUpdated: 2 } }),
    });
    renderPantalla(PublishPage, '/wafa/torneos/t1/publicar');

    fireEvent.click(await screen.findByRole('button', { name: 'Publicar' }));

    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
    expect(screen.getByText(/Se aplican los resultados a la liga/)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Sí, publicar' }));

    await waitFor(() => {
      expect(llamadas.some((l) => l.url.endsWith('/publish'))).toBe(true);
    });
  });

  it('se puede cancelar la confirmación', async () => {
    completado();
    renderPantalla(PublishPage, '/wafa/torneos/t1/publicar');

    fireEvent.click(await screen.findByRole('button', { name: 'Publicar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.getByRole('button', { name: 'Publicar' })).toBeDefined();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('publicado, ofrece despublicar y dice exactamente qué revierte', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'publicado' } },
      }),
    });
    renderPantalla(PublishPage, '/wafa/torneos/t1/publicar');

    fireEvent.click(await screen.findByRole('button', { name: 'Despublicar' }));

    // No un "¿estás seguro?" genérico: qué pasa exactamente.
    expect(screen.getByText(/se recalcula/)).toBeDefined();
    expect(screen.getByText(/no se borran/)).toBeDefined();
  });

  it('despublicar exige un motivo', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'publicado' } },
      }),
      'POST /api/admin/tournaments/t1/unpublish': () => ({ json: { ok: true } }),
    });
    renderPantalla(PublishPage, '/wafa/torneos/t1/publicar');

    fireEvent.click(await screen.findByRole('button', { name: 'Despublicar' }));

    const confirmar = screen.getAllByRole('button', {
      name: 'Despublicar',
    })[0] as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Por qué lo despublicás'), {
      target: { value: 'Se cargó mal un puntaje.' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Despublicar' })[0] as HTMLElement);

    await waitFor(() => {
      const post = llamadas.find((l) => l.url.endsWith('/unpublish'));
      expect(post?.body).toEqual({ reason: 'Se cargó mal un puntaje.' });
    });
  });

  /**
   * `FE-35`: archivar saca el torneo del ranking y de la landing sin despublicarlo (`BE-26`). Se
   * dice exactamente eso antes de hacerlo, con motivo, como despublicar.
   */
  describe('archivar', () => {
    const publicado = (archived: boolean) => {
      servidor({
        'GET /api/admin/tournaments/t1': () => ({
          json: { tournament: { ...TORNEO, status: 'publicado', archived } },
        }),
        'POST /api/admin/tournaments/t1/archive': () => ({ json: { ok: true } }),
        'POST /api/admin/tournaments/t1/unarchive': () => ({ json: { ok: true } }),
      });
      renderPantalla(PublishPage, '/wafa/torneos/t1/publicar');
    };

    it('dice qué pasa al archivar y exige un motivo', async () => {
      publicado(false);

      fireEvent.click(await screen.findByRole('button', { name: 'Archivar' }));

      expect(screen.getByText(/sale del ranking/)).toBeDefined();
      expect(screen.getByText(/deja de verse en la página pública/)).toBeDefined();
      const confirmar = screen.getAllByRole('button', { name: 'Archivar' })[0] as HTMLButtonElement;
      expect(confirmar.disabled).toBe(true);

      fireEvent.change(screen.getByLabelText('Por qué lo archivás'), {
        target: { value: 'Se suspendió por lluvia.' },
      });
      fireEvent.click(screen.getAllByRole('button', { name: 'Archivar' })[0] as HTMLElement);

      await waitFor(() => {
        const post = llamadas.find((l) => l.url.endsWith('/archive'));
        expect(post?.body).toEqual({ reason: 'Se suspendió por lluvia.' });
      });
    });

    it('un archivado lo dice, y ofrece desarchivar', async () => {
      publicado(true);

      expect(await screen.findByText(/Archivado/)).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Archivar' })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Desarchivar' }));
      fireEvent.change(screen.getByLabelText('Por qué lo desarchivás'), {
        target: { value: 'Se decidió que cuente.' },
      });
      fireEvent.click(screen.getAllByRole('button', { name: 'Desarchivar' })[0] as HTMLElement);

      await waitFor(() => {
        const post = llamadas.find((l) => l.url.endsWith('/unarchive'));
        expect(post?.body).toEqual({ reason: 'Se decidió que cuente.' });
      });
    });
  });

  it('si el servidor rechaza publicar, lo dice', async () => {
    completado();
    servidor({
      'POST /api/admin/tournaments/t1/publish': () => ({
        status: 409,
        json: {
          error: {
            code: 'INVALID_STATE_TRANSITION',
            message: 'Sólo se puede publicar un torneo completado.',
          },
        },
      }),
    });
    renderPantalla(PublishPage, '/wafa/torneos/t1/publicar');

    fireEvent.click(await screen.findByRole('button', { name: 'Publicar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, publicar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sólo se puede publicar un torneo completado.',
    );
  });
});

// ── FE-34 · Acceso a la corrección de puntajes ───────────────────────────────

/** La corrección contra la planilla de papel sólo existe esperando publicación (decisión 2). */
describe('acceso a corregir puntajes', () => {
  it('esperando publicación, la ficha lleva a corregir puntajes', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'completado' } },
      }),
    });
    renderPantalla(TournamentPage);

    const enlace = await screen.findByRole('link', { name: 'Corregir puntajes' });
    expect(enlace).toHaveAttribute('href', '/wafa/torneos/t1/corregir');
  });

  it.each(['sin_iniciar', 'en_proceso', 'publicado'])('%s no lo ofrece', async (status) => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({ json: { tournament: { ...TORNEO, status } } }),
    });
    renderPantalla(TournamentPage);
    await screen.findByTestId('estado');

    expect(screen.queryByRole('link', { name: 'Corregir puntajes' })).toBeNull();
  });
});

/**
 * `FE-71`, decisión 8 de la Fase 13: «Arqueros y pagos» sólo tiene sentido si el torneo cobra.
 * En uno gratuito era una pantalla que decía «no cobra inscripción» y nada más.
 */
describe('acceso a «Arqueros y pagos»', () => {
  it('un torneo que cobra lo ofrece', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, payment: { required: true, amount: 15000 } } },
      }),
    });
    renderPantalla(TournamentPage);

    const enlace = await screen.findByRole('link', { name: 'Arqueros y pagos' });
    expect(enlace).toHaveAttribute('href', '/wafa/torneos/t1/pagos');
  });

  it.each([
    ['gratuito', { required: false, amount: 0 }],
    // Desactivó el cobro y quedó el monto guardado: sigue sin cobrar.
    ['gratuito con un monto guardado', { required: false, amount: 15000 }],
    ['sin el dato', undefined],
  ])('un torneo %s no lo ofrece', async (_caso, payment) => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({ json: { tournament: { ...TORNEO, payment } } }),
    });
    renderPantalla(TournamentPage);
    await screen.findByTestId('estado');

    expect(screen.queryByRole('link', { name: 'Arqueros y pagos' })).toBeNull();
  });
});

// ── REF-5 · Editar y eliminar un torneo sin iniciar ──────────────────────────

/**
 * Sólo mientras nadie tiró. Una vez iniciado, el recorrido está descargado en
 * los celulares de los líderes y cambiarlo dejaría la app y el papel diciendo
 * cosas distintas.
 */
describe('editar y eliminar el torneo', () => {
  const sinIniciar = () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'sin_iniciar' } },
      }),
    });
    renderPantalla(TournamentPage);
  };

  /**
   * `FE-33`: qué se edita lo decide `camposEditables` (`SH-11`), no un `status === 'sin_iniciar'`
   * en el JSX. En proceso se editan nombre, fecha y link (decisión 1); esperando publicación,
   * nombre y fecha. Eliminar sigue siendo sólo de un torneo que no arrancó.
   */
  it('en proceso ofrece editar nombre, fecha y link, pero no eliminar', async () => {
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));

    expect(screen.queryByRole('button', { name: 'Eliminar' })).toBeNull();
    expect(screen.getByLabelText('Nombre')).toBeDefined();
    expect(screen.getByLabelText('Fecha')).toBeDefined();
    expect(screen.getByLabelText('Link de pre-inscripción')).toBeDefined();
  });

  it('esperando publicación edita nombre y fecha, sin el link', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'completado' } },
      }),
      'PATCH /api/admin/tournaments/t1': () => ({ json: { tournament: TORNEO } }),
    });
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    expect(screen.queryByLabelText('Link de pre-inscripción')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Eliminar' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: '3ª fecha (bis)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(llamadas.some((l) => l.method === 'PATCH')).toBe(true));
    // Sólo lo que el estado permite: el servidor rechaza el pedido entero si sobra algo.
    const patch = llamadas.find((l) => l.method === 'PATCH');
    expect(Object.keys(patch?.body as object).sort()).toEqual(['date', 'name']);
  });

  /** `FE-80`, decisión 4 de la Fase 14: nombre y descripción, nunca la fecha. */
  it('publicado edita nombre y descripción, sin la fecha', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'publicado' } },
      }),
      'PATCH /api/admin/tournaments/t1': () => ({ json: { tournament: TORNEO } }),
    });
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    expect(screen.queryByLabelText('Fecha')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Eliminar' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: '3ª fecha (bis)' } });
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Con lluvia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(llamadas.some((l) => l.method === 'PATCH')).toBe(true));
    const patch = llamadas.find((l) => l.method === 'PATCH');
    expect(patch?.body).toEqual({ name: '3ª fecha (bis)', description: 'Con lluvia' });
  });

  it('editar abre el formulario con lo que ya tiene cargado', async () => {
    sinIniciar();

    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));

    expect(screen.getByTestId('editar-torneo')).toBeDefined();
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe(TORNEO.name);
  });

  it('guardar manda PATCH y recarga', async () => {
    sinIniciar();
    servidor({ 'PATCH /api/admin/tournaments/t1': () => ({ json: { tournament: TORNEO } }) });

    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Nombre nuevo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => {
      const patch = llamadas.find((l) => l.method === 'PATCH');
      expect(patch?.body).toMatchObject({ name: 'Nombre nuevo' });
    });
  });

  /** `FE-36`: el link de pre-inscripción se carga, se cambia y se borra desde la ficha. */
  describe('link de pre-inscripción', () => {
    const conLink = (registrationUrl: string | null) => {
      servidor({
        'GET /api/admin/tournaments/t1': () => ({
          json: { tournament: { ...TORNEO, status: 'sin_iniciar', registrationUrl } },
        }),
        'PATCH /api/admin/tournaments/t1': () => ({ json: { tournament: TORNEO } }),
      });
      renderPantalla(TournamentPage);
    };

    it('el formulario muestra el link que ya tiene', async () => {
      conLink('https://forms.gle/x');
      fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));

      expect(screen.getByLabelText('Link de pre-inscripción')).toHaveValue('https://forms.gle/x');
    });

    it('cargarlo lo manda en el PATCH', async () => {
      conLink(null);
      fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
      fireEvent.change(screen.getByLabelText('Link de pre-inscripción'), {
        target: { value: ' https://forms.gle/nuevo ' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      await waitFor(() => {
        const patch = llamadas.find((l) => l.method === 'PATCH');
        expect(patch?.body).toMatchObject({ registrationUrl: 'https://forms.gle/nuevo' });
      });
    });

    it('vaciar el campo lo borra (null)', async () => {
      conLink('https://forms.gle/x');
      fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
      fireEvent.change(screen.getByLabelText('Link de pre-inscripción'), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      await waitFor(() => {
        const patch = llamadas.find((l) => l.method === 'PATCH');
        expect(patch?.body).toMatchObject({ registrationUrl: null });
      });
    });

    /** Si no cambió, no viaja: el audit log no anota un cambio que no hubo. */
    it('sin tocarlo, el PATCH no lo manda', async () => {
      conLink('https://forms.gle/x');
      fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
      fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Nombre nuevo' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      await waitFor(() => expect(llamadas.some((l) => l.method === 'PATCH')).toBe(true));
      const patch = llamadas.find((l) => l.method === 'PATCH');
      expect(patch?.body).not.toHaveProperty('registrationUrl');
    });

    it('un link sin https no deja guardar', async () => {
      conLink(null);
      fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
      fireEvent.change(screen.getByLabelText('Link de pre-inscripción'), {
        target: { value: 'javascript:alert(1)' },
      });

      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
      expect(screen.getByLabelText('Link de pre-inscripción')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
    });
  });

  /**
   * Borrar pide dos toques sobre el mismo botón. Sin `confirm()` —bloquea el
   * hilo y en un celular saca del contexto— ni modal, que taparía la pantalla.
   */
  it('el primer toque en Eliminar NO borra: avisa qué se va a perder', async () => {
    sinIniciar();

    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));

    expect(llamadas.some((l) => l.method === 'DELETE')).toBe(false);
    expect(screen.getByText(/Tocá de nuevo para confirmar/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Confirmar borrado' })).toBeDefined();
  });

  it('el segundo toque sí borra', async () => {
    sinIniciar();
    servidor({ 'DELETE /api/admin/tournaments/t1': () => ({ json: { ok: true } }) });

    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar borrado' }));

    await waitFor(() => {
      expect(llamadas.some((l) => l.method === 'DELETE')).toBe(true);
    });
  });
});

// ── FE-32 · Edición completa de un torneo sin iniciar ────────────────────────

/**
 * Todo lo que el servidor acepta sin iniciar se edita desde la ficha (`FE-32`): además de nombre,
 * fecha y link, la descripción, el pago y el recorrido. Qué se ofrece lo decide `camposEditables`.
 */
describe('edición completa sin iniciar', () => {
  const conEstado = (status: string, extra: Record<string, unknown> = {}) => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: {
          tournament: {
            ...TORNEO,
            status,
            description: 'Se larga 9:30',
            payment: { required: true, amount: 5000 },
            ...extra,
          },
        },
      }),
      'PATCH /api/admin/tournaments/t1': () => ({ json: { tournament: TORNEO } }),
    });
    renderPantalla(TournamentPage);
  };
  const ultimoPatch = () => llamadas.filter((l) => l.method === 'PATCH').at(-1)?.body as object;

  it('edita la descripción y el pago, y manda sólo lo que cambió', async () => {
    conEstado('sin_iniciar');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));

    expect(screen.getByLabelText('Descripción')).toHaveValue('Se larga 9:30');
    fireEvent.change(screen.getByLabelText('Monto por arquero'), { target: { value: '6000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(llamadas.some((l) => l.method === 'PATCH')).toBe(true));
    expect(ultimoPatch()).toMatchObject({ payment: { required: true, amount: 6000 } });
    expect(ultimoPatch()).not.toHaveProperty('description');
  });

  it('dejar de cobrar manda el pago apagado y en cero', async () => {
    conEstado('sin_iniciar');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));

    fireEvent.click(screen.getByLabelText('Este torneo cobra inscripción'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(llamadas.some((l) => l.method === 'PATCH')).toBe(true));
    expect(ultimoPatch()).toMatchObject({ payment: { required: false, amount: 0 } });
  });

  it('esperando publicación ofrece la descripción, pero no el pago', async () => {
    conEstado('completado');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));

    expect(screen.getByLabelText('Descripción')).toHaveValue('Se larga 9:30');
    expect(screen.queryByLabelText('Este torneo cobra inscripción')).toBeNull();
  });

  /**
   * El recorrido entero se rehace sólo sin iniciar: cambiar cuántos blancos hay rearma las
   * patrullas y les cambia el PIN, y eso se dice antes de guardar.
   */
  it('edita el recorrido, avisa que agregar un blanco rearma las patrullas, y lo manda', async () => {
    conEstado('sin_iniciar');

    fireEvent.click(await screen.findByRole('button', { name: 'Editar recorrido' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar blanco' }));

    expect(screen.getByText(/se rearman las patrullas/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar recorrido' }));

    await waitFor(() => expect(llamadas.some((l) => l.method === 'PATCH')).toBe(true));
    const { targets } = ultimoPatch() as { targets: { index: number }[] };
    expect(targets.map((t) => t.index)).toEqual([1, 2, 3, 4, 5]);
  });

  /**
   * `FE-69`: el recorrido se abre con la cara, la distancia y el animal que ya tenía, y al guardar
   * del animal va sólo el id (el nombre lo copia el servidor). Uno archivado se conserva.
   */
  it('al editar conserva cara, distancia y animal, y del animal manda sólo el id', async () => {
    servidor({
      'GET /api/admin/animals': () => ({
        json: { animals: [{ id: 'a1', nombre: 'Ciervo', activo: true }] },
      }),
    });
    conEstado('sin_iniciar', {
      targets: [
        {
          index: 1,
          modality: '3d',
          arrows: 2,
          description: null,
          animal: { id: 'a3', nombre: 'Oso' },
        },
        {
          index: 2,
          modality: 'campo',
          arrows: 3,
          description: null,
          cara: 'triple',
          tipoDeDistancia: 'desconocida',
          animal: null,
        },
      ],
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Editar recorrido' }));
    expect(await screen.findByLabelText('Animal del blanco 1')).toHaveValue('a3');
    expect(screen.getByLabelText('Cara del blanco 2')).toHaveValue('triple');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar recorrido' }));

    await waitFor(() => expect(llamadas.some((l) => l.method === 'PATCH')).toBe(true));
    const { targets } = ultimoPatch() as { targets: Record<string, unknown>[] };
    expect(targets[0]).toMatchObject({ animalId: 'a3' });
    expect(targets[0]).not.toHaveProperty('animal');
    expect(targets[1]).toMatchObject({
      cara: 'triple',
      tipoDeDistancia: 'desconocida',
      animalId: null,
    });
  });

  it('en proceso no ofrece rehacer el recorrido', async () => {
    conEstado('en_proceso');
    await screen.findByTestId('estado');

    expect(screen.queryByRole('button', { name: 'Editar recorrido' })).toBeNull();
  });

  /**
   * `FE-80`, decisiones 4 y 5 de la Fase 14: con el torneo ya iniciado se completan los datos de
   * cada blanco —descripción, cara, distancia y animal—; modalidad y flechas se ven, apagadas.
   */
  describe('los datos de los blancos de un torneo iniciado', () => {
    it('publicado: edita la descripción de un blanco y manda el recorrido con la misma forma', async () => {
      conEstado('publicado');

      fireEvent.click(await screen.findByRole('button', { name: 'Editar datos de los blancos' }));

      expect(screen.getByLabelText('Modalidad', { selector: '#modalidad-1' })).toBeDisabled();
      expect(screen.getByLabelText('Flechas', { selector: '#flechas-1' })).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'Agregar blanco' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Eliminar el blanco 1' })).toBeNull();
      expect(screen.getByText(/El torneo ya se jugó/)).toBeDefined();

      fireEvent.change(screen.getByLabelText('Descripción', { selector: '#descripcion-1' }), {
        target: { value: 'Bajada larga' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar recorrido' }));

      await waitFor(() => expect(llamadas.some((l) => l.method === 'PATCH')).toBe(true));
      const { targets } = ultimoPatch() as { targets: Record<string, unknown>[] };
      expect(targets.map((t) => t.index)).toEqual(TORNEO.targets.map((t) => t.index));
      expect(targets[0]).toMatchObject({ description: 'Bajada larga' });
    });

    it('en proceso avisa que las patrullas en el monte siguen con lo que bajaron', async () => {
      conEstado('en_proceso');

      fireEvent.click(await screen.findByRole('button', { name: 'Editar datos de los blancos' }));

      expect(
        screen.getByText(/las que ya están en el monte siguen con lo que bajaron/),
      ).toBeDefined();
    });
  });
});

// ── REF2-5 · Iniciar y volver atrás ──────────────────────────────────────────

describe('iniciar el torneo', () => {
  /**
   * **Iniciar pide confirmación.** A partir de ahí las patrullas quedan
   * congeladas y los líderes bajan el recorrido al celular. Dos toques sobre el
   * mismo botón, igual que eliminar: sin `confirm()` ni modal.
   */
  it('el primer toque no inicia: pregunta', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'sin_iniciar' } },
      }),
    });
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Iniciar torneo' }));

    expect(screen.getByText(/¿Iniciar el torneo\?/)).toBeDefined();
    expect(llamadas.find((l) => l.url.includes('/start'))).toBeUndefined();
  });

  it('el segundo toque lo inicia', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'sin_iniciar' } },
      }),
      'POST /api/admin/tournaments/t1/start': () => ({
        json: { tournament: { id: 't1', status: 'en_proceso' } },
      }),
    });
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Iniciar torneo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, iniciar' }));

    await waitFor(() => {
      expect(llamadas.find((l) => l.url.includes('/start'))).toBeDefined();
    });
  });
});

/**
 * Después de una acción la pantalla **se actualiza sola** con lo que dice el servidor: el botón de
 * «Iniciar» tiene que dar paso al de «Volver a sin iniciar» sin que el admin recargue. Nada lo
 * comprobaba: los tests de arriba miran que el pedido salga, no que la pantalla lo refleje.
 */
describe('tras una acción, la pantalla se actualiza', () => {
  it('al iniciar el torneo, pasa a mostrar el estado nuevo', async () => {
    let iniciado = false;
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: iniciado ? 'en_proceso' : 'sin_iniciar' } },
      }),
      'POST /api/admin/tournaments/t1/start': () => {
        iniciado = true;
        return { json: { tournament: { id: 't1', status: 'en_proceso' } } };
      },
    });
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Iniciar torneo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sí, iniciar' }));

    expect(await screen.findByRole('button', { name: 'Volver a sin iniciar' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Iniciar torneo' })).toBeNull();
  });
});

describe('volver a sin iniciar', () => {
  it('un torneo en proceso ofrece volver atrás', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'en_proceso' } },
      }),
      'POST /api/admin/tournaments/t1/unstart': () => ({
        json: { tournament: { id: 't1', status: 'sin_iniciar' } },
      }),
    });
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Volver a sin iniciar' }));

    await waitFor(() => {
      expect(llamadas.find((l) => l.url.includes('/unstart'))).toBeDefined();
    });
  });

  /**
   * **La guarda es del servidor.** Si ya hay puntajes cargados, la pantalla no
   * lo adivina: pide, y muestra lo que conteste. Una pantalla que decide sola
   * puede estar mirando datos de hace un minuto.
   */
  it('si el servidor dice que no, muestra el motivo', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'en_proceso' } },
      }),
      'POST /api/admin/tournaments/t1/unstart': () => ({
        status: 409,
        json: {
          error: {
            code: 'TOURNAMENT_HAS_SCORES',
            message: 'Ya hay 3 puntajes cargados: el torneo no puede volver a sin iniciar.',
          },
        },
      }),
    });
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Volver a sin iniciar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/3 puntajes cargados/);
  });

  it('un torneo sin iniciar no ofrece volver atrás', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'sin_iniciar' } },
      }),
    });
    renderPantalla(TournamentPage);

    await screen.findByRole('button', { name: 'Iniciar torneo' });
    expect(screen.queryByRole('button', { name: 'Volver a sin iniciar' })).toBeNull();
  });
});

// ── U-6 · El seguimiento se refresca solo ────────────────────────────────────

describe('refresco del seguimiento', () => {
  const resultados = () => llamadas.filter((l) => l.url.endsWith('/results')).length;

  /** Deja pasar 30 s del reloj falso y que las respuestas se asienten. */
  const pasan30s = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

  function visibilidad(estado: 'visible' | 'hidden') {
    Object.defineProperty(document, 'visibilityState', { value: estado, configurable: true });
  }

  beforeEach(() => {
    // `shouldAdvanceTime`: el reloj sigue andando, así `waitFor` no se cuelga.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    visibilidad('visible');
  });

  afterEach(() => {
    vi.useRealTimers();
    visibilidad('visible');
  });

  it('con el torneo en curso, vuelve a pedir los datos cada 30 segundos', async () => {
    renderPantalla(TournamentPage);
    await screen.findByTestId('avance-1');
    const antes = resultados();

    await pasan30s();

    await waitFor(() => expect(resultados()).toBe(antes + 1));
  });

  it('muestra lo que cambió, sin recargar', async () => {
    renderPantalla(TournamentPage);
    expect(await screen.findByTestId('avance-1')).toHaveTextContent('2 de 4 blancos');

    servidor({
      'GET /api/admin/tournaments/t1/patrols': () => ({
        json: { patrols: [{ ...PATRULLAS[0], targetsCompleted: 3 }, PATRULLAS[1]] },
      }),
    });
    await pasan30s();

    await waitFor(() => expect(screen.getByTestId('avance-1')).toHaveTextContent('3 de 4 blancos'));
  });

  /**
   * El seguimiento no necesita los PIN, y pedirlos en cada vuelta los descifraba
   * y los registraba en el audit log cada 30 s (`S-7`).
   */
  it('no pide los PIN, ni al cargar ni al refrescar', async () => {
    renderPantalla(TournamentPage);
    await screen.findByTestId('avance-1');
    await pasan30s();
    await waitFor(() => expect(resultados()).toBeGreaterThan(1));

    const pedidos = llamadas.filter((l) => l.url.includes('/patrols'));
    expect(pedidos.length).toBeGreaterThan(1);
    for (const pedido of pedidos) expect(pedido.url).toBe('/api/admin/tournaments/t1/patrols');
  });

  it('un refresco que falla no tapa lo que ya se ve ni muestra un error', async () => {
    renderPantalla(TournamentPage);
    expect(await screen.findByTestId('avance-1')).toHaveTextContent('2 de 4 blancos');

    servidor({
      'GET /api/admin/tournaments/t1/results': () => ({ status: 503, json: { error: {} } }),
    });
    await pasan30s();

    // Un corte de red cada 30 s no puede dejar la pantalla en rojo: lo que ya se
    // cargó sigue siendo lo mejor que hay.
    expect(screen.getByTestId('avance-1')).toHaveTextContent('2 de 4 blancos');
    expect(screen.queryByText(/No se pudo cargar el torneo/)).toBeNull();
  });

  /**
   * El admin toca «Volver a sin iniciar» y el servidor dice que no. Ese motivo es la
   * respuesta a lo que acaba de hacer: que un refresco automático lo borre a los
   * segundos, sin que lo haya podido leer, sería peor que no mostrarlo.
   */
  it('un refresco correcto no borra el error de la última acción', async () => {
    servidor({
      'POST /api/admin/tournaments/t1/unstart': () => ({
        status: 409,
        json: { error: { code: 'TOURNAMENT_HAS_SCORES', message: 'Ya hay 3 puntajes cargados.' } },
      }),
    });
    renderPantalla(TournamentPage);
    fireEvent.click(await screen.findByRole('button', { name: 'Volver a sin iniciar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/3 puntajes cargados/);

    await pasan30s();

    expect(screen.getByRole('alert')).toHaveTextContent(/3 puntajes cargados/);
  });

  it('un torneo que no está en curso no se refresca', async () => {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'completado' } },
      }),
    });
    renderPantalla(TournamentPage);
    await screen.findByTestId('estado');
    await waitFor(() => expect(resultados()).toBe(1));

    await pasan30s();
    await pasan30s();

    expect(resultados()).toBe(1);
  });

  it('con la pestaña oculta no refresca', async () => {
    renderPantalla(TournamentPage);
    await screen.findByTestId('avance-1');

    visibilidad('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const antes = resultados();

    await pasan30s();
    await pasan30s();

    expect(resultados()).toBe(antes);
  });
});

// ── FE-48 · Editar participantes ya no rearma ────────────────────────────────

/*
  Desde `BE-31` cambiar los participantes **no rearma** las patrullas: quien entra se suma a una con
  lugar y quien sale deja la suya, sin mover a nadie más ni cambiar ningún PIN. El aviso de antes
  («rearma las patrullas y les cambia el PIN») pasó a ser falso.
*/
describe('editar participantes (FE-48)', () => {
  const PADRON = [
    { id: 'a1', firstName: 'Juan', lastName: 'Pérez', category: 'raso' },
    { id: 'a2', firstName: 'Ana', lastName: 'Gómez', category: 'raso' },
    { id: 'a3', firstName: 'Luis', lastName: 'Díaz', category: 'raso' },
  ];

  function sinIniciar() {
    servidor({
      'GET /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'sin_iniciar' } },
      }),
      'GET /api/admin/tournaments/t1/results': () => ({
        json: {
          maxPossibleScore: 120,
          participants: [
            participante({ archerId: 'a1' }),
            participante({ id: 'x2', archerId: 'a2', firstName: 'Ana', lastName: 'Gómez' }),
          ],
        },
      }),
      'GET /api/admin/archers': () => ({ json: { archers: PADRON } }),
      'PATCH /api/admin/tournaments/t1': () => ({
        json: { tournament: { ...TORNEO, status: 'sin_iniciar' } },
      }),
    });
  }

  it('el aviso dice que las patrullas se conservan, no que se rearman', async () => {
    sinIniciar();
    renderPantalla(TournamentPage);

    fireEvent.click(await screen.findByRole('button', { name: 'Editar participantes' }));

    const panel = screen.getByTestId('editar-participantes');
    expect(panel.textContent).toMatch(/las patrullas se conservan/i);
    expect(panel.textContent).not.toMatch(/rearma las patrullas/);
  });

  it('al guardar dice cuántos entraron y salieron, y lleva a revisar las patrullas', async () => {
    sinIniciar();
    renderPantalla(TournamentPage);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar participantes' }));

    // Sale Pérez, entra Díaz.
    fireEvent.click(await screen.findByRole('checkbox', { name: /Pérez, Juan/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Díaz, Luis/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar participantes' }));

    const aviso = await screen.findByTestId('aviso-participantes');
    expect(aviso.textContent).toMatch(/Entró 1 y salió 1/);
    expect(within(aviso).getByRole('link', { name: /Revisar las patrullas/ })).toHaveAttribute(
      'href',
      '/wafa/torneos/t1/patrullas',
    );
    const patch = llamadas.find((l) => l.method === 'PATCH');
    if (!patch) throw new Error('no se mandó el PATCH');
    expect((patch.body as { archerIds: string[] }).archerIds.sort()).toEqual(['a2', 'a3']);
  });
});
