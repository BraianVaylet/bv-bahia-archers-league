import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { marcarSesionActiva, sesionActiva } from '../components/sesionActiva.js';
import { Pantalla, Screen } from '../components/ui.js';
import { ArchersPage } from './pages/Archers.js';
import { ChangePasswordPage, validarPassword } from './pages/ChangePassword.js';
import { HomePage, type TournamentRow } from './pages/Home.js';
import { SeasonsPage, validarTemporada } from './pages/Seasons.js';
import { WafaApp } from './WafaApp.js';

/**
 * WAFA: sesión, home, arqueros y temporadas (FE-9, FE-10, FE-12).
 *
 * El fetch se simula a nivel de red, no mockeando el `apiClient`: así los tests
 * también cubren que las pantallas peguen a la ruta correcta.
 */

// ── Servidor simulado ────────────────────────────────────────────────────────

type Manejador = (body: unknown) => { status?: number; json: unknown };

let rutas: Record<string, Manejador> = {};
let llamadas: { method: string; url: string; body: unknown }[] = [];

function servidor(nuevas: Record<string, Manejador>) {
  rutas = { ...rutas, ...nuevas };
}

function error(code: string, message: string, status = 400) {
  return { status, json: { error: { code, message } } };
}

beforeEach(() => {
  rutas = {};
  llamadas = [];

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

const ADMIN = { id: 'a1', username: 'admin', mustChangePassword: false };

/**
 * Se monta anidado bajo `/wafa/*` igual que en `App.tsx`: montarlo en la raíz
 * haría que las rutas internas no coincidan, y el test estaría probando un
 * árbol que en la app no existe.
 */
function renderWafa(entrada = '/wafa') {
  return render(
    <MemoryRouter initialEntries={[entrada]}>
      <Routes>
        <Route path="/wafa/*" element={<WafaApp />} />
      </Routes>
    </MemoryRouter>,
  );
}

// ── FE-9 · Sesión ────────────────────────────────────────────────────────────

describe('validarPassword', () => {
  it('exige 12 caracteres', () => {
    expect(validarPassword('viejo', 'corto123')).toMatch(/12 caracteres/);
    expect(validarPassword('viejo', 'a'.repeat(12))).toBeUndefined();
  });

  it('no deja repetir el actual', () => {
    const largo = 'password-largo-1';
    expect(validarPassword(largo, largo)).toMatch(/distinto/);
  });
});

describe('sesión de admin', () => {
  it('sin sesión muestra el login, no la home', async () => {
    servidor({ 'GET /api/auth/me': () => error('UNAUTHORIZED', 'Entrá primero.', 401) });
    renderWafa();

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeDefined();
    expect(screen.queryByText('Crear torneo')).toBeNull();
  });

  it('entra y muestra la home', async () => {
    servidor({
      'GET /api/auth/me': () => error('UNAUTHORIZED', 'Entrá primero.', 401),
      'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
      'POST /api/auth/admin/login': () => ({ json: { admin: ADMIN } }),
      'GET /api/admin/tournaments': () => ({ json: { tournaments: [] } }),
    });
    renderWafa();

    fireEvent.change(await screen.findByLabelText('Usuario'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secreto' } });

    // La sesión se relee del servidor tras entrar: la home aparece porque
    // /auth/me ya responde, no porque el login haya devuelto un admin.
    servidor({ 'GET /api/auth/me': () => ({ json: { admin: ADMIN } }) });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Crear torneo')).toBeDefined();
  });

  /**
   * La puerta manda de vuelta a la app con la sesión abierta (Atrás del sistema puede caer ahí),
   * así que WAFA tiene que anotar cuándo la tiene y cuándo no.
   */
  describe('marca la sesión activa', () => {
    afterEach(() => marcarSesionActiva(null));

    it('autenticado es la sesión de WAFA; al salir, ninguna', async () => {
      servidor({
        'GET /api/auth/me': () => ({ json: { admin: ADMIN } }),
        'GET /api/admin/tournaments': () => ({ json: { tournaments: [] } }),
        'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
        'POST /api/auth/logout': () => ({ json: {} }),
      });
      renderWafa();

      await screen.findByText('Crear torneo');
      expect(sesionActiva()).toBe('wafa');

      fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar sesión' })[0] as HTMLElement);
      fireEvent.click(screen.getByRole('button', { name: 'Sí, cerrar sesión' }));

      await screen.findByRole('button', { name: 'Entrar' });
      expect(sesionActiva()).toBeNull();
    });

    /**
     * Montada bajo `/wafa/*`, como en `App.tsx`, `useLocation` da `/wafa` y no `/`: la condición
     * comparaba contra `/` y el bloqueo de Atrás en la raíz no se activaba nunca.
     */
    it('en la raíz bloquea Atrás; en una pantalla interna, no', async () => {
      servidor({
        'GET /api/auth/me': () => ({ json: { admin: ADMIN } }),
        'GET /api/admin/tournaments': () => ({ json: { tournaments: [] } }),
        'GET /api/admin/archers': () => ({ json: { archers: [] } }),
      });
      // Un test anterior pudo dejar la entrada centinela, y el hook no la repite si ya está.
      window.history.replaceState(null, '');
      const push = vi.spyOn(window.history, 'pushState');

      const raiz = renderWafa('/wafa');
      await screen.findByText('Crear torneo');
      expect(push).toHaveBeenCalledWith(expect.objectContaining({ 'bal:sin-salida': true }), '');
      raiz.unmount();

      push.mockClear();
      window.history.replaceState(null, '');
      renderWafa('/wafa/arqueros');
      await screen.findByRole('button', { name: 'Nuevo arquero' });
      expect(push).not.toHaveBeenCalled();
      push.mockRestore();
    });

    it('sin sesión no marca nada', async () => {
      servidor({ 'GET /api/auth/me': () => error('UNAUTHORIZED', 'Entrá primero.', 401) });
      renderWafa();

      await screen.findByRole('button', { name: 'Entrar' });
      expect(sesionActiva()).toBeNull();
    });
  });

  it('muestra el motivo del rechazo tal cual lo manda el servidor', async () => {
    servidor({
      'GET /api/auth/me': () => error('UNAUTHORIZED', 'Entrá primero.', 401),
      'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
      'POST /api/auth/admin/login': () =>
        error('RATE_LIMITED', 'Demasiados intentos fallidos. Probá de nuevo en un rato.', 429),
    });
    renderWafa();

    fireEvent.change(await screen.findByLabelText('Usuario'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Demasiados intentos/);
  });

  // El servidor ya lo bloquea; esto verifica que la interfaz no ofrezca puertas
  // que igual se van a cerrar en la cara.
  it('con mustChangePassword NO se puede llegar a ninguna otra pantalla', async () => {
    servidor({
      'GET /api/auth/me': () => ({ json: { admin: { ...ADMIN, mustChangePassword: true } } }),
      'GET /api/admin/tournaments': () => ({ json: { tournaments: [] } }),
    });

    // Se entra apuntando a Arqueros a propósito: ni así debería aparecer.
    renderWafa('/wafa/arqueros');

    expect(await screen.findByText('Cambiar password')).toBeDefined();
    expect(screen.queryByText('Arqueros')).toBeNull();
    expect(screen.queryByText('Crear torneo')).toBeNull();
    // Y no hay salida: ni cancelar, ni cerrar sesión.
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salir' })).toBeNull();
  });

  it('después de cambiarlo, deja entrar', async () => {
    servidor({
      'GET /api/auth/me': () => ({ json: { admin: { ...ADMIN, mustChangePassword: true } } }),
      'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
      'POST /api/auth/admin/password': () => ({ json: { ok: true } }),
      'GET /api/admin/tournaments': () => ({ json: { tournaments: [] } }),
    });
    renderWafa();

    fireEvent.change(await screen.findByLabelText('Password actual'), {
      target: { value: 'inicial-12345' },
    });
    fireEvent.change(screen.getByLabelText('Password nuevo'), {
      target: { value: 'un-password-nuevo' },
    });

    servidor({ 'GET /api/auth/me': () => ({ json: { admin: ADMIN } }) });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Crear torneo')).toBeDefined();
  });
});

describe('ChangePasswordPage', () => {
  it('no deja guardar un password corto', async () => {
    render(<ChangePasswordPage obligatorio onCambiado={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Password actual'), { target: { value: 'actual-123' } });
    fireEvent.change(screen.getByLabelText('Password nuevo'), { target: { value: 'corto' } });

    expect((screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByRole('alert').textContent).toMatch(/12 caracteres/);
  });
});

// ── FE-10 · Home ─────────────────────────────────────────────────────────────

describe('HomePage', () => {
  const torneo = (o: Partial<TournamentRow>): TournamentRow => ({
    id: 't1',
    name: 'Torneo',
    date: '2026-08-08',
    status: 'sin_iniciar',
    targetCount: 14,
    patrolCount: 4,
    participantCount: 16,
    maxPossibleScore: 400,
    ...o,
  });

  const renderHome = () =>
    render(
      <MemoryRouter>
        <HomePage onSalir={vi.fn()} />
      </MemoryRouter>,
    );

  it('pone el torneo en proceso PRIMERO, aunque venga último', async () => {
    // Si hay un torneo corriendo, es lo único que importa en ese momento.
    servidor({
      'GET /api/admin/tournaments': () => ({
        json: {
          tournaments: [
            torneo({ id: 'viejo', name: 'Publicado', status: 'publicado' }),
            torneo({ id: 'ahora', name: 'Corriendo', status: 'en_proceso' }),
          ],
        },
      }),
    });
    renderHome();

    await screen.findByTestId('torneo-ahora');
    const titulos = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    // El rótulo lleva la cantidad adentro (`REF7-9`): «En proceso» + «1».
    expect(titulos[0]).toMatch(/^En proceso/);

    const enlaces = screen.getAllByTestId(/^torneo-/).map((e) => e.getAttribute('data-testid'));
    expect(enlaces).toEqual(['torneo-ahora', 'torneo-viejo']);
  });

  /**
   * **De qué está hecho el recorrido**, en el listado (`REF2-4`).
   *
   * El porcentaje va con su ícono y su nombre dentro del mismo chip: separados
   * en un renglón aparte, hay que emparejar «43%» con «3D» a ojo.
   */
  it('muestra la distribución de modalidades del recorrido', async () => {
    servidor({
      'GET /api/admin/tournaments': () => ({
        json: {
          tournaments: [
            torneo({
              id: 'ahora',
              status: 'en_proceso',
              modalities: [
                { modality: '3d', count: 6, pct: 43 },
                { modality: 'campo', count: 6, pct: 43 },
                { modality: 'sala', count: 1, pct: 7 },
                { modality: 'aire_libre', count: 1, pct: 7 },
              ],
            }),
          ],
        },
      }),
    });
    renderHome();

    const fila = await screen.findByTestId('modalidades');
    expect(fila.textContent).toMatch(/3D/);
    expect(fila.textContent).toMatch(/43%/);

    // Y suman cien: es lo que hace que el renglón se pueda leer como un reparto.
    const pcts = [...(fila.textContent ?? '').matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
    expect(pcts.reduce((n, x) => n + x, 0)).toBe(100);
  });

  // Un torneo viejo, de una respuesta en caché, no trae el campo. La tarjeta
  // no puede quedar en blanco por eso.
  it('sin distribución la tarjeta sigue en pie', async () => {
    servidor({
      'GET /api/admin/tournaments': () => ({ json: { tournaments: [torneo({ id: 'x' })] } }),
    });
    renderHome();

    expect(await screen.findByTestId('torneo-x')).toBeDefined();
    expect(screen.queryByTestId('modalidades')).toBeNull();
  });

  it('cada grupo vacío explica que está vacío, no desaparece', async () => {
    servidor({
      'GET /api/admin/tournaments': () => ({
        json: { tournaments: [torneo({ status: 'sin_iniciar' })] },
      }),
    });
    renderHome();

    expect(await screen.findByText('No hay ningún torneo corriendo.')).toBeDefined();
  });

  /**
   * `FE-35`: un archivado no suma ni se ve en la landing (`BE-26`). En el inicio de WAFA queda
   * fuera del grupo de publicados por defecto, y se ve con el filtro, marcado con texto.
   */
  describe('torneos archivados', () => {
    const conArchivado = () =>
      servidor({
        'GET /api/admin/tournaments': () => ({
          json: {
            tournaments: [
              torneo({ id: 'vigente', name: 'Vigente', status: 'publicado' }),
              {
                ...torneo({ id: 'archivado', name: 'Suspendido', status: 'publicado' }),
                archived: true,
              },
            ],
          },
        }),
      });

    it('por defecto no aparece', async () => {
      conArchivado();
      renderHome();

      await screen.findByTestId('torneo-vigente');
      expect(screen.queryByTestId('torneo-archivado')).toBeNull();
    });

    it('con «Ver archivados» aparece, marcado como archivado', async () => {
      conArchivado();
      renderHome();
      await screen.findByTestId('torneo-vigente');

      fireEvent.click(screen.getByLabelText(/Ver archivados/));

      const tarjeta = await screen.findByTestId('torneo-archivado');
      expect(tarjeta).toHaveTextContent('Archivado');
    });

    it('al volver al inicio recuerda «Ver archivados»', async () => {
      conArchivado();
      renderHome();
      await screen.findByTestId('torneo-vigente');
      fireEvent.click(screen.getByLabelText(/Ver archivados/));
      await screen.findByTestId('torneo-archivado');
      cleanup();

      renderHome();

      expect(await screen.findByTestId('torneo-archivado')).toBeDefined();
      expect(screen.getByLabelText(/Ver archivados/)).toBeChecked();
    });

    it('sin archivados, no ofrece el filtro', async () => {
      servidor({
        'GET /api/admin/tournaments': () => ({
          json: { tournaments: [torneo({ id: 'vigente', status: 'publicado' })] },
        }),
      });
      renderHome();
      await screen.findByTestId('torneo-vigente');

      expect(screen.queryByLabelText(/Ver archivados/)).toBeNull();
    });
  });

  /**
   * El inicio nuevo (`REF7-9` / `W-1`, `DISENO.md` §5.4): un solo primario, tres accesos compactos y
   * los grupos con su rótulo y su cantidad. Antes eran cuatro botones de 52px —tres del mismo gris—
   * que ocupaban media pantalla antes del primer torneo.
   */
  it('dice dónde estás: administración', async () => {
    servidor({ 'GET /api/admin/tournaments': () => ({ json: { tournaments: [] } }) });
    renderHome();

    expect(screen.getByRole('banner')).toHaveTextContent(/Administración/);
    expect(screen.getByRole('banner')).toHaveTextContent(/Inicio/);
  });

  it('un solo primario, y cuatro accesos que dicen a dónde llevan', async () => {
    servidor({ 'GET /api/admin/tournaments': () => ({ json: { tournaments: [] } }) });
    renderHome();

    const crear = screen.getByRole('link', { name: /Crear torneo/ });
    expect(crear.className).toContain('bg-[var(--nock)]');

    for (const [nombre, a] of [
      [/^Arqueros/, '/wafa/arqueros'],
      [/^Temporadas/, '/wafa/temporadas'],
      [/^Ranking/, '/wafa/ranking'],
      // `FE-68`: el catálogo del selector de animal de los blancos 3D.
      [/^Animales/, '/wafa/animales'],
    ] as const) {
      const acceso = screen.getByRole('link', { name: nombre });
      expect(acceso).toHaveAttribute('href', a);
      expect(acceso.className).not.toContain('bg-[var(--nock)]');
      expect(acceso.querySelector('svg')).toHaveAttribute('aria-hidden');
    }
  });

  /** Sin endpoints nuevos: sólo los datos que no piden nada (las categorías son del dominio). */
  it('el ranking dice cuántas categorías tiene, sin pedir nada', async () => {
    servidor({ 'GET /api/admin/tournaments': () => ({ json: { tournaments: [] } }) });
    renderHome();

    expect(screen.getByRole('link', { name: /^Ranking/ })).toHaveTextContent('8 categorías');
  });

  it('cada grupo es un encabezado con su cantidad', async () => {
    servidor({
      'GET /api/admin/tournaments': () => ({
        json: {
          tournaments: [
            torneo({ id: 'a', status: 'sin_iniciar' }),
            torneo({ id: 'b', status: 'sin_iniciar' }),
          ],
        },
      }),
    });
    renderHome();

    const grupo = await screen.findByRole('heading', { name: /Sin iniciar/ });
    expect(grupo).toHaveTextContent('2');
  });

  it('un grupo vacío dice qué va a aparecer, en una tarjeta punteada', async () => {
    servidor({
      'GET /api/admin/tournaments': () => ({
        json: { tournaments: [torneo({ status: 'sin_iniciar' })] },
      }),
    });
    renderHome();

    const vacio = await screen.findByText(
      'Cuando una patrulla cierre su circuito, el torneo aparece acá para publicar.',
    );
    expect(vacio.className).toContain('border-dashed');
  });

  it('sin torneos invita a crear el primero', async () => {
    servidor({ 'GET /api/admin/tournaments': () => ({ json: { tournaments: [] } }) });
    renderHome();

    expect(await screen.findByText(/Empezá creando uno/)).toBeDefined();
  });

  it('si falla la carga lo dice, no se queda en blanco', async () => {
    servidor({ 'GET /api/admin/tournaments': () => error('INTERNAL', 'boom', 500) });
    renderHome();

    expect(await screen.findByRole('alert')).toHaveTextContent(/Revisá la conexión/);
  });
});

// ── FE-12 · Arqueros ─────────────────────────────────────────────────────────

describe('ArchersPage', () => {
  const arquero = (o: Record<string, unknown> = {}) => ({
    id: 'x1',
    firstName: 'Juan',
    lastName: 'Pérez',
    category: 'raso',
    sex: null,
    dni: null,
    profileIncomplete: true,
    archived: false,
    participated: false,
    ...o,
  });

  const listar = (archers: unknown[]) => {
    servidor({ 'GET /api/admin/archers': () => ({ json: { archers } }) });
  };

  const renderArqueros = () => render(<ArchersPage onVolver={vi.fn()} />);

  it('lista el padrón', async () => {
    listar([arquero()]);
    renderArqueros();

    expect(await screen.findByTestId('arquero-Pérez')).toHaveTextContent('Pérez, Juan');
    expect(screen.getByTestId('arquero-Pérez')).toHaveTextContent('Raso');
  });

  /**
   * Buscar pide **el mismo padrón con otra consulta**. Si cada tecla vaciara la lista para mostrar
   * «Cargando…», el padrón parpadearía mientras se escribe (`REF6-11`: `conservarDatos`).
   */
  it('al buscar, la lista se queda a la vista mientras llega la nueva', async () => {
    listar([arquero()]);
    const previo = globalThis.fetch;
    let responder: ((r: Response) => void) | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) =>
        url.includes('q=G')
          ? new Promise<Response>((res) => {
              responder = res;
            })
          : previo(url, init),
      ),
    );
    renderArqueros();
    await screen.findByTestId('arquero-Pérez');

    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'G' } });
    await waitFor(() => expect(responder).toBeDefined());

    // La búsqueda nueva está en camino: lo que ya se veía sigue ahí, sin «Cargando…».
    expect(screen.getByTestId('arquero-Pérez')).toBeDefined();
    expect(screen.queryByText('Cargando…')).toBeNull();

    responder?.(
      new Response(JSON.stringify({ archers: [arquero({ id: 'x2', lastName: 'Gómez' })] })),
    );
    expect(await screen.findByTestId('arquero-Gómez')).toBeDefined();
    expect(screen.queryByTestId('arquero-Pérez')).toBeNull();
  });

  // Distingue al que compite del que está anotado en el padrón y nada más.
  it('dice en cuántos torneos jugó cada uno', async () => {
    listar([
      arquero({ lastName: 'Pérez', tournamentCount: 3 }),
      arquero({ id: 'x2', lastName: 'Gómez', tournamentCount: 1 }),
      arquero({ id: 'x3', lastName: 'Díaz', tournamentCount: 0 }),
    ]);
    renderArqueros();

    expect(await screen.findByTestId('arquero-Pérez')).toHaveTextContent('3 torneos jugados');
    // En singular, no «1 torneos».
    expect(screen.getByTestId('arquero-Gómez')).toHaveTextContent('1 torneo jugado');
    expect(screen.getByTestId('arquero-Díaz')).toHaveTextContent('Todavía no jugó ningún torneo');
  });

  describe('filtro por categoría', () => {
    const padronMixto = () =>
      listar([
        arquero({ lastName: 'Pérez', category: 'raso' }),
        arquero({ id: 'x2', lastName: 'Gómez', category: 'longbow' }),
        arquero({ id: 'x3', lastName: 'Díaz', category: 'raso' }),
      ]);

    it('deja sólo los de la categoría elegida', async () => {
      padronMixto();
      renderArqueros();
      await screen.findByTestId('arquero-Pérez');

      fireEvent.change(screen.getByLabelText('Filtrar por categoría'), {
        target: { value: 'longbow' },
      });

      expect(screen.getByTestId('arquero-Gómez')).toBeDefined();
      expect(screen.queryByTestId('arquero-Pérez')).toBeNull();
      expect(screen.queryByTestId('arquero-Díaz')).toBeNull();
    });

    it('volver a «Todas» los muestra de nuevo', async () => {
      padronMixto();
      renderArqueros();
      await screen.findByTestId('arquero-Pérez');

      const filtro = screen.getByLabelText('Filtrar por categoría');
      fireEvent.change(filtro, { target: { value: 'longbow' } });
      fireEvent.change(filtro, { target: { value: '' } });

      expect(screen.getByTestId('arquero-Pérez')).toBeDefined();
      expect(screen.getByTestId('arquero-Díaz')).toBeDefined();
    });

    /**
     * El filtro es del cliente: el padrón ya está en memoria y filtrar de este
     * lado responde sin viaje. Si pidiera al servidor, cada cambio sería una
     * consulta — y la pantalla se usa justo mientras se arma un torneo.
     */
    it('NO vuelve a pedirle el padrón al servidor', async () => {
      padronMixto();
      renderArqueros();
      await screen.findByTestId('arquero-Pérez');

      const antes = llamadas.filter((l) => l.url.includes('/admin/archers')).length;
      fireEvent.change(screen.getByLabelText('Filtrar por categoría'), {
        target: { value: 'raso' },
      });

      expect(llamadas.filter((l) => l.url.includes('/admin/archers'))).toHaveLength(antes);
    });
  });

  // Un botón gris sin motivo es una pared, no una respuesta.
  it('quien participó no se puede eliminar, y la pantalla explica por qué', async () => {
    listar([arquero({ participated: true })]);
    renderArqueros();

    const eliminar = await screen.findByRole('button', { name: /^Eliminar a/ });
    expect((eliminar as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/no se puede eliminar sin romper su histórico/)).toBeDefined();
    // Y ofrece la alternativa que sí sirve.
    expect(screen.getByText(/Archivalo/)).toBeDefined();
  });

  it('quien no participó sí se puede eliminar', async () => {
    listar([arquero({ participated: false })]);
    renderArqueros();

    const eliminar = await screen.findByRole('button', { name: /^Eliminar a/ });
    expect((eliminar as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/no se puede eliminar/)).toBeNull();
  });

  it('eliminar pide un segundo toque antes de pegarle al servidor', async () => {
    listar([arquero({ participated: false })]);
    servidor({
      'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
      'DELETE /api/admin/archers/x1': () => ({ json: { ok: true } }),
    });
    renderArqueros();

    fireEvent.click(await screen.findByRole('button', { name: /^Eliminar a/ }));
    expect(llamadas.some((l) => l.method === 'DELETE')).toBe(false);
    expect(screen.getByText(/se borra del padrón, no se puede deshacer/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /^Confirmar eliminar a/ }));
    await waitFor(() => {
      expect(llamadas.some((l) => l.method === 'DELETE' && l.url.endsWith('/archers/x1'))).toBe(
        true,
      );
    });
  });

  it('archivar pega a la ruta de archivar y recarga', async () => {
    listar([arquero()]);
    servidor({
      'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
      'POST /api/admin/archers/x1/archive': () => ({
        json: { archer: arquero({ archived: true }) },
      }),
    });
    renderArqueros();

    fireEvent.click(await screen.findByRole('button', { name: /^Archivar a/ }));

    await waitFor(() => {
      expect(llamadas.some((l) => l.url.endsWith('/archers/x1/archive'))).toBe(true);
    });
  });

  it('la búsqueda viaja al servidor, no se filtra en el cliente', async () => {
    listar([arquero()]);
    renderArqueros();
    await screen.findByTestId('arquero-Pérez');

    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'gomez' } });

    // Filtrar en el cliente sólo encontraría lo que ya se descargó, y el padrón
    // viene topeado a 500.
    await waitFor(() => {
      expect(llamadas.some((l) => l.url.includes('q=gomez'))).toBe(true);
    });
  });

  it('ver archivados pide la lista de archivados', async () => {
    listar([arquero()]);
    renderArqueros();
    await screen.findByTestId('arquero-Pérez');

    fireEvent.click(screen.getByLabelText('Ver archivados'));

    await waitFor(() => {
      expect(llamadas.some((l) => l.url.includes('archived=true'))).toBe(true);
    });
  });

  it('al volver al padrón recuerda la categoría y «Ver archivados»', async () => {
    const padron = [
      arquero({ lastName: 'Pérez', category: 'raso' }),
      arquero({ id: 'x2', lastName: 'Gómez', category: 'longbow' }),
    ];
    listar(padron);
    // Con «archivados» tildado el pedido lleva `archived=true`: es otra URL.
    servidor({ 'GET /api/admin/archers?archived=true': () => ({ json: { archers: padron } }) });
    renderArqueros();
    await screen.findByTestId('arquero-Pérez');
    fireEvent.change(screen.getByLabelText('Filtrar por categoría'), {
      target: { value: 'longbow' },
    });
    fireEvent.click(screen.getByLabelText('Ver archivados'));
    await waitFor(() => {
      expect(llamadas.some((l) => l.url.includes('archived=true'))).toBe(true);
    });
    cleanup();

    renderArqueros();

    expect(await screen.findByTestId('arquero-Gómez')).toBeDefined();
    expect(screen.queryByTestId('arquero-Pérez')).toBeNull();
    expect(screen.getByLabelText('Filtrar por categoría')).toHaveValue('longbow');
    expect(screen.getByLabelText('Ver archivados')).toBeChecked();
  });

  it('un padrón vacío lo dice', async () => {
    listar([]);
    renderArqueros();

    expect(await screen.findByText('El padrón está vacío.')).toBeDefined();
  });

  it('crea un arquero, con sexo y DNI', async () => {
    listar([]);
    servidor({
      'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
      'POST /api/admin/archers': () => ({ status: 201, json: { archer: arquero() } }),
    });
    renderArqueros();

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo arquero' }));
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Gómez' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'longbow' } });
    fireEvent.click(screen.getByLabelText('Femenino'));
    fireEvent.change(screen.getByLabelText('DNI'), { target: { value: '30123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      const alta = llamadas.find((l) => l.method === 'POST' && l.url.endsWith('/admin/archers'));
      expect(alta?.body).toEqual({
        firstName: 'Ana',
        lastName: 'Gómez',
        category: 'longbow',
        sex: 'femenino',
        dni: '30123456',
      });
    });
  });

  // Decisión 6: el padrón viejo no se fuerza a completarse retroactivamente.
  it('deja guardar sin sexo ni DNI', async () => {
    listar([]);
    servidor({
      'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
      'POST /api/admin/archers': () => ({ status: 201, json: { archer: arquero() } }),
    });
    renderArqueros();

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo arquero' }));
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Gómez' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      const alta = llamadas.find((l) => l.method === 'POST' && l.url.endsWith('/admin/archers'));
      expect(alta?.body).toEqual({
        firstName: 'Ana',
        lastName: 'Gómez',
        category: 'raso',
        sex: null,
        dni: null,
      });
    });
  });

  it('el DNI filtra letras al tipear, y corta en 8 dígitos', async () => {
    listar([]);
    renderArqueros();

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo arquero' }));
    const dni = screen.getByLabelText('DNI') as HTMLInputElement;
    fireEvent.change(dni, { target: { value: '30ab123cd456xx99' } });

    expect(dni.value).toBe('30123456');
  });

  it('marca con un aviso a quien le falta sexo o DNI', async () => {
    listar([
      arquero({ lastName: 'Pérez', profileIncomplete: true }),
      arquero({ id: 'x2', lastName: 'Gómez', profileIncomplete: false }),
    ]);
    renderArqueros();

    expect(await screen.findByTestId('arquero-Pérez')).toHaveTextContent(/falta.*sexo.*dni/i);
    expect(screen.getByTestId('arquero-Gómez')).not.toHaveTextContent(/falta.*sexo.*dni/i);
  });

  it('editar manda PATCH al arquero, no crea uno nuevo', async () => {
    listar([arquero()]);
    servidor({
      'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
      'PATCH /api/admin/archers/x1': () => ({ json: { archer: arquero() } }),
    });
    renderArqueros();

    fireEvent.click(await screen.findByRole('button', { name: /^Editar a/ }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Juan Carlos' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(llamadas.some((l) => l.method === 'PATCH' && l.url.endsWith('/archers/x1'))).toBe(
        true,
      );
    });
    expect(llamadas.some((l) => l.method === 'POST' && l.url.endsWith('/admin/archers'))).toBe(
      false,
    );
  });

  // ── Completar el padrón viejo ───────────────────────────────────────────

  describe('editar un arquero', () => {
    const padronLargo = () =>
      listar([
        arquero({ lastName: 'Pérez' }),
        arquero({ id: 'x2', lastName: 'Gómez', sex: 'femenino', dni: '30123456' }),
        arquero({ id: 'x3', lastName: 'Díaz' }),
      ]);

    /**
     * El formulario se abría arriba de todo, encima del buscador. Con el arquero
     * en el puesto treinta de la lista, tocar el lápiz no mostraba nada: el
     * formulario quedaba fuera de pantalla y parecía que editar no existía.
     */
    it('abre el formulario en el lugar del arquero, no arriba de la lista', async () => {
      padronLargo();
      renderArqueros();

      fireEvent.click(await screen.findByRole('button', { name: 'Editar a Gómez' }));

      const fila = screen.getByTestId('arquero-Gómez');
      expect(fila).toHaveTextContent('Editar arquero');
      expect(fila).toContainElement(screen.getByLabelText('Apellido'));
      // Los demás siguen en su lugar, y el botón de alta no se reemplaza.
      expect(screen.getByTestId('arquero-Pérez')).not.toHaveTextContent('Editar arquero');
      expect(screen.getByRole('button', { name: 'Nuevo arquero' })).toBeDefined();
    });

    it('lleva el foco al formulario, para que quede a la vista', async () => {
      padronLargo();
      renderArqueros();

      fireEvent.click(await screen.findByRole('button', { name: 'Editar a Díaz' }));

      expect(document.activeElement).toBe(screen.getByLabelText('Apellido'));
    });

    it('trae cargado lo que ya tenía: sexo y DNI', async () => {
      padronLargo();
      renderArqueros();

      fireEvent.click(await screen.findByRole('button', { name: 'Editar a Gómez' }));

      expect(screen.getByLabelText('Femenino')).toBeChecked();
      expect((screen.getByLabelText('DNI') as HTMLInputElement).value).toBe('30123456');
    });

    it('cancelar vuelve a mostrar la fila', async () => {
      padronLargo();
      renderArqueros();

      fireEvent.click(await screen.findByRole('button', { name: 'Editar a Gómez' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByText('Editar arquero')).toBeNull();
      expect(screen.getByRole('button', { name: 'Editar a Gómez' })).toBeDefined();
    });
  });

  it('dice qué le falta a cada uno: sexo, DNI o los dos', async () => {
    listar([
      arquero({ lastName: 'Pérez' }),
      arquero({ id: 'x2', lastName: 'Gómez', dni: '30123456' }),
      arquero({ id: 'x3', lastName: 'Díaz', sex: 'masculino' }),
    ]);
    renderArqueros();

    expect(await screen.findByTestId('arquero-Pérez')).toHaveTextContent(
      'Falta completar sexo y DNI',
    );
    expect(screen.getByTestId('arquero-Gómez')).toHaveTextContent('Falta completar sexo');
    expect(screen.getByTestId('arquero-Gómez')).not.toHaveTextContent('DNI');
    expect(screen.getByTestId('arquero-Díaz')).toHaveTextContent('Falta completar DNI');
  });

  /**
   * Los arqueros sin sexo no entran al ranking Femenino ni al Masculino. Encontrarlos
   * en un padrón de cientos, uno por uno, es lo que hacía falta resolver.
   */
  describe('filtro de datos incompletos', () => {
    const padronMixto = () =>
      listar([
        arquero({ lastName: 'Pérez', profileIncomplete: true }),
        arquero({
          id: 'x2',
          lastName: 'Gómez',
          sex: 'femenino',
          dni: '30123456',
          profileIncomplete: false,
        }),
      ]);

    it('deja sólo a quienes les falta sexo o DNI', async () => {
      padronMixto();
      renderArqueros();
      await screen.findByTestId('arquero-Gómez');

      fireEvent.click(screen.getByLabelText('Sólo con datos incompletos'));

      expect(screen.getByTestId('arquero-Pérez')).toBeDefined();
      expect(screen.queryByTestId('arquero-Gómez')).toBeNull();
    });

    it('sin nadie incompleto, lo dice', async () => {
      listar([arquero({ sex: 'femenino', dni: '30123456', profileIncomplete: false })]);
      renderArqueros();
      await screen.findByTestId('arquero-Pérez');

      fireEvent.click(screen.getByLabelText('Sólo con datos incompletos'));

      expect(screen.getByText('Nadie tiene datos incompletos.')).toBeDefined();
    });
  });

  // ── FE-30 · Cola de aprobación ──────────────────────────────────────────

  describe('cola de aprobación', () => {
    const pendiente = (o: Record<string, unknown> = {}) =>
      arquero({
        id: 'p1',
        lastName: 'Pendiente',
        firstName: 'Nueva',
        sex: 'femenino',
        dni: '30555555',
        profileIncomplete: false,
        ...o,
      });

    it('tildar «Ver pendientes de aprobar» pide la lista de pendientes', async () => {
      listar([]);
      renderArqueros();
      await screen.findByText('El padrón está vacío.');

      fireEvent.click(screen.getByLabelText('Ver pendientes de aprobar'));

      await waitFor(() => {
        expect(llamadas.some((l) => l.url.includes('status=pendiente'))).toBe(true);
      });
    });

    it('muestra nombre, DNI, sexo y categoría de cada pendiente', async () => {
      servidor({
        'GET /api/admin/archers?status=pendiente': () => ({ json: { archers: [pendiente()] } }),
      });
      renderArqueros();

      fireEvent.click(screen.getByLabelText('Ver pendientes de aprobar'));

      const fila = await screen.findByTestId('arquero-Pendiente');
      expect(fila).toHaveTextContent('Pendiente, Nueva');
      expect(fila).toHaveTextContent('30555555');
      expect(fila).toHaveTextContent('Femenino');
      expect(fila).toHaveTextContent('Raso');
    });

    it('aprobar pide un segundo toque antes de pegarle al servidor', async () => {
      servidor({
        'GET /api/admin/archers?status=pendiente': () => ({ json: { archers: [pendiente()] } }),
        'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
        'POST /api/admin/archers/p1/approve': () => ({ json: { archer: pendiente() } }),
      });
      renderArqueros();
      fireEvent.click(screen.getByLabelText('Ver pendientes de aprobar'));
      await screen.findByTestId('arquero-Pendiente');

      fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
      expect(llamadas.some((l) => l.method === 'POST' && l.url.endsWith('/p1/approve'))).toBe(
        false,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Sí, aprobar' }));
      await waitFor(() => {
        expect(llamadas.some((l) => l.method === 'POST' && l.url.endsWith('/p1/approve'))).toBe(
          true,
        );
      });
    });

    it('rechazar pide un segundo toque antes de pegarle al servidor', async () => {
      servidor({
        'GET /api/admin/archers?status=pendiente': () => ({ json: { archers: [pendiente()] } }),
        'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
        'POST /api/admin/archers/p1/reject': () => ({ json: { ok: true } }),
      });
      renderArqueros();
      fireEvent.click(screen.getByLabelText('Ver pendientes de aprobar'));
      await screen.findByTestId('arquero-Pendiente');

      fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
      expect(llamadas.some((l) => l.method === 'POST' && l.url.endsWith('/p1/reject'))).toBe(false);

      fireEvent.click(screen.getByRole('button', { name: 'Sí, rechazar' }));
      await waitFor(() => {
        expect(llamadas.some((l) => l.method === 'POST' && l.url.endsWith('/p1/reject'))).toBe(
          true,
        );
      });
    });

    it('un padrón de pendientes vacío lo dice', async () => {
      servidor({ 'GET /api/admin/archers?status=pendiente': () => ({ json: { archers: [] } }) });
      renderArqueros();

      fireEvent.click(screen.getByLabelText('Ver pendientes de aprobar'));

      expect(await screen.findByText('No hay altas pendientes de aprobar.')).toBeDefined();
    });

    it('no se pueden ver pendientes y archivados a la vez', async () => {
      listar([]);
      renderArqueros();
      await screen.findByText('El padrón está vacío.');

      const archivados = screen.getByLabelText('Ver archivados') as HTMLInputElement;
      const pendientes = screen.getByLabelText('Ver pendientes de aprobar') as HTMLInputElement;

      fireEvent.click(archivados);
      expect(archivados.checked).toBe(true);

      fireEvent.click(pendientes);
      expect(pendientes.checked).toBe(true);
      expect(archivados.checked).toBe(false);
    });
  });
});

// ── FE-12 · Temporadas ───────────────────────────────────────────────────────

describe('validarTemporada', () => {
  it('rechaza que termine antes de empezar', () => {
    expect(validarTemporada('Liga 2026', '2026-12-01', '2026-01-01')).toMatch(/antes de empezar/);
  });

  it('rechaza que termine el mismo día', () => {
    expect(validarTemporada('Liga 2026', '2026-01-01', '2026-01-01')).toMatch(/antes de empezar/);
  });

  it('acepta un rango válido', () => {
    expect(validarTemporada('Liga 2026', '2026-01-01', '2026-12-31')).toBeUndefined();
  });
});

describe('SeasonsPage', () => {
  it('no deja crear una temporada que termina antes de empezar', async () => {
    servidor({ 'GET /api/admin/seasons': () => ({ json: { seasons: [] } }) });
    render(<SeasonsPage onVolver={vi.fn()} />);

    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Liga 2026' } });
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-01-01' } });

    expect((screen.getByRole('button', { name: 'Crear' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('crea una temporada válida', async () => {
    servidor({
      'GET /api/admin/seasons': () => ({ json: { seasons: [] } }),
      'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
      'POST /api/admin/seasons': () => ({ status: 201, json: { season: { id: 's1' } } }),
    });
    render(<SeasonsPage onVolver={vi.fn()} />);

    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Liga 2026' } });
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));

    await waitFor(() => {
      const alta = llamadas.find((l) => l.method === 'POST');
      expect(alta?.body).toEqual({
        name: 'Liga 2026',
        startsAt: '2026-01-01',
        endsAt: '2026-12-31',
      });
    });
  });

  it('lista las temporadas', async () => {
    servidor({
      'GET /api/admin/seasons': () => ({
        json: {
          seasons: [
            {
              id: 's1',
              name: 'Liga 2026',
              startsAt: '2026-01-01T00:00:00.000Z',
              endsAt: '2026-12-31T00:00:00.000Z',
              status: 'activa',
            },
          ],
        },
      }),
    });
    render(<SeasonsPage onVolver={vi.fn()} />);

    expect(await screen.findByTestId('temporada-s1')).toHaveTextContent('Liga 2026');
    // El año no se repite cuando las dos fechas son del mismo.
    expect(screen.getByTestId('temporada-s1')).toHaveTextContent(
      '1 de enero — 31 de diciembre de 2026',
    );
  });

  /**
   * Cerrar una temporada **no borra ni congela nada**: los torneos publicados
   * siguen contando para su ranking. Es una marca para saber cuál está en curso
   * cuando hay varias, que es el caso normal a fin de año.
   */
  describe('cerrar y reabrir', () => {
    const conEstado = (status: string) => {
      servidor({
        'GET /api/admin/seasons': () => ({
          json: {
            seasons: [
              {
                id: 's1',
                name: 'Liga 2026',
                startsAt: '2026-01-01T00:00:00.000Z',
                endsAt: '2026-12-31T00:00:00.000Z',
                status,
              },
            ],
          },
        }),
        'POST /api/admin/seasons/s1/archive': () => ({ json: { season: { status: 'cerrada' } } }),
        'POST /api/admin/seasons/s1/restore': () => ({ json: { season: { status: 'activa' } } }),
      });
      render(<SeasonsPage onVolver={vi.fn()} />);
    };

    it('muestra el estado escrito, no sólo con un color', async () => {
      conEstado('cerrada');
      expect(await screen.findByTestId('temporada-s1')).toHaveTextContent('Cerrada');
    });

    it('cierra una activa', async () => {
      conEstado('activa');
      fireEvent.click(await screen.findByRole('button', { name: 'Cerrar' }));

      await waitFor(() => {
        expect(llamadas.some((l) => l.url.endsWith('/seasons/s1/archive'))).toBe(true);
      });
    });

    it('reabre una cerrada', async () => {
      conEstado('cerrada');
      fireEvent.click(await screen.findByRole('button', { name: 'Reabrir' }));

      await waitFor(() => {
        expect(llamadas.some((l) => l.url.endsWith('/seasons/s1/restore'))).toBe(true);
      });
    });
  });
});

// ── REF3-2 · El header y el pie no se van con el scroll ──────────────────────

describe('Pantalla', () => {
  /**
   * **`h-dvh`, no `min-h-dvh`.**
   *
   * Con el mínimo la página crece con su contenido y el header y el pie se van
   * con el scroll — que es exactamente lo que se reportó. Con el alto exacto y
   * `overflow-hidden`, lo único que scrollea es el medio.
   *
   * El alto es la ventana **menos la barra de ambiente**, que en desarrollo va arriba de todo y
   * en producción vale cero (`--reserva-aviso-de-ambiente`, `@bal/ui/tokens.css`).
   */
  it('mide el alto de la ventana, no un mínimo', () => {
    const { container } = render(
      <Pantalla>
        <Screen>contenido</Screen>
      </Pantalla>,
    );

    const cascara = container.firstElementChild as HTMLElement;
    expect(cascara.className).toContain('h-[calc(100dvh_-_var(--reserva-aviso-de-ambiente))]');
    expect(cascara.className).not.toMatch(/min-h-/);
    expect(cascara.className).toMatch(/overflow-hidden/);
  });

  /**
   * **El scroll vive en el medio, no en el documento.** Si el contenedor del
   * contenido no puede achicarse —le falta `min-h-0`— el scroll se escapa al
   * documento y el pie vuelve a irse.
   */
  it('el contenido es lo único que scrollea', () => {
    const { container } = render(
      <Pantalla>
        <Screen>contenido</Screen>
      </Pantalla>,
    );

    const scrollable = container.querySelector('.overflow-y-auto') as HTMLElement;
    expect(scrollable, 'no hay ningún contenedor con scroll').not.toBeNull();
    expect(scrollable.className).toMatch(/flex-1/);
    expect(scrollable.className).toMatch(/min-h-0/);
  });

  /**
   * **La PWA no tiene pie** (`REF7-4`, decisión 5 de `docs/post/ref-7/INFORME.md`).
   *
   * En WAFL el pie compacto quedaba entre la lista de arqueros y el teclado de
   * scoring, que es justo donde no sobra alto (`F-1`); en WAFA repetía lo que
   * ya dice el encabezado (`W-2`). Los escudos siguen en la landing.
   */
  it('ninguna pantalla de la PWA trae pie', () => {
    const { container } = render(
      <Pantalla>
        <Screen>contenido</Screen>
      </Pantalla>,
    );

    expect(container.querySelector('footer')).toBeNull();
  });
});
