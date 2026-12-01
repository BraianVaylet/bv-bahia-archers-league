/**
 * La comparación de Arena en dos columnas (`FE-83`, Fase 15).
 *
 * **Un eje al medio** recorre toda la pantalla: A a la izquierda, B a la derecha, siempre (decisión
 * 7). Cada rótulo se apoya sobre el eje y, debajo, los dos valores lo flanquean. En el eje, una
 * flecha apunta al que quedó arriba; su valor va en negrita sobre una pastilla `--nock-soft`. Nunca
 * sólo color: flecha, negrita y una frase para el lector de pantalla («Mejor: Pérez»). Ningún color
 * de estaca ni de modalidad identifica a un arquero (regla 8).
 *
 * La grilla es la misma en todas las secciones: el rótulo arriba, a todo el ancho, y los valores
 * abajo. Así el rótulo no le roba ancho a los números: a 360 px cada valor tiene ~150 px.
 *
 * Quién quedó arriba lo decide `compararEnArena` (`@bal/shared`, regla 2), no este componente.
 */

import {
  type ArqueroEnArena,
  CATEGORY_INFO,
  type ClaveDeSeccion,
  type ComparacionEnArena,
  type FilaDeArena,
  type MejorEnArena,
  queSeTiroEnElBlanco,
  SCORING,
} from '@bal/shared';
import { ChipCategoria, IconoChevron, ROTULO_DE_ANILLO } from '@bal/ui';
import { QueEsElPorcentaje, QueEsElPromedioDeLaCategoria } from '../../components/Explicaciones.js';
import { LeyendaDeAnillos } from '../../components/LeyendaDeAnillos.js';
import { cn, ETIQUETA_DEL_PORCENTAJE } from '../../components/ui.js';
import type { TarjetaPublica } from '../../lib/tarjetaPublica.js';

export interface LadoEnPantalla {
  readonly arquero: ArqueroEnArena;
  readonly tarjeta: TarjetaPublica;
  /** «Ana Pérez»: para las frases y el lector de pantalla. */
  readonly nombre: string;
}

const TITULO_DE_SECCION: Readonly<Record<ClaveDeSeccion, string>> = {
  resumen: 'Resumen',
  categoria: 'Frente a su categoría',
  extremos: 'El más fácil y el más difícil',
  modalidad: 'Por modalidad',
};

function rotuloDe(f: FilaDeArena, categoria: string): string {
  switch (f.clave) {
    case 'puntaje':
      return 'Puntaje';
    case 'porcentaje':
      return ETIQUETA_DEL_PORCENTAJE;
    case 'maximo':
      return ROTULO_DE_ANILLO.primero.corto;
    case 'segundo':
      return ROTULO_DE_ANILLO.segundo.corto;
    case 'x':
      return 'X';
    case 'm':
      return 'M';
    case 'categoria':
      return `Puntos de % sobre el promedio de ${categoria}`;
    case 'facil':
      return 'Su blanco más fácil';
    case 'dificil':
      return 'Su blanco más difícil';
    case 'modalidad':
      return f.modality ? SCORING[f.modality].label : 'Modalidad';
  }
}

/** «57%», «+6.67», «12»; sin dato, «—». */
function valorDe(f: FilaDeArena, n: number | null): string {
  if (n === null) return '—';
  switch (f.clave) {
    case 'porcentaje':
    case 'facil':
    case 'dificil':
    case 'modalidad':
      return `${n}%`;
    case 'categoria':
      return n > 0 ? `+${n}` : `${n}`;
    default:
      return `${n}`;
  }
}

/** «Blanco 4 · Ciervo»: en el más fácil y el más difícil, de cuál se trata. */
function detalleDe(f: FilaDeArena, lado: LadoEnPantalla, cual: 'a' | 'b'): string | null {
  const index = f.blancos?.[cual];
  if (index === undefined || index === null) return null;
  const blanco = lado.tarjeta.targets?.find((b) => b.index === index);
  const que = blanco ? queSeTiroEnElBlanco(blanco) : '';
  return que ? `Blanco ${index} · ${que}` : `Blanco ${index}`;
}

function veredicto(mejor: MejorEnArena, a: LadoEnPantalla, b: LadoEnPantalla): string {
  if (mejor === 'a') return `Mejor: ${a.nombre}.`;
  if (mejor === 'b') return `Mejor: ${b.nombre}.`;
  if (mejor === 'empate') return 'Empate.';
  return 'Sin comparación: a uno le falta el dato.';
}

/** La marca sobre el eje: flecha hacia el que quedó arriba, «=» en un empate, nada sin dato. */
export function MarcaDelEje({ mejor }: { readonly mejor: MejorEnArena }) {
  if (mejor === 'a' || mejor === 'b') {
    return (
      <span
        className="relative z-[1] mx-auto grid size-7 place-items-center rounded-full bg-[var(--nock)] text-[var(--nock-ink)]"
        data-mejor={mejor}
      >
        <IconoChevron size={16} className={mejor === 'a' ? 'rotate-180' : undefined} />
      </span>
    );
  }
  return (
    <span className="relative z-[1] mx-auto grid size-7 place-items-center rounded-full border bg-[var(--bg)] text-sm font-semibold text-[var(--ink-muted)]">
      {mejor === 'empate' ? '=' : ''}
    </span>
  );
}

function Valor({
  texto,
  detalle,
  gano,
  lado,
}: {
  readonly texto: string;
  readonly detalle: string | null;
  readonly gano: boolean;
  readonly lado: 'a' | 'b';
}) {
  return (
    <span
      className={cn('flex min-w-0 flex-col', lado === 'a' ? 'items-end text-right' : 'items-start')}
    >
      <span
        className={cn(
          'rounded-full px-2.5 py-0.5 text-lg tabular-nums',
          gano ? 'bg-[var(--nock-soft)] font-bold text-[var(--ink)]' : 'font-medium',
        )}
      >
        {texto}
      </span>
      {detalle && (
        <span className="px-2.5 text-xs text-[var(--ink-muted)] [overflow-wrap:anywhere]">
          {detalle}
        </span>
      )}
    </span>
  );
}

function Fila({
  fila,
  a,
  b,
  categoria,
}: {
  readonly fila: FilaDeArena;
  readonly a: LadoEnPantalla;
  readonly b: LadoEnPantalla;
  readonly categoria: string;
}) {
  const rotulo = rotuloDe(fila, categoria);
  const textoA = valorDe(fila, fila.a);
  const textoB = valorDe(fila, fila.b);
  return (
    <li className="flex flex-col gap-1 py-2" data-clave={fila.clave} data-mejor={fila.mejor ?? ''}>
      <p className="sr-only">
        {rotulo}: {a.nombre} {textoA}, {b.nombre} {textoB}. {veredicto(fila.mejor, a, b)}
      </p>
      <div aria-hidden="true" className="flex flex-col gap-1">
        {/* El rótulo se apoya sobre el eje: lleva el fondo de la página para cortarlo. */}
        <span className="relative z-[1] mx-auto w-fit max-w-full bg-[var(--bg)] px-2 text-center text-xs text-[var(--ink-muted)]">
          {rotulo}
        </span>
        <div className="grid grid-cols-[1fr_1.75rem_1fr] items-center gap-2">
          <Valor
            texto={textoA}
            detalle={detalleDe(fila, a, 'a')}
            gano={fila.mejor === 'a'}
            lado="a"
          />
          <MarcaDelEje mejor={fila.mejor} />
          <Valor
            texto={textoB}
            detalle={detalleDe(fila, b, 'b')}
            gano={fila.mejor === 'b'}
            lado="b"
          />
        </div>
      </div>
    </li>
  );
}

/** La lista de filas con el eje dibujado al medio. Lo usa también el blanco a blanco. */
export const CLASES_DEL_EJE =
  'relative before:absolute before:inset-y-0 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-[var(--line-strong)]';

/**
 * Los dos nombres y el marcador, pegados arriba al bajar (debajo del encabezado del sitio, de
 * 64 px). El nombre se parte en renglones: nunca se corta con «…», es lo único que los distingue.
 */
export function CabeceraDelDuelo({
  a,
  b,
  comparacion,
}: {
  readonly a: LadoEnPantalla;
  readonly b: LadoEnPantalla;
  readonly comparacion: ComparacionEnArena;
}) {
  const { marcador } = comparacion;
  const total = marcador.a + marcador.b + marcador.empates;
  const nombre = (l: LadoEnPantalla, lado: 'a' | 'b') => (
    <p
      className={cn('min-w-0 [overflow-wrap:anywhere]', lado === 'a' ? 'text-right' : 'text-left')}
    >
      <span className="block font-display text-lg font-bold leading-tight">
        {l.tarjeta.archer.lastName}
      </span>
      <span className="block text-sm text-[var(--ink-muted)]">{l.tarjeta.archer.firstName}</span>
    </p>
  );
  return (
    <div
      className="sticky top-16 z-10 -mx-4 border-b bg-[color-mix(in_srgb,var(--bg)_94%,transparent)] px-4 py-3 backdrop-blur-[8px]"
      data-testid="cabecera-del-duelo"
    >
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3">
        {nombre(a, 'a')}
        <span className="pt-1 font-mono text-xs uppercase tracking-[0.08em] text-[var(--ink-muted)]">
          vs
        </span>
        {nombre(b, 'b')}
      </div>
      <p className="sr-only" data-testid="marcador-texto">
        {a.nombre} quedó arriba en {marcador.a} de {total} comparaciones; {b.nombre}, en{' '}
        {marcador.b}; {marcador.empates} {marcador.empates === 1 ? 'empate' : 'empates'}.
      </p>
      <div
        aria-hidden="true"
        className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-3 pt-2"
        data-testid="marcador"
      >
        <span className="text-right font-display text-3xl font-bold tabular-nums">
          {marcador.a}
        </span>
        <span className="text-center text-xs leading-tight text-[var(--ink-muted)]">
          quedó
          <br />
          arriba
        </span>
        <span className="font-display text-3xl font-bold tabular-nums">{marcador.b}</span>
        <span className="col-span-3 text-center text-xs text-[var(--ink-muted)]">
          {marcador.empates === 0
            ? 'Sin empates'
            : `${marcador.empates} ${marcador.empates === 1 ? 'empate' : 'empates'}`}{' '}
          · {total} comparaciones
        </span>
      </div>
    </div>
  );
}

export function Comparacion({
  a,
  b,
  comparacion,
}: {
  readonly a: LadoEnPantalla;
  readonly b: LadoEnPantalla;
  readonly comparacion: ComparacionEnArena;
}) {
  const category = a.tarjeta.archer.category;
  const categoria = CATEGORY_INFO[category].label;
  const modalidades = [...new Set(a.tarjeta.rows.map((f) => f.modality))];
  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-center">
        <ChipCategoria category={category} />
      </div>
      {comparacion.secciones.map((s) => (
        <section key={s.clave} className="flex flex-col gap-1" data-testid={`seccion-${s.clave}`}>
          <h2 className="font-semibold">{TITULO_DE_SECCION[s.clave]}</h2>
          <ul className={CLASES_DEL_EJE}>
            {s.filas.map((f) => (
              <Fila
                key={`${f.clave}-${f.modality ?? ''}`}
                fila={f}
                a={a}
                b={b}
                categoria={categoria}
              />
            ))}
          </ul>
          {s.clave === 'resumen' && (
            // `FE-64`: cómo se leen los números, una sola vez y no por columna.
            <div className="flex flex-col gap-2 pt-2">
              <QueEsElPorcentaje variante="tarjeta" />
              <LeyendaDeAnillos modalidades={modalidades} />
            </div>
          )}
          {s.clave === 'categoria' && (
            <div className="pt-2">
              <QueEsElPromedioDeLaCategoria variante="tarjeta" />
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
