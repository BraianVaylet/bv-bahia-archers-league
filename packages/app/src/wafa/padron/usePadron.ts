/**
 * El padrón de arqueros y sus filtros (`REF6-11` / `C-1`, `C-2`).
 *
 * La búsqueda y «ver archivados» viajan al servidor, que tiene el índice. La categoría se filtra acá,
 * sobre lo que ya llegó: el padrón entero son cientos de arqueros, ya está en memoria, y así responde
 * sin viaje.
 */

import { useCarga } from '@bal/cliente';
import { BOW_CATEGORIES, type BowCategory } from '@bal/shared';
import { esBooleano, esTexto, esUnoDe, useFiltroRecordado } from '@bal/ui';
import { conSenal, cuerpo, rpc } from '../../lib/rpc.js';
import type { ArcherRow } from './tipos.js';

const esCategoriaOVacia = esUnoDe<BowCategory | ''>(['', ...BOW_CATEGORIES]);

export function usePadron() {
  const [busqueda, setBusqueda] = useFiltroRecordado('wafa:padron:busqueda', '', esTexto);
  const [verArchivados, setVerArchivados] = useFiltroRecordado(
    'wafa:padron:archivados',
    false,
    esBooleano,
  );
  const [verPendientes, setVerPendientes] = useFiltroRecordado(
    'wafa:padron:pendientes',
    false,
    esBooleano,
  );
  const [categoria, setCategoria] = useFiltroRecordado<BowCategory | ''>(
    'wafa:padron:categoria',
    '',
    esCategoriaOVacia,
  );
  /** Del cliente, como la categoría: `profileIncomplete` ya viene en cada fila. */
  const [soloIncompletos, setSoloIncompletos] = useFiltroRecordado(
    'wafa:padron:incompletos',
    false,
    esBooleano,
  );

  const carga = useCarga(
    async (signal) => {
      // Pendientes y archivados no se combinan: son dos vistas, no dos filtros que se puedan
      // pedir a la vez. Lo exige también la UI (`elegirArchivados` / `elegirPendientes`).
      const vista = verPendientes
        ? ({ status: 'pendiente' } as const)
        : verArchivados
          ? ({ archived: 'true' } as const)
          : {};
      const query = { ...vista, ...(busqueda.trim() ? { q: busqueda.trim() } : {}) };

      const r = await cuerpo(rpc.admin.archers.$get({ query }, conSenal(signal)));
      return r.archers satisfies readonly ArcherRow[] as readonly ArcherRow[];
    },
    [busqueda, verArchivados, verPendientes],
    // Es el mismo padrón con otra consulta: la lista se queda mientras llega la nueva, no parpadea
    // con cada tecla.
    { conservarDatos: true, mensajeDeError: 'No se pudo cargar el padrón. Revisá la conexión.' },
  );

  return {
    busqueda,
    setBusqueda,
    categoria,
    setCategoria,
    verArchivados,
    verPendientes,
    /** Marcar «archivados» destilda «pendientes»: son dos vistas, no dos filtros. */
    elegirArchivados: (marcado: boolean) => {
      setVerArchivados(marcado);
      if (marcado) setVerPendientes(false);
    },
    elegirPendientes: (marcado: boolean) => {
      setVerPendientes(marcado);
      if (marcado) setVerArchivados(false);
    },
    /** Todo lo que llegó, o `undefined` mientras no llegó nada. */
    arqueros: carga.datos,
    soloIncompletos,
    setSoloIncompletos,
    visibles: carga.datos?.filter(
      (a) =>
        (categoria === '' || a.category === categoria) && (!soloIncompletos || a.profileIncomplete),
    ),
    error: carga.error,
    recargar: carga.recargar,
  };
}
