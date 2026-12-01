/**
 * Animales de 3D (`FE-68`, Fase 13).
 *
 * El catálogo del selector de animal de los blancos 3D (`BE-40`). Alta, renombrar en el lugar,
 * archivar y reactivar. **No se borra** (decisión 6): archivar lo saca del selector, y los torneos
 * que ya lo usan conservan su copia del nombre (decisión 5). Por eso archivar no pide
 * confirmación: es reversible y no cambia ningún torneo.
 *
 * Un nombre repetido (sin importar mayúsculas ni tildes) lo rechaza el servidor; acá se muestra
 * su mensaje tal cual, y lo escrito no se borra para que se pueda corregir.
 */

import { useCarga } from '@bal/cliente';
import { Cargando, useTituloDePagina } from '@bal/ui';
import { type FormEvent, useState } from 'react';
import {
  Button,
  clasesDeTarjeta,
  cn,
  Encabezado,
  Field,
  Pantalla,
  Screen,
} from '../../components/ui.js';
import { ApiError, conSenal, cuerpo, rpc } from '../../lib/rpc.js';

interface Animal {
  readonly id: string;
  readonly nombre: string;
  readonly activo: boolean;
}

const mensajeDe = (err: unknown, porDefecto: string) =>
  err instanceof ApiError ? err.message : porDefecto;

export function AnimalesPage({ onVolver }: { readonly onVolver: () => void }) {
  useTituloDePagina('Animales');
  const carga = useCarga(
    async (signal): Promise<Animal[]> =>
      (await cuerpo(rpc.admin.animals.$get(undefined, conSenal(signal)))).animals,
    [],
    { mensajeDeError: 'No se pudieron cargar los animales. Revisá la conexión.' },
  );
  const animales = carga.datos;

  const [errorDeAccion, setErrorDeAccion] = useState<string>();
  const error = errorDeAccion ?? carga.error;

  /** Corre una acción contra el servidor y, si sale bien, vuelve a pedir la lista. */
  const ejecutar = async (accion: () => Promise<unknown>, porDefecto: string): Promise<boolean> => {
    try {
      await accion();
      setErrorDeAccion(undefined);
      await carga.recargar();
      return true;
    } catch (err) {
      setErrorDeAccion(mensajeDe(err, porDefecto));
      return false;
    }
  };

  const activos = animales?.filter((a) => a.activo) ?? [];
  const archivados = animales?.filter((a) => !a.activo) ?? [];

  return (
    <Pantalla>
      <Encabezado contexto="Administración" titulo="Animales" onVolver={onVolver} />

      <Screen>
        <p className="pt-2 text-[var(--ink-muted)]">
          Los animales que se pueden elegir en los blancos 3D. Archivar uno lo saca del selector;
          los torneos que ya lo usan lo conservan.
        </p>

        <FormularioDeAlta
          onAgregar={(nombre) =>
            ejecutar(
              () => rpc.admin.animals.$post({ json: { nombre } }),
              'No se pudo agregar. Revisá la conexión.',
            )
          }
        />

        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        )}

        {animales === undefined && !carga.error && (
          <Cargando texto="Cargando los animales…" forma="lista" />
        )}

        {animales?.length === 0 && (
          <p className="text-[var(--ink-muted)]">Todavía no hay animales cargados.</p>
        )}

        {activos.length > 0 && (
          <ul className="flex flex-col gap-2" data-testid="animales-activos">
            {activos.map((a) => (
              <FilaDeAnimal
                key={a.id}
                animal={a}
                onRenombrar={(nombre) =>
                  ejecutar(
                    () =>
                      rpc.admin.animals[':id'].$patch({ param: { id: a.id }, json: { nombre } }),
                    'No se pudo renombrar. Revisá la conexión.',
                  )
                }
                onArchivar={() =>
                  void ejecutar(
                    () => rpc.admin.animals[':id'].archive.$post({ param: { id: a.id } }),
                    'No se pudo archivar. Revisá la conexión.',
                  )
                }
              />
            ))}
          </ul>
        )}

        {archivados.length > 0 && (
          <section className="flex flex-col gap-2 pt-4" aria-labelledby="titulo-archivados">
            <h2 id="titulo-archivados" className="font-semibold">
              Archivados
            </h2>
            <ul className="flex flex-col gap-2" data-testid="animales-archivados">
              {archivados.map((a) => (
                <li
                  key={a.id}
                  className={cn(clasesDeTarjeta(), 'flex items-center justify-between gap-3')}
                >
                  <span className="text-[var(--ink-muted)]">{a.nombre}</span>
                  <Button
                    variante="secundario"
                    aria-label={`Reactivar ${a.nombre}`}
                    onClick={() =>
                      void ejecutar(
                        () => rpc.admin.animals[':id'].restore.$post({ param: { id: a.id } }),
                        'No se pudo reactivar. Revisá la conexión.',
                      )
                    }
                  >
                    Reactivar
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Screen>
    </Pantalla>
  );
}

function FormularioDeAlta({
  onAgregar,
}: {
  /** `true` si se agregó: recién ahí se vacía el campo. */
  readonly onAgregar: (nombre: string) => Promise<boolean>;
}) {
  const [nombre, setNombre] = useState('');
  const [enviando, setEnviando] = useState(false);

  const agregar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    // Si el servidor lo rechaza (un nombre repetido), lo escrito queda para corregirlo.
    if (await onAgregar(nombre.trim())) setNombre('');
    setEnviando(false);
  };

  return (
    <form
      onSubmit={(e) => void agregar(e)}
      className={cn(clasesDeTarjeta(), 'mt-4 flex flex-col gap-3')}
    >
      <h2 className="font-semibold">Nuevo animal</h2>
      <Field
        label="Nombre"
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        placeholder="Ciervo"
        maxLength={60}
        required
      />
      <Button type="submit" ancho ocupado={enviando} disabled={nombre.trim() === ''}>
        Agregar
      </Button>
    </form>
  );
}

function FilaDeAnimal({
  animal,
  onRenombrar,
  onArchivar,
}: {
  readonly animal: Animal;
  readonly onRenombrar: (nombre: string) => Promise<boolean>;
  readonly onArchivar: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(animal.nombre);
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    if (await onRenombrar(nombre.trim())) setEditando(false);
    setGuardando(false);
  };

  if (editando) {
    return (
      <li className={clasesDeTarjeta()}>
        <form onSubmit={(e) => void guardar(e)} className="flex flex-col gap-3">
          <Field
            label={`Nuevo nombre de ${animal.nombre}`}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={60}
            required
            autoFocus
          />
          <div className="flex gap-2">
            <Button type="submit" ocupado={guardando} disabled={nombre.trim() === ''}>
              Guardar
            </Button>
            <Button
              variante="secundario"
              onClick={() => {
                setNombre(animal.nombre);
                setEditando(false);
              }}
            >
              Cancelar
            </Button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className={cn(clasesDeTarjeta(), 'flex flex-wrap items-center justify-between gap-3')}>
      <span className="font-semibold">{animal.nombre}</span>
      <div className="flex gap-2">
        <Button
          variante="secundario"
          aria-label={`Renombrar ${animal.nombre}`}
          onClick={() => setEditando(true)}
        >
          Renombrar
        </Button>
        <Button variante="secundario" aria-label={`Archivar ${animal.nombre}`} onClick={onArchivar}>
          Archivar
        </Button>
      </div>
    </li>
  );
}
