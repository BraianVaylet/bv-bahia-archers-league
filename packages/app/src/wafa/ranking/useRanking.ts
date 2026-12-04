/**
 * Las temporadas y el ranking de la que está elegida (`REF6-11` / `C-1`, `C-2`).
 *
 * Los mismos endpoints públicos que la landing: el admin lo mira desde acá para no cambiar de app
 * en medio de la fecha.
 */

import { useCarga } from '@bal/cliente';
import { esTexto, useFiltroRecordado } from '@bal/ui';
import { useEffect } from 'react';
import { conSenal, cuerpo, rpc } from '../../lib/rpc.js';

export function useRanking() {
  const [elegida, setElegida] = useFiltroRecordado('wafa:ranking:temporada', '', esTexto);

  const cargaTemporadas = useCarga(
    async (signal) => (await cuerpo(rpc.publico.seasons.$get(undefined, conSenal(signal)))).seasons,
    [],
  );

  // Si la carga falla se ve como «no hay temporadas», igual que antes de `useCarga`.
  const temporadas =
    cargaTemporadas.datos ?? (cargaTemporadas.error === undefined ? undefined : []);

  // La primera es la más reciente: el servidor las ordena por fecha.
  useEffect(() => {
    const lista = cargaTemporadas.datos;
    if (!lista) return;
    // Una temporada recordada que sigue en la lista se respeta; si no, la más reciente.
    if (elegida === '' || !lista.some((t) => t.id === elegida)) setElegida(lista[0]?.id ?? '');
  }, [cargaTemporadas.datos, elegida, setElegida]);

  const cargaRanking = useCarga(
    async (signal) => {
      if (!elegida) return null;
      return cuerpo(rpc.publico.rankings.$get({ query: { seasonId: elegida } }, conSenal(signal)));
    },
    [elegida],
    // Cambiar de temporada es el mismo ranking con otra consulta: no se vacía mientras llega.
    { conservarDatos: true, mensajeDeError: 'No se pudo cargar el ranking. Revisá la conexión.' },
  );

  return {
    temporadas,
    elegida,
    setElegida,
    bestN: cargaRanking.datos?.bestN ?? 2,
    categorias: cargaRanking.datos?.categories,
    error: cargaRanking.error,
  };
}
