/**
 * Ficha histórica de un arquero (`FE-53`, decisiones 4 y 6 de la Fase 11).
 *
 * **Toda la carrera, no una temporada.** Arriba, lo que la resume: temporadas,
 * torneos, podios (1º-3º en su categoría) y las mejores marcas con el torneo
 * donde salieron. Después la evolución (general y por modalidad), cada
 * modalidad con sus anillos, cada torneo con un enlace a su tarjeta y, al
 * final, lo que mostraba la ficha hasta la Fase 11: el resumen de cada
 * temporada, que es lo que ordena el ranking. El ranking sigue enlazando acá.
 *
 * Un arquero **sin torneos publicados no tiene ficha**: el padrón del club no
 * se filtra hacia afuera.
 *
 * Ver `docs/FUNCTIONAL.md` §5.4.
 */

import {
  type BowCategory,
  CATEGORY_INFO,
  type FichaHistorica,
  formatearFecha,
  type Modality,
  medallaDe,
  SCORING,
} from '@bal/shared';
import {
  AbreviaturaDeAnillo,
  ChipCategoria,
  GraficoDeEvolucion,
  ROTULO_DE_ANILLO,
  useTituloDePagina,
} from '@bal/ui';
import { lazy, Suspense, useId, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QueEsElPorcentaje } from '../components/Explicaciones.js';
import { LeyendaDeAnillos } from '../components/LeyendaDeAnillos.js';
import { NoAplica } from '../components/NoAplica.js';
import {
  Cabecera,
  Cargando,
  Celda,
  Cuerpo,
  clasesDeTarjeta,
  Dato,
  ETIQUETA_DEL_PORCENTAJE,
  Fallo,
  Fila,
  Screen,
  Tabla,
} from '../components/ui.js';
import { useRecurso } from '../lib/useRecurso.js';
import { handicapActivo } from './handicap/activo.js';

/** Aparte: con el hándicap apagado, la ficha no lo baja (`FE-93`). */
const HandicapEnLaFicha = lazy(() =>
  import('./handicap/HandicapEnLaFicha.js').then((m) => ({ default: m.HandicapEnLaFicha })),
);

interface TemporadaDelArquero {
  readonly seasonId: string;
  readonly category: BowCategory;
  readonly tournamentsPlayed: number;
  readonly bestNormalizedPct: number;
  readonly bestRawScore: number;
  /** Promedio de los `bestN` mejores porcentajes: es lo que ordena el ranking. */
  readonly bestNAvgPct: number;
  /** Las `X` de la temporada (sólo 18 m y aire libre). */
  readonly totalX: number;
  /** 1er y 2do anillo acumulados (`SH-14`). Ver `docs/DOMAIN_WA.md` §1. */
  readonly totalFirstRing: number;
  readonly totalSecondRing: number;
  readonly totalM: number;
}

interface TorneoDelArquero {
  readonly tournamentId: string;
  /** Con esto se abre su tarjeta de puntajes. */
  readonly participantId: string;
  readonly name: string;
  readonly date: string;
  readonly category: BowCategory;
  /** Puesto en su categoría. */
  readonly position: number;
  readonly total: number;
  readonly maxPossibleScore: number;
  readonly pct: number;
}

interface Arquero {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  /** La de su último torneo. */
  readonly category: BowCategory;
  readonly ficha: FichaHistorica;
  /** Del más nuevo al más viejo. */
  readonly torneos: readonly TorneoDelArquero[];
  readonly seasons: readonly TemporadaDelArquero[];
}

const PODIOS = [
  { campo: 'oro', puesto: 1 },
  { campo: 'plata', puesto: 2 },
  { campo: 'bronce', puesto: 3 },
] as const;

/** Las tres medallas con su cantidad. Cada una con su nombre: el emoji nunca va solo. */
function Podios({ podios }: { readonly podios: FichaHistorica['podios'] }) {
  return (
    <div className="rounded-[var(--radius-md)] bg-[var(--surface-2)] px-3 py-2">
      <dt className="text-xs text-[var(--ink-muted)]">Podios</dt>
      <dd className="flex flex-wrap gap-x-3 text-lg font-semibold tabular-nums">
        {PODIOS.map(({ campo, puesto }) => {
          const medalla = medallaDe(puesto);
          return (
            <span key={campo} role="img" aria-label={`${podios[campo]} ${medalla?.nombre ?? ''}`}>
              <span aria-hidden="true">{medalla?.emoji}</span> {podios[campo]}
            </span>
          );
        })}
      </dd>
    </div>
  );
}

function PorModalidad({ ficha }: { readonly ficha: FichaHistorica }) {
  return (
    <section className="flex flex-col gap-2" data-testid="carrera-por-modalidad">
      <h2 className="font-display text-h2">Por modalidad</h2>
      {/* `FE-64`: qué es el porcentaje, plegado. */}
      <QueEsElPorcentaje />
      <Tabla>
        <Cabecera>
          <th className="py-1 pr-2 font-medium">Modalidad</th>
          <th className="py-1 pr-2 font-medium text-right">Blancos</th>
          <th className="py-1 pr-2 font-medium text-right">%</th>
          <th className="py-1 pr-2 font-medium text-right">Mejor %</th>
          <th className="py-1 pr-2 font-medium text-right">
            <AbreviaturaDeAnillo anillo="primero" />
          </th>
          <th className="py-1 pr-2 font-medium text-right">
            <AbreviaturaDeAnillo anillo="segundo" />
          </th>
          <th className="py-1 pr-2 font-medium text-right">X</th>
          <th className="py-1 font-medium text-right">M</th>
        </Cabecera>
        <Cuerpo>
          {ficha.porModalidad.map((m) => (
            <Fila key={m.modality}>
              <Celda className="max-sm:font-semibold max-sm:justify-start max-sm:pb-1">
                {SCORING[m.modality].label}
              </Celda>
              <Celda etiqueta="Blancos" enLinea className="text-right font-mono">
                {m.targets}
              </Celda>
              {/* De todos sus blancos de la modalidad, en todos los torneos. */}
              <Celda
                etiqueta={ETIQUETA_DEL_PORCENTAJE}
                enLinea
                className="text-right font-mono font-semibold"
              >
                {m.pct}%
              </Celda>
              <Celda etiqueta="Mejor %" enLinea className="text-right font-mono">
                {m.mejorPct}%
              </Celda>
              <Celda
                etiqueta={ROTULO_DE_ANILLO.primero.corto}
                enLinea
                className="text-right font-mono"
              >
                {m.firstRingCount}
              </Celda>
              <Celda
                etiqueta={ROTULO_DE_ANILLO.segundo.corto}
                enLinea
                className="text-right font-mono"
              >
                {m.secondRingCount}
              </Celda>
              <Celda etiqueta="X" enLinea className="text-right font-mono">
                {m.xCount === null ? <NoAplica /> : m.xCount}
              </Celda>
              <Celda etiqueta="M" enLinea className="text-right font-mono">
                {m.mCount}
              </Celda>
            </Fila>
          ))}
        </Cuerpo>
      </Tabla>
    </section>
  );
}

/**
 * La evolución en porcentaje, nunca en bruto: cada torneo tiene su máximo. General arriba;
 * debajo, la de una modalidad, con un selector si tiró más de una.
 */
function Evolucion({ ficha }: { readonly ficha: FichaHistorica }) {
  const modalidades = ficha.porModalidad.map((m) => m.modality);
  const [elegida, setElegida] = useState<Modality | undefined>(modalidades[0]);
  const idSelector = useId();
  const serie = elegida ? (ficha.evolucionPorModalidad[elegida] ?? []) : [];
  const aPuntos = (s: FichaHistorica['evolucion']) =>
    s.map((p) => ({ name: p.tournamentName, normalizedPct: p.pct }));

  if (ficha.evolucion.length < 2) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-h2">Evolución</h2>

      <div className="w-full max-w-xl" data-testid="evolucion-general">
        <p className="pb-1 text-sm text-[var(--ink-muted)]">% de cada torneo</p>
        <GraficoDeEvolucion puntos={aPuntos(ficha.evolucion)} />
      </div>

      <div className="flex w-full max-w-xl flex-col gap-2" data-testid="evolucion-por-modalidad">
        {modalidades.length > 1 ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={idSelector} className="text-sm font-medium">
              Modalidad
            </label>
            <select
              id={idSelector}
              value={elegida}
              onChange={(e) => setElegida(e.target.value as Modality)}
              className="min-h-[44px] max-w-56 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-base text-[var(--ink)]"
            >
              {modalidades.map((m) => (
                <option key={m} value={m}>
                  {SCORING[m].label}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="text-sm text-[var(--ink-muted)]">
            % en {elegida ? SCORING[elegida].label : ''}
          </p>
        )}
        {serie.length < 2 ? (
          <p className="text-sm text-[var(--ink-muted)]">
            Tiró esta modalidad en un solo torneo: todavía no hay evolución.
          </p>
        ) : (
          <GraficoDeEvolucion puntos={aPuntos(serie)} />
        )}
      </div>
    </section>
  );
}

function Torneos({ torneos }: { readonly torneos: readonly TorneoDelArquero[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-h2">Torneos</h2>
      <ul className="flex flex-col gap-2" data-testid="torneos-del-arquero">
        {torneos.map((t) => {
          const medalla = medallaDe(t.position);
          return (
            <li key={t.tournamentId} className={clasesDeTarjeta()}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <Link
                  to={`/torneos/${t.tournamentId}/participantes/${t.participantId}`}
                  className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-2"
                >
                  {t.name}
                </Link>
                <span className="tabular-nums">
                  <span className="font-display text-xl font-bold">{t.pct}%</span>
                  <span className="text-sm text-[var(--ink-muted)]">
                    {' '}
                    · {t.total} / {t.maxPossibleScore}
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-muted)]">
                <span>{formatearFecha(t.date)}</span>
                <span>· {CATEGORY_INFO[t.category].label}</span>
                <span>
                  · {t.position}º de su categoría
                  {medalla && (
                    <span role="img" aria-label={medalla.nombre} className="pl-1">
                      {medalla.emoji}
                    </span>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PorTemporada({ temporadas }: { readonly temporadas: readonly TemporadaDelArquero[] }) {
  if (temporadas.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-display text-h2">Por temporada</h2>
      {temporadas.map((s) => (
        <section
          key={s.seasonId}
          className="flex flex-col gap-3"
          data-testid={`temporada-${s.seasonId}`}
        >
          <h3 className="font-semibold">{CATEGORY_INFO[s.category].label}</h3>
          <dl className="grid gap-2 grid-cols-2 sm:grid-cols-4 lg:grid-cols-7">
            <Dato etiqueta="Torneos" valor={s.tournamentsPlayed} />
            {/* El que ordena el ranking va primero; el mejor suelto queda al
                lado porque es el récord que el arquero recuerda. */}
            <Dato etiqueta="Promedio" valor={`${s.bestNAvgPct}%`} />
            <Dato
              etiqueta="Mejor"
              valor={`${s.bestNormalizedPct}%`}
              detalle={`${s.bestRawScore} puntos`}
            />
            <Dato etiqueta={ROTULO_DE_ANILLO.primero.corto} valor={s.totalFirstRing} />
            <Dato etiqueta={ROTULO_DE_ANILLO.segundo.corto} valor={s.totalSecondRing} />
            <Dato etiqueta="X" valor={s.totalX} />
            {/* «M» y no «Emes»: es como se anota en la planilla. */}
            <Dato etiqueta="M" valor={s.totalM} />
          </dl>
        </section>
      ))}
    </section>
  );
}

export function ArcherPage() {
  const { id = '' } = useParams();
  const respuesta = useRecurso<{ archer: Arquero }>(`/archers/${id}`);
  useTituloDePagina(
    respuesta.estado === 'listo'
      ? `${respuesta.datos.archer.lastName}, ${respuesta.datos.archer.firstName}`
      : 'Arquero',
  );

  if (respuesta.estado === 'cargando') {
    return (
      <Screen>
        <Cargando texto="Cargando la ficha…" forma="detalle" />
      </Screen>
    );
  }

  if (respuesta.estado === 'error') {
    return (
      <Screen>
        <Fallo mensaje={respuesta.mensaje} />
        <Link to="/ranking" className="underline">
          Volver al ranking
        </Link>
      </Screen>
    );
  }

  const a = respuesta.datos.archer;
  const f = a.ficha;

  return (
    <Screen>
      <div className="pt-6">
        <Link to="/arqueros" className="inline-flex min-h-[44px] items-center text-sm underline">
          ← Arqueros
        </Link>
        <h1 className="font-display text-display font-bold">
          {a.lastName}, {a.firstName}
        </h1>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <ChipCategoria category={a.category} />
        </div>
      </div>

      <dl
        className="grid gap-2 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
        data-testid="datos-de-carrera"
      >
        <Dato etiqueta="Temporadas" valor={f.temporadas} />
        <Dato etiqueta="Torneos" valor={f.torneos} />
        <Podios podios={f.podios} />
        {f.mejorPct && (
          <Dato
            etiqueta="Mejor %"
            valor={`${f.mejorPct.pct}%`}
            detalle={f.mejorPct.tournamentName}
          />
        )}
        {f.mejorPuntaje && (
          <Dato
            etiqueta="Mejor puntaje"
            valor={f.mejorPuntaje.total}
            detalle={f.mejorPuntaje.tournamentName}
          />
        )}
      </dl>

      {handicapActivo() && (
        <Suspense fallback={null}>
          <HandicapEnLaFicha archerId={a.id} category={a.category} />
        </Suspense>
      )}

      <Evolucion ficha={f} />
      <PorModalidad ficha={f} />
      <Torneos torneos={a.torneos} />
      <PorTemporada temporadas={a.seasons} />

      <LeyendaDeAnillos modalidades={f.porModalidad.map((m) => m.modality)} />
    </Screen>
  );
}
