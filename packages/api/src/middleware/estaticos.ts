/**
 * Servido de los frontends construidos.
 *
 * En producción **un solo contenedor sirve todo**: la landing en `/`, la PWA en
 * `/app/`. Un solo origen significa sin CORS y cookies simples. Ver
 * `docs/ARCHITECTURE.md` §3.
 *
 * En desarrollo cada frontend corre en su Vite y esto no se monta: los `dist`
 * no existen, y se detecta en vez de configurarse, para que nadie tenga que
 * acordarse de una variable de entorno.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Context, Hono } from 'hono';
import type { Env } from '../env.js';

const AQUI = dirname(fileURLToPath(import.meta.url));

/** `packages/api`, subiendo desde `{src,dist}/middleware`. */
const PAQUETE = resolve(AQUI, '..', '..');

/** Raíz del monorepo. */
const RAIZ = resolve(PAQUETE, '..', '..');

export interface RutasDeFrontend {
  readonly landing: string;
  readonly app: string;
}

/** `true` si el frontend está construido y se puede servir. */
export function hayBuild(rutas: RutasDeFrontend): boolean {
  return existsSync(join(rutas.landing, 'index.html')) && existsSync(join(rutas.app, 'index.html'));
}

/** Layout de la imagen: los builds se copian junto al `dist` de la API. */
const EN_IMAGEN: RutasDeFrontend = {
  landing: join(PAQUETE, 'public', 'landing'),
  app: join(PAQUETE, 'public', 'app'),
};

/** Layout del monorepo: cada frontend en su propio `dist`. */
const EN_MONOREPO: RutasDeFrontend = {
  landing: join(RAIZ, 'packages', 'landing', 'dist'),
  app: join(RAIZ, 'packages', 'app', 'dist'),
};

/**
 * La primera ubicación que tenga los frontends construidos.
 *
 * Si ninguna los tiene devuelve la última, que es la del monorepo: en
 * desarrollo no hay build y no servir nada es exactamente lo correcto.
 */
export function elegirRutas(candidatas: readonly RutasDeFrontend[]): RutasDeFrontend {
  const encontrada = candidatas.find(hayBuild);
  // biome-ignore lint/style/noNonNullAssertion: la lista nunca está vacía
  return encontrada ?? candidatas[candidatas.length - 1]!;
}

/**
 * Dónde están los frontends.
 *
 * **Se detecta, no se configura.** En la imagen quedan junto al `dist` de la
 * API; en el monorepo, cada uno en el suyo. Una variable de entorno más sería
 * una cosa más que puede quedar mal seteada el día del deploy.
 */
export const RUTAS_POR_DEFECTO: RutasDeFrontend = elegirRutas([EN_IMAGEN, EN_MONOREPO]);

/**
 * Lo que lleva el hash del contenido en el nombre (`/assets/index-Ab12.js`) no
 * cambia nunca: si cambia, es otro archivo. Se guarda un año.
 */
const INMUTABLE = 'public, max-age=31536000, immutable';

/**
 * Todo lo demás —`index.html`, `sw.js`, el manifest, los íconos— no lleva hash y
 * cambia con cada versión. `no-cache` no es «no guardar»: es guardar y
 * preguntar antes de usar, y con `Last-Modified` cuesta un `304`. Sin una
 * política, el navegador adivina, y una versión nueva puede tardar días.
 */
const REVALIDAR = 'no-cache';

/** `/assets/…` en la landing, `/app/assets/…` en la PWA. */
const esAssetConHash = (ruta: string): boolean => /^(\/app)?\/assets\//.test(ruta);

/** Los valores de `NODE_ENV` que acepta `env.ts`. */
export type Ambiente = Env['NODE_ENV'];

/**
 * Escribe el ambiente en el `<html>`: `<html data-ambiente="development" lang="es-AR">`.
 *
 * Es lo que lee `IndicadorDeAmbiente` (`@bal/ui`) para mostrar la barra «estás en modo
 * desarrollo». **El build no lo puede saber**: `vite build` corre siempre en modo `production`
 * y la imagen de Docker es la misma para los dos ambientes de Railway; lo único que cambia
 * entre uno y otro es el `NODE_ENV` del contenedor.
 *
 * Va en el documento y no en un endpoint porque WAFL arranca sin red: su `index.html` es el
 * que precacheó el service worker, y con él viaja el ambiente. Ninguna pantalla espera un
 * fetch para saber dónde está.
 *
 * El valor sale de `env.ts`, validado contra un enum: nunca es texto del request.
 */
export function marcarAmbiente(html: string, ambiente: Ambiente): string {
  return html.replace(/<html(?=[\s>])/, `<html data-ambiente="${ambiente}"`);
}

/**
 * Escribe en el `<html>` de la landing qué sistemas de hándicap están prendidos (Fase 16):
 * `<html data-handicap="v1" …>`. Sin ninguno, no escribe nada.
 *
 * Igual que el ambiente, viaja en el documento: la landing sabe si mostrar el enlace sin pedir
 * nada. Los valores salen de `env.ts`, validados contra un enum.
 */
function marcarHandicap(html: string, sistemas: Env['HANDICAP_SISTEMAS']): string {
  if (sistemas.length === 0) return html;
  return html.replace(/<html(?=[\s>])/, `<html data-handicap="${sistemas.join(' ')}"`);
}

/**
 * Cabeceras de todo archivo servido desde disco.
 *
 * `Vary` va **siempre**, también cuando se entrega el original: `serveStatic` sólo
 * lo agrega cuando elige un precomprimido, y una caché intermedia que guardó el
 * original podría servírselo a quien aceptaba brotli (o al revés).
 */
function cabecerasDeArchivo(_ruta: string, c: Context): void {
  c.header('Cache-Control', esAssetConHash(c.req.path) ? INMUTABLE : REVALIDAR);

  if (!/accept-encoding/i.test(c.res.headers.get('vary') ?? '')) {
    c.header('Vary', 'Accept-Encoding', { append: true });
  }
}

/**
 * Monta los dos frontends.
 *
 * **Se llama después de las rutas de `/api`**, así que un endpoint inexistente
 * sigue devolviendo el JSON de error y no el HTML de la landing.
 *
 * Las dos apps son SPA: cualquier ruta que no sea un archivo devuelve su
 * `index.html` y el router del cliente resuelve. Sin eso, recargar en
 * `/app/wafl` daría 404 — que es exactamente lo que hace un líder al que se le
 * cierra el navegador a mitad del recorrido.
 */
export function montarEstaticos(
  app: Hono,
  rutas: RutasDeFrontend = RUTAS_POR_DEFECTO,
  // Por omisión, producción: que la barra de desarrollo aparezca tiene que ser una decisión.
  ambiente: Ambiente = 'production',
  sistemasDeHandicap: Env['HANDICAP_SISTEMAS'] = [],
): void {
  // Se lee una vez, acá. El fallback de SPA es el request que hace cada líder al
  // reabrir el navegador en la ruta donde estaba, y leía de disco en cada uno.
  // El `dist` de un contenedor no cambia mientras corre.
  const indexApp = marcarAmbiente(readFileSync(join(rutas.app, 'index.html'), 'utf8'), ambiente);
  const indexLanding = marcarHandicap(
    marcarAmbiente(readFileSync(join(rutas.landing, 'index.html'), 'utf8'), ambiente),
    sistemasDeHandicap,
  );

  const pagina = (c: Context, contenido: string) =>
    c.html(contenido, 200, { 'Cache-Control': REVALIDAR });

  // **El `index.html` se entrega desde memoria, antes que `serveStatic`.** Si no, `/app`, `/app/`,
  // `/app/index.html` —el que precachea el service worker— y `/` salían del disco (o de su
  // `.br`), sin el ambiente.
  for (const ruta of ['/app', '/app/', '/app/index.html']) {
    app.get(ruta, (c) => pagina(c, indexApp));
  }
  for (const ruta of ['/', '/index.html']) app.get(ruta, (c) => pagina(c, indexLanding));

  // Con el hándicap apagado, su documento tampoco existe: es un archivo del build, y saldría igual.
  if (sistemasDeHandicap.length === 0) app.get('/handicap-v1.pdf', (c) => c.notFound());

  // Los `.br` y `.gz` los deja el build (`scripts/precomprimir.mjs`) junto a cada
  // asset. Se entrega el que el cliente acepta, sin comprimir nada por request.
  app.use(
    '/app/*',
    serveStatic({
      root: rutas.app,
      rewriteRequestPath: (p) => p.slice('/app'.length),
      precompressed: true,
      onFound: cabecerasDeArchivo,
    }),
  );
  app.get('/app/*', (c) => pagina(c, indexApp));

  app.use(
    '/*',
    serveStatic({ root: rutas.landing, precompressed: true, onFound: cabecerasDeArchivo }),
  );
  app.get('*', (c) => {
    // Un `/api/...` que no existe responde JSON, no el HTML de la landing:
    // devolverle HTML a un cliente que espera JSON esconde el error real.
    if (c.req.path.startsWith('/api/')) return c.notFound();
    return pagina(c, indexLanding);
  });
}
