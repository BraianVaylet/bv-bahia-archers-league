/**
 * «La carrera» (`FE-86`, Fase 15): cómo iba cada uno a la misma altura de su recorrido.
 *
 * Dos líneas del `%` acumulado sobre el mismo eje 0-100 %, **por blancos tirados** (1.º, 2.º, …),
 * no por número de blanco: cada uno en su orden de tiro, aunque hayan arrancado en blancos
 * distintos. La cuenta es de `laCarrera` (`@bal/shared`).
 *
 * Una línea continua (A) y una punteada (B), en tinta: ningún color de estaca ni de modalidad
 * (decisión 7). Cada una en la leyenda con su nombre y una muestra del trazo, no sólo por color.
 * SVG puro, como `GraficoDeEvolucion`: una librería de gráficos costaría más que la landing.
 */

import type { LaCarrera as Datos, PuntoDeLaCarrera } from '@bal/shared';
import { VerLosDatos } from '../../components/VerLosDatos.js';
import type { LadoEnPantalla } from './Comparacion.js';

const ANCHO = 320;
const ALTO = 160;
const PAD = { arriba: 10, derecha: 8, abajo: 22, izquierda: 30 };
const INTERNO_ANCHO = ANCHO - PAD.izquierda - PAD.derecha;
const INTERNO_ALTO = ALTO - PAD.arriba - PAD.abajo;

const TRAZO = {
  a: { color: 'var(--ink)', guiones: undefined },
  b: { color: 'var(--ink-muted)', guiones: '5 4' },
} as const;

const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

/** «Ana Pérez fue adelante en 14 de 20 blancos; Luis Gómez, en 5; 1 empate.» */
export function lecturaDeLaCarrera(d: Datos, a: string, b: string): string {
  const { adelante } = d;
  const comparables = adelante.a + adelante.b + adelante.empates;
  const empates =
    adelante.empates === 0
      ? 'sin empates'
      : `${adelante.empates} ${adelante.empates === 1 ? 'empate' : 'empates'}`;
  return `${a} fue adelante en ${adelante.a} de ${comparables} blancos; ${b}, en ${adelante.b}; ${empates}.`;
}

/** Los tramos seguidos con dato: si a uno no le quedan blancos, su línea termina ahí. */
function tramos(
  puntos: readonly PuntoDeLaCarrera[],
  lado: 'a' | 'b',
  x: (i: number) => number,
  y: (v: number) => number,
): string {
  return puntos
    .flatMap((p, i) => {
      const v = lado === 'a' ? p.pctA : p.pctB;
      return v === null ? [] : [`${x(i)},${y(v)}`];
    })
    .join(' ');
}

export function LaCarrera({
  datos,
  a,
  b,
}: {
  readonly datos: Datos;
  readonly a: LadoEnPantalla;
  readonly b: LadoEnPantalla;
}) {
  const { puntos } = datos;
  // Con un solo blanco no hay carrera: es el mismo número que el resumen.
  if (puntos.length < 2) return null;

  const n = puntos.length;
  const x = (i: number) => PAD.izquierda + (INTERNO_ANCHO * i) / (n - 1);
  const y = (v: number) => PAD.arriba + INTERNO_ALTO * (1 - Math.min(100, Math.max(0, v)) / 100);
  // Con muchos blancos, un rótulo cada cinco: si no, los números se pisan a 360 px.
  const rotular = (i: number) => n <= 12 || i === 0 || i === n - 1 || (i + 1) % 5 === 0;
  const lectura = lecturaDeLaCarrera(datos, a.nombre, b.nombre);

  return (
    <section className="flex flex-col gap-2" data-testid="la-carrera">
      <h2 className="font-semibold">La carrera</h2>
      <p className="text-sm text-[var(--ink-muted)]">
        {lectura} Cada línea es el porcentaje que llevaba cada uno después de su 1.º, 2.º, 3.º…
        blanco, en el orden en que lo tiró.
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="leyenda-de-la-carrera">
        {(['a', 'b'] as const).map((lado) => (
          <li key={lado} className="inline-flex items-center gap-2">
            <svg width="28" height="8" aria-hidden="true">
              <line
                x1="0"
                y1="4"
                x2="28"
                y2="4"
                stroke={TRAZO[lado].color}
                strokeWidth="2.5"
                strokeDasharray={TRAZO[lado].guiones}
              />
            </svg>
            {lado === 'a' ? a.nombre : b.nombre}
          </li>
        ))}
      </ul>
      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="h-auto w-full max-w-xl"
        role="img"
        aria-label={`La carrera. ${lectura}`}
        data-testid="grafico-de-la-carrera"
      >
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line
              x1={PAD.izquierda}
              x2={PAD.izquierda + INTERNO_ANCHO}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--line)"
              strokeWidth="1"
            />
            <text
              x={PAD.izquierda - 4}
              y={y(v) + 3}
              textAnchor="end"
              fontSize="9"
              fill="var(--ink-muted)"
              className="tabular-nums"
            >
              {v}%
            </text>
          </g>
        ))}
        {puntos.map((p, i) =>
          rotular(i) ? (
            <text
              key={p.paso}
              x={x(i)}
              y={ALTO - 6}
              textAnchor="middle"
              fontSize="9"
              fill="var(--ink-muted)"
              className="tabular-nums"
            >
              {p.paso}
            </text>
          ) : null,
        )}
        {(['b', 'a'] as const).map((lado) => (
          <g key={lado} data-lado={lado}>
            <polyline
              points={tramos(puntos, lado, x, y)}
              fill="none"
              stroke={TRAZO[lado].color}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={TRAZO[lado].guiones}
            />
            {puntos.map((p, i) => {
              const v = lado === 'a' ? p.pctA : p.pctB;
              return v === null ? null : (
                <circle
                  key={p.paso}
                  cx={x(i)}
                  cy={y(v)}
                  r="2.5"
                  fill={lado === 'a' ? TRAZO.a.color : 'var(--bg)'}
                  stroke={TRAZO[lado].color}
                  strokeWidth="1.5"
                />
              );
            })}
          </g>
        ))}
      </svg>
      <VerLosDatos>
        <div className="overflow-x-auto">
          <table className="w-full max-w-md border-collapse" data-testid="tabla-de-la-carrera">
            <thead>
              <tr className="border-b text-left font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <th scope="col" className="py-1 pr-2 font-medium">
                  Blanco tirado
                </th>
                <th scope="col" className="py-1 pr-2 font-medium text-right">
                  {a.tarjeta.archer.lastName}
                </th>
                <th scope="col" className="py-1 font-medium text-right">
                  {b.tarjeta.archer.lastName}
                </th>
              </tr>
            </thead>
            <tbody>
              {puntos.map((p) => (
                <tr key={p.paso} className="border-b last:border-b-0">
                  <th scope="row" className="py-1 pr-2 text-left font-normal tabular-nums">
                    {p.paso}.º
                  </th>
                  <td
                    className={`py-1 pr-2 text-right font-mono ${p.adelante === 'a' ? 'font-bold' : ''}`}
                  >
                    {pct(p.pctA)}
                  </td>
                  <td
                    className={`py-1 text-right font-mono ${p.adelante === 'b' ? 'font-bold' : ''}`}
                  >
                    {pct(p.pctB)}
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
