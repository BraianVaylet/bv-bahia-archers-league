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

export function MasInfo({
  children,
  rotulo = 'Más info',
  className,
}: {
  readonly children: ReactNode;
  /** El texto del disparador. «Más info» salvo que una pregunta lo diga mejor. */
  readonly rotulo?: string;
  readonly className?: string;
}) {
  return (
    <details className={cn('group max-w-[640px]', className)}>
      <summary className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 font-medium text-[var(--nock-text)] underline underline-offset-2">
        {rotulo}
      </summary>
      <div className="flex flex-col gap-2 pb-2 text-[15px] text-[var(--ink-muted)]">{children}</div>
    </details>
  );
}
