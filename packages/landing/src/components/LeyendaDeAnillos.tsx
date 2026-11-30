/**
 * Qué cuentan «Máx» y «2°», el 1er y el 2do anillo (`FE-49`, decisión 9 de la Fase 11; nombres
 * cortos de `FE-63`, decisión 1 de la Fase 13).
 *
 * Las columnas de resultados dejaron de ser «X» y «10», que en campo y 3D daban
 * siempre 0, y pasaron a dos conteos que existen en las cuatro caras. Son
 * términos nuevos para el arquero, así que van explicados al lado de cada tabla.
 *
 * **Ningún valor está escrito acá**: la tabla sale de `tokensDeAnillo`, que lo
 * deriva de `SCORING`. Si cambia una cara, la leyenda cambia sola.
 *
 * Plegada por defecto: quien ya sabe no tiene por qué leerla de nuevo. Sin
 * colores de estaca (regla 8); el `summary` llega a 44 px (regla 9).
 *
 * Ver `docs/DOMAIN_WA.md` §1, «1er y 2do anillo».
 */

import { MODALITIES, type Modality, SCORING, tokensDeAnillo } from '@bal/shared';
import { AbreviaturaDeAnillo, ROTULO_DE_ANILLO } from '@bal/ui';
import { cn } from './ui.js';

/** Modalidades con `X`: son las únicas donde la nota aplica. */
const CON_X: readonly Modality[] = MODALITIES.filter((m) => SCORING[m].hasX);

/** Los nombres cortos («Máx», «2°»); los tokens de cada cara salen de `tokensDeAnillo`. */
const MAX = ROTULO_DE_ANILLO.primero.corto;
const SEGUNDO = ROTULO_DE_ANILLO.segundo.corto;

export interface LeyendaDeAnillosProps {
  /** Las modalidades del torneo. Se muestran en el orden canónico, sin repetir. */
  readonly modalidades: readonly Modality[];
  readonly className?: string;
}

export function LeyendaDeAnillos({ modalidades, className }: LeyendaDeAnillosProps) {
  const presentes = MODALITIES.filter((m) => modalidades.includes(m));
  const hayX = presentes.some((m) => CON_X.includes(m));

  return (
    <details
      className={cn('rounded-[var(--radius-md)] bg-[var(--surface-2)] text-sm', className)}
      data-testid="leyenda-anillos"
    >
      <summary className="flex min-h-[44px] cursor-pointer items-center px-3 font-medium">
        ¿Qué cuentan {MAX} y {SEGUNDO}?
      </summary>

      <div className="flex flex-col gap-2 px-3 pb-3">
        <p className="text-[var(--ink-muted)]">
          <strong>{MAX}</strong> cuenta las flechas que valen el máximo del blanco (el 1er anillo).{' '}
          <strong>{SEGUNDO}</strong>, las que valen el valor siguiente (el 2do anillo). Como cada
          modalidad tiene su cara, se cuentan con la de cada blanco:
        </p>

        <table className="w-full max-w-sm border-collapse">
          <thead>
            <tr className="border-b text-left font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              <th scope="col" className="py-1 pr-2 font-medium">
                Modalidad
              </th>
              <th scope="col" className="py-1 pr-2 font-medium">
                <AbreviaturaDeAnillo anillo="primero" />
              </th>
              <th scope="col" className="py-1 font-medium">
                <AbreviaturaDeAnillo anillo="segundo" />
              </th>
            </tr>
          </thead>
          <tbody>
            {presentes.map((m) => {
              const { primero, segundo } = tokensDeAnillo(m);
              return (
                <tr key={m} className="border-b last:border-b-0">
                  <th scope="row" className="py-1 pr-2 text-left font-normal">
                    {SCORING[m].label}
                  </th>
                  <td className="py-1 pr-2 font-mono">{primero.join(' o ')}</td>
                  <td className="py-1 font-mono">{segundo.join(' o ')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <p className="text-[var(--ink-muted)]">
          Un empate en puntaje se desempata por más {MAX}, después por más {SEGUNDO} y después por
          menos <span className="font-mono">M</span> (flechas fuera del blanco).
        </p>

        {hayX && (
          <p className="text-[var(--ink-muted)]" data-testid="nota-x">
            La <span className="font-mono">X</span> vale 10 y cuenta en {MAX}. Se muestra aparte
            porque sólo existe en 18 m y aire libre, y no desempata por su cuenta.
          </p>
        )}
      </div>
    </details>
  );
}
