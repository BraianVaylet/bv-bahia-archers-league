/**
 * La pestaña «Estadísticas» de la página del torneo (`FE-57`, `FE-60`, Fase 12).
 *
 * Se carga **bajo demanda** (`React.lazy`): quien sólo mira los puntajes no baja los gráficos.
 * Las donas salen del detalle, que ya está; las estadísticas de puntaje, de
 * `GET /tournaments/:id/estadisticas` (`BE-37`), que se pide recién acá y sólo si el torneo está
 * publicado: antes no hay puntajes públicos.
 *
 * Todo lo que se dibuja con color de modalidad o de categoría lleva además su ícono y su nombre:
 * el color nunca es lo único que dice algo.
 */

import {
  type BlancoTirado,
  BOW_CATEGORIES,
  type BowCategory,
  CATEGORY_INFO,
  distribucionDeCategorias,
  distribucionDeModalidades,
  type EstadisticasDelTorneo,
  extremosDelRecorrido,
  type Modality,
  type PctDeBlanco,
  queSeTiroEnElBlanco,
  SCORING,
} from '@bal/shared';
import {
  ChipCategoria,
  ChipModalidad,
  COLOR_DE_CATEGORIA,
  COLOR_DE_MODALIDAD,
  GraficoDelRecorrido,
  GraficoDeTorta,
  ICONO_DE_MODALIDAD,
  useFiltroRecordado,
} from '@bal/ui';
import { type CSSProperties, createContext, type ReactNode, useContext, useState } from 'react';
import {
  BlancoFacilODificil,
  ComoSePromedia,
  NOTA_SIN_PUNTAJE,
  QueEsElPorcentaje,
} from '../../components/Explicaciones.js';
import { Cabecera, Cargando, Celda, Cuerpo, cn, Fallo, Fila, Tabla } from '../../components/ui.js';
import { VerLosDatos } from '../../components/VerLosDatos.js';
import { useRecurso } from '../../lib/useRecurso.js';
import type { TorneoDetalle } from './tipos.js';

export function PanelDeEstadisticas({ torneo }: { readonly torneo: TorneoDetalle }) {
  const publicado = torneo.status === 'publicado';
  // «Reintentar» remonta la sección: el pedido sale de nuevo al montarse.
  const [intento, setIntento] = useState(0);

  return (
    <div className="flex flex-col gap-10">
      {publicado ? (
        <QueSeTiro.Provider value={queSeTiroPorBlanco(torneo)}>
          <EstadisticasDePuntaje
            key={intento}
            torneoId={torneo.id}
            onReintentar={() => setIntento((n) => n + 1)}
          />
        </QueSeTiro.Provider>
      ) : (
        <p className="rounded-[var(--radius-md)] border p-3 text-sm text-[var(--ink-muted)]">
          Las estadísticas de puntaje se ven cuando el torneo se publica.
        </p>
      )}
      <DeQueEstuvoHecho torneo={torneo} />
    </div>
  );
}

// ── Estadísticas de puntaje (`FE-60`) ────────────────────────────────────────

/**
 * Qué se tiró en cada blanco, por número (pedido del autor, 2026-12-01): las estadísticas traen
 * sólo número y modalidad; el animal, la cara y la descripción salen del detalle, que ya está. En un
 * contexto para no pasarlo por cada sección.
 */
const QueSeTiro = createContext<ReadonlyMap<number, string>>(new Map());

function queSeTiroPorBlanco(torneo: TorneoDetalle): ReadonlyMap<number, string> {
  return new Map(
    torneo.targets.flatMap((b) => {
      const que = queSeTiroEnElBlanco(b);
      return que ? [[b.index, que] as const] : [];
    }),
  );
}

function EstadisticasDePuntaje({
  torneoId,
  onReintentar,
}: {
  readonly torneoId: string;
  readonly onReintentar: () => void;
}) {
  const recurso = useRecurso<{ estadisticas: EstadisticasDelTorneo }>(
    `/tournaments/${torneoId}/estadisticas`,
  );

  if (recurso.estado === 'cargando')
    return <Cargando texto="Cargando las estadísticas…" forma="tabla" filas={6} />;
  if (recurso.estado === 'error') {
    return (
      <div className="flex flex-col items-start gap-2">
        <Fallo mensaje={recurso.mensaje} />
        <button
          type="button"
          onClick={onReintentar}
          className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--line-strong)] px-4"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const e = recurso.datos.estadisticas;
  return (
    <>
      {/* `FE-64` / `SH-19`: por qué alguien que tiró no aparece en los promedios. */}
      <p className="text-sm text-[var(--ink-muted)]">{NOTA_SIN_PUNTAJE}</p>
      <PorModalidad partes={e.porModalidad} />
      {e.porModalidad.length > 1 && <CategoriaPorModalidad estadisticas={e} />}
      <PorBlanco blancos={e.porBlanco} />
      <PorCategoriaYBlanco torneoId={torneoId} grupos={e.porCategoriaYBlanco} />
    </>
  );
}

function Seccion({
  titulo,
  bajada,
  explicacion,
  testid,
  children,
}: {
  readonly titulo: string;
  readonly bajada: string;
  /** `FE-64`: cómo se lee el número de la sección, plegado. */
  readonly explicacion: ReactNode;
  readonly testid: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3" data-testid={testid}>
      <div>
        <h2 className="font-display text-h2">{titulo}</h2>
        <p className="text-sm text-[var(--ink-muted)]">{bajada}</p>
        {explicacion}
      </div>
      {children}
    </section>
  );
}

/** Las variables que `tokens.css` resuelve en `--chip-actual` según el tema (`[data-chip]`). */
const color = (par: { readonly claro: string; readonly oscuro: string }) =>
  ({ '--chip': par.claro, '--chip-oscuro': par.oscuro }) as CSSProperties;

/** Una barra horizontal 0-100 %, en el color del `[data-chip]` que la contiene. */
function Barra({ pct, gruesa = false }: { readonly pct: number; readonly gruesa?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block w-full overflow-hidden rounded-full bg-[var(--surface-2)]',
        gruesa ? 'h-3' : 'h-1.5',
      )}
    >
      <span
        className="block h-full rounded-full bg-[var(--chip-actual)]"
        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
      />
    </span>
  );
}

function IconoDeModalidad({ modality }: { readonly modality: Modality }) {
  const Glifo = ICONO_DE_MODALIDAD[modality];
  return (
    <span className="inline-flex shrink-0 text-[color:var(--chip-actual)]">
      <Glifo size={18} />
    </span>
  );
}

/** 1. Cómo le fue al torneo en cada modalidad. */
function PorModalidad({ partes }: { readonly partes: EstadisticasDelTorneo['porModalidad'] }) {
  const [unica] = partes;
  if (partes.length === 0) return null;

  return (
    <Seccion
      titulo="Cada modalidad"
      bajada="El % promedio de todos los arqueros en los blancos de cada modalidad."
      explicacion={<QueEsElPorcentaje />}
      testid="est-modalidades"
    >
      {partes.length === 1 && unica ? (
        // Una barra sola no compara nada: el dato, en grande.
        <p
          data-chip="modalidad"
          style={color(COLOR_DE_MODALIDAD[unica.modality])}
          className="flex items-center gap-2"
        >
          <IconoDeModalidad modality={unica.modality} />
          <span>{SCORING[unica.modality].label}</span>
          <span className="font-display text-3xl font-bold tabular-nums">{unica.pct}%</span>
        </p>
      ) : (
        <ul className="flex max-w-xl flex-col gap-3">
          {partes.map((m) => (
            <li
              key={m.modality}
              data-chip="modalidad"
              style={color(COLOR_DE_MODALIDAD[m.modality])}
              className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <IconoDeModalidad modality={m.modality} />
                <span className="truncate">{SCORING[m.modality].label}</span>
              </span>
              <Barra pct={m.pct} gruesa />
              <span className="font-mono font-semibold tabular-nums">{m.pct}%</span>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}

/** 2. Qué categoría rindió mejor en cada modalidad (decisión 7). */
function CategoriaPorModalidad({ estadisticas }: { readonly estadisticas: EstadisticasDelTorneo }) {
  const modalidades = estadisticas.porModalidad.map((m) => m.modality);
  const categorias = [...new Set(estadisticas.porCategoriaYModalidad.map((c) => c.category))];
  const pctDe = (c: BowCategory, m: Modality) =>
    estadisticas.porCategoriaYModalidad.find((x) => x.category === c && x.modality === m)?.pct;
  const mejorEn = (m: Modality) =>
    Math.max(...categorias.map((c) => pctDe(c, m) ?? Number.NEGATIVE_INFINITY));

  return (
    <Seccion
      titulo="Cada categoría en cada modalidad"
      bajada="El % promedio de cada categoría. La que rindió mejor en cada modalidad va marcada."
      explicacion={<ComoSePromedia />}
      testid="est-categoria-modalidad"
    >
      {/*
        `Tabla` del proyecto: en el celular cada categoría pasa a ser una tarjeta con una fila por
        modalidad, y la página no scrollea de costado (`DESIGN_SYSTEM.md` §7). Un solo DOM.
      */}
      <Tabla>
        <Cabecera>
          <th className="py-2 pr-3 font-medium">Categoría</th>
          {modalidades.map((m) => (
            // `normal-case`: la fila de encabezado va en mayúsculas, y el nombre del chip no.
            <th key={m} className="py-2 pr-3 font-medium normal-case tracking-normal">
              <ChipModalidad modality={m} compacto />
            </th>
          ))}
        </Cabecera>
        <Cuerpo>
          {categorias.map((c) => (
            <Fila key={c}>
              <Celda className="max-sm:pb-1">
                <ChipCategoria category={c} compacto />
              </Celda>
              {modalidades.map((m) => {
                const pct = pctDe(c, m);
                const mejor = pct !== undefined && pct === mejorEn(m);
                return (
                  <Celda key={m} etiqueta={SCORING[m].label}>
                    <span
                      data-chip="modalidad"
                      style={color(COLOR_DE_MODALIDAD[m])}
                      className="flex min-w-[6rem] flex-col gap-1 max-sm:w-1/2"
                    >
                      {pct === undefined ? (
                        <span className="text-[var(--ink-muted)]">—</span>
                      ) : (
                        <>
                          <span className="flex items-baseline gap-1.5 max-sm:justify-end">
                            <span
                              className={cn('font-mono tabular-nums', mejor && 'font-semibold')}
                            >
                              {pct}%
                            </span>
                            {mejor && (
                              <span className="rounded-full bg-[var(--nock-soft)] px-1.5 text-[11px] font-semibold text-[var(--ink)]">
                                mejor
                              </span>
                            )}
                          </span>
                          <Barra pct={pct} />
                        </>
                      )}
                    </span>
                  </Celda>
                );
              })}
            </Fila>
          ))}
        </Cuerpo>
      </Tabla>
    </Seccion>
  );
}

function Extremo({
  rotulo,
  b,
  testid,
}: {
  readonly rotulo: string;
  readonly b: BlancoTirado;
  readonly testid: string;
}) {
  const que = useContext(QueSeTiro).get(b.index);
  return (
    <div className="flex flex-col gap-1" data-testid={testid}>
      <dt className="text-xs text-[var(--ink-muted)]">{rotulo}</dt>
      <dd className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Blanco {b.index}</span>
        <ChipModalidad modality={b.modality} compacto />
        <span className="font-mono tabular-nums">{b.pct}%</span>
        {/* Su propio renglón (`basis-full`): un nombre largo no separa el % del blanco. */}
        {que && (
          <span className="basis-full min-w-0 break-words text-sm text-[var(--ink-muted)]">
            {que}
          </span>
        )}
      </dd>
    </div>
  );
}

/**
 * El más alto y el más bajo, con su número y su modalidad (`extremosDelRecorrido`, `SH-21`). Con
 * menos de dos tirados, nada. `de` nombra a quién: «El más fácil para Recurvo» (`FE-74`).
 */
function Extremos({
  blancos,
  de,
}: {
  readonly blancos: readonly PctDeBlanco[];
  readonly de?: string;
}) {
  const extremos = extremosDelRecorrido(blancos);
  if (!extremos) return null;
  const para = de ? ` para ${de}` : '';

  return (
    <dl className="grid gap-3 sm:grid-cols-2 sm:max-w-xl">
      <Extremo rotulo={`El más fácil${para}`} b={extremos.facil} testid="blanco-mas-facil" />
      <Extremo rotulo={`El más difícil${para}`} b={extremos.dificil} testid="blanco-mas-dificil" />
    </dl>
  );
}

/** La tabla con los datos del gráfico, para quien no lee gráficos. */
function DatosDeBlancos({ blancos }: { readonly blancos: readonly PctDeBlanco[] }) {
  const queSeTiro = useContext(QueSeTiro);
  return (
    <VerLosDatos>
      <table className="w-full max-w-sm border-collapse">
        <thead>
          <tr className="border-b text-left font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            <th scope="col" className="py-1 pr-2 font-medium">
              Blanco
            </th>
            <th scope="col" className="py-1 pr-2 font-medium">
              Modalidad
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-medium">
              %
            </th>
            <th scope="col" className="py-1 text-right font-medium">
              Tiraron
            </th>
          </tr>
        </thead>
        <tbody>
          {blancos.map((b) => (
            <tr key={b.index} className="border-b">
              <td className="py-1 pr-2 tabular-nums">{b.index}</td>
              <td className="py-1 pr-2">
                {SCORING[b.modality].label}
                {/* Qué se tiró, debajo: para asociar el número con lo que se recuerda. */}
                {queSeTiro.get(b.index) && (
                  <span className="block break-words text-xs text-[var(--ink-muted)]">
                    {queSeTiro.get(b.index)}
                  </span>
                )}
              </td>
              <td className="py-1 pr-2 text-right font-mono tabular-nums">
                {b.pct === null ? '—' : `${b.pct}%`}
              </td>
              <td className="py-1 text-right tabular-nums">{b.tiraron}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </VerLosDatos>
  );
}

/** 3. Qué blancos fueron fáciles y cuáles no (decisión 2: por número de blanco). */
function PorBlanco({ blancos }: { readonly blancos: readonly PctDeBlanco[] }) {
  if (blancos.every((b) => b.pct === null)) return null;
  return (
    <Seccion
      titulo="Cada blanco"
      bajada="El % promedio de todos los arqueros en cada blanco, por número de blanco."
      explicacion={<BlancoFacilODificil />}
      testid="est-blancos"
    >
      <GraficoDelRecorrido puntos={blancos} titulo="Promedio por blanco" />
      <Extremos blancos={blancos} />
      <DatosDeBlancos blancos={blancos} />
    </Seccion>
  );
}

const esCategoriaOVacia = (v: unknown): v is BowCategory | null =>
  v === null || BOW_CATEGORIES.some((c) => c === v);

/** 4. Lo mismo, por categoría, de a una (decisión 8). */
function PorCategoriaYBlanco({
  torneoId,
  grupos,
}: {
  readonly torneoId: string;
  readonly grupos: EstadisticasDelTorneo['porCategoriaYBlanco'];
}) {
  const [elegida, setElegida] = useFiltroRecordado<BowCategory | null>(
    `landing:torneo:${torneoId}:categoria`,
    null,
    esCategoriaOVacia,
  );
  const grupo = grupos.find((g) => g.category === elegida) ?? grupos[0];
  if (!grupo) return null;

  return (
    <Seccion
      titulo="Cada blanco, por categoría"
      bajada="El % promedio de una categoría en cada blanco."
      explicacion={<ComoSePromedia />}
      testid="est-por-categoria"
    >
      {grupos.length > 1 && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Categoría</legend>
          {grupos.map((g) => {
            const activa = g.category === grupo.category;
            return (
              <button
                key={g.category}
                type="button"
                aria-pressed={activa}
                onClick={() => setElegida(g.category)}
                data-chip="categoria"
                style={color(COLOR_DE_CATEGORIA[g.category])}
                className={cn(
                  'inline-flex min-h-[44px] items-center rounded-full border-2 px-1',
                  activa ? 'border-[color:var(--chip-actual)]' : 'border-transparent',
                )}
              >
                <ChipCategoria category={g.category} compacto />
              </button>
            );
          })}
        </fieldset>
      )}
      <p className="text-sm">
        {CATEGORY_INFO[grupo.category].label} ·{' '}
        <span className="tabular-nums">
          {grupo.arqueros} {grupo.arqueros === 1 ? 'arquero' : 'arqueros'}
        </span>
      </p>
      <GraficoDelRecorrido
        puntos={grupo.blancos}
        titulo={`Promedio de ${CATEGORY_INFO[grupo.category].label} por blanco`}
      />
      <Extremos blancos={grupo.blancos} de={CATEGORY_INFO[grupo.category].label} />
      <DatosDeBlancos blancos={grupo.blancos} />
    </Seccion>
  );
}

// ── Donas (de antes de la Fase 12) ───────────────────────────────────────────

/**
 * De qué estuvo hecho el torneo: modalidades y categorías, en dos donas.
 *
 * Los dos repartos salen de datos que **ya vienen en la respuesta**: los
 * blancos con su modalidad y los miembros de cada patrulla con su categoría.
 * No hizo falta tocar el backend.
 */
function DeQueEstuvoHecho({ torneo }: { readonly torneo: TorneoDetalle }) {
  const modalidades = distribucionDeModalidades(torneo.targets.map((b) => b.modality));

  // Las categorías salen de las patrullas: es donde está cada arquero con la
  // suya, y viene igual en un torneo en proceso que en uno publicado.
  const categorias = distribucionDeCategorias(
    torneo.patrols.flatMap((p) => p.members.map((m) => m.category)),
  );

  if (modalidades.length === 0 && categorias.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      {/* En presente si todavía no se jugó (`FE-43`). */}
      <h2 className="font-display text-h2">
        {torneo.status === 'publicado' ? 'De qué estuvo hecho' : 'De qué está hecho'}
      </h2>

      <div className="grid gap-6 sm:grid-cols-2">
        <GraficoDeTorta
          titulo="Modalidades"
          unidad="blancos"
          partes={modalidades.map((m) => ({
            clave: m.modality,
            etiqueta: SCORING[m.modality].label,
            pct: m.pct,
            count: m.count,
            color: COLOR_DE_MODALIDAD[m.modality],
          }))}
        />

        <GraficoDeTorta
          titulo="Categorías"
          unidad="arqueros"
          partes={categorias.map((c) => ({
            clave: c.category,
            etiqueta: CATEGORY_INFO[c.category].label,
            pct: c.pct,
            count: c.count,
            color: COLOR_DE_CATEGORIA[c.category],
          }))}
        />
      </div>
    </section>
  );
}
