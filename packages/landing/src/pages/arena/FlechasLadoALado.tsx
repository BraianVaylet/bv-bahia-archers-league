/**
 * Flechas lado a lado (`FE-87`, Fase 15): por cada blanco, las flechas de los dos en las dos
 * columnas, con el total de cada uno y la marca del que ganó ese blanco.
 *
 * Plegado por defecto: es el detalle fino, y desplegado son tantas tarjetas como blancos. Las cajas
 * son las de la tarjeta (`CajaDeFlecha`, 44 px, regla 9) y se parten en renglones: seis flechas de
 * aire libre no rompen la columna a 360 px. Separadas 4 px, las tres de 18 m entran en un renglón
 * (cada columna mide ~142 px). Quién ganó cada blanco lo dice `blancoABlanco`.
 */

import { type BlancoABlanco, queSeTiroEnElBlanco, SCORING } from '@bal/shared';
import { CajaDeFlecha } from '../../components/CajaDeFlecha.js';
import { cn } from '../../components/ui.js';
import { VerLosDatos } from '../../components/VerLosDatos.js';
import { CLASES_DEL_EJE, type LadoEnPantalla, MarcaDelEje } from './Comparacion.js';

type Fila = LadoEnPantalla['tarjeta']['rows'][number];

function Lado({
  fila,
  lado,
  gano,
  nombre,
}: {
  readonly fila: Fila | undefined;
  readonly lado: 'a' | 'b';
  readonly gano: boolean;
  readonly nombre: string;
}) {
  const tiro = fila?.arrows ?? null;
  return (
    <div
      className={cn('flex min-w-0 flex-col gap-1.5', lado === 'a' ? 'items-end' : 'items-start')}
    >
      <span
        className={cn(
          'rounded-full px-2.5 py-0.5 tabular-nums',
          gano ? 'bg-[var(--nock-soft)] font-bold' : 'font-medium',
        )}
      >
        <span className="font-display text-lg">{tiro ? fila?.total : '—'}</span>
        {fila && <span className="text-sm text-[var(--ink-muted)]"> / {fila.maxTotal}</span>}
      </span>
      {tiro ? (
        <ol
          aria-label={`Flechas de ${nombre}`}
          className={cn('flex flex-wrap gap-1', lado === 'a' ? 'justify-end' : 'justify-start')}
        >
          {tiro.map((flecha, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: las flechas se repiten (dos `10` iguales) y su lugar es lo único que las distingue
            <CajaDeFlecha key={`${lado}-${i}`} flecha={flecha} />
          ))}
        </ol>
      ) : (
        <p className="text-sm text-[var(--ink-muted)]">Sin puntaje</p>
      )}
    </div>
  );
}

export function FlechasLadoALado({
  blancos,
  a,
  b,
}: {
  readonly blancos: BlancoABlanco['blancos'];
  readonly a: LadoEnPantalla;
  readonly b: LadoEnPantalla;
}) {
  const filaDe = (l: LadoEnPantalla, index: number) =>
    l.tarjeta.rows.find((f) => f.index === index);
  return (
    <section className="flex flex-col gap-2" data-testid="flechas-lado-a-lado">
      <h2 className="font-semibold">Flechas por blanco</h2>
      <VerLosDatos texto="Ver las flechas de los dos" textoAbierto="Ocultar las flechas">
        <ol className={CLASES_DEL_EJE}>
          {blancos.map((x) => {
            const descrito = a.tarjeta.targets?.find((t) => t.index === x.index);
            const que = descrito ? queSeTiroEnElBlanco(descrito) : null;
            const veredicto =
              x.mejor === 'a'
                ? `Lo ganó ${a.nombre}.`
                : x.mejor === 'b'
                  ? `Lo ganó ${b.nombre}.`
                  : x.mejor === 'empate'
                    ? 'Empate.'
                    : 'Alguno no lo tiró.';
            return (
              <li
                key={x.index}
                className="flex flex-col gap-2 border-b py-3 last:border-b-0"
                data-testid={`flechas-blanco-${x.index}`}
                data-mejor={x.mejor ?? ''}
              >
                {/* El rótulo se apoya sobre el eje, como en el resto de Arena. */}
                <p className="relative z-[1] mx-auto w-fit max-w-full bg-[var(--bg)] px-2 text-center text-sm">
                  <span className="font-semibold">Blanco {x.index}</span>{' '}
                  <span className="text-[var(--ink-muted)]">· {SCORING[x.modality].label}</span>
                  {que && (
                    <span className="block break-words text-xs text-[var(--ink-muted)]">{que}</span>
                  )}
                  <span className="sr-only"> {veredicto}</span>
                </p>
                <div className="grid grid-cols-[1fr_1.75rem_1fr] items-start gap-2">
                  <Lado
                    fila={filaDe(a, x.index)}
                    lado="a"
                    gano={x.mejor === 'a'}
                    nombre={a.nombre}
                  />
                  <span aria-hidden="true" className="pt-0.5">
                    <MarcaDelEje mejor={x.mejor} />
                  </span>
                  <Lado
                    fila={filaDe(b, x.index)}
                    lado="b"
                    gano={x.mejor === 'b'}
                    nombre={b.nombre}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      </VerLosDatos>
    </section>
  );
}
