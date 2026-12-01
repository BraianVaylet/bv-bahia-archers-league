/**
 * Los datos de Arena (`FE-82`): las dos tarjetas públicas, pedidas en paralelo.
 *
 * Arena no tiene ruta propia en el servidor (decisión 5 de la Fase 15): cada lado es la misma
 * tarjeta que abre la fila de «Puntajes», con su lista blanca. La comparación la hace `@bal/shared`.
 */

import { type Carga, useCarga } from '@bal/cliente';
import type { ArqueroEnArena, LadoDeArena } from '@bal/shared';
import { ApiError, cliente } from '../../lib/api.js';
import type { TarjetaPublica } from '../../lib/tarjetaPublica.js';

/** Lo que sabe de cada arquero la comparación: su tarjeta y su participación en el torneo. */
export function enArena(id: string, t: TarjetaPublica): ArqueroEnArena {
  return {
    id,
    category: t.archer.category,
    total: t.total,
    normalizedPct: t.normalizedPct,
    firstRingCount: t.firstRingCount,
    secondRingCount: t.secondRingCount,
    xCount: t.xCount,
    mCount: t.mCount,
    categoria: t.categoria ?? null,
    blancoDeInicio: t.startTargetIndex,
    rows: t.rows,
  };
}

/** Cuál de las dos tarjetas no llegó: la pantalla lo dice con el nombre (decisión 10). */
class FalloDeLado extends Error {
  constructor(
    readonly lado: LadoDeArena,
    readonly causa: unknown,
  ) {
    super(`No se pudo cargar el lado ${lado}`);
  }
}

export interface Duelo {
  readonly a: TarjetaPublica;
  readonly b: TarjetaPublica;
}

function pedirTarjeta(torneoId: string, id: string, lado: LadoDeArena, signal: AbortSignal) {
  return cliente
    .get<{ scorecard: TarjetaPublica }>(
      `/tournaments/${encodeURIComponent(torneoId)}/participants/${encodeURIComponent(id)}`,
      signal,
    )
    .then(
      (r) => r.scorecard,
      (e: unknown) => {
        throw new FalloDeLado(lado, e);
      },
    );
}

/**
 * Las dos tarjetas a la vez: ninguna espera a la otra. Si una falla, **no** se muestra media
 * comparación: el error dice de quién era la que no llegó.
 *
 * @param nombres Para el mensaje de error: «No se pudo cargar la tarjeta de Pérez, Ana».
 */
export function useDuelo(
  torneoId: string,
  idA: string,
  idB: string,
  nombres: Readonly<Record<LadoDeArena, string>>,
): Carga<Duelo> {
  return useCarga<Duelo>(
    async (signal) => {
      const [a, b] = await Promise.all([
        pedirTarjeta(torneoId, idA, 'a', signal),
        pedirTarjeta(torneoId, idB, 'b', signal),
      ]);
      return { a, b };
    },
    [torneoId, idA, idB],
    {
      mensajeDeError: (e) => {
        if (!(e instanceof FalloDeLado)) return 'No se pudo cargar la comparación.';
        const motivo =
          e.causa instanceof ApiError && e.causa.status === 404
            ? 'no está publicada'
            : 'no llegó: revisá la conexión';
        return `La tarjeta de ${nombres[e.lado]} ${motivo}.`;
      },
    },
  );
}
