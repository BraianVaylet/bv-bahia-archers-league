/**
 * Listado y detalle de torneos.
 *
 * **Un torneo en proceso muestra las patrullas y el avance, nunca los
 * puntajes.** Es una regla del backend, no de la interfaz —el endpoint público
 * directamente no los manda— pero la pantalla lo dice, para que nadie crea que
 * la página está rota.
 *
 * Ver `docs/FUNCTIONAL.md` §5.3.
 */

import {
  type BowCategory,
  CATEGORY_INFO,
  distribucionDeCategorias,
  distribucionDeModalidades,
  ESTADO_DE_TORNEO,
  formatearFecha,
  formatearMonto,
  type Modality,
  type ParteDeModalidad,
  rankByCategory,
  SCORING,
  type TournamentStatus,
} from '@bal/shared';
import {
  AnilloDeRecorrido,
  BadgeEstado,
  COLOR_DE_CATEGORIA,
  COLOR_DE_MODALIDAD,
  GraficoDeTorta,
  RotuloDeSeccion,
  TarjetaDeTorneo,
  useTituloDePagina,
} from '@bal/ui';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BotonPreinscripcion } from '../components/BotonPreinscripcion.js';
import { LeyendaDeAnillos } from '../components/LeyendaDeAnillos.js';
import { type ProximaFecha, ProximasFechas } from '../components/portada/ProximasFechas.js';
import {
  Cabecera,
  Cargando,
  Celda,
  Cuerpo,
  clasesDeTarjeta,
  Dato,
  EnlaceInterno,
  Fallo,
  Fila,
  Screen,
  StakeChip,
  Tabla,
} from '../components/ui.js';
import { REFRESCO_EN_VIVO_MS, REFRESCO_LENTO_MS, useRecurso } from '../lib/useRecurso.js';

interface TorneoResumen {
  readonly id: string;
  readonly name: string;
  readonly date: string;
  readonly status: TournamentStatus;
  readonly targetCount: number;
  readonly participantCount: number;
  readonly modalities?: readonly ParteDeModalidad[];
}

interface Resultado {
  /**
   * La participación en este torneo: con esto se abre la tarjeta de puntajes.
   *
   * Opcional: una respuesta vieja en caché no lo trae, y el podio no puede
   * quedar roto por eso. Sin id, el nombre se muestra sin enlace.
   */
  readonly id?: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly total: number;
  readonly normalizedPct: number;
  /** 1er y 2do anillo: desempatan el podio (`SH-14`) y son sus columnas (`FE-50`). */
  readonly firstRingCount: number;
  readonly secondRingCount: number;
  /** Sólo dice algo si el torneo tiene blancos de 18 m o aire libre (decisión 8). */
  readonly xCount: number;
  readonly mCount: number;
}

interface TorneoDetalle {
  readonly id: string;
  readonly name: string;
  readonly date: string;
  readonly description: string;
  /** Link de pre-inscripción (`BE-27`). Opcional: una respuesta vieja en caché no lo trae. */
  readonly registrationUrl?: string | null;
  readonly status: TournamentStatus;
  readonly payment: { readonly required: boolean; readonly amount: number };
  readonly targets: readonly { index: number; modality: keyof typeof SCORING; arrows: number }[];
  readonly maxPossibleScore: number;
  /**
   * De una próxima fecha (`BE-29`) no vienen ni el estado ni el avance de la patrulla, ni la estaca
   * de cada miembro: la lista blanca es nombre, apellido y categoría.
   */
  readonly patrols: readonly {
    number: number;
    startTargetIndex: number;
    status?: TournamentStatus;
    targetsCompleted?: number;
    members: readonly {
      firstName: string;
      lastName: string;
      category: BowCategory;
      stake?: string;
    }[];
  }[];
  readonly results?: readonly Resultado[];
}

/** Los estados que el listado público muestra, en este orden: lo que está pasando, primero. */
const ESTADOS_PUBLICOS: readonly TournamentStatus[] = ['en_proceso', 'publicado'];

// ── Listado ──────────────────────────────────────────────────────────────────

export function TournamentsPage() {
  useTituloDePagina('Torneos');
  // `FE-41`: el listado se mantiene al día mientras se mira; ver `REFRESCO_EN_VIVO_MS`.
  const torneos = useRecurso<{ tournaments: TorneoResumen[] }>('/tournaments', {
    refrescarCadaMs: REFRESCO_EN_VIVO_MS,
  });
  const proximas = useRecurso<{ tournaments: ProximaFecha[] }>('/tournaments/upcoming', {
    refrescarCadaMs: REFRESCO_LENTO_MS,
  });

  return (
    <Screen>
      <div className="pt-6">
        <h1 className="font-display text-display font-bold">Torneos</h1>
      </div>

      {/* `FE-38`: lo que viene, arriba de todo. Sin próximas fechas no aparece. */}
      <ProximasFechas proximas={proximas} />

      {torneos.estado === 'cargando' && <Cargando />}
      {torneos.estado === 'error' && <Fallo mensaje={torneos.mensaje} />}

      {torneos.estado === 'listo' && torneos.datos.tournaments.length === 0 && (
        <p className="text-[var(--ink-muted)]">Todavía no hay torneos publicados.</p>
      )}

      {/*
        Un grupo por estado, en curso primero (`REF7-8`, `DISENO.md` §5.2), con su rótulo y su
        cantidad. La grilla pasa a dos columnas en tablet y a tres en escritorio.
      */}
      {torneos.estado === 'listo' &&
        ESTADOS_PUBLICOS.map((status) => {
          const delGrupo = torneos.datos.tournaments.filter((t) => t.status === status);
          if (delGrupo.length === 0) return null;
          return (
            <section key={status} className="flex flex-col gap-4">
              <RotuloDeSeccion
                titulo={ESTADO_DE_TORNEO[status].publico ?? ESTADO_DE_TORNEO[status].plural}
                cantidad={delGrupo.length}
              />
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {delGrupo.map((t) => (
                  <li key={t.id} className="grid">
                    <TarjetaDeTorneo
                      torneo={t}
                      href={`/torneos/${t.id}`}
                      publico
                      enlace={EnlaceInterno}
                    />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
    </Screen>
  );
}

// ── Detalle ──────────────────────────────────────────────────────────────────

/** Cómo se muestra la columna `X` según las modalidades del recorrido (decisión 8 de la Fase 11). */
interface ColumnaX {
  /** Hay al menos un blanco de 18 m o aire libre: si no, la `X` da siempre 0 y no se muestra. */
  readonly visible: boolean;
  /** Además hay campo o 3D: la `X` no cuenta esos blancos, y el encabezado lo aclara. */
  readonly conNota: boolean;
}

const NOTA_DE_LA_X = 'Sólo en los blancos de 18 m y aire libre';

function columnaX(modalidades: readonly Modality[]): ColumnaX {
  const conX = modalidades.filter((m) => SCORING[m].hasX).length;
  return { visible: conX > 0, conNota: conX > 0 && conX < modalidades.length };
}

function Podios({
  torneoId,
  resultados,
  x,
}: {
  readonly torneoId: string;
  readonly resultados: readonly Resultado[];
  readonly x: ColumnaX;
}) {
  // El mismo `rankByCategory` que usa el servidor al publicar: la landing no
  // reordena por su cuenta ni inventa un criterio de desempate.
  const conId = resultados.map((r, i) => ({
    ...r,
    participantId: String(i),
    archerId: String(i),
    stake: 'azul' as const,
  }));
  const porCategoria = rankByCategory(conId);

  return (
    <>
      {Object.entries(porCategoria).map(([category, entradas]) => (
        <section key={category} className="flex flex-col gap-2" data-testid={`podio-${category}`}>
          <h2 className="text-h3">{CATEGORY_INFO[category as BowCategory].label}</h2>

          <Tabla>
            <Cabecera>
              <th className="py-1 pr-2 font-medium">#</th>
              <th className="py-1 pr-2 font-medium">Arquero</th>
              <th className="py-1 pr-2 font-medium text-right">Puntaje</th>
              {/* Qué cuenta cada anillo lo explica la leyenda de abajo (`FE-49`). */}
              <th className="py-1 pr-2 font-medium text-right">1er anillo</th>
              <th className="py-1 pr-2 font-medium text-right">2do anillo</th>
              {x.visible && (
                <th className="py-1 pr-2 font-medium text-right">
                  {x.conNota ? (
                    <abbr title={NOTA_DE_LA_X} className="cursor-help">
                      X
                    </abbr>
                  ) : (
                    'X'
                  )}
                </th>
              )}
              <th className="py-1 pr-2 font-medium text-right">M</th>
              <th className="py-1 font-medium text-right">%</th>
            </Cabecera>
            <Cuerpo>
              {(entradas ?? []).map((e) => (
                <Fila key={e.entry.participantId}>
                  {/*
                    Puesto y nombre encabezan la tarjeta: son lo que identifica
                    la fila. Por eso van sin etiqueta —no hace falta decir
                    «Arquero» arriba de un apellido— y en una sola línea.
                  */}
                  <Celda className="tabular-nums w-10 max-sm:w-auto max-sm:font-semibold max-sm:justify-start">
                    {e.position}
                    {e.tied && <span className="text-[var(--ink-muted)]">=</span>}
                  </Celda>
                  <Celda className="max-sm:font-semibold max-sm:justify-start max-sm:pb-1">
                    {/* Al tocar el nombre se abre la tarjeta del arquero: flecha
                        por flecha. Subrayado y de 44 px: se tiene que ver que
                        es un enlace y se tiene que poder tocar con guantes. */}
                    {e.entry.id ? (
                      <Link
                        to={`/torneos/${torneoId}/participantes/${e.entry.id}`}
                        className="inline-flex items-center min-h-[44px] underline underline-offset-2"
                      >
                        {e.entry.lastName}, {e.entry.firstName}
                      </Link>
                    ) : (
                      `${e.entry.lastName}, ${e.entry.firstName}`
                    )}
                  </Celda>

                  {/* Las seis cifras, cada una con su nombre al lado. */}
                  <Celda etiqueta="Puntaje" className="text-right font-mono font-semibold">
                    {e.entry.total}
                  </Celda>
                  <Celda etiqueta="1er anillo" enLinea className="text-right font-mono">
                    {e.entry.firstRingCount}
                  </Celda>
                  <Celda etiqueta="2do anillo" enLinea className="text-right font-mono">
                    {e.entry.secondRingCount}
                  </Celda>
                  {x.visible && (
                    <Celda etiqueta="X" enLinea className="text-right font-mono">
                      {e.entry.xCount}
                    </Celda>
                  )}
                  <Celda etiqueta="M" enLinea className="text-right font-mono">
                    {e.entry.mCount}
                  </Celda>
                  <Celda etiqueta="%" enLinea className="text-right font-mono">
                    {e.entry.normalizedPct}%
                  </Celda>
                </Fila>
              ))}
            </Cuerpo>
          </Tabla>
        </section>
      ))}
    </>
  );
}

export function TournamentPage() {
  const { id = '' } = useParams();
  // Sólo uno en curso cambia mientras se mira: un publicado ya es definitivo.
  const [enCurso, setEnCurso] = useState(false);
  const torneo = useRecurso<{ tournament: TorneoDetalle }>(
    `/tournaments/${id}`,
    enCurso ? { refrescarCadaMs: REFRESCO_EN_VIVO_MS } : undefined,
  );
  const estado = torneo.estado === 'listo' ? torneo.datos.tournament.status : undefined;
  useEffect(() => setEnCurso(estado === 'en_proceso'), [estado]);
  useTituloDePagina(torneo.estado === 'listo' ? torneo.datos.tournament.name : 'Torneo');

  if (torneo.estado === 'cargando') {
    return (
      <Screen>
        <Cargando />
      </Screen>
    );
  }

  if (torneo.estado === 'error') {
    return (
      <Screen>
        <Fallo mensaje={torneo.mensaje} />
        <Link to="/torneos" className="underline">
          Volver a los torneos
        </Link>
      </Screen>
    );
  }

  const t = torneo.datos.tournament;
  const enProceso = t.status === 'en_proceso' || t.status === 'completado';
  // `FE-43`: una próxima fecha (`BE-29`). Inscriptos y patrullas, sin avance ni resultados.
  const proxima = t.status === 'sin_iniciar';
  const inscriptos = t.patrols.flatMap((p) => p.members);
  const modalidadesDelRecorrido = t.targets.map((b) => b.modality);
  const modalidades = distribucionDeModalidades(modalidadesDelRecorrido);

  return (
    <Screen>
      <div className="pt-6">
        <h1 className="font-display text-display font-bold">{t.name}</h1>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <EstadoChip status={t.status} />

          {/* Con `?.`: una respuesta vieja en caché sin el campo no puede dejar
              la ficha en blanco. Es una página pública. */}
          {t.payment?.required && (
            <span
              className="text-sm px-2.5 h-7 rounded-full bg-[var(--surface-2)] flex items-center"
              data-testid="inscripcion"
            >
              Inscripción {formatearMonto(t.payment.amount)}
            </span>
          )}
        </div>

        <p className="pt-2 text-[var(--ink-muted)]">{formatearFecha(t.date)}</p>

        {/* `FE-50`: lo que define el recorrido, en grande. Antes iba en la línea de la fecha. */}
        <dl className="grid grid-cols-2 gap-2 pt-3 sm:max-w-sm" data-testid="datos-del-recorrido">
          <Dato etiqueta="Blancos" valor={t.targets.length} />
          <Dato etiqueta="Puntaje máximo" valor={t.maxPossibleScore} />
        </dl>
        {modalidades.length > 1 && (
          <p className="pt-2 text-sm text-[var(--ink-muted)]" data-testid="mezcla-de-modalidades">
            {modalidades.map((m) => `${m.count} de ${SCORING[m.modality].label}`).join(' · ')}
          </p>
        )}
        {t.description && <p className="pt-2">{t.description}</p>}
        <BotonPreinscripcion href={t.registrationUrl} className="pt-3" />
      </div>

      {enProceso && (
        <p
          className="rounded-[var(--radius-md)] border p-3 text-sm text-[var(--warn)]"
          data-testid="aviso-en-curso"
        >
          El torneo se está corriendo ahora. Los puntajes se publican cuando termina y el admin los
          revisa.
        </p>
      )}

      {proxima && (
        <p
          className="rounded-[var(--radius-md)] border p-3 text-sm text-[var(--ink-muted)]"
          data-testid="aviso-proxima"
        >
          La inscripción sigue abierta: la lista y las patrullas pueden cambiar hasta el día del
          torneo.
        </p>
      )}

      {t.results && (
        <>
          <Podios torneoId={t.id} resultados={t.results} x={columnaX(modalidadesDelRecorrido)} />
          <LeyendaDeAnillos modalidades={modalidadesDelRecorrido} />
        </>
      )}

      {proxima && <Inscriptos inscriptos={inscriptos} />}

      {inscriptos.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-display text-h2">Patrullas</h2>

          <ul className="flex flex-col gap-2">
            {t.patrols.map((p) => (
              <li key={p.number} className={clasesDeTarjeta()} data-testid={`patrulla-${p.number}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">Patrulla {p.number}</span>
                  <span className="flex items-center gap-2 text-sm text-[var(--ink-muted)] tabular-nums">
                    {/* Una próxima fecha no tiene avance: se dice desde dónde arranca. */}
                    {p.targetsCompleted === undefined
                      ? `Arranca en el blanco ${p.startTargetIndex}`
                      : `${p.targetsCompleted} de ${t.targets.length} blancos`}
                    {/* El avance de un vistazo, con el dato real (§6.5): sólo en curso. */}
                    {t.status === 'en_proceso' ? (
                      <AnilloDeRecorrido
                        total={t.targets.length}
                        completados={p.targetsCompleted ?? 0}
                        // `startTargetIndex` es el número del blanco (1-based); el anillo
                        // cuenta posiciones en la lista.
                        inicio={Math.max(
                          t.targets.findIndex((b) => b.index === p.startTargetIndex),
                          0,
                        )}
                        tamaño={44}
                      />
                    ) : null}
                  </span>
                </div>

                <ul className="pt-1 flex flex-col gap-1 text-sm">
                  {/*
                  **Dos filas, no una.**

                  Nombre, categoría y estaca en línea no entran en un celular:
                  el nombre se truncaba a dos letras para hacerle lugar al chip
                  de estaca, y saber quién está en cada patrulla es justamente
                  para lo que se mira esta pantalla.

                  Arriba quién es y en qué categoría; abajo desde qué estaca
                  tira. `REF4-1` acortó las etiquetas y eso ya ayudó, pero
                  «Tradicional» más un nombre completo más el chip sigue sin
                  entrar a 320 px.
                */}
                  {p.members.map((m) => (
                    <li key={`${m.lastName}-${m.firstName}`} className="flex flex-col gap-0.5">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="min-w-0 truncate">
                          {m.lastName}, {m.firstName}
                        </span>
                        <span className="text-[var(--ink-muted)] shrink-0">
                          {CATEGORY_INFO[m.category].label}
                        </span>
                      </div>
                      {m.stake ? <StakeChip stake={m.stake} compacto /> : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      <DiagramaDelRecorrido targets={t.targets} />

      <DeQueEstuvoHecho torneo={t} />
    </Screen>
  );
}

/**
 * De qué estuvo hecho el torneo: modalidades y categorías, en dos donas.
 *
 * Va **al final**, después del recorrido. La ficha es larga y arranca por lo
 * que se busca —los resultados—; esto es la mirada de conjunto, que se lee
 * cuando ya se vio el detalle.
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

// ── Piezas de la ficha del torneo ────────────────────────────────────────────

/**
 * El estado del torneo, resaltado.
 *
 * **El color no va solo**: la etiqueta dice el estado con palabras. Un chip
 * verde y uno amarillo son el mismo chip para quien no distingue los dos.
 * Ver `docs/DESIGN_SYSTEM.md` §10.
 *
 * El texto y el color salen ahora de `ESTADO_DE_TORNEO`, en `@bal/shared`.
 * Estaban acá, con dos de los cuatro estados nada más, y otra vez en WAFA con
 * palabras distintas. `BadgeEstado` devuelve `null` para los estados que no se
 * muestran en público, que es lo que hacía este `if (!info)`.
 */
/**
 * Quiénes se anotaron hasta ahora en una próxima fecha (`FE-43`), por apellido, con su categoría.
 * Sale de las patrullas: es donde la API (`BE-29`) manda a cada inscripto.
 */
function Inscriptos({
  inscriptos,
}: {
  readonly inscriptos: readonly { firstName: string; lastName: string; category: BowCategory }[];
}) {
  const orden = [...inscriptos].sort(
    (a, b) =>
      a.lastName.localeCompare(b.lastName, 'es') || a.firstName.localeCompare(b.firstName, 'es'),
  );

  return (
    <section aria-labelledby="inscriptos" className="flex flex-col gap-2">
      <h2 id="inscriptos" className="font-display text-h2">
        Inscriptos <span className="tabular-nums">{inscriptos.length}</span>
      </h2>
      {orden.length === 0 ? (
        <p className="text-[var(--ink-muted)]">Todavía no hay inscriptos.</p>
      ) : (
        <ul className={clasesDeTarjeta({ densidad: 'ninguna' })}>
          {orden.map((m) => (
            <li
              key={`${m.lastName}-${m.firstName}`}
              className="flex items-baseline justify-between gap-3 px-4 py-2 border-b last:border-b-0"
            >
              {/* Sin `truncate`: saber quién se anotó es para lo que se mira esta lista. Un
                  nombre largo baja de renglón en vez de cortarse en «María V…». */}
              <span className="min-w-0 break-words">
                {m.lastName}, {m.firstName}
              </span>
              <span className="shrink-0 text-sm text-[var(--ink-muted)]">
                {CATEGORY_INFO[m.category].label}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EstadoChip({ status }: { readonly status: TournamentStatus }) {
  return <BadgeEstado status={status} publico />;
}

/**
 * El recorrido, como cajas encadenadas.
 *
 * Cada caja es un blanco con su número, su modalidad y sus flechas; la línea
 * entre cajas es el camino. La lista suelta que había antes no dejaba ver que
 * el recorrido **es una secuencia**, que es justo lo que hay que caminar.
 *
 * Las cajas van en grilla y no en una fila: catorce blancos en línea obligarían
 * a scrollear de costado, y la página nunca scrollea de costado.
 */
function DiagramaDelRecorrido({
  targets,
}: {
  readonly targets: readonly { index: number; modality: keyof typeof SCORING; arrows: number }[];
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-h2">Recorrido</h2>

      <ol className="flex flex-wrap items-stretch gap-y-3" data-testid="diagrama-recorrido">
        {targets.map((b, i) => (
          <li key={b.index} className="flex items-stretch">
            <div className="w-24 rounded-[var(--radius-md)] border bg-[var(--surface)] p-2 text-center">
              <p className="font-display text-xl font-bold tabular-nums leading-none">{b.index}</p>
              <p className="pt-1 text-xs text-[var(--ink-muted)] leading-tight">
                {SCORING[b.modality].label}
              </p>
              <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                {b.arrows} {b.arrows === 1 ? 'flecha' : 'flechas'}
              </p>
            </div>

            {/* El camino entre blancos. Decorativo: la secuencia ya la da el
                orden de la lista, que es lo que lee un lector de pantalla. */}
            {i < targets.length - 1 && (
              <span
                aria-hidden="true"
                className="w-4 self-center border-t-2 border-dashed border-[var(--ink-muted)] opacity-50"
              />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
