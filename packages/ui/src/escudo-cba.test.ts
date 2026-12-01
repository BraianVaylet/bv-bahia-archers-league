// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * El escudo del club (CBA) en el hero, la puerta y los dos logins.
 *
 * Va como fondo de `.escudo-cba::before`, en CSS, y no como `<img>`: la pantalla de elegir rol
 * está a 0,05 KB de su tope de JS y un `import` más no entra. Además `cba.webp` es tinta oscura
 * sobre transparente: sin placa blanca desaparece en el tema oscuro.
 *
 * Este test fija dónde está, para que no se vaya a la landing (`Encabezado`) ni a WAFA/WAFL
 * después del login.
 */

const RAIZ = new URL('../../', import.meta.url);

const TOKENS = 'ui/styles/tokens.css';
const LUGARES = [
  'landing/src/components/portada/Hero.tsx',
  'app/src/App.tsx',
  'app/src/wafl/LoginPage.tsx',
  'app/src/wafa/pages/Login.tsx',
].sort();

const EXCLUIDOS = new Set(['node_modules', 'dist', 'coverage']);

function recorrer(dir: URL): string[] {
  const salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    if (EXCLUIDOS.has(nombre)) continue;
    const hijo = new URL(nombre, dir);
    if (statSync(hijo).isDirectory()) {
      salida.push(...recorrer(new URL(`${nombre}/`, dir)));
    } else if (/\.(ts|tsx|css)$/.test(nombre) && !/\.test\.tsx?$/.test(nombre)) {
      salida.push(
        decodeURIComponent(hijo.pathname)
          .replaceAll('\\', '/')
          .replace(/^.*\/packages\//, ''),
      );
    }
  }
  return salida;
}

const archivos = [
  ...['ui', 'app', 'landing', 'cliente'].flatMap((p) => recorrer(new URL(`${p}/src/`, RAIZ))),
  ...recorrer(new URL('ui/styles/', RAIZ)),
].sort();

function sinComentarios(ruta: string): string {
  const texto = readFileSync(new URL(ruta, RAIZ), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return ruta.endsWith('.css') ? texto : texto.replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const codigo = new Map(archivos.map((a) => [a, sinComentarios(a)]));
const conteo = (texto: string, patron: RegExp) => [...texto.matchAll(patron)].length;

describe('el escudo del club', () => {
  it('el recorrido encontró los archivos (no pasa vacío)', () => {
    expect(archivos.length).toBeGreaterThan(100);
    for (const a of [TOKENS, ...LUGARES]) expect(archivos).toContain(a);
  });

  it('la regla existe, con placa blanca literal y un archivo que existe', () => {
    const css = codigo.get(TOKENS) as string;

    expect(css).toMatch(/\.escudo-cba\s*\{[^}]*display:\s*flex/);

    const antes = /\.escudo-cba::before\s*\{([^}]*)\}/.exec(css)?.[1];
    expect(antes, 'no hay regla .escudo-cba::before').toBeDefined();
    // Blanco literal, no un token: si la placa siguiera al tema volvería a desaparecer en oscuro.
    expect(antes).toMatch(/background:\s*(#fff|#ffffff)\s+url\(/i);

    const url = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(antes as string)?.[1] as string;
    expect(url).toMatch(/cba\.webp$/);
    expect(existsSync(new URL(url, new URL(TOKENS, new URL('./', RAIZ))))).toBe(true);
  });

  it('la clase está exactamente en los cuatro lugares, una vez en cada uno', () => {
    const con = archivos.filter((a) => conteo(codigo.get(a) as string, /escudo-cba/g) > 0);
    expect(con).toEqual([TOKENS, ...LUGARES].sort());

    for (const lugar of LUGARES) {
      expect(conteo(codigo.get(lugar) as string, /escudo-cba/g), lugar).toBe(1);
    }
  });

  /** El escudo es decorativo: sólo se entiende porque el nombre del club está escrito al lado. */
  it('en cada lugar está escrito el nombre del club', () => {
    for (const lugar of LUGARES) {
      expect(codigo.get(lugar), lugar).toContain('Círculo Bahiense de Arquería');
    }
  });
});
