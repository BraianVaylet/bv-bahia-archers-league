import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { adminApi, PNG_VALIDO, torneoIniciado } from './ayudas.js';

/**
 * E2E de la Fase 12 (`TEST-7`): la página del torneo en pestañas, las estadísticas de puntaje y
 * el promedio de la categoría en la tarjeta.
 *
 * Contra el stack real. Los puntajes se cargan por API como los mandaría WAFL al sincronizar,
 * igual que en `fase-11.spec.ts`. La próxima fecha sin «Puntajes» la cubre `fase-10.spec.ts`.
 *
 * Ver `docs/TESTING.md` §6.
 */

const ahora = () => new Date().toISOString();

const RECORRIDO = [
  { index: 1, modality: '3d', arrows: 2, description: null },
  { index: 2, modality: 'sala', arrows: 3, description: null },
  { index: 3, modality: 'campo', arrows: 3, description: null },
];

/** Tres arqueros de raso: uno muy arriba del promedio, uno en el medio y uno abajo. */
const BUENO = { 1: ['11', '11'], 2: ['X', 'X', '10'], 3: ['6', '6', '6'] };
const MEDIO = { 1: ['10', '8'], 2: ['9', '8', '7'], 3: ['5', '4', '4'] };
const FLOJO = { 1: ['5', 'M'], 2: ['6', '5', 'M'], 3: ['3', 'M', 'M'] };

test('fase 12: pestañas, estadísticas del torneo y promedio de la categoría', async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  const api = await adminApi(request);
  const nombre = `Pestanas ${randomUUID().slice(0, 6)}`;
  const torneo = await torneoIniciado(api, { nombre, arqueros: 3, targets: RECORRIDO });

  const { participants } = await api.get<{
    participants: { id: string; lastName: string; firstName: string }[];
  }>(`/api/admin/tournaments/${torneo.tournamentId}/results`);
  const [bueno, medio, flojo] = [...participants].sort((a, b) =>
    a.lastName.localeCompare(b.lastName),
  );
  if (!bueno || !medio || !flojo) throw new Error('Se esperaban tres participantes');
  const flechasDe = (id: string) => (id === bueno.id ? BUENO : id === medio.id ? MEDIO : FLOJO);

  for (const patrulla of torneo.patrols) {
    const lider = await playwright.request.newContext(baseURL ? { baseURL } : {});
    const csrf = (await (await lider.get('/api/auth/csrf')).json()).csrfToken as string;
    const headers = { 'x-csrf-token': csrf };
    const login = await lider.post('/api/auth/patrol/login', {
      headers,
      data: { tournamentId: torneo.tournamentId, username: patrulla.username, pin: patrulla.pin },
    });
    expect(login.ok()).toBe(true);
    const sincronizar = async (ops: unknown[]) => {
      const res = await lider.post('/api/wafl/sync', { headers, data: { ops } });
      expect(res.ok()).toBe(true);
    };

    const { participants: miembros } = (await (await lider.get('/api/wafl/bundle')).json()) as {
      participants: { id: string }[];
    };
    await sincronizar(
      miembros.flatMap((m) =>
        Object.entries(flechasDe(m.id)).map(([blanco, arrows]) => ({
          type: 'score',
          opId: randomUUID(),
          clientUpdatedAt: ahora(),
          participantId: m.id,
          targetIndex: Number(blanco),
          arrows,
        })),
      ),
    );
    await sincronizar(
      miembros.map((m) => ({
        type: 'signature',
        opId: randomUUID(),
        clientUpdatedAt: ahora(),
        participantId: m.id,
        pngDataUrl: PNG_VALIDO,
      })),
    );
    await sincronizar([{ type: 'close', opId: randomUUID(), clientUpdatedAt: ahora() }]);
    await lider.dispose();
  }

  await api.post(`/api/admin/tournaments/${torneo.tournamentId}/publish`);

  await test.step('abre en «Puntajes» y la fila entera lleva a la tarjeta', async () => {
    await page.goto(`/torneos/${torneo.tournamentId}`);

    await expect(page.getByRole('tab', { name: 'Puntajes' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('diagrama-recorrido')).toHaveCount(0);

    // Se toca el puntaje, no el nombre.
    const fila = page.getByTestId('podio-raso').locator('tbody tr').first();
    await fila.getByRole('cell').nth(2).click();
    await expect(page).toHaveURL(/\/participantes\//);

    await page.goBack();
    await expect(page.getByRole('tab', { name: 'Puntajes' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  await test.step('«Información» y «Estadísticas», con la pestaña en la URL', async () => {
    await page.getByRole('tab', { name: 'Información' }).click();
    await expect(page).toHaveURL(/vista=informacion/);
    await expect(page.getByTestId('diagrama-recorrido')).toBeVisible();

    await page.getByRole('tab', { name: 'Estadísticas' }).click();
    await expect(page).toHaveURL(/vista=estadisticas/);
    await expect(page.getByTestId('est-modalidades')).toBeVisible();
    await expect(page.getByTestId('est-categoria-modalidad')).toBeVisible();
    await expect(page.getByTestId('est-blancos').getByTestId('barra-de-blanco')).toHaveCount(3);
    await expect(page.getByTestId('est-por-categoria')).toBeVisible();
    await expect(page.getByTestId('torta-modalidades')).toBeVisible();

    // Un enlace directo abre en la misma pestaña.
    await page.reload();
    await expect(page.getByTestId('est-modalidades')).toBeVisible();

    // Sin scroll horizontal en un celular.
    await page.setViewportSize({ width: 360, height: 740 });
    const desborda = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(desborda).toBe(false);
    await page.setViewportSize({ width: 1280, height: 900 });

    // Sólo agregados: ni ids ni nombres de nadie.
    const crudo = await (
      await request.get(`/api/public/tournaments/${torneo.tournamentId}/estadisticas`)
    ).text();
    for (const p of participants) {
      expect(crudo).not.toContain(p.id);
      expect(crudo).not.toContain(p.lastName);
    }
  });

  await test.step('la tarjeta: promedio de su categoría y barras por modalidad', async () => {
    await page.goto(`/torneos/${torneo.tournamentId}`);
    await page.getByRole('link', { name: new RegExp(bueno.lastName) }).click();

    const promedio = page.getByTestId('promedio-de-categoria');
    await expect(promedio).toContainText('Promedio de Raso');
    await expect(promedio).toContainText(/▲ \d+ puntos? arriba/);

    const leyenda = page.getByTestId('leyenda-del-recorrido');
    await expect(leyenda).toContainText('3D');
    await expect(leyenda).toContainText('Campo');
  });
});
