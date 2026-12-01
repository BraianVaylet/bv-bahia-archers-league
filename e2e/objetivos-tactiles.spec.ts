import { expect, test } from '@playwright/test';
import { adminApi, entrarComoLider, PASSWORD_NUEVO, torneoIniciado } from './ayudas.js';

/**
 * Los objetivos táctiles, **medidos**.
 *
 * `DESIGN_SYSTEM.md` §5 los llama «la regla que manda»: 56 px en el teclado de
 * scoring, 44 px en todo lo demás, y *«si un componente no llega, se rediseña el
 * componente, no se baja el número»*.
 *
 * §11 pide medirlos **sobre estilos computados, no a ojo**, y hasta ahora nadie
 * lo hacía: un `min-h-[44px]` escrito en el código no prueba que el elemento
 * mida 44 en la pantalla — un contenedor con `overflow`, un `flex` que encoge o
 * una clase que le gana por orden lo dejan más chico sin que nada avise.
 *
 * Se mide en un navegador de verdad porque jsdom no hace layout: ahí todo mide
 * cero y el test pasaría siempre.
 */

const MINIMO = 44;

/** Un celular chico: es donde el espacio aprieta y algo puede encogerse. */
const CELULAR = { width: 360, height: 740 };

interface Chico {
  readonly etiqueta: string;
  readonly alto: number;
  readonly ancho: number;
}

/**
 * Todo lo que se toca y no llega al mínimo.
 *
 * Se saltean los que **no se ven**: un control dentro de un `details` cerrado,
 * o de una rama que no está montada, mide cero y no es un defecto. Lo que
 * importa es lo que el dedo puede alcanzar.
 */
async function demasiadoChicos(pagina: import('@playwright/test').Page): Promise<Chico[]> {
  return pagina.evaluate((minimo) => {
    const tocables = [
      ...document.querySelectorAll<HTMLElement>(
        'button, a[href], input:not([type=hidden]), select, textarea, [role=button]',
      ),
    ];

    /**
     * Lo que el dedo toca de verdad.
     *
     * Un checkbox de 20 px dentro de un `<label>` de 44 **no es un objetivo de
     * 20**: tocar cualquier punto del label activa el control. Medir el `input`
     * marcaría como defecto un patrón que está bien.
     */
    const objetivo = (e: HTMLElement): HTMLElement => e.closest('label') ?? e;

    return tocables
      .map(objetivo)
      .filter((e) => {
        const caja = e.getBoundingClientRect();
        // Invisible o no montado: no hay nada que tocar.
        return caja.width > 0 && caja.height > 0;
      })
      .filter((e) => {
        // Recortado a la vista (`sr-only`, como el «Saltar al contenido» sin foco): existe
        // para el lector de pantalla y el teclado, no para el dedo. Su tamaño con foco se
        // mide aparte.
        const estilo = getComputedStyle(e);
        const recortado =
          estilo.clip === 'rect(0px, 0px, 0px, 0px)' || estilo.clipPath === 'inset(50%)';
        return !recortado;
      })
      .filter((e) => {
        const caja = e.getBoundingClientRect();
        return caja.height < minimo || caja.width < minimo;
      })
      .map((e) => {
        const caja = e.getBoundingClientRect();
        const texto = (e.textContent ?? '').trim().slice(0, 30);
        const nombre = e.getAttribute('aria-label') ?? texto ?? e.tagName;
        return {
          etiqueta: `${e.tagName.toLowerCase()} «${nombre}»`,
          alto: Math.round(caja.height),
          ancho: Math.round(caja.width),
        };
      });
  }, MINIMO);
}

test('en WAFA nada tocable baja de 44 px', async ({ page, request }) => {
  const api = await adminApi(request);
  const { tournamentId } = await torneoIniciado(api, { nombre: 'objetivos tactiles' });
  // `FE-68`: un animal activo y uno archivado, para que la pantalla tenga todos sus botones.
  const sufijo = Date.now().toString(36);
  await api.post('/api/admin/animals', { nombre: `Ciervo ${sufijo}` });
  const { animal: archivado } = await api.post<{ animal: { id: string } }>('/api/admin/animals', {
    nombre: `Oso ${sufijo}`,
  });
  await api.post(`/api/admin/animals/${archivado.id}/archive`);

  await page.setViewportSize(CELULAR);

  await page.goto('/app/wafa');
  await page.getByLabel('Usuario').fill('admin');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD_NUEVO);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Crear torneo')).toBeVisible();

  /**
   * Las pantallas con listas largas y con acciones por fila, que son donde el
   * ancho aprieta y algo se encoge.
   */
  const pantallas = [
    '/app/wafa',
    '/app/wafa/arqueros',
    '/app/wafa/temporadas',
    '/app/wafa/animales',
    '/app/wafa/ranking',
    `/app/wafa/torneos/${tournamentId}`,
    `/app/wafa/torneos/${tournamentId}/pagos`,
  ];

  for (const ruta of pantallas) {
    await page.goto(ruta);
    await page.waitForLoadState('networkidle');
    // Sin la ruta, WAFA vuelve al inicio y la medición pasaría sobre otra pantalla.
    if (ruta.endsWith('/animales')) {
      await expect(page.getByTestId('animales-archivados')).toBeVisible();
    }

    const chicos = await demasiadoChicos(page);
    expect(chicos, `${ruta} tiene objetivos táctiles por debajo de ${MINIMO} px`).toEqual([]);
  }
});

/**
 * La landing, sin sesión — incluye `/alta` (`FE-27`), el único formulario
 * público del sitio.
 *
 * No hace falta un torneo publicado: `/torneos` y `/ranking` vacíos igual
 * renderizan la navegación y los controles que importan medir. El recorrido
 * completo con datos reales ya lo cubre `flujo-completo.spec.ts`.
 */
test('en la landing nada tocable baja de 44 px', async ({ page }) => {
  await page.setViewportSize(CELULAR);

  for (const ruta of ['/', '/alta', '/ranking', '/torneos']) {
    await page.goto(ruta);
    await page.waitForLoadState('networkidle');

    const chicos = await demasiadoChicos(page);
    expect(chicos, `${ruta} tiene objetivos táctiles por debajo de ${MINIMO} px`).toEqual([]);
  }
});

/**
 * El «Saltar al contenido» de la landing (`REF7-12`) sólo se ve con foco, y ahí
 * tiene que llegar al mínimo como cualquier otro control: sin foco el helper lo
 * saltea porque está recortado.
 */
test('el salto al contenido, con foco, no baja de 44 px', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto('/');

  // `focus()` y no Tab: WebKit no tabula a enlaces salvo que se active en las preferencias de
  // Safari. Para medir alcanza, porque el enlace aparece con `:focus`, no `:focus-visible`.
  const salto = page.getByRole('link', { name: 'Saltar al contenido' });
  await salto.focus();
  await expect(salto).toBeFocused();
  const caja = await salto.boundingBox();
  expect(caja?.height ?? 0).toBeGreaterThanOrEqual(MINIMO);
  expect(caja?.width ?? 0).toBeGreaterThanOrEqual(MINIMO);
});

/**
 * El anillo de foco existe **en la pantalla**, no sólo en el CSS.
 *
 * `DESIGN_SYSTEM.md` §10 lo declara: *«foco visible global: `:focus-visible`
 * con anillo de 3px en `--nock`, con desplazamiento»*, y §11 pide navegación
 * completa por teclado — importante para el admin, que usa notebook.
 *
 * Una regla escrita en `tokens.css` no prueba que llegue al elemento: puede
 * quedar tapada por un `outline: none` de un reset, o por una utilidad que gane
 * por orden. Se lee el estilo **computado** después de tabular de verdad.
 */
test('el foco se ve al navegar con teclado', async ({ page, request }) => {
  await adminApi(request);

  await page.goto('/app/wafa');
  await page.getByLabel('Usuario').fill('admin');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD_NUEVO);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Crear torneo')).toBeVisible();

  // Tabular, no enfocar por API: `:focus-visible` distingue el teclado del
  // mouse, y un `focus()` programático puede no activarlo.
  await page.keyboard.press('Tab');

  const foco = await page.evaluate(() => {
    const activo = document.activeElement;
    if (!activo || activo === document.body) return null;

    const estilo = getComputedStyle(activo);
    return {
      etiqueta: activo.tagName.toLowerCase(),
      ancho: estilo.outlineWidth,
      estilo: estilo.outlineStyle,
    };
  });

  expect(foco, 'tabular no dejó el foco en ningún elemento').not.toBeNull();
  expect(foco?.estilo, 'el elemento enfocado no dibuja contorno').not.toBe('none');
  expect(
    Number.parseFloat(foco?.ancho ?? '0'),
    'el anillo de foco es más fino que los 3px que declara el sistema',
  ).toBeGreaterThanOrEqual(3);
});

/**
 * **El alta pública, de punta a punta, sin tocar el mouse.**
 *
 * `FE-27` es el único formulario público del sitio, y el único con un radio
 * `sr-only` —la etiqueta visible es el control, para quien usa el mouse—. Acá
 * se prueba el otro camino: que el mismo radio se pueda **marcar con
 * `Espacio`**, como exige cualquier `role="radio"` nativo, y que todo el
 * formulario se complete y se mande sin un solo click.
 *
 * El orden de tabulación no se asume: se verifica contra el DOM real en cada
 * paso, porque un cambio de layout puede reordenar los campos sin que nadie
 * lo note hasta que alguien intente esto con un lector de pantalla.
 */
test('el alta pública se completa entera por teclado', async ({ page }) => {
  await page.goto('/alta');

  await page.getByLabel('Apellido').focus();
  await page.keyboard.type('Teclado');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Nombre')).toBeFocused();
  await page.keyboard.type('Ana');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('DNI')).toBeFocused();
  await page.keyboard.type('30765555');

  // Al radio: sin selección previa, el grupo entra en el primero (Femenino).
  await page.keyboard.press('Tab');
  const radioFemenino = page.getByRole('radio', { name: 'Femenino' });
  await expect(radioFemenino).toBeFocused();
  await page.keyboard.press('Space');
  await expect(radioFemenino).toBeChecked();

  // Categoría ya trae un valor por defecto: no hace falta tocarla.
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Categoría')).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByText(/pendiente de que el club la revise/)).toBeVisible();
});

/**
 * **El teclado de scoring, medido en 56 px.**
 *
 * `DESIGN_SYSTEM.md` §5 lo llama «la regla que manda»: 56 px no es un número
 * redondo elegido al azar, es lo que hace falta para acertar con guante de tiro,
 * caminando, sin mirar de cerca. *«Si un componente no llega, se rediseña el
 * componente, no se baja el número.»*
 *
 * Hasta ahora el número vivía en una clase de Tailwind y nadie lo comprobaba
 * contra la pantalla.
 */
test('las teclas del scoring miden 56 px', async ({ page, request }) => {
  const api = await adminApi(request);
  const { tournamentId, patrols } = await torneoIniciado(api, { nombre: 'teclas' });

  const lider = patrols[0];
  if (!lider) throw new Error('el torneo no dejó patrullas');

  await page.setViewportSize(CELULAR);
  await entrarComoLider(page, tournamentId, 'teclas', lider.username, lider.pin);

  // Al primer blanco del recorrido, que es donde vive el teclado.
  await page.getByTestId('numero-blanco').first().click();
  await expect(page.getByRole('button', { name: /^Puntaje / }).first()).toBeVisible();

  const teclasChicas = await page.evaluate(() => {
    const teclas = [...document.querySelectorAll<HTMLElement>('button[aria-label^="Puntaje "]')];

    return teclas
      .map((t) => ({ caja: t.getBoundingClientRect(), nombre: t.getAttribute('aria-label') ?? '' }))
      .filter(({ caja }) => caja.width > 0 && caja.height > 0)
      .filter(({ caja }) => caja.height < 56 || caja.width < 56)
      .map(({ caja, nombre }) => `${nombre}: ${Math.round(caja.width)}×${Math.round(caja.height)}`);
  });

  expect(teclasChicas, 'hay teclas por debajo de los 56 px de la regla 9').toEqual([]);
});

/**
 * **Contraste AAA en la pantalla de scoring, en los dos temas.**
 *
 * §2.4: mínimo AA en todo texto, **AAA (7:1) en la pantalla de scoring y en los
 * números de puntaje** — es la que se lee bajo el sol. §11 pide el contraste
 * verificado **en ambos temas**, no sólo el que el navegador trae por defecto.
 *
 * Se calcula sobre los colores **computados**, que es la única forma de saber
 * qué salió: los tokens se combinan en tiempo de ejecución y un par que nadie
 * verificó puede quedar por debajo sin que ningún test lo note.
 *
 * `page.emulateMedia` fija `prefers-color-scheme` **antes** de navegar: el
 * script anti-FOUC de `index.html` lee esa preferencia de forma síncrona, al
 * cargar, así que el tema queda puesto antes de que React monte nada.
 */
for (const tema of ['light', 'dark'] as const) {
  test(`el scoring cumple AAA de contraste (tema ${tema === 'light' ? 'claro' : 'oscuro'})`, async ({
    page,
    request,
  }) => {
    const api = await adminApi(request);
    const { tournamentId, patrols } = await torneoIniciado(api, { nombre: `contraste-${tema}` });

    const lider = patrols[0];
    if (!lider) throw new Error('el torneo no dejó patrullas');

    await page.emulateMedia({ colorScheme: tema });
    await page.setViewportSize(CELULAR);
    await entrarComoLider(page, tournamentId, `contraste-${tema}`, lider.username, lider.pin);
    await page.getByTestId('numero-blanco').first().click();
    await expect(page.getByRole('button', { name: /^Puntaje / }).first()).toBeVisible();

    const flojos = await page.evaluate(() => {
      /** Luminancia relativa, según la definición de WCAG. */
      const luminancia = (rgb: number[]): number => {
        const [r = 0, g = 0, b = 0] = rgb.map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };

      const leerRgb = (color: string): number[] =>
        (color.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);

      /** El primer ancestro con fondo opaco: el que de verdad se ve detrás. */
      const fondoDe = (e: Element): number[] => {
        let actual: Element | null = e;
        while (actual) {
          const c = getComputedStyle(actual).backgroundColor;
          const rgb = leerRgb(c);
          const opaco = !c.includes('rgba') || !/,\s*0\s*\)/.test(c);
          if (rgb.length === 3 && opaco) return rgb;
          actual = actual.parentElement;
        }
        return [255, 255, 255];
      };

      const razon = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

      return [...document.querySelectorAll<HTMLElement>('button[aria-label^="Puntaje "]')]
        .map((e) => {
          const estilo = getComputedStyle(e);
          const r = razon(luminancia(leerRgb(estilo.color)), luminancia(fondoDe(e)));
          return { nombre: e.getAttribute('aria-label') ?? '', razon: Math.round(r * 100) / 100 };
        })
        .filter((x) => x.razon < 7)
        .map((x) => `${x.nombre}: ${x.razon}:1`);
    });

    expect(flojos, `hay texto del scoring por debajo de AAA (7:1) en tema ${tema}`).toEqual([]);
  });
}

/**
 * **Toda la tarjeta del arquero elige al arquero.**
 *
 * Antes sólo respondía el encabezado (nombre y total). Los casilleros de flechas, que
 * son lo más grande de la tarjeta y adonde va el dedo, no hacían nada: el líder tocaba
 * y la app no le explicaba por qué no cambiaba de arquero.
 *
 * Se toca **por coordenadas** (`page.mouse`) y no con `locator.click()`: el overlay que
 * extiende el botón tapa a los casilleros a propósito, y Playwright se negaría a hacer
 * click en un elemento cubierto. Es lo que hace el dedo: tocar un punto de la pantalla.
 *
 * Y «Borrar» sigue siendo sólo «Borrar»: no cambia de arquero ni lo tapa el overlay.
 */
test('tocar en cualquier parte de la tarjeta elige al arquero', async ({ page, request }) => {
  const api = await adminApi(request);
  const { tournamentId, patrols } = await torneoIniciado(api, { nombre: 'tarjeta tocable' });

  const lider = patrols[0];
  if (!lider) throw new Error('el torneo no dejó patrullas');

  await page.setViewportSize(CELULAR);
  await entrarComoLider(page, tournamentId, 'tarjeta tocable', lider.username, lider.pin);
  await page.getByTestId('numero-blanco').first().click();

  const filas = page.locator('[data-testid^="fila-"]');
  await expect(filas).toHaveCount(2);
  const [primera, segunda] = [filas.nth(0), filas.nth(1)];
  const elegir = (fila: typeof primera) => fila.getByRole('button', { name: /Turno (AB|CD)/ });

  const tocar = async (objetivo: import('@playwright/test').Locator, dx?: number, dy?: number) => {
    const caja = await objetivo.boundingBox();
    if (!caja) throw new Error('el objetivo no está en pantalla');
    await page.mouse.click(caja.x + (dx ?? caja.width / 2), caja.y + (dy ?? caja.height / 2));
  };

  // El primero arranca elegido. Se le carga una flecha para que tenga «Borrar».
  await expect(elegir(primera)).toHaveAttribute('aria-pressed', 'true');
  await page
    .getByRole('button', { name: /^Puntaje / })
    .first()
    .click();
  await expect(primera.locator('[data-casillero]').first()).not.toHaveText('');

  // Un casillero vacío de la segunda tarjeta.
  await tocar(segunda.locator('[data-casillero]').last());
  await expect(elegir(segunda)).toHaveAttribute('aria-pressed', 'true');
  await expect(elegir(primera)).toHaveAttribute('aria-pressed', 'false');

  // El relleno de la tarjeta, abajo a la izquierda, fuera de todo contenido.
  const alto = (await primera.boundingBox())?.height ?? 0;
  await tocar(primera, 6, alto - 4);
  await expect(elegir(primera)).toHaveAttribute('aria-pressed', 'true');

  // «Borrar» en la tarjeta no elegida: borra y no cambia de arquero.
  await tocar(segunda.locator('[data-casillero]').first());
  await expect(elegir(segunda)).toHaveAttribute('aria-pressed', 'true');
  await tocar(primera.getByRole('button', { name: /^Borrar la última/ }));
  await expect(primera.locator('[data-casillero]').first()).toHaveText('');
  await expect(elegir(segunda)).toHaveAttribute('aria-pressed', 'true');
});
