/**
 * Filtros que se acuerdan de lo que elegiste mientras la pestaña siga abierta.
 *
 * **Para qué.** En las listas, elegís una categoría, abrís un ítem y al volver el filtro estaba
 * borrado: vivía en un `useState` que muere cuando la pantalla se desmonta. Acá el valor queda en
 * `sessionStorage`.
 *
 * **Por qué `sessionStorage`.** Es por pestaña, sobrevive al desmontaje, al «atrás» del navegador,
 * a los botones «Volver» de la app y al menú del encabezado por igual, y muere con la pestaña: un
 * filtro viejo no te sigue al día siguiente.
 *
 * **Por qué no la URL.** Los enlaces «Volver» / «← Arqueros» de la app y el `onVolver` de WAFA
 * empujan una ruta limpia y se llevarían el query. Además `@bal/ui` no conoce el router.
 *
 * **Sólo filtros.** Acá no van datos: nada que haya que mostrar sin pedirlo de nuevo, ni nada que
 * el servidor tenga que saber.
 *
 * Sin `sessionStorage` (modo privado, almacenamiento bloqueado) el filtro anda igual, en memoria:
 * recordar es una comodidad, no un requisito.
 */

import { useCallback, useState } from 'react';

const PREFIJO = 'bal:filtro:';

export const esTexto = (v: unknown): v is string => typeof v === 'string';

export const esBooleano = (v: unknown): v is boolean => typeof v === 'boolean';

export const esUnoDe =
  <const T extends string>(opciones: readonly T[]) =>
  (v: unknown): v is T =>
    opciones.some((o) => o === v);

function leer<T>(clave: string, inicial: T, esValido: (v: unknown) => v is T): T {
  try {
    const guardado = sessionStorage.getItem(PREFIJO + clave);
    if (guardado === null) return inicial;
    const valor: unknown = JSON.parse(guardado);
    return esValido(valor) ? valor : inicial;
  } catch {
    // Sin almacenamiento, o con algo que no es JSON: se arranca como si nada.
    return inicial;
  }
}

export function useFiltroRecordado<T>(
  clave: string,
  inicial: T,
  esValido: (v: unknown) => v is T,
): readonly [T, (valor: T) => void] {
  // Se guarda junto con la clave a la que pertenece: si la clave cambia (un filtro por torneo),
  // se vuelve a leer en vez de arrastrar el valor del torneo anterior.
  const [estado, setEstado] = useState<readonly [string, T]>(() => [
    clave,
    leer(clave, inicial, esValido),
  ]);
  const valor = estado[0] === clave ? estado[1] : leer(clave, inicial, esValido);

  const elegir = useCallback(
    (nuevo: T) => {
      setEstado([clave, nuevo]);
      try {
        sessionStorage.setItem(PREFIJO + clave, JSON.stringify(nuevo));
      } catch {
        /* Sin almacenamiento el filtro vale mientras la pantalla siga montada. */
      }
    },
    [clave],
  );

  return [valor, elegir] as const;
}
