/**
 * «Ver los datos» (`FE-75`, Fase 14): la tabla de un gráfico, plegada debajo de él.
 *
 * Era un `summary` de texto plano y no se notaba que se podía tocar. Ahora se ve como un **botón
 * secundario** —borde, ícono de tabla, chevron que gira al abrir— y dice qué hace en cada estado.
 * Se distingue de `MasInfo` a propósito: «Más info» es texto para leer (un enlace subrayado); esto
 * es una acción. Sigue siendo un `<details>` nativo: se abre con el dedo y con el teclado sin
 * JavaScript, el navegador anuncia si está abierto y la tabla está en el DOM aunque esté plegada.
 * 44 px de alto (regla 9) y ningún color de estaca ni de modalidad (regla 8).
 */

import { IconoChevron, IconoTabla } from '@bal/ui';
import type { ReactNode } from 'react';

export function VerLosDatos({
  children,
  texto = 'Ver los datos en tabla',
  textoAbierto = 'Ocultar la tabla',
}: {
  readonly children: ReactNode;
  /** Lo que dice plegado y desplegado. Por defecto, la tabla de un gráfico. */
  readonly texto?: string;
  readonly textoAbierto?: string;
}) {
  return (
    <details className="group text-sm">
      <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-2 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] px-3 font-medium hover:bg-[var(--surface-2)] focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-(color:--focus-ring) [&::-webkit-details-marker]:hidden">
        <IconoTabla size={18} aria-hidden="true" />
        <span className="group-open:hidden">{texto}</span>
        <span className="hidden group-open:inline">{textoAbierto}</span>
        <IconoChevron
          size={16}
          aria-hidden="true"
          className="rotate-90 transition-transform group-open:-rotate-90 motion-reduce:transition-none"
        />
      </summary>
      <div className="pt-2">{children}</div>
    </details>
  );
}
