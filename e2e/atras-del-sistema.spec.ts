import { expect, type Page, test } from '@playwright/test';
import { adminApi, PASSWORD_NUEVO, torneoIniciado } from './ayudas.js';

/**
 * Atrás del sistema, en Android, no desloguea.
 *
 * Chrome marca como salteables las entradas de historia que se agregan con `pushState` sin un gesto
 * del usuario, así que `useSalidaBloqueada` no alcanza: Atrás puede caer directo en la puerta
 * (`/app/`). Eso desmontaba la app y el líder volvía a ver el login. Ahora la puerta manda de
 * vuelta a la app con la sesión abierta, y WAFL conserva la sesión en memoria.
 *
 * **Cómo se emula.** Playwright no tiene el botón Atrás de Android ni la intervención de Chrome, así
 * que se va derecho a la entrada de la puerta con `history.go(-N)`. N sale de `history.length`: se
 * anota justo después de cargar la puerta (L0, la puerta es la última entrada) y de nuevo ya
 * adentro (L1); lo que se agregó entre medio —la entrada del rol y el centinela— es L1 - L0, y ésa
 * es la distancia a la puerta.
 *
 * **Todo en el mismo documento.** Por eso el rol se elige tocando la tarjeta de la puerta y no con
 * `page.goto`: una navegación completa tira la memoria de la página, que es justo lo que se prueba.
 */

/** Vuelve a la entrada de la puerta, como si Chrome hubiera salteado todo lo del medio. */
async function atrasHastaLaPuerta(page: Page, largoEnLaPuerta: number): Promise<void> {
  // La entrada centinela de `useSalidaBloqueada` se empuja en un efecto, después de pintar: medir
  // antes daba una entrada de menos y `history.go` no llegaba a la puerta.
  await page.waitForFunction(() => window.history.state?.['bal:sin-salida'] === true);
  const largoAdentro = await page.evaluate(() => window.history.length);
  await page.evaluate((n) => window.history.go(-n), largoAdentro - largoEnLaPuerta);

  /**
   * Se llegó a la entrada de la puerta: es la primera del router (`idx` 0). Sin esto el test
   * pasaría aunque Atrás no hubiera hecho nada (seguiría en `idx` 1). No se puede mirar la URL en un
   * `popstate`: la puerta redirige dentro del mismo evento y la dirección ya cambió.
   */
  await expect.poll(() => page.evaluate(() => window.history.state?.idx)).toBe(0);
}

test('Atrás hasta la puerta devuelve al líder a su circuito, sin pedirle entrar de nuevo', async ({
  page,
  request,
}) => {
  const api = await adminApi(request);
  const torneo = await torneoIniciado(api, { nombre: 'AtrasLider', arqueros: 2 });
  const patrulla = torneo.patrols[0];
  if (!patrulla) throw new Error('no se armó ninguna patrulla');

  await page.goto('/app/');
  await page.getByRole('heading', { level: 1, name: '¿Cómo entrás hoy?' }).waitFor();
  const largoEnLaPuerta = await page.evaluate(() => window.history.length);

  await page.getByRole('link', { name: /^Soy líder de patrulla/ }).click();

  await expect(page.locator(`option[value="${torneo.tournamentId}"]`)).toBeAttached();
  await page.getByLabel('Torneo').selectOption(torneo.tournamentId);
  await page.getByLabel('Patrulla').fill(patrulla.username);
  await page.getByLabel('PIN').fill(patrulla.pin);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Resultados finales' })).toBeVisible();

  await atrasHastaLaPuerta(page, largoEnLaPuerta);

  await expect(page).toHaveURL(/\/app\/wafl$/);
  await expect(page.getByRole('button', { name: 'Resultados finales' })).toBeVisible();
  await expect(page.getByLabel('PIN')).toHaveCount(0);
});

test('Atrás hasta la puerta devuelve al admin a WAFA, no a la puerta', async ({
  page,
  request,
}) => {
  // Deja el password del admin ya cambiado.
  await adminApi(request);

  await page.goto('/app/');
  await page.getByRole('heading', { level: 1, name: '¿Cómo entrás hoy?' }).waitFor();
  const largoEnLaPuerta = await page.evaluate(() => window.history.length);

  await page.getByRole('link', { name: /^Soy administrador/ }).click();

  await page.getByLabel('Usuario').fill('admin');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD_NUEVO);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Crear torneo')).toBeVisible();

  await atrasHastaLaPuerta(page, largoEnLaPuerta);

  await expect(page).toHaveURL(/\/app\/wafa$/);
  await expect(page.getByText('Crear torneo')).toBeVisible();
  await expect(page.getByLabel('Usuario')).toHaveCount(0);
});
