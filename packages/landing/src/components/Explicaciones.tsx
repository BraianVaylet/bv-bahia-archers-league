/**
 * Textos que explican cómo funciona la liga, para el arquero (`FE-66`, Fase 13).
 *
 * Viven acá y no en cada página porque se repiten: la portada y `/ranking` explican el ranking con
 * las mismas palabras. Lenguaje de club, sin fórmulas; la regla exacta está en
 * `docs/DOMAIN_WA.md` §9. **No dicen cuántos torneos promedia el ranking**: es configurable
 * (`LEAGUE_BEST_N`) y la página que lo sabe lo muestra con el dato real.
 */

import { MasInfo } from './MasInfo.js';

/** Cómo se arma el ranking de la temporada, plegado. */
export function ComoSeArmaElRanking({ className }: { readonly className?: string }) {
  return (
    <MasInfo rotulo="¿Cómo se arma el ranking?" {...(className ? { className } : {})}>
      <p>
        Cada fecha se mide en porcentaje: tu puntaje sobre el máximo que se podía hacer en esa
        fecha. Así se pueden comparar recorridos distintos, con más o menos blancos.
      </p>
      <p>
        El ranking promedia tus mejores porcentajes de la temporada. Pesa más tirar bien seguido que
        un solo día muy bueno. Para aparecer hace falta un mínimo de torneos disputados; mientras
        tanto, tus resultados quedan guardados y cuentan apenas llegues.
      </p>
    </MasInfo>
  );
}

// ── Cómo se leen los números (`FE-64`, Fase 13) ──────────────────────────────

/** Qué es el porcentaje de un arquero, con un ejemplo. */
export function QueEsElPorcentaje({
  className,
  variante,
}: {
  readonly className?: string;
  readonly variante?: 'enlace' | 'tarjeta';
}) {
  return (
    <MasInfo
      rotulo="¿Qué es el porcentaje?"
      {...(className ? { className } : {})}
      {...(variante ? { variante } : {})}
    >
      <p>
        Es el puntaje sobre el máximo que se podía hacer. Un 62 % quiere decir que, de cada 100
        puntos que se podían hacer en los blancos tirados, se hicieron 62.
      </p>
      <p>
        Se usa porque cada fecha tiene otra cantidad de blancos y de flechas: el puntaje bruto no
        sirve para comparar una fecha con otra, el porcentaje sí.
      </p>
    </MasInfo>
  );
}

/** Cómo se promedia el porcentaje de una modalidad o una categoría en el torneo. */
export function ComoSePromedia() {
  return (
    <MasInfo rotulo="¿Cómo se calcula?">
      <p>
        Primero se saca el porcentaje de cada arquero en esos blancos —de cada 100 puntos que podía
        hacer en los que tiró, cuántos hizo— y después se promedian. Cada arquero pesa lo mismo, y
        el que no terminó el recorrido no rinde de menos.
      </p>
      <p>Los arqueros sin puntaje en el torneo no entran.</p>
    </MasInfo>
  );
}

/** Qué quiere decir que un blanco fue fácil o difícil. */
export function BlancoFacilODificil() {
  return (
    <MasInfo rotulo="¿Cómo se lee?">
      <p>
        Cada barra es el porcentaje promedio de todos los que tiraron ese blanco. Una barra alta es
        un blanco fácil; una baja, uno difícil. Como es un porcentaje, se pueden comparar blancos de
        distinta modalidad.
      </p>
    </MasInfo>
  );
}

/** Qué es el promedio de la categoría y qué significa «▲ 8 puntos arriba». */
export function QueEsElPromedioDeLaCategoria({
  variante,
}: {
  readonly variante?: 'enlace' | 'tarjeta';
}) {
  return (
    <MasInfo rotulo="¿Qué es el promedio de la categoría?" {...(variante ? { variante } : {})}>
      <p>
        Es el promedio del porcentaje de los arqueros de tu categoría en este torneo, con vos
        incluido. Los que no sumaron puntos no entran.
      </p>
      <p>
        «▲ 8 puntos arriba» son 8 puntos de porcentaje: si el promedio es 62 %, hiciste 70 %. No son
        puntos de flecha.
      </p>
    </MasInfo>
  );
}

/** Por qué alguien no aparece en las estadísticas (`SH-19`). */
export const NOTA_SIN_PUNTAJE = 'Los arqueros sin puntaje no entran en las estadísticas.';
