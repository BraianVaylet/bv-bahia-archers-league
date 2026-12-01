import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test';
import {
  type AdminApi,
  adminApi,
  entrarComoAdmin,
  entrarComoLider,
  PNG_VALIDO,
  type RECORRIDO_CORTO,
  type TorneoListo,
  torneoIniciado,
} from './ayudas.js';

/**
 * E2E de la Fase 14 (`TEST-9`):
 * - el blanco más fácil y el más difícil de cada categoría;
 * - «Ver los datos» con teclado;
 * - la línea del promedio de la categoría en la tarjeta;
 * - las letras `A`-`D` de la patrulla en WAFL, la landing y WAFA;
 * - editar lo descriptivo de un torneo publicado.
 *
 * Contra el stack real. Los puntajes se cargan por API como los mandaría WAFL al sincronizar, igual
 * que en `fase-13.spec.ts`. Ver `docs/TESTING.md` §6.
 */

const ahora = () => new Date().toISOString();

/** Un 3D, un 18 m y un campo: tres modalidades para que cada categoría tenga extremos distintos. */
const RECORRIDO = [
  { index: 1, modality: '3d', arrows: 2, description: null },
  { index: 2, modality: 'sala', arrows: 3, description: null },
  { index: 3, modality: 'campo', arrows: 3, description: null },
] as unknown as typeof RECORRIDO_CORTO;

/** Recurvo: fácil el 3D (1), difícil el campo (3). Compuesto: al revés. */
const FLECHAS_POR_CATEGORIA: Record<string, Record<number, string[]>> = {
  recurvo: { 1: ['11', '11'], 2: ['9', '8', '7'], 3: ['3', '2', '1'] },
  compuesto: { 1: ['5', '5'], 2: ['10', '10', '9'], 3: ['6', '6', '6'] },
};

/** Como `torneoIniciado`, pero con la categoría de cada arquero elegida. */
async function torneoConCategorias(
  api: AdminApi,
  nombre: string,
  categorias: readonly string[],
  targets: typeof RECORRIDO_CORTO = RECORRIDO,
): Promise<TorneoListo> {
  const { season } = await api.post<{ season: { id: string } }>('/api/admin/seasons', {
    name: `Liga de ${nombre}`,
    startsAt: '2026-01-01',
    endsAt: '2026-12-31',
  });
  const archerIds: string[] = [];
  for (const [i, category] of categorias.entries()) {
    const { archer } = await api.post<{ archer: { id: string } }>('/api/admin/archers', {
      firstName: `Nombre${nombre}${i}`,
      lastName: `Apellido${nombre}${String(i).padStart(3, '0')}`,
      category,
    });
    archerIds.push(archer.id);
  }
  const { tournament } = await api.post<{ tournament: { id: string } }>('/api/admin/tournaments', {
    seasonId: season.id,
    name: nombre,
    date: '2026-08-08',
    targets,
    archerIds,
  });
  await api.post(`/api/admin/tournaments/${tournament.id}/start`);
  const { patrols } = await api.get<{
    patrols: { id: string; number: number; username: string; pin: string }[];
  }>(`/api/admin/tournaments/${tournament.id}/patrols?pins=1`);
  return { tournamentId: tournament.id, seasonId: season.id, patrols };
}

/** Carga, firma y cierra cada patrulla por API, como lo haría WAFL al sincronizar; y publica. */
async function jugarYPublicar(
  api: AdminApi,
  nuevoContexto: () => Promise<APIRequestContext>,
  torneo: TorneoListo,
  flechasDe: (participantId: string) => Record<number, string[]>,
) {
  for (const patrulla of torneo.patrols) {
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
}

async function participantes(api: AdminApi, tournamentId: string) {
  const { participants } = await api.get<{
    participants: { id: string; category: string; lastName: string }[];
  }>(`/api/admin/tournaments/${tournamentId}/results`);
  return participants;
}

/** «Ver los datos» se abre con el teclado: foco en el `summary` y Enter. */
async function abrirConTeclado(page: Page, dentroDe: Locator) {
  const resumen = dentroDe.locator('summary', { hasText: 'Ver los datos' }).first();
  await resumen.focus();
  await page.keyboard.press('Enter');
  await expect(resumen.locator('..')).toHaveAttribute('open', '');
}

test('fase 14 · landing: fácil y difícil por categoría, «Ver los datos» con teclado y la línea de la categoría', async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  const api = await adminApi(request);
  const nombre = `Categorias ${randomUUID().slice(0, 6)}`;
  const torneo = await torneoConCategorias(api, nombre, [
    'recurvo',
    'recurvo',
    'compuesto',
    'compuesto',
  ]);
  const quienes = await participantes(api, torneo.tournamentId);
  const categoriaDe = new Map(quienes.map((p) => [p.id, p.category]));
  await jugarYPublicar(
    api,
    () => playwright.request.newContext(baseURL ? { baseURL } : {}),
    torneo,
    (id) => FLECHAS_POR_CATEGORIA[categoriaDe.get(id) ?? 'recurvo'] ?? {},
  );

  await test.step('1. cambiar de categoría cambia el más fácil y el más difícil', async () => {
    await page.goto(`/torneos/${torneo.tournamentId}?vista=estadisticas`);
    const porCategoria = page.getByTestId('est-por-categoria');
    await expect(porCategoria.getByTestId('blanco-mas-facil')).toContainText('Blanco 1');
    await expect(porCategoria.getByTestId('blanco-mas-dificil')).toContainText('Blanco 3');

    await porCategoria.getByRole('button', { name: /Compuesto/ }).click();
    await expect(porCategoria.getByTestId('blanco-mas-facil')).toContainText('Blanco 3');
    await expect(porCategoria.getByTestId('blanco-mas-dificil')).toContainText('Blanco 1');
  });

  await test.step('2. «Ver los datos» se abre con teclado en «Estadísticas»', async () => {
    await abrirConTeclado(page, page.getByTestId('est-blancos'));
    await expect(page.getByTestId('est-blancos').getByRole('table')).toBeVisible();
  });

  await test.step('3. tarjeta: la línea del promedio de su categoría y la columna «Diferencia»', async () => {
    const recurvo = quienes.find((p) => p.category === 'recurvo');
    if (!recurvo) throw new Error('No hay arquero de recurvo');
    await page.goto(`/torneos/${torneo.tournamentId}/participantes/${recurvo.id}`);
    await expect(page.getByTestId('linea-de-referencia').first()).toBeAttached();
    await expect(page.getByTestId('grafico-recorrido')).toContainText('Promedio de Recurvo');

    await abrirConTeclado(
      page,
      page.locator('section', { has: page.getByTestId('grafico-recorrido') }),
    );
    await expect(
      page.getByTestId('tabla-del-recorrido').getByRole('columnheader', { name: 'Diferencia' }),
    ).toBeVisible();
  });
});

test('fase 14 · letras de la patrulla: WAFL, la landing y WAFA dicen A, B, C, D', async ({
  page,
  request,
}) => {
  const api = await adminApi(request);
  const nombre = `Letras ${randomUUID().slice(0, 6)}`;
  const torneo = await torneoIniciado(api, { nombre, arqueros: 4 });
  const patrulla = torneo.patrols[0];
  if (!patrulla) throw new Error('El torneo no armó ninguna patrulla');
  expect(torneo.patrols, 'cuatro arqueros de raso arman una sola patrulla de 4').toHaveLength(1);

  const letras = async (dentro: Locator) =>
    (await dentro.locator('[data-letra]').allTextContents()).map((l) => l.trim()).sort();

  await test.step('WAFL: la letra en cada fila y «Turno AB / CD»', async () => {
    await entrarComoLider(page, torneo.tournamentId, nombre, patrulla.username, patrulla.pin);
    await page.getByTestId('numero-blanco').first().click();
    await expect(page.getByRole('button', { name: /Turno AB/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Turno CD/ }).first()).toBeVisible();
    expect(await letras(page.locator('body'))).toEqual(['A', 'B', 'C', 'D']);
  });

  await test.step('landing: las mismas letras en las patrullas del torneo', async () => {
    await page.context().clearCookies();
    await page.goto(`/torneos/${torneo.tournamentId}?vista=informacion`);
    const enLaLanding = page.getByTestId(`patrulla-${patrulla.number}`);
    await expect(enLaLanding.locator('[data-letra]').first()).toBeVisible();
    expect(await letras(enLaLanding)).toEqual(['A', 'B', 'C', 'D']);
  });

  await test.step('WAFA: las mismas letras en la distribución, que es lo que se imprime', async () => {
    await entrarComoAdmin(page);
    await page.goto(`/app/wafa/torneos/${torneo.tournamentId}/patrullas`);
    const enWafa = page.getByTestId(`patrulla-${patrulla.number}`);
    await expect(enWafa.locator('[data-letra]').first()).toBeVisible();
    expect(await letras(enWafa)).toEqual(['A', 'B', 'C', 'D']);
    await expect(enWafa).toContainText('Turno AB');
    await expect(enWafa).toContainText('Turno CD');
  });
});

test('fase 14 · WAFA renombra un torneo publicado y le cambia el animal a un blanco', async ({
  page,
  browser,
  request,
  playwright,
  baseURL,
}) => {
  const api = await adminApi(request);
  const sufijo = randomUUID().slice(0, 6);
  const crearAnimal = async (n: string) =>
    (await api.post<{ animal: { id: string } }>('/api/admin/animals', { nombre: n })).animal.id;
  const ciervo = `Ciervo ${sufijo}`;
  const zorro = `Zorro ${sufijo}`;
  const idCiervo = await crearAnimal(ciervo);
  await crearAnimal(zorro);

  const nombre = `Publicado ${sufijo}`;
  const torneo = await torneoIniciado(api, {
    nombre,
    targets: [
      { index: 1, modality: '3d', arrows: 2, description: null, animalId: idCiervo },
      { index: 2, modality: 'sala', arrows: 3, description: null },
    ] as unknown as typeof RECORRIDO_CORTO,
  });
  await jugarYPublicar(
    api,
    () => playwright.request.newContext(baseURL ? { baseURL } : {}),
    torneo,
    () => ({ 1: ['11', '10'], 2: ['X', '9', '8'] }),
  );
  const ranking = async () =>
    (await request.get(`/api/public/rankings?seasonId=${torneo.seasonId}`)).json();
  const rankingAntes = await ranking();

  const nuevoNombre = `Renombrado ${sufijo}`;
  await test.step('renombrar el torneo publicado', async () => {
    await entrarComoAdmin(page);
    await page.goto(`/app/wafa/torneos/${torneo.tournamentId}`);
    await page.getByRole('button', { name: 'Editar', exact: true }).click();
    await page.getByTestId('editar-torneo').getByLabel('Nombre').fill(nuevoNombre);
    await expect(page.getByTestId('editar-torneo').getByLabel('Fecha')).toHaveCount(0);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(nuevoNombre);
  });

  await test.step('cambiar el animal del 3D; las flechas no se pueden tocar', async () => {
    await page.getByRole('button', { name: 'Editar datos de los blancos' }).click();
    const editor = page.getByRole('region', { name: 'Editar datos de los blancos' });
    await expect(editor.getByLabel('Flechas').first()).toBeDisabled();
    await editor.getByLabel('Animal del blanco 1').selectOption({ label: zorro });
    await editor.getByRole('button', { name: 'Guardar recorrido' }).click();
    await expect(page.getByTestId('blanco-1').filter({ hasText: zorro }).first()).toBeVisible();
  });

  await test.step('la landing lo muestra y el ranking no cambia', async () => {
    // Otro navegador: las lecturas públicas se cachean 60 s (`publicCache`).
    const fresco = await browser.newContext();
    const landing = await fresco.newPage();
    await landing.goto(`/torneos/${torneo.tournamentId}?vista=informacion`);
    await expect(landing.getByRole('heading', { level: 1 })).toContainText(nuevoNombre);
    await expect(landing.getByTestId('diagrama-recorrido')).toContainText(zorro);
    await fresco.close();

    expect(await ranking()).toEqual(rankingAntes);
  });
});
