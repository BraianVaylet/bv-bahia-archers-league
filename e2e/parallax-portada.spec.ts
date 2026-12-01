import { expect, test } from '@playwright/test';

/**
 * La foto del hero en parallax (pedido del autor, 2026-12-01): se mueve al scrollear y se queda
 * quieta con movimiento reducido. CSS en `landing/src/styles/index.css`.
 *
 * Cuida una trampa: si un ancestro tiene `overflow: hidden`, ese ancestro pasa a ser el contenedor de
 * scroll de la `view-timeline` y la foto no se mueve nunca. El hero usa `overflow: clip`.
 */

test('la foto del hero se mueve al scrollear y no con movimiento reducido', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  const foto = page.getByTestId('foto-portada').locator('img');
  await expect(foto).toBeVisible();
  const transform = () => foto.evaluate((el) => getComputedStyle(el).transform);

  const arriba = await transform();
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(transform).not.toBe(arriba);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(foto).toBeVisible();
  expect(await transform()).toBe('none');
});
