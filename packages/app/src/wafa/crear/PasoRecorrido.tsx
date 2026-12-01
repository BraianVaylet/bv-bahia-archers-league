/**
 * El recorrido, blanco por blanco: el paso 2 del wizard y la edición del recorrido en la ficha.
 *
 * Recibe sólo los blancos (`FE-32`): antes pedía el borrador entero del wizard aunque usaba sólo
 * esa parte, y la ficha no tiene un borrador de wizard.
 */

import {
  MAX_ARROWS_PER_TARGET,
  MIN_ARROWS_PER_TARGET,
  MODALITIES,
  type Modality,
  SCORING,
} from '@bal/shared';
import { clasesDeBotonIcono, IconoBajar, IconoQuitar, IconoSubir } from '@bal/ui';
import { Button, clasesDeTarjeta, cn, Field } from '../../components/ui.js';
import {
  agregarBlanco,
  aplicarATodos,
  type BlancoBorrador,
  conModalidad,
  eliminarBlanco,
  maximoDelRecorrido,
  moverBlanco,
} from '../wizard.js';
import { AplicarATodos, DatosDelBlanco, useAnimales } from './DatosDelBlanco.js';

export function PasoRecorrido({
  blancos,
  onCambio,
  estructuraFija,
}: {
  readonly blancos: readonly BlancoBorrador[];
  readonly onCambio: (blancos: BlancoBorrador[]) => void;
  /**
   * Por qué no se puede cambiar la forma del recorrido (`FE-80`): con el torneo ya iniciado sólo
   * se completan descripción, cara, distancia y animal. Modalidad y flechas se ven, apagadas, y no
   * se agregan, quitan ni mueven blancos.
   */
  readonly estructuraFija?: string;
}) {
  const fija = estructuraFija !== undefined;
  const set = (nuevos: BlancoBorrador[]) => onCambio(nuevos);
  const cambiar = (index: number, cambios: Partial<BlancoBorrador>) =>
    set(blancos.map((x) => (x.index === index ? { ...x, ...cambios } : x)));

  // `FE-69`: el catálogo de animales, sólo si hay algún 3D.
  const cuantos = (m: 'campo' | '3d') => blancos.filter((b) => b.modality === m).length;
  const catalogo = useAnimales(cuantos('3d') > 0).datos;

  return (
    <div className="flex flex-col gap-3">
      {/* El máximo posible se recalcula con cada cambio: es el número que hace
          comparable este torneo con los demás, y conviene verlo mientras se arma. */}
      <div
        className={cn(clasesDeTarjeta({ nivel: 'anidada' }), 'flex items-baseline justify-between')}
        data-testid="maximo-posible"
      >
        <span className="text-sm text-[var(--ink-muted)]">Máximo posible</span>
        <span className="font-display text-2xl font-bold tabular-nums">
          {maximoDelRecorrido(blancos)}
        </span>
      </div>

      {fija && (
        <p className="text-sm text-[var(--ink-muted)]" role="note">
          {estructuraFija}
        </p>
      )}

      {/* `FE-69`: los mismos datos en todos los de una modalidad, de una vez. */}
      <AplicarATodos
        modalidad="campo"
        cantidad={cuantos('campo')}
        catalogo={catalogo}
        onAplicar={(datos) => set(aplicarATodos(blancos, 'campo', datos))}
      />
      <AplicarATodos
        modalidad="3d"
        cantidad={cuantos('3d')}
        catalogo={catalogo}
        onAplicar={(datos) => set(aplicarATodos(blancos, '3d', datos))}
      />

      <ul className="flex flex-col gap-2">
        {blancos.map((b, i) => (
          <li
            key={b.index}
            className={cn(clasesDeTarjeta(), 'flex flex-col gap-2')}
            data-testid={`blanco-${b.index}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">Blanco {b.index}</span>

              {!fija && (
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label={`Subir el blanco ${b.index}`}
                    disabled={i === 0}
                    onClick={() => set(moverBlanco(blancos, b.index, -1))}
                    className={clasesDeBotonIcono()}
                  >
                    <IconoSubir />
                  </button>
                  <button
                    type="button"
                    aria-label={`Bajar el blanco ${b.index}`}
                    disabled={i === blancos.length - 1}
                    onClick={() => set(moverBlanco(blancos, b.index, 1))}
                    className={clasesDeBotonIcono()}
                  >
                    <IconoBajar />
                  </button>
                  <button
                    type="button"
                    aria-label={`Eliminar el blanco ${b.index}`}
                    disabled={blancos.length === 1}
                    onClick={() => set(eliminarBlanco(blancos, b.index))}
                    className={clasesDeBotonIcono()}
                  >
                    <IconoQuitar />
                  </button>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <div className="flex-1 flex flex-col gap-1.5">
                <label htmlFor={`modalidad-${b.index}`} className="text-sm font-medium">
                  Modalidad
                </label>
                <select
                  id={`modalidad-${b.index}`}
                  value={b.modality}
                  disabled={fija}
                  onChange={(e) =>
                    set(
                      blancos.map((x) =>
                        x.index === b.index ? conModalidad(x, e.target.value as Modality) : x,
                      ),
                    )
                  }
                  className="min-h-[52px] px-3 text-base rounded-[var(--radius-md)] bg-[var(--surface)] border disabled:cursor-not-allowed disabled:bg-[var(--surface-2)] disabled:text-[var(--ink-muted)]"
                >
                  {MODALITIES.map((m) => (
                    <option key={m} value={m}>
                      {SCORING[m].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="w-28">
                <Field
                  label="Flechas"
                  id={`flechas-${b.index}`}
                  type="number"
                  min={MIN_ARROWS_PER_TARGET}
                  max={MAX_ARROWS_PER_TARGET}
                  value={b.arrows}
                  disabled={fija}
                  onChange={(e) =>
                    set(
                      blancos.map((x) =>
                        x.index === b.index ? { ...x, arrows: Number(e.target.value) } : x,
                      ),
                    )
                  }
                />
              </div>
            </div>

            <Field
              label="Descripción"
              id={`descripcion-${b.index}`}
              value={b.description ?? ''}
              onChange={(e) =>
                set(
                  blancos.map((x) =>
                    x.index === b.index ? { ...x, description: e.target.value || null } : x,
                  ),
                )
              }
              placeholder="Opcional — «Jabalí», «bajada larga»…"
            />

            <DatosDelBlanco
              blanco={b}
              catalogo={catalogo}
              onCambio={(cambios) => cambiar(b.index, cambios)}
            />
          </li>
        ))}
      </ul>

      {!fija && (
        <Button variante="secundario" ancho onClick={() => set(agregarBlanco(blancos))}>
          Agregar blanco
        </Button>
      )}
    </div>
  );
}
