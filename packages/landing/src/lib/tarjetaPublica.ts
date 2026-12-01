/**
 * Lo que manda `GET /api/public/tournaments/:id/participants/:participantId`: la tarjeta de un
 * arquero en un torneo publicado (`tarjetaService.ts`). La usan la tarjeta y Arena (`FE-82`).
 * Aparte para que ninguna de las dos arrastre a la otra a su chunk.
 */

import type {
  BlancoDescrito,
  BowCategory,
  ComparacionConLaCategoria,
  TarjetaDePuntajes,
} from '@bal/shared';

export interface TarjetaPublica extends TarjetaDePuntajes {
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
