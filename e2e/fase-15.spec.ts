import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { adminApi, PNG_VALIDO, torneoIniciado } from './ayudas.js';

/**
 * Fase 15 — Arena (`TEST-10`): dos arqueros de la misma categoría, cara a cara, contra el stack
 * real y en un navegador al ancho de un celular chico.
 *
 * Ver la Fase 15 de `docs/ACTION_PLAN.md` y `docs/FUNCTIONAL.md` §5.6.
 */

const ahora = () => new Date().toISOString();
/** Dónde guardar las capturas: fuera del repo si se pide, si no junto a los resultados. */
const CAPTURAS = process.env.E2E_CAPTURAS ?? 'test-results';

/** Un torneo de dos arqueros de la misma categoría, jugado, cerrado y publicado. */
async function torneoPublicado(
  request: APIRequestContext,
  nuevoContexto: () => Promise<APIRequestContext>,
) {
  const api = await adminApi(request);
  const torneo = await torneoIniciado(api, { nombre: 'Arena', arqueros: 2 });
  const patrulla = torneo.patrols[0];
  if (!patrulla) throw new Error('El torneo no armó ninguna patrulla');

  const { participants } = await api.get<{ participants: { id: string; lastName: string }[] }>(
    `/api/admin/tournaments/${torneo.tournamentId}/results`,
  );
  const [primero, segundo] = participants;
  if (!primero || !segundo) throw new Error('Se esperaban dos participantes');

  const lider = await nuevoContexto();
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
  const puntaje = (participantId: string, targetIndex: number, arrows: string[]) => ({
    type: 'score',
    opId: randomUUID(),
    clientUpdatedAt: ahora(),
    participantId,
    targetIndex,
    arrows,
  });

  // El primero: 21 + 20 = 41, con una M. El segundo: 13 + 27 = 40, sin M. Cada uno gana un blanco.
  await sincronizar([
    puntaje(primero.id, 1, ['11', '10']),
    puntaje(primero.id, 2, ['10', '10', 'M']),
    puntaje(segundo.id, 1, ['8', '5']),
    puntaje(segundo.id, 2, ['X', '9', '8']),
  ]);
  await sincronizar(
    [primero, segundo].map((p) => ({
      type: 'signature',
      opId: randomUUID(),
      clientUpdatedAt: ahora(),
      participantId: p.id,
      pngDataUrl: PNG_VALIDO,
    })),
  );
  await sincronizar([{ type: 'close', opId: randomUUID(), clientUpdatedAt: ahora() }]);
  await lider.dispose();
  await api.post(`/api/admin/tournaments/${torneo.tournamentId}/publish`);

  return { tournamentId: torneo.tournamentId, primero, segundo };
}

async function sinScrollDeCostado(page: Page) {
  const { scroll, ancho } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    ancho: window.innerWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(ancho);
}

test('Arena: del torneo a la comparación, en un celular de 360 px', async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  const { tournamentId, primero, segundo } = await torneoPublicado(request, () =>
    playwright.request.newContext(baseURL ? { baseURL } : {}),
  );
  await page.setViewportSize({ width: 360, height: 780 });

  // 1. Desde la página del torneo publicado, «Arena» → elegir A y B → «Comparar».
  await page.goto(`/torneos/${tournamentId}`);
  // Arena va en la fila de las pestañas: a 360 y a 320 px ningún rótulo queda cortado con «…».
  const fila = page
    .getByRole('tablist', { name: 'Secciones del torneo' })
    .locator('..')
    .locator('..');
  for (const ancho of [360, 320]) {
    await page.setViewportSize({ width: ancho, height: 780 });
    const cortados = await fila
      .locator('span.truncate')
      .evaluateAll((els) =>
        els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent),
      );
    expect(cortados, `rótulos cortados a ${ancho} px`).toEqual([]);
    await fila.screenshot({ path: `${CAPTURAS}/pestanas-${ancho}.png` });
  }
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByTestId('acceso-arena').click();
  await page.getByLabel('Arquero A').selectOption(primero.id);
  await page.getByLabel('Arquero B').selectOption(segundo.id);
  await page.getByRole('button', { name: 'Comparar' }).click();
  await expect(page).toHaveURL(new RegExp(`a=${primero.id}&b=${segundo.id}`));
  await expect(page.getByTestId('duelo')).toBeVisible();

  // 3. Cada fila marca a quien corresponde: el primero hizo más puntos pero tiró una M.
  await expect(page.locator('[data-clave="puntaje"]')).toHaveAttribute('data-mejor', 'a');
  await expect(page.locator('[data-clave="m"]')).toHaveAttribute('data-mejor', 'b');
  await expect(page.getByTestId('blanco-a-blanco')).toContainText('ganó 1 blanco');
  // FE-86: después del 3D el primero iba adelante; al cerrar, también (41 contra 40).
  await expect(page.getByTestId('la-carrera')).toContainText('fue adelante en 2 de 2 blancos');
  await page.getByTestId('la-carrera').screenshot({ path: `${CAPTURAS}/arena-carrera-360.png` });
  // FE-87: las flechas de los dos, plegadas; abiertas no empujan la página de costado.
  await page.getByText('Ver las flechas de los dos').click();
  await expect(page.getByTestId('flechas-blanco-2')).toHaveAttribute('data-mejor', 'b');
  await sinScrollDeCostado(page);
  await page
    .getByTestId('flechas-lado-a-lado')
    .screenshot({ path: `${CAPTURAS}/arena-flechas-360.png` });

  // 5. Sin scroll de costado, y la cabecera de los dos queda arriba al bajar.
  await sinScrollDeCostado(page);
  await page.screenshot({ path: `${CAPTURAS}/arena-360-claro.png`, fullPage: true });
  await page.mouse.wheel(0, 900);
  await expect
    .poll(async () => (await page.getByTestId('cabecera-del-duelo').boundingBox())?.y ?? -1)
    .toBeLessThanOrEqual(70);
  await page.screenshot({ path: `${CAPTURAS}/arena-360-scroll.png` });
  // Con Tab, lo enfocado no queda debajo de la cabecera fija (WCAG 2.4.11): los controles del
  // duelo reservan su alto al hacer scroll.
  const margen = await page
    .getByTestId('duelo')
    .locator('summary')
    .first()
    .evaluate((el) => Number.parseFloat(getComputedStyle(el).scrollMarginTop));
  expect(margen).toBeGreaterThanOrEqual(
    (await page.getByTestId('cabecera-del-duelo').boundingBox())?.height ?? 0,
  );

  // 2. Recargar esa URL abre la misma comparación.
  // El tema elegido se guarda: se fuerza el oscuro como lo dejaría el botón de tema.
  await page.addInitScript(() => localStorage.setItem('bal_tema', 'dark'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByTestId('duelo')).toBeVisible();
  await sinScrollDeCostado(page);
  await page.screenshot({ path: `${CAPTURAS}/arena-360-oscuro.png`, fullPage: true });

  // 320 px: lo más angosto que se soporta.
  await page.setViewportSize({ width: 320, height: 700 });
  await sinScrollDeCostado(page);
  await page.screenshot({ path: `${CAPTURAS}/arena-320-oscuro.png`, fullPage: true });

  // 4. Desde la tarjeta de un arquero, «Comparar con…» abre Arena con él como A.
  await page.goto(`/torneos/${tournamentId}/participantes/${segundo.id}`);
  await page.getByTestId('comparar-con').click();
  await expect(page).toHaveURL(new RegExp(`/arena\\?a=${segundo.id}$`));
  await expect(page.getByLabel('Arquero A')).toHaveValue(segundo.id);
});

test('Arena: un torneo sin publicar no la ofrece', async ({ page, request }) => {
  const api = await adminApi(request);
  const torneo = await torneoIniciado(api, { nombre: 'ArenaEnCurso', arqueros: 2 });

  await page.goto(`/torneos/${torneo.tournamentId}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('acceso-arena')).toHaveCount(0);

  await page.goto(`/torneos/${torneo.tournamentId}/arena`);
  await expect(page.getByTestId('arena-sin-publicar')).toBeVisible();
});
