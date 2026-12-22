/**
 * Cómo le fue a cada uno en una fecha, con su hándicap (`FE-91`).
 *
 * La fecha elegida va en la dirección (`?torneo=`), para poder compartirla. La más nueva ya vino con
 * la página; las demás se piden al elegirlas.
 */

import { formatearFechaCorta } from '@bal/shared';
import type {
  FilaDeHandicap,
  RespuestaDeHandicapV1,
  TorneoConHandicap,
} from '@bal/shared/handicap';
import { ChipCategoria } from '@bal/ui';
import { useSearchParams } from 'react-router-dom';
import {
  Cabecera,
  Cargando,
  Celda,
  Cuerpo,
  clasesDeTarjeta,
  cn,
  Fallo,
  Fila,
  Tabla,
} from '../../components/ui.js';
import { useRecurso } from '../../lib/useRecurso.js';
import { CLASES_DE_ENLACE, ID_DE_QUE_HACE_FALTA, porQueNoTienePuesto } from './condiciones.js';
import { conSigno, TABLAS } from './formato.js';

/** Sin historia propia ni de su categoría no hay con qué comparar. */
const oSinDatos = (n: number | null, escribir: (n: number) => string = String) =>
  n === null ? (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">sin datos</span>
    </>
  ) : (
    escribir(n)
  );

const NUMERO = 'text-right font-mono tabular-nums';

function FilaDeResultado({
  fila: f,
  conPuesto,
}: {
  readonly fila: FilaDeHandicap;
  readonly conPuesto: boolean;
}) {
  return (
    <Fila data-testid={`resultado-${f.participantId}`}>
      {conPuesto && (
        <Celda className="max-sm:justify-start font-display text-lg font-bold">
          <span className="inline-flex items-center gap-1">
            <span data-testid={`puesto-${f.participantId}`}>{f.puesto}</span>
            {f.empate && (
              <span className="text-[var(--ink-muted)]" title="Empate">
                =
              </span>
            )}
          </span>
        </Celda>
      )}
      <Celda className="max-sm:justify-start max-sm:pb-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 font-semibold break-words">
            {f.lastName}, {f.firstName}
          </span>
          <ChipCategoria category={f.category} compacto />
          {f.falta && (
            <span className="w-full text-sm text-[var(--ink-muted)]">
              {porQueNoTienePuesto(f.falta)}
            </span>
          )}
        </span>
      </Celda>
      <Celda etiqueta="Esperábamos" enLinea className={NUMERO}>
        {oSinDatos(f.esperado)}
      </Celda>
      <Celda etiqueta="Hizo" enLinea className={NUMERO}>
        {f.hizo}
      </Celda>
      <Celda etiqueta="Diferencia" enLinea className={NUMERO}>
        {oSinDatos(f.diferencia, conSigno)}
      </Celda>
      <Celda etiqueta="Ayuda" enLinea className={NUMERO}>
        {oSinDatos(f.ayuda, conSigno)}
      </Celda>
      <Celda etiqueta="Total" className={cn(NUMERO, 'text-base font-bold')}>
        {oSinDatos(f.total)}
      </Celda>
    </Fila>
  );
}

function TablaDeResultados({
  titulo,
  filas,
  conPuesto = true,
}: {
  readonly titulo: string;
  readonly filas: readonly FilaDeHandicap[];
  readonly conPuesto?: boolean;
}) {
  if (filas.length === 0) return null;
  const th = 'py-1 pr-2 font-medium';
  return (
    <div
      className={cn(
        clasesDeTarjeta(),
        'flex flex-col gap-2 max-sm:border-0 max-sm:bg-transparent max-sm:p-0',
      )}
    >
      <h3 className="text-h3">{titulo}</h3>
      <Tabla etiqueta={titulo}>
        <Cabecera>
          {conPuesto && <th className={th}>#</th>}
          <th className={th}>Arquero</th>
          <th className={cn(th, 'text-right')}>Esperábamos</th>
          <th className={cn(th, 'text-right')}>Hizo</th>
          <th className={cn(th, 'text-right')}>Diferencia</th>
          <th className={cn(th, 'text-right')}>Ayuda</th>
          <th className={cn(th, 'text-right')}>Total</th>
        </Cabecera>
        <Cuerpo>
          {filas.map((f) => (
            <FilaDeResultado key={f.participantId} fila={f} conPuesto={conPuesto} />
          ))}
        </Cuerpo>
      </Tabla>
    </div>
  );
}

function Resultado({
  torneo,
  minimo,
  esElUnico,
}: {
  readonly torneo: TorneoConHandicap;
  readonly minimo: number;
  readonly esElUnico: boolean;
}) {
  if (torneo.filas.every((f) => f.esperado === null)) {
    return (
      <p>
        Esta fue la primera fecha.{' '}
        {esElUnico
          ? 'Desde la próxima vas a ver acá cómo le fue a cada uno con su hándicap.'
          : 'Todavía no había con qué comparar.'}
      </p>
    );
  }

  const conPuesto = torneo.filas.filter((f) => f.puesto !== null);
  const sinPuesto = torneo.filas.filter((f) => f.puesto === null);
  return (
    <>
      <p className="text-[var(--ink-muted)]">
        Había {torneo.maximo} puntos en juego. La diferencia es lo que hizo menos lo que
        esperábamos.
      </p>
      {conPuesto.length === 0 && (
        <p>
          {sinPuesto.every((f) => f.falta?.fechas)
            ? `Todavía nadie llegó a ${minimo} fechas.`
            : 'Todavía nadie cumple las condiciones para tener puesto.'}
        </p>
      )}
      {TABLAS.map(({ clave, titulo }) => (
        <TablaDeResultados
          key={clave}
          titulo={titulo}
          filas={conPuesto.filter((f) => f.tabla === clave)}
        />
      ))}
      <TablaDeResultados
        titulo="Todavía no entran en la tabla"
        filas={sinPuesto}
        conPuesto={false}
      />
      {sinPuesto.length > 0 && (
        <a href={`#${ID_DE_QUE_HACE_FALTA}`} className={CLASES_DE_ENLACE}>
          Qué hace falta para tener puesto
        </a>
      )}
    </>
  );
}

export function ResultadoDeLaFecha({ datos }: { readonly datos: RespuestaDeHandicapV1 }) {
  const [params, setParams] = useSearchParams();
  const pedido = params.get('torneo') ?? datos.torneo?.id ?? '';
  const existe = datos.torneos.some((t) => t.id === pedido);
  const yaVino = datos.torneo?.id === pedido;
  const otro = useRecurso<RespuestaDeHandicapV1>(
    existe && !yaVino ? `/handicap/v1?torneo=${pedido}` : null,
  );
  const torneo = yaVino ? datos.torneo : otro.estado === 'listo' ? otro.datos.torneo : null;

  if (datos.torneos.length === 0) {
    return <p className="text-[var(--ink-muted)]">Todavía no hay fechas publicadas.</p>;
  }

  return (
    <section aria-labelledby="handicap-resultado" className="flex flex-col gap-4">
      <h2 id="handicap-resultado" className="text-h2">
        Resultado de cada fecha
      </h2>
      <label className="flex min-w-0 items-center gap-2 text-sm">
        Fecha
        <select
          aria-label="Fecha"
          value={existe ? pedido : ''}
          onChange={(e) => setParams({ torneo: e.target.value }, { preventScrollReset: true })}
          // Fondo y texto explícitos, y `min-w-0`: ver el selector de temporada del ranking.
          className="min-h-[44px] min-w-0 max-w-[420px] flex-1 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-base text-[var(--ink)]"
        >
          {!existe && <option value="">Elegí una fecha</option>}
          {datos.torneos.map((t) => (
            <option key={t.id} value={t.id}>
              {formatearFechaCorta(t.fecha)} · {t.nombre}
            </option>
          ))}
        </select>
      </label>

      {!existe && <Fallo mensaje="No encontramos esa fecha. Elegí otra de la lista." />}
      {existe && !yaVino && otro.estado === 'cargando' && (
        <Cargando texto="Cargando la fecha…" forma="tabla" filas={8} />
      )}
      {existe && !yaVino && otro.estado === 'error' && <Fallo mensaje={otro.mensaje} />}
      {torneo && (
        <Resultado
          torneo={torneo}
          minimo={datos.parametros.minimoDeFechas}
          esElUnico={datos.torneos.length === 1}
        />
      )}
    </section>
  );
}
