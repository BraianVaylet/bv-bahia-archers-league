/**
 * Cómo se nombran la cara, la distancia y el animal de un blanco (`FE-70`, Fase 13).
 *
 * La landing (diagrama del recorrido) y WAFL (cada blanco) dicen lo mismo con las mismas palabras:
 * sale de acá. Un dato de otra modalidad no se muestra aunque llegue —el servidor ya lo rechaza al
 * guardar (`SH-20`), pero un torneo viejo o una respuesta rara no tienen por qué romper la
 * pantalla—, y un torneo de antes, sin los campos, no muestra nada.
 *
 * Ver `docs/DOMAIN_WA.md` §1, «Cara, distancia y animal».
 */

import {
  CARA_DE_CAMPO_INFO,
  type CaraDeCampo,
  TIPO_DE_DISTANCIA_INFO,
  type TipoDeDistancia,
} from './constants.js';
import type { Modality } from './domain.js';

export interface BlancoDescrito {
  readonly modality: Modality;
  // `| undefined` explícito: las respuestas tipadas desde el API traen estos campos opcionales así.
  readonly cara?: CaraDeCampo | null | undefined;
  readonly tipoDeDistancia?: TipoDeDistancia | null | undefined;
  readonly animal?: { readonly nombre: string } | null | undefined;
}

/** Cada dato en su renglón, en el orden en que se lee al llegar al puesto. Vacío si no hay ninguno. */
export function datosDelBlanco(blanco: BlancoDescrito): string[] {
  if (blanco.modality === 'campo') {
    return [
      blanco.cara ? CARA_DE_CAMPO_INFO[blanco.cara].label : null,
      blanco.tipoDeDistancia ? TIPO_DE_DISTANCIA_INFO[blanco.tipoDeDistancia].label : null,
    ].filter((d): d is string => d !== null);
  }
  if (blanco.modality === '3d' && blanco.animal) return [blanco.animal.nombre];
  return [];
}

/**
 * Qué se tiró en un blanco, en una línea: «Ciervo», «Triple spot · Distancia desconocida · Bajada
 * larga» (pedido del autor, 2026-12-01). Sirve para que el arquero asocie el número de blanco con lo
 * que recuerda del recorrido, en la tarjeta y en las estadísticas.
 *
 * Suma la descripción libre después de los datos: en los torneos de antes de \`SH-20\` el animal iba
 * ahí. Si la descripción repite un dato (sin mayúsculas ni espacios de más), no se repite. Sin
 * ningún dato, \`null\`.
 */
export function queSeTiroEnElBlanco(
  blanco: BlancoDescrito & { readonly description?: string | null | undefined },
): string | null {
  const datos = datosDelBlanco(blanco);
  const descripcion = blanco.description?.trim() ?? '';
  const repetida = datos.some(
    (d) => d.toLocaleLowerCase('es') === descripcion.toLocaleLowerCase('es'),
  );
  const partes = descripcion && !repetida ? [...datos, descripcion] : datos;
  return partes.length > 0 ? partes.join(' · ') : null;
}
