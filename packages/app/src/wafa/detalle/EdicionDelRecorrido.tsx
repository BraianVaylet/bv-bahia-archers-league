/**
 * Rehacer el recorrido de un torneo desde la ficha (`FE-32`).
 *
 * Usa el mismo editor que el paso 2 del wizard (`PasoRecorrido`), en dos modos:
 *
 * - **Entero**, sin iniciar (`camposEditables` incluye a los participantes): cambiar cuántos
 *   blancos hay rearma las patrullas y les cambia el PIN (`BE-24`/`FE-32`), y se dice antes de
 *   guardar.
 * - **Sólo los datos de cada blanco**, con el torneo ya iniciado (`FE-80`, decisiones 4 y 5 de la
 *   Fase 14): descripción, cara, distancia y animal. La forma del recorrido queda fija: en proceso
 *   las patrullas ya están en el predio, y completado o publicado, ya se jugó. El servidor lo exige
 *   igual (`TARGET_LOCKED`, `TARGET_STRUCTURE_LOCKED`).
 */

import { camposEditables } from '@bal/shared';
import { useState } from 'react';
import { Button, clasesDeTarjeta, cn } from '../../components/ui.js';
import { ApiError, rpc } from '../../lib/rpc.js';
import { PasoRecorrido } from '../crear/PasoRecorrido.js';
import { type BlancoBorrador, blancosParaEnviar } from '../wizard.js';
import type { Torneo } from './useTorneo.js';

export function EdicionDelRecorrido({
  torneo,
  onCambio,
  onError,
}: {
  readonly torneo: Torneo;
  readonly onCambio: () => Promise<void>;
  readonly onError: (mensaje: string) => void;
}) {
  const [blancos, setBlancos] = useState<BlancoBorrador[]>();
  const [guardando, setGuardando] = useState(false);

  const editables = camposEditables(torneo.status);
  if (!editables.has('targets')) return null;
  const entero = editables.has('archerIds');
  const motivo =
    torneo.status === 'en_proceso'
      ? 'El torneo está en marcha: se completan la descripción, la cara, la distancia y el animal de cada blanco. Modalidad, flechas y cantidad de blancos quedan como están.'
      : 'El torneo ya se jugó: se completan la descripción, la cara, la distancia y el animal de cada blanco. Modalidad, flechas y cantidad de blancos quedan como están.';

  const abrir = () =>
    setBlancos(
      torneo.targets.map((t) => ({
        index: t.index,
        modality: t.modality,
        arrows: t.arrows,
        description: t.description ?? null,
        cara: t.cara ?? null,
        tipoDeDistancia: t.tipoDeDistancia ?? null,
        animal: t.animal ?? null,
      })),
    );

  const guardar = async () => {
    if (!blancos) return;
    setGuardando(true);
    try {
      await rpc.admin.tournaments[':id'].$patch({
        param: { id: torneo.id },
        // Del animal va sólo el id (`FE-69`): el nombre lo copia el servidor.
        json: { targets: blancosParaEnviar(blancos) },
      });
      setBlancos(undefined);
      await onCambio();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'No se pudo guardar el recorrido.');
    } finally {
      setGuardando(false);
    }
  };

  if (!blancos) {
    return (
      <Button variante="secundario" ancho onClick={abrir}>
        {entero ? 'Editar recorrido' : 'Editar datos de los blancos'}
      </Button>
    );
  }

  const cambiaLaCantidad = blancos.length !== torneo.targets.length;

  return (
    <section
      aria-label={entero ? 'Editar recorrido' : 'Editar datos de los blancos'}
      className={cn(clasesDeTarjeta({ nivel: 'transparente' }), 'flex flex-col gap-3')}
    >
      <PasoRecorrido
        blancos={blancos}
        onCambio={setBlancos}
        {...(entero ? {} : { estructuraFija: motivo })}
      />

      {/* Es la verdad: WAFL lee de IndexedDB, y forzar una recarga en el monte no vale (regla 7). */}
      {torneo.status === 'en_proceso' && (
        <p className="text-sm text-[var(--warn)]" role="status">
          Los cambios llegan a las patrullas que entren de nuevo; las que ya están en el monte
          siguen con lo que bajaron.
        </p>
      )}

      {cambiaLaCantidad && (
        <p className="text-sm text-[var(--warn)]" role="status">
          Cambia la cantidad de blancos: se rearman las patrullas y les cambia el PIN. Si ya
          imprimiste las credenciales, hay que reimprimirlas. Los pagos marcados se conservan.
        </p>
      )}

      <div className="flex gap-2">
        <Button variante="secundario" onClick={() => setBlancos(undefined)}>
          Cancelar
        </Button>
        <Button ancho ocupado={guardando} onClick={() => void guardar()}>
          {guardando ? 'Guardando…' : 'Guardar recorrido'}
        </Button>
      </div>
    </section>
  );
}
