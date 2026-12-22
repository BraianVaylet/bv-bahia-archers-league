/**
 * El hándicap de cada arquero (`FE-91`), del más bajo al más alto. Al abrir una fila se ven los
 * números de los que sale: es lo que permite rehacer la cuenta.
 */

import { SCORING } from '@bal/shared';
import type {
  HandicapDeArquero,
  NivelPorModalidad,
  RespuestaDeHandicapV1,
} from '@bal/shared/handicap';
import { ChipCategoria, IconoChevron } from '@bal/ui';
import { Link } from 'react-router-dom';
import { clasesDeTarjeta, cn } from '../../components/ui.js';
import {
  CLASES_DE_ENLACE,
  ID_DE_QUE_HACE_FALTA,
  mientrasTanto,
  noTiro,
  yaLaTiro,
} from './condiciones.js';
import { conUnDecimal, TABLAS } from './formato.js';

function Dato({ etiqueta, valor }: { readonly etiqueta: string; readonly valor: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4">
      <dt className="text-[var(--ink-muted)]">{etiqueta}</dt>
      <dd className="font-mono text-[13px] tabular-nums">{valor}</dd>
    </div>
  );
}

function Modalidad({ m }: { readonly m: NivelPorModalidad }) {
  const titulo = <h4 className="font-semibold">{SCORING[m.modality].label}</h4>;
  // Sin fechas propias, los números son de su categoría: mostrarlos como suyos confundiría.
  if (!yaLaTiro(m)) {
    return (
      <section data-testid={`modalidad-${m.modality}`} className="flex flex-col gap-1">
        {titulo}
        <p className="text-[var(--ink-muted)]">
          {noTiro([m.modality])}. {mientrasTanto(m)}
        </p>
      </section>
    );
  }
  return (
    <section data-testid={`modalidad-${m.modality}`} className="flex flex-col gap-1">
      {titulo}
      <dl className="flex flex-col gap-1">
        <Dato etiqueta="Media de su categoría" valor={conUnDecimal(m.mediaDeCategoria)} />
        <Dato etiqueta="Sus últimas fechas" valor={m.porcentajes.map(conUnDecimal).join(' · ')} />
        <Dato etiqueta="Su nivel" valor={conUnDecimal(m.nivel)} />
        <Dato etiqueta="Su hándicap" valor={conUnDecimal(m.handicap)} />
      </dl>
      {m.conTope && (
        <p className="text-[var(--ink-muted)]">
          El hándicap iba a subir más, pero lo frenó el tope por torneo.
        </p>
      )}
    </section>
  );
}

function Arquero({ a, minimo }: { readonly a: HandicapDeArquero; readonly minimo: number }) {
  return (
    <li data-testid={`handicap-${a.archerId}`} className="border-b last:border-b-0">
      <details className="group">
        <summary className="flex min-h-[56px] cursor-pointer items-center gap-3 px-3 py-2 hover:bg-[var(--surface-2)]">
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="min-w-0 font-semibold break-words">
              {a.lastName}, {a.firstName}
            </span>
            <ChipCategoria category={a.category} compacto />
            {a.provisorio && (
              <span className="text-sm text-[var(--ink-muted)]">
                {a.fechas} de {minimo} fechas
              </span>
            )}
          </span>
          <span className="shrink-0 font-mono text-lg font-semibold tabular-nums">
            {Math.round(a.handicap)}
          </span>
          <IconoChevron
            size={18}
            className="shrink-0 text-[var(--ink-muted)] transition-transform group-open:rotate-90 motion-reduce:transition-none"
          />
        </summary>
        <div className="flex max-w-[520px] flex-col gap-4 px-3 pb-3 text-sm">
          {a.modalidades.map((m) => (
            <Modalidad key={m.modality} m={m} />
          ))}
          {!a.modalidades.every(yaLaTiro) && (
            <a href={`#${ID_DE_QUE_HACE_FALTA}`} className={CLASES_DE_ENLACE}>
              Qué le falta para tener su hándicap
            </a>
          )}
          <p className="text-[var(--ink-muted)]">
            Son porcentajes de los puntos posibles, con el ajuste del día ya hecho.
          </p>
          <Link to={`/arqueros/${a.archerId}`} className={CLASES_DE_ENLACE}>
            Ver la ficha de {a.firstName}
          </Link>
        </div>
      </details>
    </li>
  );
}

export function HandicapDeCadaArquero({ datos }: { readonly datos: RespuestaDeHandicapV1 }) {
  if (datos.arqueros.length === 0) return null;

  return (
    <section aria-labelledby="handicap-arqueros" className="flex flex-col gap-4">
      <div>
        <h2 id="handicap-arqueros" className="text-h2">
          Hándicap de cada arquero
        </h2>
        <p className="pt-1 text-[var(--ink-muted)]">
          Más bajo es mejor. Tocá un nombre para ver de dónde sale.
        </p>
      </div>
      {TABLAS.map(({ clave, titulo }) => {
        const arqueros = datos.arqueros.filter((a) => a.tabla === clave);
        if (arqueros.length === 0) return null;
        return (
          <div key={clave} className="flex flex-col gap-2">
            <h3 className="text-h3">{titulo}</h3>
            <ul
              aria-label={titulo}
              className={cn(clasesDeTarjeta({ densidad: 'ninguna' }), 'overflow-hidden')}
            >
              {arqueros.map((a) => (
                <Arquero
                  key={`${a.archerId}-${a.category}`}
                  a={a}
                  minimo={datos.parametros.minimoDeFechas}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
