/**
 * Pestañas (`FE-56`, Fase 12), con el patrón de WAI-ARIA.
 *
 * - **Una sola pestaña en el orden de `Tab`**: la elegida. Las demás tienen
 *   `tabindex="-1"` y se llega con las flechas, Inicio y Fin, que además las
 *   activan (activación automática: cambiar de pestaña no cuesta nada).
 * - Cada pestaña apunta a su panel (`aria-controls`) con ids derivados de
 *   `idBase`. El panel lo pone quien usa el componente, con `idDePanel` e
 *   `idDePestaña`, así puede estar lejos de la tira.
 * - 44 px (regla 9). La elegida se marca con el acento suave, como el ranking:
 *   nunca con un color de estaca (regla 8).
 */

import { type KeyboardEvent, useRef } from 'react';
import { cn } from './cn.js';
import type { Icono } from './iconos/base.js';

export interface OpcionDePestaña {
  readonly clave: string;
  readonly texto: string;
  readonly icono?: Icono;
}

export interface PestañasProps {
  /** Nombre de la lista para el lector de pantalla («Secciones del torneo»). */
  readonly etiqueta: string;
  /** Prefijo de los ids de pestañas y paneles. Único en la página. */
  readonly idBase: string;
  readonly opciones: readonly OpcionDePestaña[];
  readonly elegida: string;
  readonly onElegir: (clave: string) => void;
  /** Sin panel propio (un filtro, como en el ranking): sin `aria-controls`. */
  readonly sinPaneles?: boolean;
  /**
   * Cada pestaña toma el ancho de su texto y el sobrante se reparte (`flex-auto`), en vez de medir
   * todas lo mismo. Para una fila apretada con rótulos de largo muy distinto, como la del torneo
   * con Arena al lado: «Info» cede lugar y «Estadísticas» entra entera a 360 px.
   */
  readonly ajustarAlTexto?: boolean;
}

export const idDePestaña = (idBase: string, clave: string) => `${idBase}-pestana-${clave}`;
export const idDePanel = (idBase: string, clave: string) => `${idBase}-panel-${clave}`;

export function Pestañas({
  etiqueta,
  idBase,
  opciones,
  elegida,
  onElegir,
  sinPaneles = false,
  ajustarAlTexto = false,
}: PestañasProps) {
  const botones = useRef<(HTMLButtonElement | null)[]>([]);

  function alTeclear(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const n = opciones.length;
    const destino =
      e.key === 'ArrowRight'
        ? (i + 1) % n
        : e.key === 'ArrowLeft'
          ? (i - 1 + n) % n
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : null;
    if (destino === null) return;
    e.preventDefault();
    const opcion = opciones[destino];
    if (!opcion) return;
    onElegir(opcion.clave);
    botones.current[destino]?.focus();
  }

  return (
    <div role="tablist" aria-label={etiqueta} className="flex gap-2">
      {opciones.map((o, i) => {
        const activa = o.clave === elegida;
        const Glifo = o.icono;
        return (
          <button
            key={o.clave}
            ref={(el) => {
              botones.current[i] = el;
            }}
            type="button"
            role="tab"
            id={idDePestaña(idBase, o.clave)}
            aria-selected={activa}
            {...(sinPaneles ? {} : { 'aria-controls': idDePanel(idBase, o.clave) })}
            tabIndex={activa ? 0 : -1}
            onClick={() => onElegir(o.clave)}
            onKeyDown={(e) => alTeclear(e, i)}
            className={cn(
              ajustarAlTexto ? 'flex-auto' : 'flex-1',
              'min-w-0 min-h-[44px] px-1.5 text-sm sm:px-2 sm:text-base inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] border',
              activa
                ? 'bg-[var(--nock-soft)] border-[var(--nock-soft)] text-[var(--ink)] font-semibold'
                : 'bg-[var(--surface)] border-[var(--line-strong)] hover:bg-[var(--surface-2)]',
            )}
          >
            {Glifo && <Glifo size={16} className="shrink-0" />}
            <span className="truncate">{o.texto}</span>
          </button>
        );
      })}
    </div>
  );
}
