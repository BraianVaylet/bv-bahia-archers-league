import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, test } from '@playwright/test';
import {
  type AdminApi,
  adminApi,
  entrarComoAdmin,
  entrarComoLider,
  PNG_VALIDO,
  type RECORRIDO_CORTO,
  torneoIniciado,
} from './ayudas.js';

/**
 * E2E de la Fase 13 (`TEST-8`): esqueletos de carga, «Más info», los arqueros con 0 puntos fuera
 * de las estadísticas, «Máx» y «2°», la cara, la distancia y el animal de los blancos (WAFA, landing
 * y WAFL) y «Arqueros y pagos» sólo en torneos que cobran.
 *
 * Contra el stack real. Los puntajes se cargan por API como los mandaría WAFL al sincronizar, igual
 * que en `fase-12.spec.ts`. Ver `docs/TESTING.md` §6.
 */

const ahora = () => new Date().toISOString();

/** Un recorrido corto con un 3D, un 18 m y un campo; el 3D y el campo, descritos. */
const recorridoDescrito = (animalId: string) =>
  [
    { index: 1, modality: '3d', arrows: 2, description: null, animalId },
    { index: 2, modality: 'sala', arrows: 3, description: null },
    {
      index: 3,
      modality: 'campo',
      arrows: 3,
      description: null,
      cara: 'triple',
      tipoDeDistancia: 'desconocida',
    },
  ] as unknown as typeof RECORRIDO_CORTO;

/** Dos arqueros que suman y uno que no anotó nada: con 0 no entra en las estadísticas. */
const BUENO = { 1: ['11', '11'], 2: ['X', 'X', '10'], 3: ['6', '6', '6'] };
const MEDIO = { 1: ['10', '8'], 2: ['9', '8', '7'], 3: ['5', '4', '4'] };
const EN_CERO = { 1: ['M', 'M'], 2: ['M', 'M', 'M'], 3: ['M', 'M', 'M'] };

async function animalNuevo(api: AdminApi, nombre: string): Promise<string> {
  const { animal } = await api.post<{ animal: { id: string } }>('/api/admin/animals', { nombre });
  return animal.id;
}

/** Carga, firma y cierra cada patrulla por API, como lo haría WAFL al sincronizar. */
async function jugarYPublicar(
  api: AdminApi,
  nuevoContexto: () => Promise<APIRequestContext>,
  torneo: Awaited<ReturnType<typeof torneoIniciado>>,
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

test('fase 13 · landing: esqueleto, «Más info», ceros fuera de las estadísticas, Máx y 2°, blancos descritos', async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  const api = await adminApi(request);
  const sufijo = randomUUID().slice(0, 6);
  const animal = `Ciervo ${sufijo}`;
  const torneo = await torneoIniciado(api, {
    nombre: `Fase 13 ${sufijo}`,
    arqueros: 3,
    targets: recorridoDescrito(await animalNuevo(api, animal)),
  });

  const { participants } = await api.get<{
    participants: { id: string; lastName: string; firstName: string }[];
  }>(`/api/admin/tournaments/${torneo.tournamentId}/results`);
  const [bueno, medio, enCero] = [...participants].sort((a, b) =>
    a.lastName.localeCompare(b.lastName),
  );
  if (!bueno || !medio || !enCero) throw new Error('Se esperaban tres participantes');
  await jugarYPublicar(
    api,
    () => playwright.request.newContext(baseURL ? { baseURL } : {}),
    torneo,
    (id) => (id === bueno.id ? BUENO : id === medio.id ? MEDIO : EN_CERO),
  );

  await test.step('con la API lenta se ve el esqueleto con su texto, y después los datos', async () => {
    await page.route('**/api/public/tournaments', async (ruta) => {
      await new Promise((r) => setTimeout(r, 1500));
      await ruta.continue();
    });
    await page.goto('/torneos');

    const carga = page.getByRole('status').filter({ hasText: 'Cargando los torneos…' });
    await expect(carga).toBeVisible();
    await expect(carga.getByTestId('esqueleto')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByText(`Fase 13 ${sufijo}`).first()).toBeVisible();
    await page.unroute('**/api/public/tournaments');
  });

  await test.step('«Más info» de la portada se abre y se cierra con el teclado', async () => {
    await page.goto('/');
    const disparador = page
      .getByRole('region', { name: 'Cómo se juega' })
      .or(page.locator('section[aria-labelledby="como-se-juega"]'))
      .locator('summary')
      .first();
    const detalle = disparador.locator('xpath=..');

    await disparador.focus();
    await page.keyboard.press('Enter');
    await expect(detalle).toHaveAttribute('open', '');
    await page.keyboard.press('Enter');
    await expect(detalle).not.toHaveAttribute('open', '');
  });

  await test.step('el arquero en 0 sigue en «Puntajes», con «Máx» y «2°» y la leyenda', async () => {
    await page.goto(`/torneos/${torneo.tournamentId}`);
    const podio = page.getByTestId('podio-raso');

    await expect(podio.locator('tbody tr')).toHaveCount(3);
    await expect(podio).toContainText(enCero.lastName);
    await expect(podio.getByRole('columnheader')).toContainText(['Máx', '2°']);

    const leyenda = page.getByTestId('leyenda-anillos');
    await leyenda.getByText('¿Qué cuentan Máx y 2°?').click();
    await expect(leyenda.getByRole('row', { name: /^Campo/ })).toContainText('6');
    await expect(leyenda.getByRole('row', { name: /^3D/ })).toContainText('11');
  });

  await test.step('el arquero en 0 no baja el promedio de su categoría ni las estadísticas', async () => {
    const { participants: resultados } = await api.get<{
      participants: { id: string; normalizedPct: number }[];
    }>(`/api/admin/tournaments/${torneo.tournamentId}/results`);
    const pct = (id: string) => resultados.find((r) => r.id === id)?.normalizedPct ?? Number.NaN;
    const promedio = Math.round(((pct(bueno.id) + pct(medio.id)) / 2) * 100) / 100;

    await page.goto(`/torneos/${torneo.tournamentId}/participantes/${bueno.id}`);
    await expect(page.getByTestId('promedio-de-categoria')).toContainText(`${promedio}%`);

    const estadisticas = (await (
      await request.get(`/api/public/tournaments/${torneo.tournamentId}/estadisticas`)
    ).json()) as { estadisticas: { porModalidad: { arqueros: number }[] } };
    expect(estadisticas.estadisticas.porModalidad.every((m) => m.arqueros === 2)).toBe(true);

    await page.goto(`/torneos/${torneo.tournamentId}?vista=estadisticas`);
    await expect(
      page.getByText('Los arqueros sin puntaje no entran en las estadísticas.'),
    ).toBeVisible();
    await expect(page.getByTestId('est-modalidades').locator('details')).not.toHaveAttribute(
      'open',
      '',
    );
  });

  await test.step('el recorrido de «Información» dice la cara, la distancia y el animal', async () => {
    await page.goto(`/torneos/${torneo.tournamentId}?vista=informacion`);
    const cajas = page.getByTestId('diagrama-recorrido').locator(':scope > li');

    await expect(cajas.nth(0)).toContainText(animal);
    await expect(cajas.nth(2)).toContainText('Triple spot');
    await expect(cajas.nth(2)).toContainText('Distancia desconocida');
  });
});

test('fase 13 · WAFA da de alta un animal, el recorrido lo usa y el líder lo ve en WAFL', async ({
  page,
  request,
}) => {
  const api = await adminApi(request);
  const sufijo = randomUUID().slice(0, 6);
  const animal = `Jabalí ${sufijo}`;

  await test.step('alta del animal en «Animales»', async () => {
    await entrarComoAdmin(page);
    await page.getByRole('link', { name: /^Animales/ }).click();
    await page.getByLabel('Nombre').fill(animal);
    await page.getByRole('button', { name: 'Agregar' }).click();
    await expect(page.getByTestId('animales-activos')).toContainText(animal);
  });

  const { animals } = await api.get<{ animals: { id: string; nombre: string }[] }>(
    '/api/admin/animals',
  );
  const animalId = animals.find((a) => a.nombre === animal)?.id;
  if (!animalId) throw new Error('El animal no quedó en el catálogo');
  const nombre = `Recorrido ${sufijo}`;
  const torneo = await torneoIniciado(api, { nombre, targets: recorridoDescrito(animalId) });

  await test.step('la ficha del torneo en WAFA muestra los datos de cada blanco', async () => {
    await page.goto(`/app/wafa/torneos/${torneo.tournamentId}`);
    await expect(page.getByTestId('blanco-1')).toContainText(animal);
    await expect(page.getByTestId('blanco-3')).toContainText('Triple spot · Distancia desconocida');
  });

  await test.step('el líder de patrulla los ve en su recorrido', async () => {
    const lider = torneo.patrols[0];
    if (!lider) throw new Error('El torneo no dejó patrullas');
    await page.context().clearCookies();
    await entrarComoLider(page, torneo.tournamentId, nombre, lider.username, lider.pin);

    await expect(page.getByText(`2 flechas · ${animal}`)).toBeVisible();
    await expect(page.getByText('3 flechas · Triple spot · Distancia desconocida')).toBeVisible();
  });
});

test('fase 13 · «Arqueros y pagos» sólo en torneos que cobran', async ({ page, request }) => {
  const api = await adminApi(request);
  const sufijo = randomUUID().slice(0, 6);
  const gratuito = await torneoIniciado(api, { nombre: `Gratuito ${sufijo}` });
  const { tournament: pago } = await api.post<{ tournament: { id: string } }>(
    '/api/admin/tournaments',
    {
      seasonId: gratuito.seasonId,
      name: `Con cobro ${sufijo}`,
      date: '2026-08-09',
      targets: [{ index: 1, modality: 'sala', arrows: 3, description: null }],
      archerIds: (
        await api.get<{ participants: { archerId: string }[] }>(
          `/api/admin/tournaments/${gratuito.tournamentId}/results`,
        )
      ).participants.map((p) => p.archerId),
      payment: { required: true, amount: 15000 },
    },
  );

  await entrarComoAdmin(page);

  await page.goto(`/app/wafa/torneos/${gratuito.tournamentId}`);
  await expect(page.getByTestId('estado')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Arqueros y pagos' })).toHaveCount(0);

  await page.goto(`/app/wafa/torneos/${pago.id}`);
  await expect(page.getByRole('link', { name: 'Arqueros y pagos' })).toBeVisible();
});
