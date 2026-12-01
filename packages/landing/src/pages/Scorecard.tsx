/**
 * Tarjeta de puntajes de un arquero en un torneo publicado: cada flecha de
 * cada blanco.
 *
 * Es a donde lleva cada fila de los resultados. La landing **no calcula nada**:
 * el valor de cada flecha, el total de cada blanco y el general vienen del
 * servidor, que los deriva de los tokens con `@bal/shared`.
 *
 * Un torneo sin publicar no tiene tarjetas: el endpoint responde 404 y acá se ve
 * como cualquier recurso que no existe.
 *
 * Ver `docs/FUNCTIONAL.md` §5.3.
 */

import {
  type BlancoDescrito,
  type BowCategory,
  CATEGORY_INFO,
  type ComparacionConLaCategoria,
  conPromedioDeCategoria,
  formatearFecha,
  type Modality,
  queSeTiroEnElBlanco,
  type ResumenDeAnillos,
  type ResumenDeTarjeta,
  resumenDeTarjeta,
  SCORING,
  type TarjetaDePuntajes,
} from '@bal/shared';
import {
  AbreviaturaDeAnillo,
  ChipCategoria,
  ChipModalidad,
  GraficoDelRecorrido,
  ICONO_DE_CATEGORIA,
  ROTULO_DE_ANILLO,
  useTituloDePagina,
} from '@bal/ui';
import { Link, useParams } from 'react-router-dom';
import { QueEsElPorcentaje, QueEsElPromedioDeLaCategoria } from '../components/Explicaciones.js';
import { LeyendaDeAnillos } from '../components/LeyendaDeAnillos.js';
import { NoAplica } from '../components/NoAplica.js';
import {
  Cabecera,
  Cargando,
  Celda,
  Cuerpo,
  clasesDeTarjeta,
  cn,
  Dato,
  ETIQUETA_DEL_PORCENTAJE,
  Fallo,
  Fila,
  Screen,
  StakeChip,
  Tabla,
} from '../components/ui.js';
import { VerLosDatos } from '../components/VerLosDatos.js';
import { useRecurso } from '../lib/useRecurso.js';

interface Tarjeta extends TarjetaDePuntajes {
  readonly tournament: { readonly id: string; readonly name: string; readonly date: string };
  readonly archer: {
    readonly firstName: string;
    readonly lastName: string;
    readonly category: BowCategory;
    readonly stake: string;
  };
  readonly normalizedPct: number;
  readonly xCount: number;
  readonly mCount: number;
  /** 1er y 2do anillo del recorrido (`BE-32`/`BE-33`). */
  readonly firstRingCount: number;
  readonly secondRingCount: number;
  /** Blanco donde arrancó su patrulla: ordena el gráfico como se tiró (decisión 7). */
  readonly startTargetIndex: number;
  /** Contra su categoría (`BE-38`). Opcional: una respuesta vieja en caché no lo trae. */
  readonly categoria?: ComparacionConLaCategoria;
  /** El % de su categoría en cada blanco (`BE-42`): la línea del gráfico. Opcional, como el anterior. */
  readonly categoriaPorBlanco?: readonly { readonly index: number; readonly pct: number | null }[];
  /** Qué se tiró en cada blanco (animal, cara, descripción). Opcional: una respuesta vieja no lo trae. */
  readonly targets?: readonly (BlancoDescrito & {
    readonly index: number;
    readonly description?: string | null;
  })[];
}

/** «▲ 6.67 arriba», «▼ 3 abajo», «igual»: la diferencia en puntos de porcentaje, con palabras. */
function diferenciaConLaCategoria(pct: number, referencia: number | null): string {
  if (referencia === null) return '—';
  const diferencia = Math.round((pct - referencia) * 100) / 100;
  if (diferencia > 0) return `▲ ${diferencia} arriba`;
  if (diferencia < 0) return `▼ ${-diferencia} abajo`;
  return 'igual';
}

const COLUMNAS_DEL_RESUMEN = ['lg:grid-cols-5', 'lg:grid-cols-6', 'lg:grid-cols-7'] as const;

/** «▲ 8 puntos arriba», «▼ 1 punto abajo», «En el promedio» (decisión 9 de la Fase 12). */
function textoDeComparacion(c: ComparacionConLaCategoria): string {
  if (c.sentido === 'unico') return 'Único en su categoría';
  // `SH-19`: con 0 puntos no participó. El texto para el arquero lo afina `FE-64`.
  if (c.sentido === 'sin-puntaje') return 'Sin puntaje: no entra en el promedio';
  if (c.sentido === 'igual') return 'En el promedio';
  const puntos = Math.round(Math.abs(c.diferencia));
  const unidad = puntos === 1 ? 'punto' : 'puntos';
  return c.sentido === 'arriba' ? `▲ ${puntos} ${unidad} arriba` : `▼ ${puntos} ${unidad} abajo`;
}

/**
 * El promedio de su categoría en el torneo y si quedó arriba o abajo (`FE-62`).
 *
 * El sentido lo dicen la flecha y el texto; el color sólo acompaña: `--ok` arriba, gris abajo.
 * **Nunca rojo**: es color de estaca (regla 8), y quedar abajo del promedio no es un error.
 */
function DatoDeCategoria({
  category,
  comparacion,
}: {
  readonly category: BowCategory;
  readonly comparacion: ComparacionConLaCategoria;
}) {
  const Glifo = ICONO_DE_CATEGORIA[category];
  // Sin promedio que mostrar: único en su categoría, o sin puntaje y nadie más que sumó.
  const sinPromedio =
    comparacion.sentido === 'unico' ||
    (comparacion.sentido === 'sin-puntaje' && comparacion.arqueros === 0);
  return (
    <div
      className="rounded-[var(--radius-md)] bg-[var(--surface-2)] px-3 py-2"
      data-testid="promedio-de-categoria"
    >
      <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
        <Glifo size={14} className="shrink-0" />
        Promedio de {CATEGORY_INFO[category].label}
      </dt>
      <dd className="text-lg font-semibold tabular-nums">
        {sinPromedio ? '—' : `${comparacion.promedio}%`}
        <span
          className={cn(
            'block text-xs font-normal',
            comparacion.sentido === 'arriba' ? 'text-[var(--ok)]' : 'text-[var(--ink-muted)]',
          )}
        >
          {textoDeComparacion(comparacion)}
        </span>
      </dd>
    </div>
  );
}

type Flecha = NonNullable<TarjetaDePuntajes['rows'][number]['arrows']>[number];

const puntos = (n: number) => `${n} ${n === 1 ? 'punto' : 'puntos'}`;

/**
 * Una flecha: su token, y debajo lo que vale **sólo si el token no lo dice**.
 *
 * Una `X` vale 10 y una `M` vale 0: sin el valor al lado, quien no conoce la
 * notación no puede sumar lo que ve. Un `9` que vale 9 no necesita aclaración, y
 * repetirlo en cada caja sería ruido.
 *
 * Las cajas miden lo mismo con o sin aclaración, para que los totales de cada
 * renglón queden alineados. El nombre accesible dice las dos cosas con palabras.
 */
function CajaDeFlecha({ flecha }: { readonly flecha: Flecha }) {
  const aclara = flecha.token !== String(flecha.value);

  return (
    <li
      aria-label={`${flecha.token}, ${puntos(flecha.value)}`}
      className="min-w-[44px] h-11 px-2 grid place-content-center rounded-[var(--radius-md)] border bg-[var(--surface)] text-center font-mono font-semibold leading-none"
    >
      <span className="text-base font-semibold">{flecha.token}</span>
      {aclara && <span className="pt-0.5 text-xs text-[var(--ink-muted)]">{flecha.value}</span>}
    </li>
  );
}

function Blanco({
  fila,
  queSeTiro,
}: {
  readonly fila: TarjetaDePuntajes['rows'][number];
  /** «Ciervo», «Triple spot · Distancia desconocida»: para asociar el número con el recuerdo. */
  readonly queSeTiro?: string | null | undefined;
}) {
  return (
    <li
      className={cn(clasesDeTarjeta(), 'flex flex-col gap-2')}
      data-testid={`blanco-${fila.index}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-semibold">Blanco {fila.index}</span>
          <ChipModalidad modality={fila.modality as Modality} compacto />
        </div>

        <span className="shrink-0 tabular-nums">
          <span className="font-display text-xl font-bold">{fila.arrows ? fila.total : '—'}</span>
          <span className="text-sm text-[var(--ink-muted)]"> / {fila.maxTotal}</span>
        </span>
      </div>

      {/* Su propio renglón: un nombre largo se parte acá y no empuja el puntaje ni las flechas. */}
      {queSeTiro && (
        <p data-que-se-tiro className="-mt-1 break-words text-sm text-[var(--ink-muted)]">
          {queSeTiro}
        </p>
      )}

      {fila.arrows ? (
        <ol aria-label="Flechas" className="flex flex-wrap gap-1.5">
          {fila.arrows.map((flecha, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: las flechas se repiten (dos `10` iguales) y su lugar es lo único que las distingue
            <CajaDeFlecha key={`${fila.index}-${i}`} flecha={flecha} />
          ))}
        </ol>
      ) : (
        // No es un cero: a este arquero no se le cargó nada en este blanco.
        <p className="text-sm text-[var(--ink-muted)]">Sin puntaje</p>
      )}
    </li>
  );
}

/**
 * Cómo le fue en cada modalidad (`FE-51`). Sólo en torneos multitarget: con una
 * sola modalidad repetiría el resumen de arriba.
 *
 * Es la tabla de la landing: en el celular cada fila es una tarjeta con sus rótulos.
 */
function PorModalidad({ resumen }: { readonly resumen: ResumenDeTarjeta }) {
  const filas: { nombre: string; r: ResumenDeAnillos }[] = [
    { nombre: 'Recorrido', r: resumen.general },
    ...resumen.porModalidad.map((m) => ({ nombre: SCORING[m.modality].label, r: m })),
  ];

  return (
    <section className="flex flex-col gap-2" data-testid="por-modalidad">
      <h2 className="font-semibold">Por modalidad</h2>
      <Tabla>
        <Cabecera>
          <th className="py-1 pr-2 font-medium">Modalidad</th>
          <th className="py-1 pr-2 font-medium text-right">Puntaje</th>
          <th className="py-1 pr-2 font-medium text-right">%</th>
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
          {filas.map(({ nombre, r }) => (
            <Fila key={nombre}>
              <Celda className="max-sm:font-semibold max-sm:justify-start max-sm:pb-1">
                {nombre}
              </Celda>
              <Celda etiqueta="Puntaje" className="text-right font-mono font-semibold">
                {/* Un solo hijo: en la tarjeta del celular la celda reparte los hijos a los extremos. */}
                <span>
                  {r.total}
                  <span className="text-[var(--ink-muted)] font-normal"> / {r.maxPossible}</span>
                </span>
              </Celda>
              <Celda etiqueta={ETIQUETA_DEL_PORCENTAJE} enLinea className="text-right font-mono">
                {r.pct}%
              </Celda>
              <Celda
                etiqueta={ROTULO_DE_ANILLO.primero.corto}
                enLinea
                className="text-right font-mono"
              >
                {r.firstRingCount}
              </Celda>
              <Celda
                etiqueta={ROTULO_DE_ANILLO.segundo.corto}
                enLinea
                className="text-right font-mono"
              >
                {r.secondRingCount}
              </Celda>
              <Celda etiqueta="X" enLinea className="text-right font-mono">
                {r.xCount === null ? <NoAplica /> : r.xCount}
              </Celda>
              <Celda etiqueta="M" enLinea className="text-right font-mono">
                {r.mCount}
              </Celda>
            </Fila>
          ))}
        </Cuerpo>
      </Tabla>
    </section>
  );
}

/**
 * El gráfico del recorrido (decisión 7) y sus datos en una tabla plegada, para
 * quien no lee gráficos y porque el aqua del tema claro no llega a 3:1.
 */
function Recorrido({
  resumen,
  categoria,
  porBlanco,
}: {
  readonly resumen: ResumenDeTarjeta;
  /** El nombre de su categoría: rotula la línea y la columna (`FE-76`). */
  readonly categoria: string;
  readonly porBlanco: Tarjeta['categoriaPorBlanco'];
}) {
  if (resumen.evolucion.length === 0) return null;
  // `FE-76`: el promedio de su categoría en cada blanco, emparejado por número (`SH-22`).
  // Sin el dato (una respuesta vieja en caché), sin línea ni columnas.
  const puntos = conPromedioDeCategoria(resumen.evolucion, porBlanco ?? []).map((p) => ({
    ...p,
    ...(porBlanco ? { pctReferencia: p.pctCategoria } : {}),
  }));
  const rotulo = `Promedio de ${categoria}`;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">Cómo le fue blanco a blanco</h2>
      <p className="text-sm text-[var(--ink-muted)]">En el orden en que los tiró.</p>
      {/* `FE-59`: cada barra en el color de su modalidad. */}
      <GraficoDelRecorrido puntos={puntos} rotuloDeReferencia={rotulo} />
      <VerLosDatos>
        {/* Con las columnas de la categoría no entra a 360 px: scrollea la tabla, no la página. */}
        <div className="overflow-x-auto">
          <table className="w-full max-w-md border-collapse" data-testid="tabla-del-recorrido">
            <thead>
              <tr className="border-b text-left font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <th scope="col" className="py-1 pr-2 font-medium">
                  Blanco
                </th>
                <th scope="col" className="py-1 pr-2 font-medium">
                  Modalidad
                </th>
                <th scope="col" className="py-1 pr-2 font-medium text-right">
                  %
                </th>
                <th scope="col" className="py-1 pr-2 font-medium text-right">
                  Acumulado
                </th>
                {porBlanco && (
                  <>
                    <th scope="col" className="py-1 pr-2 font-medium text-right">
                      <abbr title={rotulo} className="no-underline">
                        {categoria}
                      </abbr>
                    </th>
                    <th scope="col" className="py-1 font-medium text-right">
                      Diferencia
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {puntos.map((p) => (
                <tr key={p.index} className="border-b last:border-b-0">
                  <th scope="row" className="py-1 pr-2 text-left font-normal tabular-nums">
                    {p.index}
                  </th>
                  <td className="py-1 pr-2">{SCORING[p.modality].label}</td>
                  <td className="py-1 pr-2 text-right font-mono">{p.pct}%</td>
                  <td className="py-1 pr-2 text-right font-mono">{p.pctAcumulado}%</td>
                  {porBlanco && (
                    <>
                      <td className="py-1 pr-2 text-right font-mono">
                        {p.pctCategoria === null ? '—' : `${p.pctCategoria}%`}
                      </td>
                      <td className="py-1 text-right font-mono whitespace-nowrap">
                        {diferenciaConLaCategoria(p.pct, p.pctCategoria)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </VerLosDatos>
    </section>
  );
}

export function ScorecardPage() {
  const { id = '', participantId = '' } = useParams();
  const resultado = useRecurso<{ scorecard: Tarjeta }>(
    `/tournaments/${encodeURIComponent(id)}/participants/${encodeURIComponent(participantId)}`,
  );
  useTituloDePagina(
    resultado.estado === 'listo'
      ? `Tarjeta de ${resultado.datos.scorecard.archer.lastName}, ${resultado.datos.scorecard.archer.firstName}`
      : 'Tarjeta de puntajes',
  );

  if (resultado.estado === 'cargando') {
    return (
      <Screen>
        <Cargando texto="Cargando la tarjeta…" forma="detalle" />
      </Screen>
    );
  }

  if (resultado.estado === 'error') {
    return (
      <Screen>
        <Fallo mensaje={resultado.mensaje} />
        <Link to={`/torneos/${encodeURIComponent(id)}`} className="underline">
          Volver al torneo
        </Link>
      </Screen>
    );
  }

  const t = resultado.datos.scorecard;
  const resumen = resumenDeTarjeta(t.rows, t.startTargetIndex);
  // Qué se tiró en cada blanco, por número. Una respuesta vieja sin `targets` no muestra nada.
  const queSeTiroDe = new Map((t.targets ?? []).map((b) => [b.index, queSeTiroEnElBlanco(b)]));
  const modalidades = [...new Set(t.rows.map((f) => f.modality))];
  const conX = modalidades.some((m) => SCORING[m].hasX);

  return (
    <Screen>
      <div className="pt-6">
        {/* Adonde se vino: la fila de los resultados. Es lo primero porque en un
            celular el botón «atrás» no siempre está a mano. */}
        <Link
          to={`/torneos/${encodeURIComponent(id)}`}
          className="inline-flex items-center min-h-[44px] text-sm underline"
        >
          ← {t.tournament.name}
        </Link>

        <h1 className="font-display text-display font-bold">
          {t.archer.lastName}, {t.archer.firstName}
        </h1>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <ChipCategoria category={t.archer.category} />
          <StakeChip stake={t.archer.stake} />
        </div>

        <p className="pt-2 text-[var(--ink-muted)]">{formatearFecha(t.tournament.date)}</p>
      </div>

      {/* En el celular, dos renglones —puntaje y porcentaje; anillos, X y M— y
          no cuatro: lo que se vino a ver son las flechas, y no tienen que quedar
          abajo de una pantalla de números. La X sólo si hubo 18 m o aire libre. */}
      <dl
        className={cn(
          'grid gap-2 grid-cols-2 sm:grid-cols-4',
          // Una columna por dato en escritorio: la X sólo si hubo 18 m o aire libre, el promedio
          // de la categoría sólo si la respuesta lo trae. Clases escritas enteras, para Tailwind.
          COLUMNAS_DEL_RESUMEN[(conX ? 1 : 0) + (t.categoria ? 1 : 0)],
        )}
        data-testid="resumen"
      >
        <Dato etiqueta="Puntaje" valor={t.total} detalle={`de ${t.maxTotal}`} />
        <Dato etiqueta="Porcentaje" valor={`${t.normalizedPct}%`} />
        <Dato etiqueta={ROTULO_DE_ANILLO.primero.corto} valor={t.firstRingCount} />
        <Dato etiqueta={ROTULO_DE_ANILLO.segundo.corto} valor={t.secondRingCount} />
        {conX && <Dato etiqueta="X" valor={t.xCount} />}
        <Dato etiqueta="M" valor={t.mCount} />
        {t.categoria && <DatoDeCategoria category={t.archer.category} comparacion={t.categoria} />}
      </dl>

      {/*
        `FE-64`: cómo se leen los números del resumen, plegado. Pedido del autor (2026-12-01): las
        tres juntas, debajo del resumen, con el diseño de la leyenda de anillos, que antes iba al pie.
      */}
      <div className="flex flex-col gap-2" data-testid="explicacion-del-resumen">
        <QueEsElPorcentaje variante="tarjeta" />
        {t.categoria && <QueEsElPromedioDeLaCategoria variante="tarjeta" />}
        <LeyendaDeAnillos modalidades={modalidades} />
      </div>

      {modalidades.length > 1 && <PorModalidad resumen={resumen} />}

      <Recorrido
        resumen={resumen}
        categoria={CATEGORY_INFO[t.archer.category].label}
        porBlanco={t.categoriaPorBlanco}
      />

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Flechas por blanco</h2>

        <ol className="flex flex-col gap-2">
          {t.rows.map((fila) => (
            <Blanco key={fila.index} fila={fila} queSeTiro={queSeTiroDe.get(fila.index)} />
          ))}
        </ol>
      </section>
    </Screen>
  );
}
