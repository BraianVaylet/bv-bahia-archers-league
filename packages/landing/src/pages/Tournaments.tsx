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
  datosDelBlanco,
  distribucionDeModalidades,
  ESTADO_DE_TORNEO,
  formatearFecha,
  formatearMonto,
  LETRAS_DE_PATRULLA,
  type LetraDePatrulla,
  lugarEnLaPatrulla,
  type Modality,
  type ParteDeModalidad,
  rankByCategory,
  SCORING,
  type TournamentStatus,
} from '@bal/shared';
import {
  AbreviaturaDeAnillo,
  AnilloDeRecorrido,
  BadgeEstado,
  ChipCategoria,
  ChipModalidad,
  COLOR_DE_CATEGORIA,
  COLOR_DE_MODALIDAD,
  ICONO_DE_CATEGORIA,
  ICONO_DE_MODALIDAD,
  IconoChevron,
  idDePanel,
  idDePestaña,
  Pestañas,
  ROTULO_DE_ANILLO,
  RotuloDeSeccion,
  TarjetaDeTorneo,
  useTituloDePagina,
} from '@bal/ui';
import { type CSSProperties, lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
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
  ETIQUETA_DEL_PORCENTAJE,
  Fallo,
  Fila,
  FilaEnlazada,
  Screen,
  StakeChip,
  Tabla,
} from '../components/ui.js';
import { REFRESCO_EN_VIVO_MS, REFRESCO_LENTO_MS, useRecurso } from '../lib/useRecurso.js';
import type { BlancoDelTorneo, Resultado, TorneoDetalle } from './torneo/tipos.js';

/** Bajo demanda: los gráficos de «Estadísticas» no pesan en quien sólo mira los puntajes. */
const PanelDeEstadisticas = lazy(() =>
  import('./torneo/Estadisticas.js').then((m) => ({ default: m.PanelDeEstadisticas })),
);

interface TorneoResumen {
  readonly id: string;
  readonly name: string;
  readonly date: string;
  readonly status: TournamentStatus;
  readonly targetCount: number;
  readonly participantCount: number;
  readonly modalities?: readonly ParteDeModalidad[];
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
        {/* `FE-66`: qué hay en esta página. */}
        <p className="pt-1 max-w-[640px] text-[var(--ink-muted)]">
          Todas las fechas de la liga. Las publicadas tienen resultados y estadísticas; las que
          vienen, su convocatoria.
        </p>
      </div>

      {/* `FE-38`: lo que viene, arriba de todo. Sin próximas fechas no aparece. */}
      <ProximasFechas proximas={proximas} />

      {torneos.estado === 'cargando' && (
        <Cargando texto="Cargando los torneos…" forma="tarjetas" filas={6} />
      )}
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

/** Con id, la fila entera abre la tarjeta (`FE-58`); sin id (respuesta vieja en caché), no. */
function FilaDeResultado({
  torneoId,
  id,
  children,
}: {
  readonly torneoId: string;
  readonly id: string | undefined;
  readonly children: ReactNode;
}) {
  return id ? (
    <FilaEnlazada href={`/torneos/${torneoId}/participantes/${id}`}>{children}</FilaEnlazada>
  ) : (
    <Fila>{children}</Fila>
  );
}

/**
 * El nombre de la categoría con su ícono y su color (`FE-58`). El color va en el ícono, no en el
 * texto: el nombre se lee con el contraste de siempre, y el color no es lo único que la nombra.
 */
function TituloDeCategoria({ category }: { readonly category: BowCategory }) {
  const Glifo = ICONO_DE_CATEGORIA[category];
  const { claro, oscuro } = COLOR_DE_CATEGORIA[category];
  return (
    <h2 className="text-h3 flex items-center gap-2">
      {/* `--chip` / `--chip-oscuro`: el tema elige en CSS (`tokens.css`), como en los chips. */}
      <span
        data-chip="categoria"
        className="inline-flex text-[color:var(--chip-actual)]"
        style={{ '--chip': claro, '--chip-oscuro': oscuro } as CSSProperties}
      >
        <Glifo size={22} />
      </span>
      {CATEGORY_INFO[category].label}
    </h2>
  );
}

/**
 * Los anchos de las columnas de resultados (`FE-67`): **los mismos en todas las categorías**, así
 * las tablas quedan alineadas una debajo de la otra. El nombre se lleva lo que sobra y se corta con
 * «…» si no entra; las cifras tienen ancho fijo. La `X` aparece o no para todo el torneo, así que
 * todas las tablas tienen siempre las mismas columnas.
 */
function columnasDeResultados(conX: boolean): readonly string[] {
  return ['w-12', '', 'w-20', 'w-16', 'w-16', ...(conX ? ['w-12'] : []), 'w-12', 'w-20'];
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
  const columnas = columnasDeResultados(x.visible);

  return (
    <>
      {Object.entries(porCategoria).map(([category, entradas]) => (
        <section key={category} className="flex flex-col gap-2" data-testid={`podio-${category}`}>
          <TituloDeCategoria category={category as BowCategory} />

          <Tabla columnas={columnas}>
            <Cabecera>
              <th className="py-1 pr-2 font-medium">#</th>
              <th className="py-1 pr-2 font-medium">Arquero</th>
              <th className="py-1 pr-2 font-medium text-right">Puntaje</th>
              {/* Qué cuenta cada anillo lo explica la leyenda de abajo (`FE-49`). */}
              <th className="py-1 pr-2 font-medium text-right">
                <AbreviaturaDeAnillo anillo="primero" />
              </th>
              <th className="py-1 pr-2 font-medium text-right">
                <AbreviaturaDeAnillo anillo="segundo" />
              </th>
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
                <FilaDeResultado key={e.entry.participantId} torneoId={torneoId} id={e.entry.id}>
                  {/*
                    Puesto y nombre encabezan la tarjeta: son lo que identifica
                    la fila. Por eso van sin etiqueta —no hace falta decir
                    «Arquero» arriba de un apellido— y en una sola línea.
                  */}
                  <Celda className="tabular-nums w-10 max-sm:w-auto max-sm:font-semibold max-sm:justify-start">
                    {e.position}
                    {e.tied && <span className="text-[var(--ink-muted)]">=</span>}
                  </Celda>
                  <Celda className="max-sm:font-semibold max-sm:justify-start max-sm:pb-1 sm:overflow-hidden">
                    {/* Al tocar el nombre se abre la tarjeta del arquero: flecha
                        por flecha. Subrayado y de 44 px: se tiene que ver que
                        es un enlace y se tiene que poder tocar con guantes. */}
                    {/*
                      Pedido del autor (2026-12-01): la medalla al lado del nombre, fuera del enlace
                      y del recorte del nombre largo, para que siempre se vea entera.
                    */}
                    <span className="inline-flex max-w-full items-center gap-1.5">
                      {e.entry.id ? (
                        // `FE-67`: desde `sm` un nombre largo se corta con «…» para no correr las
                        // columnas; el entero queda en el `title`. En el celular, la tarjeta lo parte.
                        <Link
                          to={`/torneos/${torneoId}/participantes/${e.entry.id}`}
                          title={`${e.entry.lastName}, ${e.entry.firstName}`}
                          className="inline-flex items-center min-h-[44px] min-w-0 max-w-full underline underline-offset-2"
                        >
                          <span className="sm:truncate">
                            {e.entry.lastName}, {e.entry.firstName}
                          </span>
                        </Link>
                      ) : (
                        <span
                          title={`${e.entry.lastName}, ${e.entry.firstName}`}
                          className="block min-w-0 sm:truncate"
                        >
                          {e.entry.lastName}, {e.entry.firstName}
                        </span>
                      )}
                      <Medalla puesto={e.position} />
                    </span>
                  </Celda>

                  {/* Las seis cifras, cada una con su nombre al lado. */}
                  <Celda etiqueta="Puntaje" className="text-right font-mono font-semibold">
                    {e.entry.total}
                  </Celda>
                  <Celda
                    etiqueta={ROTULO_DE_ANILLO.primero.corto}
                    enLinea
                    className="text-right font-mono"
                  >
                    {e.entry.firstRingCount}
                  </Celda>
                  <Celda
                    etiqueta={ROTULO_DE_ANILLO.segundo.corto}
                    enLinea
                    className="text-right font-mono"
                  >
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
                  <Celda
                    etiqueta={ETIQUETA_DEL_PORCENTAJE}
                    enLinea
                    className="text-right font-mono"
                  >
                    {e.entry.normalizedPct}%
                  </Celda>
                </FilaDeResultado>
              ))}
            </Cuerpo>
          </Tabla>
        </section>
      ))}
    </>
  );
}

const ID_DE_PESTANAS = 'torneo';

/** Las tres pestañas (decisión 4). «Puntajes» sólo si hay resultados. */
const VISTAS_DE_TORNEO = [
  { clave: 'puntajes', texto: 'Puntajes' },
  // «Info» y no «Información»: a 360 px la fila suma Arena y las cuatro tienen que entrar.
  { clave: 'informacion', texto: 'Info' },
  { clave: 'estadisticas', texto: 'Estadísticas' },
] as const;

export function TournamentPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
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
        <Cargando texto="Cargando el torneo…" forma="detalle" />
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

  // Decisión 4: sin resultados (en curso, próxima fecha) no hay «Puntajes». Decisión 5: la
  // pestaña va en la URL; una que no existe cae en la primera.
  const vistas = VISTAS_DE_TORNEO.filter((v) => v.clave !== 'puntajes' || t.results);
  const conArena = t.status === 'publicado' && (t.results?.length ?? 0) > 1;
  const pedida = params.get('vista');
  const vista = vistas.find((v) => v.clave === pedida)?.clave ?? vistas[0]?.clave ?? 'informacion';
  // `replace`: cambiar de pestaña no apila historia, y «atrás» desde la tarjeta vuelve a esta.
  const elegir = (clave: string) =>
    setParams(
      (actuales) => {
        const nuevos = new URLSearchParams(actuales);
        nuevos.set('vista', clave);
        return nuevos;
      },
      { replace: true },
    );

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
          // `FE-61`: cada modalidad con su chip (ícono, color y nombre), como en la tarjeta del listado.
          <ul className="flex flex-wrap gap-x-3 gap-y-2 pt-2" data-testid="mezcla-de-modalidades">
            {modalidades.map((m) => (
              <li key={m.modality} className="inline-flex items-center gap-1.5 text-sm">
                <span className="tabular-nums text-[var(--ink-muted)]">{m.count} de</span>{' '}
                <ChipModalidad modality={m.modality} compacto />
              </li>
            ))}
          </ul>
        )}
        {t.description && <p className="pt-2">{t.description}</p>}
        <BotonPreinscripcion href={t.registrationUrl} className="pt-3" />
      </div>

      {/*
        Arena va en la misma fila que las pestañas, pero **fuera** del `tablist`: es otra página, no
        una vista del torneo. Adentro, las flechas la saltarían y el lector anunciaría una pestaña que
        navega. Misma piel que una pestaña sin elegir y un chevron que dice «lleva a otro lado».
        Sólo con resultados publicados (decisión 2 de la Fase 15).
      */}
      <div className="flex gap-2">
        <div className="min-w-0 flex-auto">
          <Pestañas
            etiqueta="Secciones del torneo"
            idBase={ID_DE_PESTANAS}
            opciones={vistas}
            elegida={vista}
            onElegir={elegir}
            ajustarAlTexto={conArena}
          />
        </div>
        {conArena && (
          <Link
            to={`/torneos/${encodeURIComponent(t.id)}/arena`}
            className="flex-auto min-w-0 min-h-[44px] px-1.5 text-sm sm:px-2 sm:text-base inline-flex items-center justify-center gap-1 rounded-[var(--radius-md)] border bg-[var(--surface)] border-[var(--line-strong)] hover:bg-[var(--surface-2)]"
            data-testid="acceso-arena"
          >
            <span className="truncate">Arena</span>
            {/* Debajo de 360 px no entra: el texto manda. */}
            <IconoChevron size={14} aria-hidden="true" className="shrink-0 max-[359px]:hidden" />
          </Link>
        )}
      </div>

      <div
        role="tabpanel"
        id={idDePanel(ID_DE_PESTANAS, vista)}
        aria-labelledby={idDePestaña(ID_DE_PESTANAS, vista)}
        className="flex flex-col gap-8"
      >
        {vista === 'puntajes' && t.results && (
          <>
            <Podios torneoId={t.id} resultados={t.results} x={columnaX(modalidadesDelRecorrido)} />
            <LeyendaDeAnillos modalidades={modalidadesDelRecorrido} />
          </>
        )}

        {vista === 'informacion' && (
          <>
            {enProceso && (
              <p
                className="rounded-[var(--radius-md)] border p-3 text-sm text-[var(--warn)]"
                data-testid="aviso-en-curso"
              >
                El torneo se está corriendo ahora. Los puntajes se publican cuando termina y el
                admin los revisa.
              </p>
            )}

            {proxima && (
              <p
                className="rounded-[var(--radius-md)] border p-3 text-sm text-[var(--ink-muted)]"
                data-testid="aviso-proxima"
              >
                La inscripción sigue abierta: la lista y las patrullas pueden cambiar hasta el día
                del torneo.
              </p>
            )}

            {proxima && <Inscriptos inscriptos={inscriptos} />}

            {inscriptos.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="font-display text-h2">Patrullas</h2>

                <ul className="flex flex-col gap-2">
                  {t.patrols.map((p) => (
                    <li
                      key={p.number}
                      className={clasesDeTarjeta()}
                      data-testid={`patrulla-${p.number}`}
                    >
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
                        {miembrosPorLetra(p.members).map(({ m, lugar }) => (
                          <li
                            key={`${m.lastName}-${m.firstName}`}
                            className="flex flex-col gap-0.5"
                          >
                            <div className="flex items-baseline gap-2 min-w-0">
                              {/* `FE-79`: la letra es el lugar del arquero (turno y lado). */}
                              {lugar && (
                                <span
                                  data-letra
                                  aria-hidden="true"
                                  className="grid h-7 w-7 shrink-0 place-self-center place-items-center rounded-[var(--radius-sm)] border-2 border-[var(--line-strong)] font-display font-extrabold leading-none"
                                >
                                  {lugar.letra}
                                </span>
                              )}
                              <span className="min-w-0 truncate">
                                {lugar && <span className="sr-only">Arquero {lugar.letra}: </span>}
                                {m.lastName}, {m.firstName}
                              </span>
                              <span className="shrink-0">
                                <ChipCategoria category={m.category} compacto />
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
          </>
        )}

        {vista === 'estadisticas' && (
          <Suspense fallback={<Cargando texto="Cargando las estadísticas…" forma="linea" />}>
            <PanelDeEstadisticas torneo={t} />
          </Suspense>
        )}
      </div>
    </Screen>
  );
}

// ── Piezas de la ficha del torneo ────────────────────────────────────────────

/** Las medallas del podio, por puesto (pedido del autor, 2026-12-01). */
const MEDALLA: Readonly<Record<number, string>> = { 1: '🏅', 2: '🥈', 3: '🥉' };

/**
 * La medalla de los tres primeros de una categoría, al lado del nombre: el podio se ve de un
 * vistazo. Un empate comparte el puesto (`rankByCategory`) y, con él, la medalla; el siguiente
 * salta (dos segundos y un cuarto, sin bronce). Decorativa: el puesto ya está en la columna `#`.
 */
function Medalla({ puesto }: { readonly puesto: number }) {
  const medalla = MEDALLA[puesto];
  if (!medalla) return null;
  return (
    <span data-medalla aria-hidden="true" className="shrink-0 leading-none">
      {medalla}
    </span>
  );
}

type MiembroDePatrulla = TorneoDetalle['patrols'][number]['members'][number];

/**
 * Los arqueros de una patrulla con su letra, de la `A` a la `D` (`FE-79`). Una próxima fecha no
 * trae unidad ni lado (`BE-29`): sin letra, quedan en el orden en que vinieron.
 */
function miembrosPorLetra(members: readonly MiembroDePatrulla[]) {
  const orden = (l: LetraDePatrulla | undefined) =>
    l === undefined ? LETRAS_DE_PATRULLA.length : LETRAS_DE_PATRULLA.indexOf(l);
  return members
    .map((m) => ({
      m,
      lugar: m.unit && m.position ? lugarEnLaPatrulla(m.unit, m.position) : null,
    }))
    .sort((a, b) => orden(a.lugar?.letra) - orden(b.lugar?.letra));
}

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
              <span className="shrink-0">
                <ChipCategoria category={m.category} compacto />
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
/** El ícono de la modalidad, en su color. Decorativo: el nombre va escrito al lado. */
function IconoDeModalidad({ modality }: { readonly modality: Modality }) {
  const Glifo = ICONO_DE_MODALIDAD[modality];
  return (
    <span className="inline-flex shrink-0 text-[color:var(--chip-actual)]">
      <Glifo size={14} />
    </span>
  );
}

function DatosDelBlanco({ blanco }: { readonly blanco: BlancoDelTorneo }) {
  const datos = datosDelBlanco(blanco);
  if (datos.length === 0) return null;
  return (
    // Renglones y no una lista: la caja ya es un ítem de la lista del recorrido.
    <div
      data-testid="datos-del-blanco"
      className="pt-1 text-[11px] leading-tight text-[var(--ink)] [overflow-wrap:anywhere]"
    >
      {datos.map((d) => (
        <p key={d}>{d}</p>
      ))}
    </div>
  );
}

function DiagramaDelRecorrido({ targets }: { readonly targets: readonly BlancoDelTorneo[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-h2">Recorrido</h2>

      <ol className="flex flex-wrap items-stretch gap-y-3" data-testid="diagrama-recorrido">
        {targets.map((b, i) => (
          <li key={b.index} className="flex items-stretch">
            {/* `FE-61`: el borde y el ícono, del color de la modalidad; el nombre, escrito igual. */}
            <div
              data-chip="modalidad"
              style={
                {
                  '--chip': COLOR_DE_MODALIDAD[b.modality].claro,
                  '--chip-oscuro': COLOR_DE_MODALIDAD[b.modality].oscuro,
                } as CSSProperties
              }
              className="w-24 rounded-[var(--radius-md)] border-2 border-[color:var(--chip-actual)] bg-[var(--surface)] p-2 text-center"
            >
              <p className="font-display text-xl font-bold tabular-nums leading-none">{b.index}</p>
              <p className="pt-1 flex items-center justify-center gap-1 text-xs text-[var(--ink-muted)] leading-tight">
                <IconoDeModalidad modality={b.modality} />
                {SCORING[b.modality].label}
              </p>
              <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                {b.arrows} {b.arrows === 1 ? 'flecha' : 'flechas'}
              </p>
              {/* `FE-70`: cara y distancia (campo) o animal (3D), cada uno en su renglón. */}
              <DatosDelBlanco blanco={b} />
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
