/**
 * Cómo le fue a un arquero blanco a blanco (`FE-51`, decisión 7 de la Fase 11).
 *
 * **Barras**: el % de cada blanco sobre su máximo, que es lo que se compara
 * entre un 3D y un campo. **Línea**: el % acumulado, que termina en el % del
 * recorrido. Las dos series viven en **un solo eje** (0-100 %): nunca dos
 * escalas.
 *
 * El orden es el que recibe, que es el **de tiro** (desde el blanco de inicio de
 * la patrulla, ver `resumenDeTarjeta`); cada barra se rotula con su número de
 * blanco, así se ve el salto de 8 a 1.
 *
 * SVG puro, sin librería, como `GraficoDeEvolucion`: el presupuesto de la
 * landing es de 120 KB. Colores `--serie-1` y `--serie-2`, validados para
 * daltonismo y contraste en los dos temas; ninguno es de estaca (regla 8).
 * Identidad nunca sólo por color: leyenda arriba, y el dato de cada blanco en
 * el `title` (mouse) y en la tabla que la página pone al lado.
 */

export interface PuntoDelRecorrido {
  /** Número del blanco: rotula el eje. */
  readonly index: number;
  /** La modalidad del blanco, ya en texto («Campo», «3D»…). */
  readonly etiqueta: string;
  readonly pct: number;
  readonly pctAcumulado: number;
}

export interface GraficoDelRecorridoProps {
  readonly puntos: readonly PuntoDelRecorrido[];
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

export function GraficoDelRecorrido({ puntos }: GraficoDelRecorridoProps) {
  if (puntos.length === 0) return null;

  const n = puntos.length;
  const columna = INTERNO_ANCHO / n;
  // Barras finas, con al menos 2 px de aire entre una y otra.
  const anchoDeBarra = Math.max(2, Math.min(22, columna * 0.7, columna - 2));
  const centro = (i: number) => PAD.izquierda + columna * i + columna / 2;
  const ultimo = puntos[n - 1];

  const linea = puntos.map((p, i) => `${centro(i)},${y(p.pctAcumulado)}`).join(' ');
  const descripcion = `Recorrido de ${n} blancos en el orden en que se tiraron: ${puntos
    .map((p) => `blanco ${p.index}, ${p.pct}%`)
    .join('; ')}. El acumulado termina en ${ultimo?.pctAcumulado ?? 0}%.`;

  return (
    <figure className="flex w-full max-w-xl flex-col gap-2" data-testid="grafico-recorrido">
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block size-2.5 rounded-sm bg-[var(--serie-1)]"
          />
          % del blanco
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-0.5 w-4 rounded-full bg-[var(--serie-2)]"
          />
          % acumulado
        </span>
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
          <g key={p.index} data-testid="barra-de-blanco" data-blanco={p.index}>
            {/* El blanco entero es el blanco del mouse, no sólo la barra (que puede medir 0). */}
            <rect
              x={PAD.izquierda + columna * i}
              y={PAD.arriba}
              width={columna}
              height={INTERNO_ALTO}
              fill="transparent"
            >
              <title>{`Blanco ${p.index} · ${p.etiqueta}: ${p.pct}% · acumulado ${p.pctAcumulado}%`}</title>
            </rect>
            <path
              d={caminoDeBarra(centro(i) - anchoDeBarra / 2, anchoDeBarra, BASE - y(p.pct))}
              fill="var(--serie-1)"
              pointerEvents="none"
            />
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

        <polyline
          points={linea}
          fill="none"
          stroke="var(--serie-2)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          pointerEvents="none"
        />
        {puntos.map((p, i) => (
          <circle
            key={`m-${p.index}`}
            cx={centro(i)}
            cy={y(p.pctAcumulado)}
            r={4}
            fill="var(--serie-2)"
            stroke="var(--surface)"
            strokeWidth={2}
            pointerEvents="none"
          />
        ))}
      </svg>
    </figure>
  );
}
