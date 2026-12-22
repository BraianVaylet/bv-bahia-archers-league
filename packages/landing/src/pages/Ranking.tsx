/**
 * Ranking de la liga, por categoría.
 *
 * Un solo modo desde el 2026-10-24: «mejor de N», el promedio de los N mejores
 * porcentajes de la temporada. `N` (`bestN`) lo manda el servidor
 * (`LEAGUE_BEST_N`) — nunca se escribe un «2» a fuego en esta pantalla. El
 * porcentaje es lo comparable entre torneos: cada recorrido multitarget tiene
 * un máximo distinto. El ranking «por posición» (puntos 5-4-3-2-1) se retiró
 * ese mismo día.
 *
 * Ver `docs/FUNCTIONAL.md` §5.2 · `docs/DOMAIN_WA.md` §9.
 */

import { type BowCategory, CATEGORY_INFO, etiquetaDeMejorDeN } from '@bal/shared';
import { esUnoDe, Pestañas, useFiltroRecordado, useTituloDePagina } from '@bal/ui';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Cabecera,
  Cargando,
  Celda,
  Cuerpo,
  clasesDeTarjeta,
  cn,
  Fallo,
  Fila,
  Screen,
  Tabla,
} from '../components/ui.js';
import { useRecurso } from '../lib/useRecurso.js';
import { handicapActivo, RUTA_DE_HANDICAP } from './handicap/activo.js';

interface Temporada {
  readonly id: string;
  readonly name: string;
  readonly status: string;
}

interface Entrada {
  readonly archerId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly tournamentsPlayed: number;
  readonly bestNormalizedPct: number;
  /** Promedio de los `bestN` mejores porcentajes. Lo deriva el servidor. */
  readonly bestNAvgPct: number;
  readonly position?: number;
  readonly tied?: boolean;
}

interface VistaDeRanking {
  readonly ranked: readonly Entrada[];
  readonly notYetEligible: readonly Entrada[];
}

interface CategoriaRankeada {
  readonly category: BowCategory;
  readonly general: VistaDeRanking;
  readonly femenino: VistaDeRanking;
  readonly masculino: VistaDeRanking;
}

const VISTAS = [
  { key: 'general', label: 'General' },
  { key: 'femenino', label: 'Femenino' },
  { key: 'masculino', label: 'Masculino' },
] as const;

type Vista = (typeof VISTAS)[number]['key'];

const esVista = esUnoDe(VISTAS.map((v) => v.key));

/**
 * Una sola tira de pestañas **arriba de todas las categorías**, no una por
 * tarjeta: elegís la vista una vez y se aplica a las ocho. Cada vista está
 * rankeada por separado desde el servidor (`BE-21`) — no es el general
 * filtrado, así que el puesto 1 de Femenino es realmente el puesto 1 de esa
 * pool, no "el primero del general que da la casualidad que es mujer".
 *
 * Desde `FE-56` usa las `Pestañas` de `@bal/ui`, las mismas que la página del
 * torneo. Es un filtro sobre la misma lista: sin paneles propios.
 */
function PestañasDeVista({
  vista,
  onElegir,
}: {
  readonly vista: Vista;
  readonly onElegir: (v: Vista) => void;
}) {
  return (
    <Pestañas
      etiqueta="Ver ranking"
      idBase="ranking"
      opciones={VISTAS.map((v) => ({ clave: v.key, texto: v.label }))}
      elegida={vista}
      onElegir={(clave) => onElegir(clave as Vista)}
      sinPaneles
    />
  );
}

/**
 * La medalla del podio.
 *
 * El emoji lleva su nombre como `aria-label`: un símbolo suelto no dice nada en
 * un lector de pantalla, y el número del puesto va al lado igual.
 * Ver `docs/DESIGN_SYSTEM.md` §10.
 */
/**
 * El puesto, en un círculo `--nock-soft` del 1 al 3 (`REF7-8`). Antes llevaba una medalla emoji:
 * el oro y el bronce son el amarillo y el naranja de las estacas (regla 8) y la dirección visual
 * evita los emoji. El número siempre va.
 */
function Puesto({
  puesto,
  empate,
}: {
  readonly puesto?: number | undefined;
  readonly empate?: boolean;
}) {
  const podio = puesto !== undefined && puesto <= 3;
  return (
    <span className="inline-flex items-center gap-1">
      <span
        {...(podio ? { 'data-podio': '' } : {})}
        className={cn(
          'inline-flex size-8 items-center justify-center rounded-full font-display text-lg font-bold',
          podio ? 'bg-[var(--nock-soft)]' : null,
        )}
      >
        {puesto}
      </span>
      {empate ? <span className="text-[var(--ink-muted)]">=</span> : null}
    </span>
  );
}

function FilaDeArquero({
  entrada,
  bestN,
}: {
  readonly entrada: Entrada;
  /** `LEAGUE_BEST_N`, del servidor: la etiqueta nunca escribe el N a fuego. */
  readonly bestN: number;
}) {
  return (
    <Fila data-testid={`fila-${entrada.lastName}`}>
      {/*
        Puesto y nombre encabezan la tarjeta y van sin etiqueta: son lo que
        identifica la fila, no un dato más.
      */}
      <Celda className="tabular-nums w-16 max-sm:w-auto max-sm:justify-start">
        <Puesto puesto={entrada.position} empate={entrada.tied === true} />
      </Celda>
      <Celda className="max-sm:justify-start max-sm:pb-1">
        <Link
          to={`/arqueros/${entrada.archerId}`}
          className="min-h-[44px] inline-flex items-center font-semibold hover:underline"
        >
          {entrada.lastName}, {entrada.firstName}
        </Link>
      </Celda>
      <Celda
        etiqueta={etiquetaDeMejorDeN(bestN)}
        enLinea
        className="text-right font-mono font-semibold"
      >
        {entrada.bestNAvgPct}%
      </Celda>
      {/*
        El mejor suelto es el récord personal de la temporada, aunque ya no
        ordene el ranking.
      */}
      <Celda etiqueta="Mejor" enLinea className="text-right font-mono text-[var(--ink-muted)]">
        {entrada.bestNormalizedPct}%
      </Celda>
    </Fila>
  );
}

export function RankingPage() {
  useTituloDePagina('Ranking');
  const [params, setParams] = useSearchParams();
  const [vista, setVista] = useFiltroRecordado<Vista>('landing:ranking:vista', 'general', esVista);

  const temporadas = useRecurso<{ seasons: Temporada[] }>('/seasons');
  const elegida =
    params.get('temporada') ??
    (temporadas.estado === 'listo' ? (temporadas.datos.seasons[0]?.id ?? null) : null);

  const ranking = useRecurso<{ bestN: number; categories: CategoriaRankeada[] }>(
    elegida ? `/rankings?seasonId=${elegida}` : null,
  );
  const bestN = ranking.estado === 'listo' ? ranking.datos.bestN : 2;

  return (
    <Screen>
      <div className="pt-6">
        <h1 className="font-display text-display font-bold">Ranking</h1>
        {/* `FE-66`: qué es. Cómo se arma ya lo explica el recuadro de cada vista, con el N real. */}
        <p className="pt-1 max-w-[640px] text-[var(--ink-muted)]">
          Cómo va cada categoría en la temporada que elijas.
        </p>
        {/* Módulo removible (Fase 16). */}
        {handicapActivo() && (
          <Link
            to={RUTA_DE_HANDICAP}
            className="inline-flex min-h-[44px] items-center font-medium text-[var(--nock-text)] underline underline-offset-2"
          >
            Conocé el hándicap, en prueba
          </Link>
        )}
      </div>

      {temporadas.estado === 'listo' && temporadas.datos.seasons.length > 0 && (
        <label className="flex items-center gap-2 text-sm min-w-0">
          Temporada
          <select
            aria-label="Temporada"
            value={elegida ?? ''}
            onChange={(e) => setParams({ temporada: e.target.value })}
            // Fondo y texto explícitos: un `select` nativo sin color propio sale ilegible en el
            // modo oscuro de Windows.
            //
            // `min-w-0 flex-1 max-w-full`: un `select` nativo toma el ancho de su opción más larga,
            // y una temporada de nombre largo hacía scrollear la página de costado a 320 px (lo
            // encontró el E2E de `TEST-4`). Acá se achica y la opción se corta con «…».
            className="min-w-0 flex-1 max-w-full min-h-[44px] px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)]"
          >
            {temporadas.datos.seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {temporadas.estado === 'listo' && temporadas.datos.seasons.length === 0 && (
        <p className="text-[var(--ink-muted)]">Todavía no hay temporadas cargadas.</p>
      )}

      {/* `FE-65`: también mientras llegan las temporadas; sin ellas no hay ranking que pedir, y la
          página quedaba en blanco. */}
      {ranking.estado === 'cargando' && (elegida || temporadas.estado === 'cargando') && (
        <Cargando texto="Cargando el ranking…" forma="tabla" filas={8} />
      )}
      {temporadas.estado === 'error' && <Fallo mensaje={temporadas.mensaje} />}
      {ranking.estado === 'error' && <Fallo mensaje={ranking.mensaje} />}

      {ranking.estado === 'listo' && ranking.datos.categories.length > 0 && (
        <PestañasDeVista vista={vista} onElegir={setVista} />
      )}

      {/*
        La explicación va **abierta**, no plegada: la primera vez que alguien
        ve este ranking necesita saber qué significan los números, no
        descubrir que hay una explicación escondida. Ver `docs/DOMAIN_WA.md` §9.1.
      */}
      {ranking.estado === 'listo' && ranking.datos.categories.length > 0 && (
        <section
          className={cn(
            clasesDeTarjeta({ nivel: 'transparente' }),
            'text-sm flex flex-col gap-2 text-[var(--ink-muted)]',
          )}
          data-testid="como-se-calcula-mejor-de-n"
        >
          <p>
            Es el <strong>promedio de los {bestN} mejores porcentajes</strong> que sacaste en la
            temporada. El porcentaje de un torneo es tu puntaje sobre el máximo posible de ese
            torneo, así que se pueden comparar fechas con recorridos distintos.
          </p>

          <p>
            Hacen falta al menos {bestN} {bestN === 1 ? 'torneo' : 'torneos'} para entrar: con menos
            no hay {bestN === 1 ? '' : 'suficientes porcentajes que '}promediar.
          </p>
        </section>
      )}

      {ranking.estado === 'listo' &&
        ranking.datos.categories.map((c) => (
          <section
            key={c.category}
            /*
              Cada categoría, dentro de su tarjeta.

              Sueltas y una debajo de la otra, ocho categorías se leen como una
              sola lista larga y el título de cada una se pierde entre las
              tablas. Con borde, se ve dónde empieza y dónde termina cada una —
              y sobre todo las vacías, que sin tarjeta parecen un renglón
              huérfano de la categoría de arriba.
            */
            className={cn(clasesDeTarjeta(), 'flex flex-col gap-2')}
            data-testid={`cat-${c.category}`}
          >
            <h2 className="text-h3">{CATEGORY_INFO[c.category].label}</h2>

            {c[vista].ranked.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">
                Nadie llegó todavía al mínimo de torneos en esta categoría.
              </p>
            ) : (
              <Tabla>
                <Cabecera>
                  <th className="py-1 pr-2 font-medium">#</th>
                  <th className="py-1 pr-2 font-medium">Arquero</th>
                  <th className="py-1 pr-2 font-medium text-right">{etiquetaDeMejorDeN(bestN)}</th>
                  <th className="py-1 font-medium text-right">Mejor</th>
                </Cabecera>
                <Cuerpo>
                  {c[vista].ranked.map((e) => (
                    <FilaDeArquero key={e.archerId} entrada={e} bestN={bestN} />
                  ))}
                </Cuerpo>
              </Tabla>
            )}

            {/* No se ocultan: esconderlos haría creer que se perdió su resultado. */}
            {c[vista].notYetEligible.length > 0 && (
              <details className="text-sm">
                <summary className="min-h-[44px] flex items-center cursor-pointer text-[var(--ink-muted)]">
                  {c[vista].notYetEligible.length} con menos de {bestN} torneos
                </summary>
                <p className="pb-2 text-[var(--ink-muted)]">
                  Para figurar en el ranking hacen falta al menos {bestN} torneos disputados. Sus
                  resultados están cargados y cuentan apenas lleguen.
                </p>
                <ul className="flex flex-col gap-1">
                  {c[vista].notYetEligible.map((e) => (
                    <li key={e.archerId} data-testid={`pendiente-${e.lastName}`}>
                      <Link
                        to={`/arqueros/${e.archerId}`}
                        className="underline min-h-[44px] inline-flex items-center"
                      >
                        {e.lastName}, {e.firstName}
                      </Link>{' '}
                      <span className="text-[var(--ink-muted)]">
                        — {e.tournamentsPlayed} {e.tournamentsPlayed === 1 ? 'torneo' : 'torneos'}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        ))}

      {ranking.estado === 'listo' && ranking.datos.categories.length === 0 && (
        <p className="text-[var(--ink-muted)]">
          Esta temporada todavía no tiene torneos publicados.
        </p>
      )}
    </Screen>
  );
}
