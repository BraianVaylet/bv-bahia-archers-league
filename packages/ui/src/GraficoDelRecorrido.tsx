/**
 * Cómo le fue a un arquero —o a todo el torneo— blanco a blanco (`FE-51`, decisión 7 de la
 * Fase 11; `FE-59`, Fase 12).
 *
 * **Barras**: el % de cada blanco sobre su máximo, que es lo que se compara entre un 3D y un
 * campo, **pintadas con el color de su modalidad** (`COLOR_DE_MODALIDAD`): así se ve de un
 * vistazo qué modalidad costó. **Línea** (opcional): el % acumulado, que termina en el % del
 * recorrido. Las dos series viven en **un solo eje** (0-100 %): nunca dos escalas.
 *
 * La línea es de **tinta neutra punteada** (decisión 10 de la Fase 12): antes iba en
 * `--serie-2`, un violeta casi igual al de 18 m, y con las barras por modalidad se confundían.
 *
 * **Referencia** (opcional, `FE-76`): el promedio de su categoría blanco a blanco, en la tarjeta. Línea
 * continua de tinta apagada con marcas huecas, sobre el mismo eje; un blanco sin promedio la corta.
 *
 * El orden es el que recibe: el **de tiro** en la tarjeta (ver `resumenDeTarjeta`), el número de
 * blanco en las estadísticas del torneo. Cada barra se rotula con su número de blanco. Un blanco
 * sin % (nadie lo tiró) queda en su lugar, sin barra.
 *
 * SVG puro, sin librería, como `GraficoDeEvolucion`: el presupuesto de la landing es de 120 KB.
 * Identidad nunca sólo por color: leyenda con ícono y nombre de cada modalidad, y el dato de cada
 * blanco en el `title` (mouse) y en la tabla que la página pone al lado. Los colores de la paleta
 * pasan 4.5:1 contra el fondo en los dos temas (`paleta.test.ts`), más que el 3:1 de una marca.
 */

import { MODALITIES, type Modality, SCORING } from '@bal/shared';
import type { CSSProperties } from 'react';
import { ICONO_DE_MODALIDAD } from './iconos/modalidad.js';
import { COLOR_DE_MODALIDAD } from './paleta.js';

export interface PuntoDelRecorrido {
  /** Número del blanco: rotula el eje. */
  readonly index: number;
  readonly modality: Modality;
  /** `null`: nadie lo tiró. Queda su lugar en el eje, sin barra. */
  readonly pct: number | null;
  /** Si **todos** los puntos lo traen, se dibuja la línea del acumulado. */
  readonly pctAcumulado?: number;
  /**
   * Una referencia blanco a blanco —el promedio de su categoría en la tarjeta (`FE-76`)—. Si algún
   * punto la trae, se dibuja una segunda línea; `null` la corta en ese blanco.
   */
  readonly pctReferencia?: number | null;
}

export interface GraficoDelRecorridoProps {
  readonly puntos: readonly PuntoDelRecorrido[];
  /** Qué miden las barras, para la descripción accesible. Por defecto, «Recorrido». */
  readonly titulo?: string;
  /** Cómo se llama la línea de referencia en la leyenda: «Promedio de Recurvo». */
  readonly rotuloDeReferencia?: string;
}

const ANCHO = 320;
const ALTO = 170;
const PAD = { arriba: 8, derecha: 6, abajo: 20, izquierda: 30 };
const INTERNO_ANCHO = ANCHO - PAD.izquierda - PAD.derecha;
const INTERNO_ALTO = ALTO - PAD.arriba - PAD.abajo;
const BASE = PAD.arriba + INTERNO_ALTO;
/** Más que esto y los números del eje se pisan: se rotula uno por medio. */
const ROTULOS_COMPLETOS = 12;

const y = (pct: number) => PAD.arriba + INTERNO_ALTO * (1 - Math.min(100, Math.max(0, pct)) / 100);

/** Barra anclada a la base, con sólo las esquinas de arriba redondeadas (4 px). */
function caminoDeBarra(x: number, ancho: number, alto: number): string {
  if (alto <= 0) return '';
  const r = Math.min(4, ancho / 2, alto);
  const tope = BASE - alto;
  return [
    `M${x},${BASE}`,
    `V${tope + r}`,
    `Q${x},${tope} ${x + r},${tope}`,
    `H${x + ancho - r}`,
    `Q${x + ancho},${tope} ${x + ancho},${tope + r}`,
    `V${BASE}`,
    'Z',
  ].join(' ');
}

/** Las variables que `tokens.css` resuelve en `--chip-actual` según el tema (`[data-chip]`). */
const colorDe = (m: Modality) =>
  ({
    '--chip': COLOR_DE_MODALIDAD[m].claro,
    '--chip-oscuro': COLOR_DE_MODALIDAD[m].oscuro,
  }) as CSSProperties;

const nombre = (m: Modality) => SCORING[m].label;
const valor = (pct: number | null) => (pct === null ? 'sin tirar' : `${pct}%`);

/** Los tramos seguidos de puntos con referencia: un `null` corta la línea (`FE-76`). */
function tramosDeReferencia(
  puntos: readonly PuntoDelRecorrido[],
): { readonly i: number; readonly pct: number }[][] {
  const tramos: { i: number; pct: number }[][] = [];
  let actual: { i: number; pct: number }[] = [];
  puntos.forEach((p, i) => {
    if (p.pctReferencia === undefined || p.pctReferencia === null) {
      if (actual.length > 0) tramos.push(actual);
      actual = [];
    } else {
      actual.push({ i, pct: p.pctReferencia });
    }
  });
  if (actual.length > 0) tramos.push(actual);
  return tramos;
}

/** «Comparado con …: quedó por arriba en 8 de 12 blancos.», sobre los que tienen con qué. */
function lecturaDeReferencia(puntos: readonly PuntoDelRecorrido[], rotulo: string): string {
  const comparables = puntos.filter(
    (p): p is PuntoDelRecorrido & { pct: number; pctReferencia: number } =>
      p.pct !== null && p.pctReferencia !== undefined && p.pctReferencia !== null,
  );
  const arriba = comparables.filter((p) => p.pct > p.pctReferencia).length;
  return ` Comparado con ${rotulo}: quedó por arriba en ${arriba} de ${comparables.length} blancos.`;
}

export function GraficoDelRecorrido({
  puntos,
  titulo = 'Recorrido',
  rotuloDeReferencia = 'Referencia',
}: GraficoDelRecorridoProps) {
  if (puntos.length === 0) return null;

  const n = puntos.length;
  const columna = INTERNO_ANCHO / n;
  // Barras finas, con al menos 2 px de aire entre una y otra.
  const anchoDeBarra = Math.max(2, Math.min(22, columna * 0.7, columna - 2));
  const centro = (i: number) => PAD.izquierda + columna * i + columna / 2;
  const conLinea = puntos.every((p) => p.pctAcumulado !== undefined);
  const ultimo = puntos[n - 1];
  // En el orden del catálogo, no en el de aparición: dos gráficos se leen igual.
  const modalidades = MODALITIES.filter((m) => puntos.some((p) => p.modality === m));

  const linea = puntos.map((p, i) => `${centro(i)},${y(p.pctAcumulado ?? 0)}`).join(' ');
  const datos = puntos.map((p) => `blanco ${p.index}, ${valor(p.pct)}`).join('; ');
  const tramos = tramosDeReferencia(puntos);
  const conReferencia = tramos.length > 0;
  const descripcion = `${titulo} de ${n} blancos: ${datos}.${
    conLinea ? ` El acumulado termina en ${ultimo?.pctAcumulado ?? 0}%.` : ''
  }${conReferencia ? lecturaDeReferencia(puntos, rotuloDeReferencia) : ''}`;

  return (
    <figure className="flex w-full max-w-xl flex-col gap-2" data-testid="grafico-recorrido">
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)]">
        <ul className="contents" data-testid="leyenda-del-recorrido">
          {modalidades.map((m) => {
            const Glifo = ICONO_DE_MODALIDAD[m];
            return (
              <li
                key={m}
                data-chip="modalidad"
                style={colorDe(m)}
                className="inline-flex items-center gap-1.5"
              >
                <span className="inline-flex text-[color:var(--chip-actual)]">
                  <Glifo size={14} />
                </span>
                {nombre(m)}
              </li>
            );
          })}
        </ul>
        {conLinea && (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block w-4 border-t-2 border-dashed border-[var(--ink)]"
            />
            % acumulado
          </span>
        )}
        {conReferencia && (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block w-4 border-t-2 border-[var(--ink-muted)]"
            />
            {rotuloDeReferencia}
          </span>
        )}
      </figcaption>

      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="h-auto w-full"
        role="img"
        aria-label={descripcion}
        preserveAspectRatio="xMidYMid meet"
      >
        {/* Grilla recesiva: 0, 50 y 100 %. */}
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line
              x1={PAD.izquierda}
              x2={PAD.izquierda + INTERNO_ANCHO}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--line)"
              strokeWidth={1}
              strokeDasharray={v === 0 ? undefined : '2 3'}
            />
            <text
              x={PAD.izquierda - 4}
              y={y(v) + 3}
              textAnchor="end"
              fill="var(--ink-muted)"
              className="text-[9px] tabular-nums"
            >
              {v}%
            </text>
          </g>
        ))}

        {/* Cada blanco aparece una sola vez en el recorrido: su número es la clave. */}
        {puntos.map((p, i) => (
          <g
            key={p.index}
            data-testid="barra-de-blanco"
            data-blanco={p.index}
            data-chip="modalidad"
            style={colorDe(p.modality)}
          >
            {/* El blanco entero es el blanco del mouse, no sólo la barra (que puede medir 0). */}
            <rect
              x={PAD.izquierda + columna * i}
              y={PAD.arriba}
              width={columna}
              height={INTERNO_ALTO}
              fill="transparent"
            >
              <title>
                {`Blanco ${p.index} · ${nombre(p.modality)}: ${valor(p.pct)}${
                  p.pctAcumulado === undefined ? '' : ` · acumulado ${p.pctAcumulado}%`
                }${
                  p.pctReferencia === undefined || p.pctReferencia === null
                    ? ''
                    : ` · ${rotuloDeReferencia} ${p.pctReferencia}%`
                }`}
              </title>
            </rect>
            {p.pct !== null && (
              <path
                d={caminoDeBarra(centro(i) - anchoDeBarra / 2, anchoDeBarra, BASE - y(p.pct))}
                fill="var(--chip-actual)"
                pointerEvents="none"
              />
            )}
            {(n <= ROTULOS_COMPLETOS || i % 2 === 0 || i === n - 1) && (
              <text
                x={centro(i)}
                y={ALTO - 6}
                textAnchor="middle"
                fill="var(--ink-muted)"
                className="text-[9px] tabular-nums"
              >
                {p.index}
              </text>
            )}
          </g>
        ))}

        {/*
          `FE-76`: la referencia antes que el acumulado, que queda arriba. Continua y en tinta apagada,
          con marcas huecas: el acumulado es punteado y con marcas llenas. Ninguna usa un color de
          modalidad ni de estaca (regla 8).
        */}
        {tramos.map((tramo) =>
          tramo.length > 1 ? (
            <polyline
              key={`r-${tramo[0]?.i}`}
              data-testid="linea-de-referencia"
              points={tramo.map((t) => `${centro(t.i)},${y(t.pct)}`).join(' ')}
              fill="none"
              stroke="var(--ink-muted)"
              strokeWidth={1.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
          ) : null,
        )}
        {tramos.flat().map((t) => (
          <circle
            key={`rm-${t.i}`}
            data-testid="marca-de-referencia"
            cx={centro(t.i)}
            cy={y(t.pct)}
            r={2.5}
            fill="var(--surface)"
            stroke="var(--ink-muted)"
            strokeWidth={1.5}
            pointerEvents="none"
          />
        ))}

        {conLinea && (
          <>
            <polyline
              points={linea}
              fill="none"
              stroke="var(--ink)"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
            {puntos.map((p, i) => (
              <circle
                key={`m-${p.index}`}
                cx={centro(i)}
                cy={y(p.pctAcumulado ?? 0)}
                r={3}
                fill="var(--ink)"
                stroke="var(--surface)"
                strokeWidth={1.5}
                pointerEvents="none"
              />
            ))}
          </>
        )}
      </svg>
    </figure>
  );
}
