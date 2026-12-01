/**
 * «Más info» (`FE-66`, Fase 13): el resto del texto de una sección, plegado.
 *
 * La regla de la landing: lo visible de una sección dice **qué es y para qué sirve** y entra en dos
 * renglones a 360 px; lo demás va acá. Plegado por defecto, pero en el DOM —lo lee el buscador, lo
 * encuentra un lector de pantalla—. Es un `<details>` nativo: abre con el dedo y con el teclado sin
 * JavaScript, y el navegador anuncia si está abierto. El disparador llega a 44 px (regla 9) y no
 * usa ningún color de estaca (regla 8).
 */

import type { ReactNode } from 'react';
import { cn } from './ui.js';

/**
 * La tarjeta gris plegable: la de «¿Qué cuentan Máx y 2°?» (`LeyendaDeAnillos`) y la variante
 * `tarjeta` de `MasInfo`. Un solo lugar, para que se vean iguales donde van juntas.
 */
export const TARJETA_PLEGABLE = {
  details: 'rounded-[var(--radius-md)] bg-[var(--surface-2)] text-sm',
  summary: 'flex min-h-[44px] cursor-pointer items-center px-3 font-medium',
  cuerpo: 'flex flex-col gap-2 px-3 pb-3 text-[var(--ink-muted)]',
} as const;

export function MasInfo({
  children,
  rotulo = 'Más info',
  className,
  variante = 'enlace',
}: {
  readonly children: ReactNode;
  /** El texto del disparador. «Más info» salvo que una pregunta lo diga mejor. */
  readonly rotulo?: string;
  readonly className?: string;
  /**
   * `enlace` (por defecto): el disparador subrayado, debajo del texto de una sección. `tarjeta`: la
   * tarjeta gris de la leyenda de anillos, para cuando van varias juntas (la tarjeta del arquero).
   */
  readonly variante?: 'enlace' | 'tarjeta';
}) {
  if (variante === 'tarjeta') {
    return (
      <details className={cn(TARJETA_PLEGABLE.details, className)}>
        <summary className={TARJETA_PLEGABLE.summary}>{rotulo}</summary>
        <div className={TARJETA_PLEGABLE.cuerpo}>{children}</div>
      </details>
    );
  }
  return (
    <details className={cn('group max-w-[640px]', className)}>
      <summary className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 font-medium text-[var(--nock-text)] underline underline-offset-2">
        {rotulo}
      </summary>
      <div className="flex flex-col gap-2 pb-2 text-[15px] text-[var(--ink-muted)]">{children}</div>
    </details>
  );
}
