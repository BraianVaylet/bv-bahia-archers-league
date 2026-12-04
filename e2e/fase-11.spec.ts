import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { adminApi, PNG_VALIDO, torneoIniciado } from './ayudas.js';

/**
 * E2E de la Fase 11 (`TEST-6`): anillos, tarjeta por modalidad y sección «Arqueros».
 *
 * Contra el stack real. Los puntajes se cargan por API como los mandaría WAFL al sincronizar
 * (el teclado lo prueban otros specs): lo que se mira es lo que ve quien entra a la landing.
 *
 * Ver `docs/TESTING.md` §6.
 */

const ahora = () => new Date().toISOString();

/** 3D a 2 flechas, 18 m a 3 y campo a 3: las dos caras con y sin `X`. */
const RECORRIDO = [
  { index: 1, modality: '3d', arrows: 2, description: null },
  { index: 2, modality: 'sala', arrows: 3, description: null },
  { index: 3, modality: 'campo', arrows: 3, description: null },
];

/*
  Los dos primeros empatan en total (66) y en 1er anillo (6). `conSegundo` tiene un 2do anillo
  (el 5 de campo) y dos X; `sinSegundo` no tiene 2do anillo y tiene tres X. Con el desempate
  por anillos (`SH-14`) gana `conSegundo`, aunque tenga menos X y vaya después por apellido.
*/
const SIN_SEGUNDO = { 1: ['11', '11'], 2: ['X', 'X', 'X'], 3: ['6', '4', '4'] };
const CON_SEGUNDO = { 1: ['11', '11'], 2: ['X', 'X', '7'], 3: ['6', '6', '5'] };
const FLOJO = { 1: ['8', '5'], 2: ['7', '7', 'M'], 3: ['4', '4', 'M'] };

test('fase 11: anillos en el torneo, tarjeta por modalidad y sección «Arqueros»', async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  const api = await adminApi(request);
  const nombre = `Anillos ${randomUUID().slice(0, 6)}`;
  const torneo = await torneoIniciado(api, { nombre, arqueros: 3, targets: RECORRIDO });

  const { participants } = await api.get<{
    participants: { id: string; archerId: string; lastName: string; firstName: string }[];
  }>(`/api/admin/tournaments/${torneo.tournamentId}/results`);
  // `torneoIniciado` les pone apellidos …000, …001, …002: el orden alfabético es ese.
  const [primeroPorApellido, segundoPorApellido, tercero] = [...participants].sort((a, b) =>
    a.lastName.localeCompare(b.lastName),
  );
  if (!primeroPorApellido || !segundoPorApellido || !tercero) {
    throw new Error('Se esperaban tres participantes');
  }
  const sinSegundo = primeroPorApellido;
  const conSegundo = segundoPorApellido;

  // Cada patrulla carga y cierra lo suyo, como lo haría WAFL.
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
    const flechasDe = (id: string) =>
      id === sinSegundo.id ? SIN_SEGUNDO : id === conSegundo.id ? CON_SEGUNDO : FLOJO;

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

  await test.step('el torneo: blancos y máximo a la vista, columnas de anillos y la leyenda', async () => {
    await page.goto(`/torneos/${torneo.tournamentId}`);

    const datos = page.getByTestId('datos-del-recorrido');
    await expect(datos).toContainText('Blancos');
    await expect(datos).toContainText('3');
    // 22 + 30 + 18.
    await expect(datos).toContainText('70');
    await expect(page.getByTestId('mezcla-de-modalidades')).toContainText('1 de 18 m');

    const podio = page.getByTestId('podio-raso');
    await expect(podio.getByRole('columnheader')).toHaveText([
      '#',
      'Arquero',
      'Puntaje',
      'Máx',
      '2°',
      'X',
      'M',
      '%',
    ]);
    // Con campo y 3D en el recorrido, la X lleva su aclaración.
    await expect(podio.getByTitle('Sólo en los blancos de 18 m y aire libre')).toBeVisible();

    // `SH-14`: empatan en total y en 1er anillo; desempata el 2do, no la X ni el apellido.
    const filas = podio.locator('tbody tr');
    await expect(filas.nth(0)).toContainText(conSegundo.lastName);
    await expect(filas.nth(1)).toContainText(sinSegundo.lastName);

    const leyenda = page.getByTestId('leyenda-anillos');
    await leyenda.getByText('¿Qué cuentan Máx y 2°?').click();
    await expect(leyenda.getByRole('row', { name: /^Campo/ })).toContainText('6');
    await expect(leyenda.getByTestId('nota-x')).toBeVisible();
  });

  await test.step('la tarjeta: por modalidad y el gráfico del recorrido en orden de tiro', async () => {
    await page.getByRole('link', { name: new RegExp(conSegundo.lastName) }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(conSegundo.lastName);

    const porModalidad = page.getByTestId('por-modalidad');
    const filas = porModalidad.locator('tbody tr');
    await expect(filas).toHaveCount(4); // recorrido + 18 m + campo + 3D
    await expect(filas.nth(0)).toContainText('Recorrido');

    // El gráfico arranca en el blanco de inicio de su patrulla (decisión 7), que es público.
    const detalle = (await (
      await request.get(`/api/public/tournaments/${torneo.tournamentId}`)
    ).json()) as {
      tournament: { patrols: { startTargetIndex: number; members: { lastName: string }[] }[] };
    };
    const suPatrulla = detalle.tournament.patrols.find((p) =>
      p.members.some((m) => m.lastName === conSegundo.lastName),
    );
    if (!suPatrulla) throw new Error('El arquero no aparece en ninguna patrulla');
    const barras = page.getByTestId('grafico-recorrido').getByTestId('barra-de-blanco');
    await expect(barras).toHaveCount(3);
    await expect(barras.first()).toHaveAttribute(
      'data-blanco',
      String(suPatrulla.startTargetIndex),
    );

    // Sin scroll horizontal en un celular.
    await page.setViewportSize({ width: 360, height: 740 });
    const desborda = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(desborda).toBe(false);
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await test.step('«Arqueros»: aparece quien compitió, no quien no; la ficha y su API', async () => {
    const nunca = `Nunca${randomUUID().slice(0, 6)}`;
    await api.post('/api/admin/archers', { firstName: 'Sin', lastName: nunca, category: 'raso' });

    await page.goto('/');
    await page.getByRole('banner').getByRole('link', { name: 'Arqueros' }).click();
    await expect(page).toHaveURL(/\/arqueros$/);

    const buscador = page.getByRole('searchbox', { name: 'Buscar arquero' });
    await buscador.fill(conSegundo.lastName.toLowerCase());
    await expect(page.getByRole('link', { name: new RegExp(conSegundo.lastName) })).toBeVisible();
    await buscador.fill(nunca);
    await expect(page.getByText('Ningún arquero coincide con la búsqueda.')).toBeVisible();

    await buscador.fill(conSegundo.lastName);
    await page.getByRole('link', { name: new RegExp(conSegundo.lastName) }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(conSegundo.lastName);
    await expect(page.getByLabel('1 primer puesto')).toBeVisible();
    await expect(page.getByTestId('carrera-por-modalidad')).toContainText('Campo');
    await expect(
      page.getByTestId('torneos-del-arquero').getByRole('link', { name: nombre }),
    ).toBeVisible();

    // Lista blanca: ni el listado ni la ficha traen DNI, sexo ni pago.
    const listado = await (await request.get('/api/public/archers')).text();
    const ficha = await (await request.get(`/api/public/archers/${conSegundo.archerId}`)).text();
    for (const crudo of [listado, ficha]) {
      expect(crudo).not.toMatch(/dni|"sex"|paid|registrationStatus|patrolId|signature/i);
    }
    expect(listado).not.toContain(nunca);
  });

  await test.step('«Arqueros»: el filtro de categoría sobrevive a abrir una ficha y volver', async () => {
    await page.goto('/arqueros');
    await page.getByRole('combobox', { name: 'Categoría' }).selectOption('raso');

    await page.getByRole('link', { name: new RegExp(conSegundo.lastName) }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(conSegundo.lastName);
    await page.getByRole('link', { name: '← Arqueros' }).click();
    await expect(page).toHaveURL(/\/arqueros$/);

    await expect(page.getByRole('combobox', { name: 'Categoría' })).toHaveValue('raso');
    const tarjetas = page.locator('[data-testid^="arquero-"]');
    await expect(tarjetas.filter({ hasText: conSegundo.lastName })).toHaveCount(1);
    // Todas las que se listan son de la categoría elegida.
    await expect(tarjetas.filter({ hasNotText: 'Raso' })).toHaveCount(0);
  });
});
