/**
 * Acceso a `animals`, el catálogo de animales de 3D (`BE-40`).
 *
 * La unicidad del nombre la garantiza el índice `uk_nombre` sobre `nombreNormalizado`; acá se
 * traduce la clave duplicada a `ANIMAL_DUPLICATE`, como hace `archerRepo` con el DNI.
 */

import { normalizeText } from '@bal/shared';
import type { ObjectId } from 'mongodb';
import { animals } from '../db/client.js';
import type { AnimalDoc } from '../db/types.js';
import { AppError, esClaveDuplicada } from '../lib/errors.js';

/** La clave única: sin mayúsculas, sin tildes y sin espacios de más. */
function normalizar(nombre: string): string {
  return normalizeText(nombre).trim().replace(/\s+/g, ' ');
}

function traducirDuplicado(error: unknown): never {
  if (esClaveDuplicada(error)) throw new AppError('ANIMAL_DUPLICATE');
  throw error;
}

/** Todos, activos y archivados, por nombre: el selector filtra; la pantalla del admin los ve todos. */
export function list(): Promise<AnimalDoc[]> {
  return animals().find({}).sort({ nombreNormalizado: 1 }).limit(500).toArray();
}

export function findById(id: ObjectId): Promise<AnimalDoc | null> {
  return animals().findOne({ _id: id });
}

/** Los animales de un recorrido, en una sola ida (`BE-41`). Sólo lo que el blanco copia. */
export function findManyByIds(
  ids: readonly ObjectId[],
): Promise<Pick<AnimalDoc, '_id' | 'nombre' | 'activo'>[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return animals()
    .find<Pick<AnimalDoc, '_id' | 'nombre' | 'activo'>>(
      { _id: { $in: [...ids] } },
      { projection: { _id: 1, nombre: 1, activo: 1 } },
    )
    .toArray();
}

export async function create(nombre: string): Promise<AnimalDoc> {
  const ahora = new Date();
  const doc = {
    nombre,
    nombreNormalizado: normalizar(nombre),
    activo: true,
    createdAt: ahora,
    updatedAt: ahora,
  } as AnimalDoc;

  try {
    const { insertedId } = await animals().insertOne(doc);
    return { ...doc, _id: insertedId };
  } catch (error) {
    return traducirDuplicado(error);
  }
}

export async function rename(id: ObjectId, nombre: string): Promise<AnimalDoc | null> {
  try {
    return await animals().findOneAndUpdate(
      { _id: id },
      { $set: { nombre, nombreNormalizado: normalizar(nombre), updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
  } catch (error) {
    return traducirDuplicado(error);
  }
}

/** Archivar (`false`) o reactivar (`true`). Nunca se borra (decisión 6 de la Fase 13). */
export function setActivo(id: ObjectId, activo: boolean): Promise<AnimalDoc | null> {
  return animals().findOneAndUpdate(
    { _id: id },
    { $set: { activo, updatedAt: new Date() } },
    { returnDocument: 'after' },
  );
}
