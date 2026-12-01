// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * El rojo del club (`#e41d23`, medido en el escudo) es una excepción **acotada** a la regla 8
 * (falta la confirmación del autor). Aparece en dos lugares y en ningún otro:
 *
 * 1. el centro del logo de la Liga (`Logo.tsx`);
 * 2. el ribete `.ribete-club` al pie de la banda `monte` del hero de la landing y de la puerta
 *    `/app`.
 *
 * Nunca en botones, textos, estados, WAFA ni el recorrido de WAFL. Un rojo que se cuela en otra
 * parte se lee como estaca o como error, así que este test recorre el código y no deja que pase.
 */

const RAIZ = new URL('../../', import.meta.url);

const TOKENS = 'ui/styles/tokens.css';
const LOGO = 'ui/src/Logo.tsx';
const HERO = 'landing/src/components/portada/Hero.tsx';
const APP = 'app/src/App.tsx';

const EXCLUIDOS = new Set(['node_modules', 'dist', 'coverage']);

/** Ruta relativa a `packages/`, con `/` en cualquier sistema. */
function relativa(ruta: string): string {
  return ruta.replaceAll('\\', '/').replace(/^.*\/packages\//, '');
}

function recorrer(dir: URL, extensiones: RegExp): string[] {
  const salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    if (EXCLUIDOS.has(nombre)) continue;
    const hijo = new URL(nombre, dir);
    if (statSync(hijo).isDirectory()) {
      salida.push(...recorrer(new URL(`${nombre}/`, dir), extensiones));
    } else if (extensiones.test(nombre) && !/\.test\.tsx?$/.test(nombre)) {
      salida.push(relativa(decodeURIComponent(hijo.pathname)));
    }
  }
  return salida;
}

const CODIGO = /\.(ts|tsx|css)$/;
const archivos = [
  ...['ui', 'app', 'landing', 'cliente'].flatMap((p) =>
    recorrer(new URL(`${p}/src/`, RAIZ), CODIGO),
  ),
  ...recorrer(new URL('ui/styles/', RAIZ), CODIGO),
].sort();

/** Sin comentarios: se busca en el código, no en lo que el código cuenta de sí mismo. */
function sinComentarios(ruta: string): string {
  const texto = readFileSync(new URL(ruta, RAIZ), 'utf8');
  return ruta.endsWith('.css')
    ? texto.replace(/\/\*[\s\S]*?\*\//g, '')
    : texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const codigo = new Map(archivos.map((a) => [a, sinComentarios(a)]));

const conteo = (texto: string, patron: RegExp) => [...texto.matchAll(patron)].length;
const dondeAparece = (patron: RegExp) =>
  archivos.filter((a) => conteo(codigo.get(a) as string, patron) > 0).sort();

describe('el rojo del club', () => {
  it('el recorrido encontró los archivos (no pasa vacío)', () => {
    expect(archivos.length).toBeGreaterThan(100);
    for (const a of [TOKENS, LOGO, HERO, APP]) expect(archivos).toContain(a);
  });

  it('el hex #e41d23 sólo está en el logo y en los tokens', () => {
    expect(dondeAparece(/#e41d23/gi)).toEqual([LOGO, TOKENS].sort());
  });

  it('la variable --rojo-club sólo se nombra en los tokens', () => {
    expect(dondeAparece(/--rojo-club/g)).toEqual([TOKENS]);
  });

  it('la clase ribete-club sólo está en los tokens, el hero y la puerta, una vez en cada .tsx', () => {
    expect(dondeAparece(/ribete-club/g)).toEqual([TOKENS, HERO, APP].sort());
    expect(conteo(codigo.get(HERO) as string, /ribete-club/g)).toBe(1);
    expect(conteo(codigo.get(APP) as string, /ribete-club/g)).toBe(1);
  });

  it('en los tokens, var(--rojo-club) se usa una sola vez, dentro de .ribete-club', () => {
    const css = codigo.get(TOKENS) as string;
    expect(conteo(css, /var\(--rojo-club\)/g)).toBe(1);

    const regla = /\.ribete-club::after\s*\{([^}]*)\}/.exec(css);
    expect(regla, 'no hay regla .ribete-club::after').not.toBeNull();
    expect(regla?.[1]).toContain('var(--rojo-club)');
  });

  /**
   * El filete blanco es lo que separa el rojo del monte: sin él, el rojo sobre `--monte` en claro
   * no llega a 3:1.
   */
  describe('el filete blanco del ribete', () => {
    const css = codigo.get(TOKENS) as string;
    const valor = (selector: string, nombre: string) =>
      new RegExp(`${selector}\\s*\\{[^}]*--${nombre}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1];

    const luminancia = (hex: string) => {
      const n = hex.replace('#', '');
      const [r, g, b] = [0, 2, 4]
        .map((i) => Number.parseInt(n.slice(i, i + 2), 16) / 255)
        .map((s) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)) as [
        number,
        number,
        number,
      ];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contraste = (a: string, b: string) => {
      const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
      return (x + 0.05) / (y + 0.05);
    };

    const BLANCO = '#ffffff';
    const rojo = valor(':root', 'rojo-club') as string;
    const ribete = /\.ribete-club::after\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';

    it('el filete es blanco y el rojo del token es el del club', () => {
      expect(/linear-gradient\((#[0-9a-f]{6}) 3px/i.exec(ribete)?.[1]).toBe(BLANCO);
      expect(rojo?.toLowerCase()).toBe('#e41d23');
    });

    // Un `box-shadow` inset se pinta debajo de los hijos: los arcos de `AnillosDeFondo` cortaban el
    // filete. El ribete es una capa propia, y para ubicarse necesita que quien lo usa sea `relative`.
    it('va por encima de los anillos de fondo', () => {
      expect(ribete).toMatch(/position:\s*absolute/);
      expect(ribete).toMatch(/z-index:\s*1\b/);
      expect(css).not.toMatch(/\.ribete-club[^{]*\{[^}]*box-shadow/);
      // Recorta con `hidden` o con `clip`: el hero usa `clip` desde el parallax de la foto (2026-12-01),
      // porque `hidden` lo vuelve contenedor de scroll y la `view-timeline` de la foto no avanzaba.
      for (const a of [HERO, APP]) {
        expect(codigo.get(a), a).toMatch(/"ribete-club relative overflow-(hidden|clip)/);
      }
    });

    it.each([
      ['claro', ':root'],
      ['oscuro', ":root\\[data-theme='dark'\\]"],
    ])('el blanco contra el rojo y contra --monte da >= 3:1 en %s', (_t, selector) => {
      expect(contraste(BLANCO, rojo)).toBeGreaterThanOrEqual(3);
      const monte = valor(selector, 'monte') as string;
      expect(monte, `no hay --monte en ${selector}`).toBeDefined();
      expect(contraste(BLANCO, monte)).toBeGreaterThanOrEqual(3);
    });
  });
});
