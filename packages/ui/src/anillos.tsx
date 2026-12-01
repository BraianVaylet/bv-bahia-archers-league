/**
 * Cómo se llaman el 1er y el 2do anillo en pantalla (`FE-63`, decisión 1 de la Fase 13).
 *
 * «1er anillo» y «2do anillo» no entraban en una columna y no decían qué cuentan. Pasan a **«Máx»**
 * (flechas que valen el máximo del blanco: `X`/`10` en 18 m y aire libre, `6` en campo, `11` en 3D)
 * y **«2°»** (las que valen el valor siguiente: `9`, `5`, `10`). Se descartaron «Y/Z» (el 1er anillo
 * incluye a la `X`, y en campo y 3D la letra no está en la cara), «C1/C2» (el 9 no es «centro») y
 * «A1/A2» (en WAFL, `A` y `B` son las unidades de tiro).
 *
 * **Un solo lugar con los textos**: ninguna pantalla los escribe a mano. Por dentro siguen siendo
 * `firstRingCount` y `secondRingCount`. La columna de posición es `#`, nunca `1°`, para que «2°» no se
 * lea como un puesto.
 *
 * Ver `docs/DOMAIN_WA.md` §1.
 */

export type Anillo = 'primero' | 'segundo';

export interface RotuloDeAnillo {
  /** Para encabezados de tabla y datos chicos: lo que entra en una columna. */
  readonly corto: string;
  /** Para el `title` del corto. En la tarjeta del celular va el corto (pedido del autor, 2026-12-01). */
  readonly largo: string;
}

export const ROTULO_DE_ANILLO: Readonly<Record<Anillo, RotuloDeAnillo>> = {
  primero: { corto: 'Máx', largo: 'Flechas al máximo' },
  segundo: { corto: '2°', largo: 'Flechas al valor siguiente' },
};

/**
 * El rótulo corto con el largo en el `title`, para un encabezado de tabla. `cursor-help` como la `X`
 * de los resultados: avisa que hay una aclaración al pasar el mouse.
 */
export function AbreviaturaDeAnillo({ anillo }: { readonly anillo: Anillo }) {
  const { corto, largo } = ROTULO_DE_ANILLO[anillo];
  return (
    <abbr title={largo} className="cursor-help">
      {corto}
    </abbr>
  );
}
