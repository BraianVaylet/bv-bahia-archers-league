import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { marcarSesionActiva, sesionActiva } from './sesionActiva.js';

/**
 * Atrás del sistema no se puede bloquear del todo (Chrome saltea las entradas de historia
 * empujadas sin gesto), así que la puerta manda de vuelta a la app con la sesión abierta.
 */

beforeEach(() => {
  // Sin red: lo que se prueba es adónde va la puerta, no lo que carga la app de destino.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
  );
});

afterEach(() => {
  cleanup();
  marcarSesionActiva(null);
  vi.unstubAllGlobals();
});

const enLaPuerta = async () => {
  window.history.replaceState({}, '', '/app/');
  const { App } = await import('../App.js');
  render(<App />);
};

describe('sesionActiva', () => {
  it('arranca sin sesión y recuerda la última marca', () => {
    expect(sesionActiva()).toBeNull();

    marcarSesionActiva('wafl');
    expect(sesionActiva()).toBe('wafl');

    marcarSesionActiva(null);
    expect(sesionActiva()).toBeNull();
  });
});

describe('la puerta con una sesión abierta', () => {
  it('sin sesión se muestra como siempre', async () => {
    await enLaPuerta();

    expect(
      await screen.findByRole('heading', { level: 1, name: '¿Cómo entrás hoy?' }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/app/');
  });

  it.each(['wafl', 'wafa'] as const)('con sesión en %s manda de vuelta a esa app', async (app) => {
    marcarSesionActiva(app);
    await enLaPuerta();

    await waitFor(() => expect(window.location.pathname).toBe(`/app/${app}`));
    expect(screen.queryByRole('heading', { level: 1, name: '¿Cómo entrás hoy?' })).toBeNull();
  });
});
