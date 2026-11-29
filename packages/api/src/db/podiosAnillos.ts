/**
 * Qué podios publicados cambian con el desempate por anillos (`BE-32`, Fase 11).
 *
 * **Sólo lectura.** Se corre contra producción **antes** de deployar
 * (`pnpm --filter @bal/api db:podios-anillos`), para avisarle al club qué
 * resultados ya publicados se van a reordenar (decisión 2 de la Fase 11).
 *
 * Compara, por torneo y categoría, el criterio viejo —total → inner → 10 →
 * menos M, con los rollups guardados— contra el nuevo —total → 1er anillo →
 * 2do anillo → menos M—. El nuevo se deriva **de las flechas** con
 * `validateTargetScore`: producción todavía no tiene los campos.
 *
 * Vive en `db/` como `reconcile.ts`: es una herramienta de mantenimiento, no un
 * camino del servidor.
 */

import {
  asignarPosiciones,
  BOW_CATEGORIES,
  type BowCategory,
  comparePersonName,
  type Modality,
  validateTargetScore,
} from '@bal/shared';
import type { Db, ObjectId } from 'mongodb';
import { COLLECTIONS } from './types.js';

export interface CambioDePodio {
  readonly torneo: string;
  readonly fecha: Date;
  readonly categoria: BowCategory;
  /** «Apellido, Nombre». */
  readonly arquero: string;
  readonly antes: number;
  readonly despues: number;
}

interface Participante {
  _id: ObjectId;
  firstName: string;
  lastName: string;
  category: BowCategory;
  status: 'activo' | 'ausente';
  total: number;
  innerCount: number;
  tenCount: number;
  mCount: number;
}

interface ConAmbosCriterios extends Participante {
  primero: number;
  segundo: number;
}

const criterioViejo = (a: ConAmbosCriterios, b: ConAmbosCriterios) =>
  b.total - a.total ||
  b.innerCount - a.innerCount ||
  b.tenCount - a.tenCount ||
  a.mCount - b.mCount;

const criterioNuevo = (a: ConAmbosCriterios, b: ConAmbosCriterios) =>
  b.total - a.total || b.primero - a.primero || b.segundo - a.segundo || a.mCount - b.mCount;

/** Puesto de cada participante con un criterio. El desempate de presentación no cambia puestos. */
function puestos(grupo: readonly ConAmbosCriterios[], criterio: typeof criterioNuevo) {
  const ordenados = [...grupo].sort((a, b) => criterio(a, b) || comparePersonName(a, b));
  return new Map(
    asignarPosiciones(ordenados, criterio).map((r) => [r.entry._id.toHexString(), r.position]),
  );
}

interface TorneoPublicado {
  _id: ObjectId;
  name: string;
  date: Date;
}

type Puntaje = { participantId: ObjectId; modality: Modality; arrows: string[] };

/** 1er y 2do anillo de cada participante, sumados desde sus flechas. */
function anillosPorParticipante(puntajes: readonly Puntaje[]) {
  const anillos = new Map<string, { primero: number; segundo: number }>();
  for (const s of puntajes) {
    const r = validateTargetScore(s.modality, s.arrows.length, s.arrows);
    if (!r.ok) continue;
    const clave = s.participantId.toHexString();
    const previo = anillos.get(clave) ?? { primero: 0, segundo: 0 };
    anillos.set(clave, {
      primero: previo.primero + r.value.firstRingCount,
      segundo: previo.segundo + r.value.secondRingCount,
    });
  }
  return anillos;
}

/** Los que cambian de puesto en una categoría de un torneo. */
function cambiosDeLaCategoria(
  torneo: TorneoPublicado,
  categoria: BowCategory,
  grupo: readonly ConAmbosCriterios[],
): CambioDePodio[] {
  const antes = puestos(grupo, criterioViejo);
  const despues = puestos(grupo, criterioNuevo);

  return [...grupo].sort(comparePersonName).flatMap((m) => {
    const id = m._id.toHexString();
    const a = antes.get(id) ?? 0;
    const d = despues.get(id) ?? 0;
    if (a === d) return [];
    return [
      {
        torneo: torneo.name,
        fecha: torneo.date,
        categoria,
        arquero: `${m.lastName}, ${m.firstName}`,
        antes: a,
        despues: d,
      },
    ];
  });
}

export async function podiosQueCambian(db: Db): Promise<CambioDePodio[]> {
  const torneos = await db
    .collection(COLLECTIONS.tournaments)
    .find<TorneoPublicado>(
      { status: 'publicado', archivedAt: { $in: [null] } },
      { projection: { name: 1, date: 1 } },
    )
    .sort({ date: 1 })
    .toArray();

  const cambios: CambioDePodio[] = [];

  for (const torneo of torneos) {
    const miembros = await db
      .collection(COLLECTIONS.participants)
      .find<Participante>({ tournamentId: torneo._id, status: { $ne: 'ausente' } })
      .toArray();
    const puntajes = await db
      .collection(COLLECTIONS.scores)
      .find<Puntaje>(
        { tournamentId: torneo._id },
        { projection: { participantId: 1, modality: 1, arrows: 1 } },
      )
      .toArray();

    const anillos = anillosPorParticipante(puntajes);
    const conAmbos: ConAmbosCriterios[] = miembros.map((m) => ({
      ...m,
      ...(anillos.get(m._id.toHexString()) ?? { primero: 0, segundo: 0 }),
    }));

    for (const categoria of BOW_CATEGORIES) {
      const grupo = conAmbos.filter((m) => m.category === categoria);
      if (grupo.length > 1) cambios.push(...cambiosDeLaCategoria(torneo, categoria, grupo));
    }
  }

  return cambios;
}
