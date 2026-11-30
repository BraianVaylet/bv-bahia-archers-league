/**
 * La pestaña «Estadísticas» de la página del torneo (`FE-57`, `FE-60`, Fase 12).
 *
 * Se carga **bajo demanda** (`React.lazy`): quien sólo mira los puntajes no baja los gráficos.
 * Las donas salen del detalle, que ya está; las estadísticas de puntaje, de
 * `GET /tournaments/:id/estadisticas` (`BE-37`), que se pide recién acá y sólo si el torneo está
 * publicado: antes no hay puntajes públicos.
 */

import {
  CATEGORY_INFO,
  distribucionDeCategorias,
  distribucionDeModalidades,
  SCORING,
} from '@bal/shared';
import { COLOR_DE_CATEGORIA, COLOR_DE_MODALIDAD, GraficoDeTorta } from '@bal/ui';
import type { TorneoDetalle } from './tipos.js';

export function PanelDeEstadisticas({ torneo }: { readonly torneo: TorneoDetalle }) {
  const publicado = torneo.status === 'publicado';
  return (
    <div className="flex flex-col gap-8">
      {!publicado && (
        <p className="rounded-[var(--radius-md)] border p-3 text-sm text-[var(--ink-muted)]">
          Las estadísticas de puntaje se ven cuando el torneo se publica.
        </p>
      )}
      <DeQueEstuvoHecho torneo={torneo} />
    </div>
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
