/**
 * Hándicap (`FE-90`, `FE-91`, Fase 16). **Módulo removible**: la ruta existe sólo si el servidor lo
 * prende (`pages/handicap/activo.ts`).
 *
 * De lo simple a lo detallado: qué es, un ejemplo, los números de la liga y, al final, todas las
 * cuentas. La explicación no depende de la API: si falla, el error aparece sólo donde van las
 * tablas.
 *
 * Ver `docs/FUNCTIONAL.md` §5.7 y `docs/handicap/HANDICAP_V1.md`.
 */

import { PARAMETROS_V1, type RespuestaDeHandicapV1 } from '@bal/shared/handicap';
import { useTituloDePagina } from '@bal/ui';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Cargando, Fallo, Screen } from '../components/ui.js';
import { useRecurso } from '../lib/useRecurso.js';
import { ComoSeCalcula, ID_DE_COMO_SE_CALCULA } from './handicap/ComoSeCalcula.js';
import { ID_DE_QUE_HACE_FALTA } from './handicap/condiciones.js';
import { ExplicacionSimple } from './handicap/ExplicacionSimple.js';
import { HandicapDeCadaArquero } from './handicap/HandicapDeCadaArquero.js';
import { ResultadoDeLaFecha } from './handicap/ResultadoDeLaFecha.js';

const SECCIONES: readonly string[] = [ID_DE_COMO_SE_CALCULA, ID_DE_QUE_HACE_FALTA];

/**
 * Con el `#` de una de esas secciones en la dirección, baja **cuando las tablas ya están**:
 * antes, lo que llega después la empujaría fuera de la vista.
 */
function useBajarALaSeccion(listo: boolean) {
  const { hash } = useLocation();
  useEffect(() => {
    const id = hash.slice(1);
    if (!listo || !SECCIONES.includes(id)) return;
    const seccion = document.getElementById(id);
    seccion?.focus({ preventScroll: true });
    seccion?.scrollIntoView();
  }, [listo, hash]);
}

export function HandicapPage() {
  useTituloDePagina('Hándicap');
  const recurso = useRecurso<RespuestaDeHandicapV1>('/handicap/v1');
  useBajarALaSeccion(recurso.estado !== 'cargando');
  const parametros = recurso.estado === 'listo' ? recurso.datos.parametros : PARAMETROS_V1;

  return (
    <Screen>
      <div className="pt-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="font-display text-display font-bold">Hándicap</h1>
          <span className="rounded-[var(--radius-full)] border border-[var(--line-strong)] px-3 py-1 text-sm font-medium">
            En prueba
          </span>
        </div>
        <p className="max-w-[640px] pt-1 text-lg text-[var(--ink-muted)]">
          Puntos de ayuda para competir juntos, aunque tiremos con arcos distintos.
        </p>
      </div>

      <ExplicacionSimple parametros={parametros} />

      {recurso.estado === 'cargando' && (
        <Cargando texto="Cargando los hándicaps…" forma="tabla" filas={8} />
      )}
      {recurso.estado === 'error' && <Fallo mensaje={recurso.mensaje} />}
      {recurso.estado === 'listo' && (
        <>
          <HandicapDeCadaArquero datos={recurso.datos} />
          <ResultadoDeLaFecha datos={recurso.datos} />
        </>
      )}

      <ComoSeCalcula parametros={parametros} />
    </Screen>
  );
}
