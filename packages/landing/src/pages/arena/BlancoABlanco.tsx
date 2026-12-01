/**
 * Blanco a blanco, enfrentado (`FE-84`, Fase 15).
 *
 * Una fila por blanco con su número sobre el eje: la barra de A crece hacia la izquierda y la de B
 * hacia la derecha, en la misma escala 0-100 %. Sigue la grilla de `Comparacion`, así que se lee
 * igual en el celular que en escritorio, y 20 blancos son 20 filas, no 20 barras apretadas.
 *
 * Las barras llevan el color de **su modalidad** (lo que ya significa en el resto de la landing);
 * de quién es lo dice el lado. El emparejamiento y el conteo son de `blancoABlanco` (`@bal/shared`).
 */

import { type BlancoEnArena, type BlancoABlanco as Datos, SCORING } from '@bal/shared';
import { COLOR_DE_MODALIDAD } from '@bal/ui';
import type { CSSProperties } from 'react';
import { cn } from '../../components/ui.js';
import { VerLosDatos } from '../../components/VerLosDatos.js';
import { CLASES_DEL_EJE, type LadoEnPantalla } from './Comparacion.js';

/** Las variables que `tokens.css` resuelve en `--chip-actual` según el tema (`[data-chip]`). */
const colorDe = (b: BlancoEnArena) =>
  ({
    '--chip': COLOR_DE_MODALIDAD[b.modality].claro,
    '--chip-oscuro': COLOR_DE_MODALIDAD[b.modality].oscuro,
  }) as CSSProperties;

const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

/** «Ana Pérez ganó 8 blancos; Luis Gómez, 3; empataron 1.» Sin empates, lo dice así. */
export function lecturaDelConteo(d: Datos, a: string, b: string): string {
  const { ganados } = d;
  const blancos = (n: number) => (n === 1 ? '1 blanco' : `${n} blancos`);
  const empates =
    ganados.empates === 0
      ? 'sin empates'
      : `${ganados.empates === 1 ? 'empataron 1' : `empataron ${ganados.empates}`}`;
  return `${a} ganó ${blancos(ganados.a)}; ${b}, ${ganados.b}; ${empates}.`;
}

function Lado({ blanco, lado }: { readonly blanco: BlancoEnArena; readonly lado: 'a' | 'b' }) {
  const valor = lado === 'a' ? blanco.pctA : blanco.pctB;
  const gano = blanco.mejor === lado;
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5', lado === 'a' && 'flex-row-reverse')}>
      {/* La pista: la barra se apoya contra el eje. */}
      <span className={cn('flex h-3 flex-1', lado === 'a' ? 'justify-end' : 'justify-start')}>
        {valor !== null && (
          <span
            data-chip
            style={{ ...colorDe(blanco), width: `${valor}%` }}
            className={cn(
              'h-full bg-[var(--chip-actual)]',
              lado === 'a' ? 'rounded-l-full' : 'rounded-r-full',
            )}
          />
        )}
      </span>
      <span
        className={cn(
          'w-14 shrink-0 rounded-full px-1.5 text-sm tabular-nums',
          lado === 'a' ? 'text-right' : 'text-left',
          gano ? 'bg-[var(--nock-soft)] font-bold' : 'text-[var(--ink-muted)]',
        )}
      >
        {pct(valor)}
      </span>
    </span>
  );
}

export function BlancoABlanco({
  datos,
  a,
  b,
}: {
  readonly datos: Datos;
  readonly a: LadoEnPantalla;
  readonly b: LadoEnPantalla;
}) {
  const quien = (m: BlancoEnArena['mejor']) =>
    m === 'a'
      ? `Mejor: ${a.nombre}.`
      : m === 'b'
        ? `Mejor: ${b.nombre}.`
        : m === 'empate'
          ? 'Empate.'
          : 'Alguno no lo tiró.';
  const lectura = lecturaDelConteo(datos, a.nombre, b.nombre);
  return (
    <section className="flex flex-col gap-2" data-testid="blanco-a-blanco">
      <h2 className="font-semibold">Blanco a blanco</h2>
      <p className="text-sm text-[var(--ink-muted)]">
        {lectura} La barra de cada uno crece hacia su lado.
      </p>
      <ul className={CLASES_DEL_EJE}>
        {datos.blancos.map((x) => (
          <li key={x.index} className="py-1" data-mejor={x.mejor ?? ''}>
            <p className="sr-only">
              Blanco {x.index}, {SCORING[x.modality].label}: {a.nombre} {pct(x.pctA)}, {b.nombre}{' '}
              {pct(x.pctB)}. {quien(x.mejor)}
            </p>
            <div aria-hidden="true" className="grid grid-cols-[1fr_2rem_1fr] items-center gap-1.5">
              <Lado blanco={x} lado="a" />
              <span className="relative z-[1] mx-auto grid size-7 place-items-center rounded-full border bg-[var(--bg)] font-mono text-xs tabular-nums">
                {x.index}
              </span>
              <Lado blanco={x} lado="b" />
            </div>
          </li>
        ))}
      </ul>
      <VerLosDatos>
        {/* A 360 px puede no entrar: scrollea la tabla, no la página. */}
        <div className="overflow-x-auto">
          <table className="w-full max-w-md border-collapse" data-testid="tabla-blanco-a-blanco">
            <thead>
              <tr className="border-b text-left font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <th scope="col" className="py-1 pr-2 font-medium">
                  Blanco
                </th>
                <th scope="col" className="py-1 pr-2 font-medium">
                  Modalidad
                </th>
                <th scope="col" className="py-1 pr-2 font-medium text-right">
                  {a.tarjeta.archer.lastName}
                </th>
                <th scope="col" className="py-1 pr-2 font-medium text-right">
                  {b.tarjeta.archer.lastName}
                </th>
                <th scope="col" className="py-1 font-medium text-right">
                  Diferencia
                </th>
              </tr>
            </thead>
            <tbody>
              {datos.blancos.map((x) => (
                <tr key={x.index} className="border-b last:border-b-0">
                  <th scope="row" className="py-1 pr-2 text-left font-normal tabular-nums">
                    {x.index}
                  </th>
                  <td className="py-1 pr-2">{SCORING[x.modality].label}</td>
                  <td className="py-1 pr-2 text-right font-mono">{pct(x.pctA)}</td>
                  <td className="py-1 pr-2 text-right font-mono">{pct(x.pctB)}</td>
                  <td className="py-1 text-right font-mono whitespace-nowrap">
                    {diferencia(x, a.tarjeta.archer.lastName, b.tarjeta.archer.lastName)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </VerLosDatos>
    </section>
  );
}

/** «▲ 13.63 Pérez», «▼ … Gómez», «igual»: con texto, no sólo flecha. */
function diferencia(x: BlancoEnArena, a: string, b: string): string {
  if (x.diferencia === null) return '—';
  if (x.diferencia === 0) return 'igual';
  return x.diferencia > 0 ? `${x.diferencia} a favor de ${a}` : `${-x.diferencia} a favor de ${b}`;
}
