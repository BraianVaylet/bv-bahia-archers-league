/**
 * Cara, distancia y animal de un blanco, en el armado del recorrido (`FE-69`, Fase 13).
 *
 * - Campo: cara (triple spot, 40, 60 u 80 cm) y tipo de distancia. 3D: el animal, de los activos
 *   del catálogo (`BE-40`), más el que el blanco ya tenga aunque se haya archivado: si no, el
 *   selector lo mostraría vacío y guardar lo borraría sin que nadie lo pidiera.
 * - Todos opcionales: «Sin indicar» es `null`.
 * - **Sin enlace a «Animales»** cuando el catálogo está vacío: salir del wizard perdería el
 *   borrador. Se dice dónde se cargan.
 *
 * Los selectores son nativos (`<select>`), de 52 px como el de modalidad: con guantes, un control
 * propio es peor, y el del sistema ya trae la lista grande del celular.
 */

import { useCarga } from '@bal/cliente';
import {
  CARA_DE_CAMPO_INFO,
  CARAS_DE_CAMPO,
  type CaraDeCampo,
  TIPO_DE_DISTANCIA_INFO,
  TIPOS_DE_DISTANCIA,
  type TipoDeDistancia,
} from '@bal/shared';
import { type ReactNode, useState } from 'react';
import { Button, clasesDeTarjeta, cn } from '../../components/ui.js';
import { conSenal, cuerpo, rpc } from '../../lib/rpc.js';
import type { BlancoBorrador, DatosParaTodos } from '../wizard.js';

export interface AnimalDelCatalogo {
  readonly id: string;
  readonly nombre: string;
  readonly activo: boolean;
}

const CLASES_DE_SELECT =
  'min-h-[52px] w-full px-3 text-base rounded-[var(--radius-md)] bg-[var(--surface)] border';

/** El catálogo, sólo si el recorrido tiene algún 3D: un recorrido sin 3D no lo pide. */
export function useAnimales(necesita: boolean) {
  return useCarga(
    async (signal): Promise<AnimalDelCatalogo[]> =>
      necesita ? (await cuerpo(rpc.admin.animals.$get(undefined, conSenal(signal)))).animals : [],
    [necesita],
    { mensajeDeError: 'No se pudieron cargar los animales. Revisá la conexión.' },
  );
}

/** Un `<select>` con su rótulo a la vista y, para el lector, de qué blanco es. */
function Selector({
  id,
  rotulo,
  deQue,
  value,
  onChange,
  children,
}: {
  readonly id: string;
  readonly rotulo: string;
  /** « del blanco 3»: sólo para el lector de pantalla; a la vista ya se sabe. */
  readonly deQue?: string;
  readonly value: string;
  readonly onChange: (valor: string) => void;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col gap-1.5 min-w-0">
      <label htmlFor={id} className="text-sm font-medium">
        {rotulo}
        {deQue && <span className="sr-only">{deQue}</span>}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={CLASES_DE_SELECT}
      >
        {children}
      </select>
    </div>
  );
}

function OpcionesDeCara() {
  return (
    <>
      <option value="">Sin indicar</option>
      {CARAS_DE_CAMPO.map((c) => (
        <option key={c} value={c}>
          {CARA_DE_CAMPO_INFO[c].label}
        </option>
      ))}
    </>
  );
}

function OpcionesDeDistancia() {
  return (
    <>
      <option value="">Sin indicar</option>
      {TIPOS_DE_DISTANCIA.map((t) => (
        <option key={t} value={t}>
          {TIPO_DE_DISTANCIA_INFO[t].label}
        </option>
      ))}
    </>
  );
}

/** Los activos y, si no está entre ellos, el que ya tiene el blanco (marcado como archivado). */
function OpcionesDeAnimal({
  catalogo,
  actual,
}: {
  readonly catalogo: readonly AnimalDelCatalogo[];
  readonly actual: BlancoBorrador['animal'];
}) {
  const activos = catalogo.filter((a) => a.activo);
  const fuera = actual && !activos.some((a) => a.id === actual.id) ? actual : null;
  return (
    <>
      <option value="">Sin indicar</option>
      {activos.map((a) => (
        <option key={a.id} value={a.id}>
          {a.nombre}
        </option>
      ))}
      {fuera && <option value={fuera.id}>{fuera.nombre} (archivado)</option>}
    </>
  );
}

/** El animal elegido por id, con su nombre (del catálogo, o el que ya tenía el blanco). */
function animalPorId(
  id: string,
  catalogo: readonly AnimalDelCatalogo[],
  actual: BlancoBorrador['animal'],
): BlancoBorrador['animal'] {
  if (id === '') return null;
  const delCatalogo = catalogo.find((a) => a.id === id);
  if (delCatalogo) return { id: delCatalogo.id, nombre: delCatalogo.nombre };
  return actual?.id === id ? actual : null;
}

/** Los selectores del blanco, según su modalidad. Nada en 18 m ni aire libre. */
export function DatosDelBlanco({
  blanco,
  catalogo,
  onCambio,
}: {
  readonly blanco: BlancoBorrador;
  readonly catalogo: readonly AnimalDelCatalogo[] | undefined;
  readonly onCambio: (cambios: Partial<BlancoBorrador>) => void;
}) {
  const deQue = ` del blanco ${blanco.index}`;

  if (blanco.modality === 'campo') {
    return (
      <div className="flex gap-2">
        <Selector
          id={`cara-${blanco.index}`}
          rotulo="Cara"
          deQue={deQue}
          value={blanco.cara ?? ''}
          onChange={(v) => onCambio({ cara: (v || null) as CaraDeCampo | null })}
        >
          <OpcionesDeCara />
        </Selector>
        <Selector
          id={`distancia-${blanco.index}`}
          rotulo="Distancia"
          deQue={deQue}
          value={blanco.tipoDeDistancia ?? ''}
          onChange={(v) => onCambio({ tipoDeDistancia: (v || null) as TipoDeDistancia | null })}
        >
          <OpcionesDeDistancia />
        </Selector>
      </div>
    );
  }

  if (blanco.modality === '3d') {
    if (catalogo === undefined) return null;
    if (catalogo.every((a) => !a.activo) && !blanco.animal) {
      return (
        <p className="text-sm text-[var(--ink-muted)]">
          No hay animales cargados. Se agregan desde el inicio de WAFA, en «Animales».
        </p>
      );
    }
    return (
      <Selector
        id={`animal-${blanco.index}`}
        rotulo="Animal"
        deQue={deQue}
        value={blanco.animal?.id ?? ''}
        onChange={(v) => onCambio({ animal: animalPorId(v, catalogo, blanco.animal) })}
      >
        <OpcionesDeAnimal catalogo={catalogo} actual={blanco.animal} />
      </Selector>
    );
  }

  return null;
}

/**
 * «Aplicar a todos»: los mismos datos en todos los blancos de una modalidad. Sólo con dos o más de
 * esa modalidad; con uno, es el selector del blanco.
 */
export function AplicarATodos({
  modalidad,
  cantidad,
  catalogo,
  onAplicar,
}: {
  readonly modalidad: 'campo' | '3d';
  readonly cantidad: number;
  readonly catalogo: readonly AnimalDelCatalogo[] | undefined;
  readonly onAplicar: (datos: DatosParaTodos) => void;
}) {
  const [cara, setCara] = useState('');
  const [distancia, setDistancia] = useState('');
  const [animalId, setAnimalId] = useState('');

  if (cantidad < 2) return null;
  if (modalidad === '3d' && !catalogo?.some((a) => a.activo)) return null;

  const id = (campo: string) => `todos-${modalidad}-${campo}`;

  return (
    <div
      className={cn(clasesDeTarjeta({ nivel: 'anidada' }), 'flex flex-col gap-2')}
      data-testid={`aplicar-a-${modalidad}`}
    >
      <p className="text-sm font-semibold">
        {modalidad === 'campo' ? 'Todos los blancos de campo' : 'Todos los blancos 3D'}
      </p>
      {modalidad === 'campo' ? (
        <div className="flex gap-2">
          <Selector id={id('cara')} rotulo="Cara" value={cara} onChange={setCara}>
            <OpcionesDeCara />
          </Selector>
          <Selector
            id={id('distancia')}
            rotulo="Distancia"
            value={distancia}
            onChange={setDistancia}
          >
            <OpcionesDeDistancia />
          </Selector>
        </div>
      ) : (
        <Selector id={id('animal')} rotulo="Animal" value={animalId} onChange={setAnimalId}>
          <OpcionesDeAnimal catalogo={catalogo ?? []} actual={null} />
        </Selector>
      )}
      <Button
        variante="secundario"
        ancho
        onClick={() =>
          onAplicar(
            modalidad === 'campo'
              ? {
                  cara: (cara || null) as CaraDeCampo | null,
                  tipoDeDistancia: (distancia || null) as TipoDeDistancia | null,
                }
              : { animal: animalPorId(animalId, catalogo ?? [], null) },
          )
        }
      >
        {modalidad === 'campo'
          ? `Aplicar a los ${cantidad} blancos de campo`
          : `Aplicar a los ${cantidad} blancos 3D`}
      </Button>
    </div>
  );
}
