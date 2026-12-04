import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { marcarSesionActiva, sesionActiva } from '../components/sesionActiva.js';
import { deleteDb, type StoredBundle } from '../offline/db.js';
import { resetSyncWorker } from '../offline/syncWorker.js';
import { olvidarSesionParaTests, WaflApp } from './WaflApp.js';

/**
 * Atrás del sistema puede desmontar WAFL (Chrome saltea la entrada centinela y cae en la puerta).
 * La sesión tiene que sobrevivir a eso: el líder no debe ver el login de nuevo.
 */

const BUNDLE: StoredBundle = {
  tournament: {
    id: 't1',
    name: '3ª fecha',
    date: '2026-08-08',
    maxPossibleScore: 74,
    targets: [{ index: 1, modality: 'sala', arrows: 3, description: null }],
  },
  patrol: { id: 'p1', number: 3, startTargetIndex: 1, status: 'en_curso', targetsCompleted: 0 },
  participants: [],
  fetchedAt: Date.now(),
  clockSkewMs: 0,
};

let rutas: Record<string, { status?: number; json: unknown }> = {};

beforeEach(async () => {
  resetSyncWorker();
  await deleteDb();
  rutas = {
    'GET /api/public/tournaments': {
      json: {
        tournaments: [{ id: 't1', name: '3ª fecha', date: '2026-08-08', status: 'en_proceso' }],
      },
    },
    'GET /api/auth/csrf': { json: { csrfToken: 't' } },
    'POST /api/auth/patrol/login': { json: { patrol: { id: 'p1' } } },
    'POST /api/auth/logout': { json: {} },
    'GET /api/wafl/bundle': {
      json: {
        tournament: BUNDLE.tournament,
        patrol: BUNDLE.patrol,
        participants: [],
        scores: [],
        signatures: [],
        serverTime: new Date().toISOString(),
      },
    },
  };

  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const r = rutas[`${init?.method ?? 'GET'} ${url}`];
      if (!r) return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(new Response(JSON.stringify(r.json), { status: r.status ?? 200 }));
    }),
  );
});

afterEach(() => {
  cleanup();
  // La sesión vive en memoria del módulo, o sea entre tests: sin esto un test hereda la del anterior.
  olvidarSesionParaTests();
  marcarSesionActiva(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Entra como líder por el login real. */
async function entrar() {
  await screen.findByRole('option', { name: /3ª fecha/ });
  fireEvent.change(screen.getByLabelText('Torneo'), { target: { value: 't1' } });
  fireEvent.change(screen.getByLabelText('Patrulla'), { target: { value: 'patrulla3' } });
  fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '481902' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByRole('button', { name: 'Resultados finales' });
}

describe('WAFL conserva la sesión si se desmonta', () => {
  it('al entrar marca la sesión de WAFL como activa', async () => {
    render(<WaflApp />);
    await entrar();

    expect(sesionActiva()).toBe('wafl');
  });

  it('al volver a montarlo muestra el circuito, no el login', async () => {
    const primera = render(<WaflApp />);
    await entrar();

    primera.unmount();
    render(<WaflApp />);

    expect(await screen.findByRole('button', { name: 'Resultados finales' })).toBeInTheDocument();
    expect(screen.queryByLabelText('PIN')).toBeNull();
  });

  it('cerrar sesión sí la pierde: al volver a montarlo está el login', async () => {
    const primera = render(<WaflApp />);
    await entrar();

    fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar sesión' })[0] as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cerrar sesión' }));
    await waitFor(() => expect(sesionActiva()).toBeNull());
    await screen.findByLabelText('PIN');

    primera.unmount();
    render(<WaflApp />);

    expect(await screen.findByLabelText('PIN')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resultados finales' })).toBeNull();
  });
});
