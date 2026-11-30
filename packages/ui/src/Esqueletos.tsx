/**
 * Esqueletos de carga que sólo usa la landing (`FE-65`). Se pasan a `Cargando` por `esqueleto`.
 *
 * Viven aparte de `Cargando.tsx` por peso, no por diseño: `Cargando` entra en el arranque de la
 * PWA, cuya pantalla de elegir rol tiene 0,03 KB de margen contra su tope de 90 KB. Dentro del
 * mismo componente estas formas sumaban 0,17 KB que la PWA nunca dibuja. Así, la PWA no las baja.
 *
 * Igual que los de `Cargando`: ocultos para el lector (que oye el texto), pulso sólo con
 * movimiento permitido y ningún color con significado.
 */

import { Barra } from './Cargando.js';
import { cn } from './cn.js';
import { clasesDeTarjeta } from './Tarjeta.js';

interface PropsDeEsqueleto {
  /** Cuántos renglones (tabla) o tarjetas (grilla) fantasma. */
  readonly filas: number;
}

/** El índice es la identidad: los fantasmas no cambian de orden ni de cantidad mientras se ven. */
function indices(filas: number): number[] {
  return Array.from({ length: filas }, (_, i) => i);
}

/** Renglones de puesto, nombre y número dentro de una tarjeta: resultados, ranking, estadísticas. */
export function EsqueletoDeTabla({ filas }: PropsDeEsqueleto) {
  return (
    <div
      data-testid="esqueleto"
      aria-hidden="true"
      className={cn(clasesDeTarjeta(), 'flex flex-col gap-3 motion-safe:animate-pulse')}
    >
      {indices(filas).map((i) => (
        // El nombre alterna de largo para que no se lea como una grilla de rayas iguales.
        <div key={i} data-fila className="flex items-center gap-3">
          <Barra className="h-4 w-6 shrink-0" />
          <Barra className={cn('h-4', i % 2 === 0 ? 'w-1/2' : 'w-2/5')} />
          <Barra className="ml-auto h-4 w-12 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/** La grilla de tarjetas de la landing (torneos, arqueros): una, dos o tres columnas. */
export function EsqueletoDeTarjetas({ filas }: PropsDeEsqueleto) {
  return (
    <div
      data-testid="esqueleto"
      aria-hidden="true"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 motion-safe:animate-pulse"
    >
      {indices(filas).map((i) => (
        <div key={i} className={cn(clasesDeTarjeta(), 'flex flex-col gap-2.5')}>
          <Barra className="h-3 w-1/4" />
          <Barra className="h-5 w-4/5" />
          <Barra className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
