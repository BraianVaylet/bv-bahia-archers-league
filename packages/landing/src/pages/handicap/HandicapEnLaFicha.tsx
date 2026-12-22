/**
 * El hándicap en la ficha del arquero (`FE-93`): el general y el de cada modalidad. En tercera
 * persona, como el resto de la ficha, que es pública.
 *
 * Está de más que falle: si la API no responde, la ficha sigue entera.
 */

import { type BowCategory, CATEGORY_INFO, MODALITIES, SCORING } from '@bal/shared';
import type { FichaDeHandicapV1, HandicapDeArquero } from '@bal/shared/handicap';
import { Link } from 'react-router-dom';
import { Cargando } from '../../components/ui.js';
import { useRecurso } from '../../lib/useRecurso.js';
import { RUTA_DE_HANDICAP } from './activo.js';
import {
  CLASES_DE_ENLACE,
  faltanFechas,
  ID_DE_QUE_HACE_FALTA,
  mientrasTanto,
  noTiro,
  yaLaTiro,
} from './condiciones.js';

const CAJA = 'rounded-[var(--radius-md)] bg-[var(--surface-2)] px-3 py-2';
const NUMERO = 'font-display font-bold tabular-nums';

function UnaCategoria({
  h,
  minimo,
  conTitulo,
}: {
  readonly h: HandicapDeArquero;
  readonly minimo: number;
  readonly conTitulo: boolean;
}) {
  const niveles = MODALITIES.map((modality) => ({
    modality,
    nivel: h.modalidades.find((m) => m.modality === modality),
  }));
  const faltan = Math.max(0, minimo - h.fechas);
  const leFaltaAlgo = faltan > 0 || niveles.some(({ nivel }) => !nivel || !yaLaTiro(nivel));

  return (
    <div className="flex flex-col gap-2">
      {conTitulo && <h3 className="font-semibold">{CATEGORY_INFO[h.category].label}</h3>}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div
          data-testid="ficha-general"
          className="col-span-full rounded-[var(--radius-md)] bg-[var(--nock-soft)] px-3 py-2"
        >
          <dt className="text-sm">General</dt>
          <dd>
            <span className={`${NUMERO} text-display`}>{Math.round(h.handicap)}</span>
            {faltan > 0 && (
              <span className="block text-sm">{faltanFechas(faltan)} para entrar en la tabla.</span>
            )}
          </dd>
        </div>
        {niveles.map(({ modality, nivel }) => (
          <div key={modality} data-testid={`ficha-${modality}`} className={CAJA}>
            <dt className="text-xs text-[var(--ink-muted)]">{SCORING[modality].label}</dt>
            {nivel && yaLaTiro(nivel) ? (
              <dd className={`${NUMERO} text-xl`}>{Math.round(nivel.handicap)}</dd>
            ) : (
              <dd className="text-sm">
                <span className="block font-semibold">{noTiro([modality])}</span>
                <span className="block text-[var(--ink-muted)]">{mientrasTanto(nivel)}</span>
              </dd>
            )}
          </div>
        ))}
      </dl>
      {leFaltaAlgo && (
        <Link to={`${RUTA_DE_HANDICAP}#${ID_DE_QUE_HACE_FALTA}`} className={CLASES_DE_ENLACE}>
          Qué le falta
        </Link>
      )}
    </div>
  );
}

export function HandicapEnLaFicha({
  archerId,
  category,
}: {
  readonly archerId: string;
  /** La actual: va primero. */
  readonly category: BowCategory;
}) {
  const recurso = useRecurso<FichaDeHandicapV1>(`/handicap/v1/arqueros/${archerId}`);
  if (recurso.estado === 'listo' && recurso.datos.handicaps.length === 0) return null;

  return (
    <section aria-labelledby="ficha-handicap" className="flex flex-col gap-3">
      <div>
        <h2 id="ficha-handicap" className="font-display text-h2">
          Hándicap
        </h2>
        <p className="text-sm text-[var(--ink-muted)]">
          Más bajo es mejor. El general junta las modalidades: pesan más las que tuvieron más puntos
          en la última fecha.
        </p>
      </div>
      {recurso.estado === 'cargando' && (
        <Cargando texto="Cargando el hándicap…" forma="lista" filas={2} />
      )}
      {recurso.estado === 'error' && (
        <p className="text-[var(--ink-muted)]">No pudimos cargar el hándicap.</p>
      )}
      {recurso.estado === 'listo' && (
        <>
          {[...recurso.datos.handicaps]
            .sort((a, b) => Number(b.category === category) - Number(a.category === category))
            .map((h) => (
              <UnaCategoria
                key={h.category}
                h={h}
                minimo={recurso.datos.parametros.minimoDeFechas}
                conTitulo={recurso.datos.handicaps.length > 1}
              />
            ))}
          <Link to={RUTA_DE_HANDICAP} className={CLASES_DE_ENLACE}>
            Cómo funciona el hándicap
          </Link>
        </>
      )}
    </section>
  );
}
