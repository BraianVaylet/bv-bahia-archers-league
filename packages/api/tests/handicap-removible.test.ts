import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * El hándicap se puede sacar (`TEST-11`, Fase 16).
 *
 * Es el requisito que le dio forma: si a la liga no le interesa, se borra sin buscar restos. Este
 * test mantiene cierta la lista de `docs/handicap/HANDICAP_V1.md`, «Cómo sacarlo»: ningún otro
 * archivo del código lo nombra.
 */

const PAQUETES = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** El módulo: se borra entero. */
const MODULO = [
  /^shared\/src\/handicap\//,
  /^api\/src\/services\/handicap\//,
  /^api\/src\/routes\/handicap\.ts$/,
  /^landing\/src\/pages\/handicap\//,
  /^landing\/src\/pages\/Handicap\.tsx$/,
  /^landing\/src\/handicap\.test\.tsx$/,
];

/** Donde se engancha: se borran unas líneas. */
const ENGANCHES = [
  'shared/package.json',
  'api/src/env.ts',
  'api/src/app.ts',
  'api/src/middleware/estaticos.ts',
  'landing/src/App.tsx',
  'landing/src/components/portada/Hero.tsx',
  'landing/src/components/ui.tsx',
  'landing/src/pages/Archer.tsx',
  'landing/src/pages/Ranking.tsx',
  'landing/vite.config.ts',
];

/** Los archivos de `packages/*` que lo nombran: `src` y la configuración de cada paquete. */
function losQueLoNombran(raiz: string): string[] {
  return readdirSync(raiz, { withFileTypes: true })
    .filter((p) => p.isDirectory())
    .flatMap((p) => {
      const paquete = join(raiz, p.name);
      const sueltos = readdirSync(paquete, { withFileTypes: true })
        .filter((e) => e.isFile() && /\.(ts|json|html)$/.test(e.name))
        .map((e) => join(paquete, e.name));
      const codigo = readdirSync(paquete).includes('src')
        ? readdirSync(join(paquete, 'src'), { recursive: true, withFileTypes: true })
            .filter((e) => e.isFile() && /\.(ts|tsx|css|json|html)$/.test(e.name))
            .map((e) => join(e.parentPath, e.name))
        : [];
      return [...sueltos, ...codigo];
    })
    .filter((ruta) => /h[aá]ndicap/i.test(readFileSync(ruta, 'utf8')))
    .map((ruta) => relative(raiz, ruta).replaceAll('\\', '/'));
}

const restos = (raiz: string) =>
  losQueLoNombran(raiz).filter(
    (r) => !ENGANCHES.includes(r) && !MODULO.some((parte) => parte.test(r)),
  );

describe('el hándicap es un módulo removible', () => {
  it('nada fuera del módulo y de sus enganches lo nombra', () => {
    expect(restos(PAQUETES)).toEqual([]);
  });

  it('cada enganche de la lista existe de verdad', () => {
    expect(losQueLoNombran(PAQUETES)).toEqual(expect.arrayContaining(ENGANCHES));
  });

  it('lo encuentra donde no va', () => {
    const raiz = mkdtempSync(join(tmpdir(), 'bal-handicap-'));
    const poner = (ruta: string, texto: string) => {
      mkdirSync(dirname(join(raiz, ruta)), { recursive: true });
      writeFileSync(join(raiz, ruta), texto);
    };
    poner('api/src/services/handicap/v1.ts', '// hándicap');
    poner('api/src/services/publishService.ts', 'guardarHandicap();');
    poner('app/src/wafa/Panel.tsx', '<p>Hándicap</p>');
    poner('app/src/limpio.ts', 'export {};');

    expect(restos(raiz).sort()).toEqual([
      'api/src/services/publishService.ts',
      'app/src/wafa/Panel.tsx',
    ]);
  });
});
