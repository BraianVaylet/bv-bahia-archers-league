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
