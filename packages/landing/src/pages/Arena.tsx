/**
 * Arena (`FE-82`, Fase 15): dos arqueros del mismo torneo, cara a cara.
 *
 * Dos selectores —«Arquero A» y «Arquero B»— y «Comparar». B lista sólo a los de la categoría de A
 * (decisión 1). La elección vive en la URL (`?a=&b=`, decisión 11): «Comparar» la escribe, el
 * «atrás» del navegador vuelve a la comparación anterior y el link se puede mandar.
 *
 * Sólo en torneos publicados (decisión 2): la tarjeta pública no existe antes.
 */

import {
  BOW_CATEGORIES,
  blancoABlanco,
  CATEGORY_INFO,
  compararEnArena,
  formatearFecha,
  laCarrera,
  puedenEnfrentarse,
} from '@bal/shared';
import { botonClases, useTituloDePagina } from '@bal/ui';
import { type FormEvent, useId, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Cargando, Fallo, Screen } from '../components/ui.js';
import { type Recurso, useRecurso } from '../lib/useRecurso.js';
import { BlancoABlanco } from './arena/BlancoABlanco.js';
import { CabeceraDelDuelo, Comparacion, type LadoEnPantalla } from './arena/Comparacion.js';
import { enArena, useDuelo } from './arena/datos.js';
import { FlechasLadoALado } from './arena/FlechasLadoALado.js';
import { LaCarrera } from './arena/LaCarrera.js';
import type { Resultado, TorneoDetalle } from './torneo/tipos.js';

type ArqueroDelTorneo = Resultado & { readonly id: string };

/** En una lista, «Pérez, Ana»: se busca por apellido. */
const nombreDe = (r: { readonly firstName: string; readonly lastName: string }) =>
  `${r.lastName}, ${r.firstName}`;

/** En una frase, «Ana Pérez»: con la coma, «Pérez, Ana ganó 1 blanco; Gómez, Ana, 1» no se lee. */
const nombreEnFrase = (r: { readonly firstName: string; readonly lastName: string }) =>
  `${r.firstName} ${r.lastName}`;

const CAMPO =
  'min-h-[44px] w-full px-3 text-base rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)]';

/** La URL pide un arquero que no se puede usar: se descarta con un aviso, sin error de página. */
function avisoDeLaUrl(
  arqueros: readonly ArqueroDelTorneo[],
  pedidoA: string | null,
  pedidoB: string | null,
  a: ArqueroDelTorneo | undefined,
  b: ArqueroDelTorneo | undefined,
): string | null {
  if (pedidoA && !a) return 'El arquero A del link no está en los resultados de este torneo.';
  if (pedidoB && !b) {
    const otro = arqueros.find((x) => x.id === pedidoB);
    if (otro && a && otro.category !== a.category) {
      return `${nombreDe(otro)} es de ${CATEGORY_INFO[otro.category].label}: Arena compara dentro de la misma categoría.`;
    }
    if (pedidoB === pedidoA) return 'Elegí a dos arqueros distintos.';
    if (a) return 'El arquero B del link no está en los resultados de este torneo.';
  }
  return null;
}

function Selectores({
  arqueros,
  inicialA,
  inicialB,
  onComparar,
}: {
  readonly arqueros: readonly ArqueroDelTorneo[];
  readonly inicialA: string;
  readonly inicialB: string;
  readonly onComparar: (a: string, b: string) => void;
}) {
  const id = useId();
  const [idA, setIdA] = useState(inicialA);
  const [idB, setIdB] = useState(inicialB);
  const a = arqueros.find((x) => x.id === idA);
  const opcionesB = a ? arqueros.filter((x) => x.category === a.category && x.id !== a.id) : [];
  const b = opcionesB.find((x) => x.id === idB);
  const listo = a !== undefined && b !== undefined && puedenEnfrentarse(a, b).ok;

  const elegirA = (nuevo: string) => {
    setIdA(nuevo);
    // Si A cambia de categoría, B ya no vale: se vacía (decisión 1).
    const nuevoA = arqueros.find((x) => x.id === nuevo);
    const actualB = arqueros.find((x) => x.id === idB);
    if (!nuevoA || !actualB || !puedenEnfrentarse(nuevoA, actualB).ok) setIdB('');
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (listo) onComparar(a.id, b.id);
  };

  const textoVacioDeB = !a
    ? 'Primero elegí al arquero A'
    : opcionesB.length === 0
      ? `Nadie más en ${CATEGORY_INFO[a.category].label}`
      : 'Elegí un arquero';

  return (
    <form
      onSubmit={enviar}
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      data-testid="selectores"
    >
      <div className="flex min-w-0 flex-col gap-1">
        {/* El label al lado y no envolviendo: si no, el nombre accesible suma el texto de las opciones. */}
        <label className="text-sm font-medium" htmlFor={`${id}-a`}>
          Arquero A
        </label>
        <select
          id={`${id}-a`}
          value={idA}
          onChange={(e) => elegirA(e.target.value)}
          className={CAMPO}
        >
          <option value="">Elegí un arquero</option>
          {BOW_CATEGORIES.map((c) => {
            const deLaCategoria = arqueros.filter((x) => x.category === c);
            if (deLaCategoria.length === 0) return null;
            return (
              <optgroup key={c} label={CATEGORY_INFO[c].label}>
                {deLaCategoria.map((x) => (
                  <option key={x.id} value={x.id}>
                    {nombreDe(x)}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        {/* El label al lado y no envolviendo: si no, el nombre accesible suma el texto de las opciones. */}
        <label className="text-sm font-medium" htmlFor={`${id}-b`}>
          Arquero B
        </label>
        <select
          id={`${id}-b`}
          value={b ? idB : ''}
          onChange={(e) => setIdB(e.target.value)}
          disabled={opcionesB.length === 0}
          className={CAMPO}
        >
          <option value="">{textoVacioDeB}</option>
          {opcionesB.map((x) => (
            <option key={x.id} value={x.id}>
              {nombreDe(x)}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" disabled={!listo} className={botonClases()}>
        Comparar
      </button>
    </form>
  );
}

/** «Compartir esta comparación»: la hoja del sistema si existe; si no, el link al portapapeles. */
function Compartir({ titulo }: { readonly titulo: string }) {
  const [copiado, setCopiado] = useState<'si' | 'no' | null>(null);
  const compartir = async () => {
    const url = window.location.href;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: titulo, url });
      } catch {
        // Cerrar la hoja de compartir no es un error.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiado('si');
    } catch {
      setCopiado('no');
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={() => void compartir()}
        className={botonClases({ variante: 'secundario' })}
      >
        Compartir esta comparación
      </button>
      <span role="status" className="text-sm text-[var(--ink-muted)]">
        {copiado === 'si' && 'Link copiado.'}
        {copiado === 'no' && 'No se pudo copiar: copiá la dirección de esta página.'}
      </span>
    </div>
  );
}

function Duelo({
  torneoId,
  torneo,
  a,
  b,
}: {
  readonly torneoId: string;
  readonly torneo: string;
  readonly a: ArqueroDelTorneo;
  readonly b: ArqueroDelTorneo;
}) {
  const duelo = useDuelo(torneoId, a.id, b.id, { a: nombreEnFrase(a), b: nombreEnFrase(b) });
  const titulo = tituloDelDuelo(a, b, torneo);

  if (duelo.error !== undefined) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Fallo mensaje={duelo.error} />
        <button
          type="button"
          onClick={() => void duelo.recargar()}
          className={botonClases({ variante: 'secundario' })}
        >
          Reintentar
        </button>
      </div>
    );
  }
  if (duelo.datos === undefined) {
    return <Cargando texto="Cargando las dos tarjetas…" forma="detalle" />;
  }

  const ladoA: LadoEnPantalla = {
    arquero: enArena(a.id, duelo.datos.a),
    tarjeta: duelo.datos.a,
    nombre: nombreEnFrase(a),
  };
  const ladoB: LadoEnPantalla = {
    arquero: enArena(b.id, duelo.datos.b),
    tarjeta: duelo.datos.b,
    nombre: nombreEnFrase(b),
  };
  const comparacion = compararEnArena(ladoA.arquero, ladoB.arquero);
  const blanco = blancoABlanco(ladoA.arquero, ladoB.arquero);
  return (
    <div
      // La cabecera del duelo es fija y mide ~11rem a 360 px: sin esto, el foco con Tab puede quedar debajo de
      // ella (WCAG 2.4.11). El `scroll-padding-top` global sólo cubre el encabezado del sitio.
      className="flex flex-col gap-6 [&_:is(a,button,summary,select,[tabindex])]:scroll-mt-48"
      data-testid="duelo"
    >
      <CabeceraDelDuelo a={ladoA} b={ladoB} comparacion={comparacion} />
      <Compartir titulo={titulo} />
      <Comparacion a={ladoA} b={ladoB} comparacion={comparacion} />
      <BlancoABlanco datos={blanco} a={ladoA} b={ladoB} />
      <LaCarrera datos={laCarrera(ladoA.arquero, ladoB.arquero)} a={ladoA} b={ladoB} />
      <FlechasLadoALado blancos={blanco.blancos} a={ladoA} b={ladoB} />
    </div>
  );
}

/** «Pérez vs. Gómez · 3ª fecha»: así se lee el link compartido (`FE-85`). */
function tituloDelDuelo(a: ArqueroDelTorneo, b: ArqueroDelTorneo, torneo: string): string {
  return `${a.lastName} vs. ${b.lastName} · ${torneo}`;
}

function tituloDeLaPagina(
  torneo: Recurso<{ tournament: TorneoDetalle }>,
  pedidoA: string | null,
  pedidoB: string | null,
): string {
  if (torneo.estado !== 'listo') return 'Arena';
  const t = torneo.datos.tournament;
  const a = t.results?.find((r): r is ArqueroDelTorneo => r.id === pedidoA);
  const b = t.results?.find((r): r is ArqueroDelTorneo => r.id === pedidoB);
  return a && b && puedenEnfrentarse(a, b).ok ? tituloDelDuelo(a, b, t.name) : `Arena · ${t.name}`;
}

export function ArenaPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const torneo = useRecurso<{ tournament: TorneoDetalle }>(
    `/tournaments/${encodeURIComponent(id)}`,
  );
  // El título se decide acá y no en `Duelo`: el efecto del padre corre después y lo pisaría.
  useTituloDePagina(tituloDeLaPagina(torneo, params.get('a'), params.get('b')));

  if (torneo.estado === 'cargando') {
    return (
      <Screen>
        <Cargando texto="Cargando el torneo…" forma="detalle" />
      </Screen>
    );
  }

  const volver = (
    <Link
      to={`/torneos/${encodeURIComponent(id)}`}
      className="inline-flex min-h-[44px] items-center text-sm underline"
    >
      ← {torneo.estado === 'listo' ? torneo.datos.tournament.name : 'Volver al torneo'}
    </Link>
  );

  if (torneo.estado === 'error') {
    return (
      <Screen>
        <div className="pt-6">{volver}</div>
        <Fallo mensaje={torneo.mensaje} />
      </Screen>
    );
  }

  const t = torneo.datos.tournament;
  const arqueros = (t.results ?? []).filter((r): r is ArqueroDelTorneo => r.id !== undefined);
  const pedidoA = params.get('a');
  const pedidoB = params.get('b');
  const a = arqueros.find((x) => x.id === pedidoA);
  const candidatoB = arqueros.find((x) => x.id === pedidoB);
  const b = a && candidatoB && puedenEnfrentarse(a, candidatoB).ok ? candidatoB : undefined;
  const aviso = avisoDeLaUrl(arqueros, pedidoA, pedidoB, a, b);

  const comparar = (nuevoA: string, nuevoB: string) => setParams({ a: nuevoA, b: nuevoB });

  return (
    <Screen>
      <div className="pt-6">
        {volver}
        <h1 className="font-display text-display font-bold">Arena</h1>
        <p className="pt-1 text-[var(--ink-muted)]">
          Dos arqueros de la misma categoría, cara a cara en {t.name} · {formatearFecha(t.date)}.
        </p>
      </div>

      {t.status !== 'publicado' || arqueros.length === 0 ? (
        <p data-testid="arena-sin-publicar">
          Arena se abre cuando el torneo está publicado: recién ahí hay tarjetas para comparar.
        </p>
      ) : (
        <>
          <Selectores
            // Otra URL (el «atrás» del navegador, un link) es otra elección: se vuelve a armar.
            key={`${a?.id ?? ''}-${b?.id ?? ''}`}
            arqueros={arqueros}
            inicialA={a?.id ?? ''}
            inicialB={b?.id ?? ''}
            onComparar={comparar}
          />
          {aviso && (
            <p
              role="status"
              className="text-sm text-[var(--ink-muted)]"
              data-testid="aviso-de-arena"
            >
              {aviso}
            </p>
          )}
          {a && b && <Duelo torneoId={id} torneo={t.name} a={a} b={b} />}
        </>
      )}
    </Screen>
  );
}
