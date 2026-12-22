import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { type AdminApi, adminApi, PNG_VALIDO, RECORRIDO_CORTO } from './ayudas.js';

/**
 * Fase 16 — Hándicap v1 (`TEST-11`): del ranking a las cuentas, contra el stack real y en un celular
 * de 360 px.
 *
 * Ver `docs/FUNCTIONAL.md` §5.7 y `docs/handicap/HANDICAP_V1.md`.
 */

const ahora = () => new Date().toISOString();

interface Fila {
  readonly participantId: string;
  readonly archerId: string;
  readonly hizo: number;
  readonly esperado: number;
  readonly ayuda: number;
  readonly total: number;
}

/** Un torneo jugado, firmado, cerrado y publicado. Cada arquero, con sus flechas de cada blanco. */
async function torneoPublicado(
  api: AdminApi,
  nuevoContexto: () => Promise<APIRequestContext>,
  o: { seasonId: string; nombre: string; fecha: string; flechas: Map<string, string[][]> },
): Promise<string> {
  const { tournament } = await api.post<{ tournament: { id: string } }>('/api/admin/tournaments', {
    seasonId: o.seasonId,
    name: o.nombre,
    date: o.fecha,
    targets: RECORRIDO_CORTO,
    archerIds: [...o.flechas.keys()],
  });
  const ruta = `/api/admin/tournaments/${tournament.id}`;
  await api.post(`${ruta}/start`);
  const { patrols } = await api.get<{ patrols: { username: string; pin: string }[] }>(
    `${ruta}/patrols?pins=1`,
  );
  const { participants } = await api.get<{ participants: { id: string; archerId: string }[] }>(
    `${ruta}/results`,
  );
  const patrulla = patrols[0];
  if (!patrulla) throw new Error('El torneo no armó ninguna patrulla');

  const lider = await nuevoContexto();
  const csrf = (await (await lider.get('/api/auth/csrf')).json()).csrfToken as string;
  const headers = { 'x-csrf-token': csrf };
  const login = await lider.post('/api/auth/patrol/login', {
    headers,
    data: { tournamentId: tournament.id, username: patrulla.username, pin: patrulla.pin },
  });
  expect(login.ok()).toBe(true);

  const op = (type: string, datos: object = {}) => ({
    type,
    opId: randomUUID(),
    clientUpdatedAt: ahora(),
    ...datos,
  });
  const sincronizar = async (ops: unknown[]) => {
    const res = await lider.post('/api/wafl/sync', { headers, data: { ops } });
    expect(res.ok()).toBe(true);
  };

  await sincronizar(
    participants.flatMap((p) =>
      (o.flechas.get(p.archerId) ?? []).map((arrows, i) =>
        op('score', { participantId: p.id, targetIndex: i + 1, arrows }),
      ),
    ),
  );
  await sincronizar(
    participants.map((p) => op('signature', { participantId: p.id, pngDataUrl: PNG_VALIDO })),
  );
  await sincronizar([op('close')]);
  await lider.dispose();
  await api.post(`${ruta}/publish`);
  return tournament.id;
}

async function sinScrollDeCostado(page: Page) {
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(sobra).toBeLessThanOrEqual(0);
}

test('Hándicap: del ranking a las cuentas, en un celular de 360 px', async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  const api = await adminApi(request);
  const { season } = await api.post<{ season: { id: string } }>('/api/admin/seasons', {
    name: 'Liga de Hándicap',
    startsAt: '2026-01-01',
    endsAt: '2026-12-31',
  });
  const alta = async (lastName: string) =>
    (
      await api.post<{ archer: { id: string } }>('/api/admin/archers', {
        firstName: 'Nombre',
        lastName,
        category: 'raso',
      })
    ).archer.id;
  const ana = await alta('HandicapUno');
  const beto = await alta('HandicapDos');

  const contexto = () => playwright.request.newContext(baseURL ? { baseURL } : {});
  await torneoPublicado(api, contexto, {
    seasonId: season.id,
    nombre: 'Hándicap primera',
    fecha: '2026-08-15',
    flechas: new Map([
      [
        ana,
        [
          ['11', '10'],
          ['X', '9', '8'],
        ],
      ],
      [
        beto,
        [
          ['8', '5'],
          ['5', '4', 'M'],
        ],
      ],
    ]),
  });
  const segunda = await torneoPublicado(api, contexto, {
    seasonId: season.id,
    nombre: 'Hándicap segunda',
    fecha: '2026-08-16',
    flechas: new Map([
      [
        ana,
        [
          ['10', '10'],
          ['9', '9', '8'],
        ],
      ],
      [
        beto,
        [
          ['10', '8'],
          ['8', '7', '6'],
        ],
      ],
    ]),
  });

  await page.setViewportSize({ width: 360, height: 780 });

  // 0. En el celular no hay menú: se llega desde la portada.
  await page.goto('/');
  await page.getByTestId('hero').getByRole('link', { name: 'Conocé el hándicap' }).click();
  await expect(page).toHaveURL(/\/handicap$/);

  // 1. Del ranking a la página.
  await page.goto('/ranking');
  await page
    .getByRole('main')
    .getByRole('link', { name: /hándicap/i })
    .click();
  await expect(page).toHaveURL(/\/handicap$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Hándicap' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Resultado de cada fecha' })).toBeVisible();
  await sinScrollDeCostado(page);

  // 2. «Más info» deja «Cómo se calcula» a la vista, y recargar con ese link también.
  const titulo = page.getByRole('heading', { name: 'Cómo se calcula' });
  await page.getByRole('link', { name: 'Más info' }).click();
  await expect(titulo).toBeInViewport();
  await page.reload();
  await expect(titulo).toBeInViewport();
  await expect(page.locator('#como-se-calcula')).toBeFocused();

  // 3. Elegir la segunda fecha: lo que se ve es lo que calculó el servidor, y la suma cierra.
  await page.getByRole('combobox', { name: 'Fecha' }).selectOption(segunda);
  await expect(page).toHaveURL(new RegExp(`torneo=${segunda}`));
  const { torneo } = (await (
    await request.get(`/api/public/handicap/v1?torneo=${segunda}`)
  ).json()) as { torneo: { maximo: number; filas: Fila[] } };
  // 3D: 2 × 11. Sala: 3 × 10.
  expect(torneo.maximo).toBe(52);
  expect(torneo.filas.map((f) => f.archerId).sort()).toEqual([ana, beto].sort());
  expect(torneo.filas.find((f) => f.archerId === ana)?.hizo).toBe(46);
  expect(torneo.filas.find((f) => f.archerId === beto)?.hizo).toBe(39);

  for (const f of torneo.filas) {
    expect(f.ayuda).toBe(Math.floor((90 * (torneo.maximo - f.esperado)) / 100));
    expect(f.total).toBe(f.hizo + f.ayuda);
    const fila = page.getByTestId(`resultado-${f.participantId}`);
    const celda = (etiqueta: string) => fila.locator(`[data-etiqueta="${etiqueta}"]`);
    await expect(celda('Esperábamos')).toHaveText(`${f.esperado}`);
    await expect(celda('Hizo')).toHaveText(`${f.hizo}`);
    await expect(celda('Ayuda')).toHaveText(`+${f.ayuda}`);
    await expect(celda('Total')).toHaveText(`${f.total}`);
  }
  // Van dos fechas: nadie tiene puesto todavía.
  await expect(page.getByText(/Todavía nadie llegó a 3 fechas/)).toBeVisible();

  // 4. Abrir la fila de un arquero muestra sus números, y a 320 px nada se sale.
  await page.getByTestId(`handicap-${ana}`).locator('summary').click();
  await expect(page.getByTestId(`handicap-${ana}`).getByText('Su nivel').first()).toBeVisible();
  await page.setViewportSize({ width: 320, height: 780 });
  await sinScrollDeCostado(page);

  // 5. El documento con todas las cuentas es un PDF de verdad, y se abre en otra pestaña.
  const documento = page.getByRole('link', { name: /Ver todas las cuentas \(PDF\)/ }).first();
  await expect(documento).toHaveAttribute('target', '_blank');
  const pdf = await request.get((await documento.getAttribute('href')) ?? '');
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');

  // 6. En la ficha: el general, las modalidades que tiró y lo que le falta, con su explicación.
  await page.goto(`/arqueros/${ana}`);
  const enLaFicha = page.getByRole('region', { name: 'Hándicap' });
  await expect(enLaFicha.getByTestId('ficha-general')).toHaveText(/General\s*\d+/);
  await expect(enLaFicha.getByTestId('ficha-sala')).toHaveText(/18 m\s*\d+$/);
  await expect(enLaFicha.getByTestId('ficha-campo')).toContainText('Todavía no tiró campo');
  await sinScrollDeCostado(page);
  await enLaFicha.getByRole('link', { name: 'Qué le falta' }).click();
  await expect(page).toHaveURL(/\/handicap#que-hace-falta$/);
  await expect(page.getByRole('heading', { name: 'Qué hace falta' })).toBeInViewport();
});
