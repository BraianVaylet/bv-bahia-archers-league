/**
 * Catálogo de animales de 3D (`BE-40`, Fase 13).
 *
 * Orquesta y deja cada cambio en la auditoría; la unicidad la garantiza el índice. Un animal **no
 * se borra, se archiva** (decisión 6): por eso no hay `remove`.
 */

import type { AnimalInput } from '@bal/shared';
import type { ObjectId } from 'mongodb';
import type { AnimalDoc, AuditAction } from '../db/types.js';
import { notFound } from '../lib/errors.js';
import * as animalRepo from '../repositories/animalRepo.js';
import * as auditRepo from '../repositories/auditRepo.js';

/** Lo que sale por la API: nada de `nombreNormalizado` ni fechas. */
function aVista(a: AnimalDoc) {
  return { id: a._id.toHexString(), nombre: a.nombre, activo: a.activo };
}

async function auditar(
  action: AuditAction,
  animalId: ObjectId,
  actorId: ObjectId,
  ip: string | null,
  meta: Record<string, unknown> = {},
): Promise<void> {
  await auditRepo.record({
    actorType: 'admin',
    actorId,
    action,
    entity: 'animal',
    entityId: animalId,
    meta,
    ip,
  });
}

export async function listar() {
  return (await animalRepo.list()).map(aVista);
}

/** @throws {AppError} `ANIMAL_DUPLICATE` si ya hay uno con ese nombre (sin mayúsculas ni tildes). */
export async function crear(input: AnimalInput, actorId: ObjectId, ip: string | null) {
  const doc = await animalRepo.create(input.nombre);
  await auditar('animal.create', doc._id, actorId, ip, { nombre: doc.nombre });
  return aVista(doc);
}

/**
 * Renombrar no reescribe los torneos que ya lo usan: cada blanco tiene su copia del nombre
 * (decisión 5 de la Fase 13).
 *
 * @throws {AppError} `NOT_FOUND` o `ANIMAL_DUPLICATE`.
 */
export async function renombrar(
  id: ObjectId,
  input: AnimalInput,
  actorId: ObjectId,
  ip: string | null,
) {
  const doc = await animalRepo.rename(id, input.nombre);
  if (!doc) throw notFound();
  await auditar('animal.update', id, actorId, ip, { nombre: doc.nombre });
  return aVista(doc);
}

/** @throws {AppError} `NOT_FOUND`. */
export async function setActivo(
  id: ObjectId,
  activo: boolean,
  actorId: ObjectId,
  ip: string | null,
) {
  const doc = await animalRepo.setActivo(id, activo);
  if (!doc) throw notFound();
  await auditar(activo ? 'animal.restore' : 'animal.archive', id, actorId, ip);
  return aVista(doc);
}
