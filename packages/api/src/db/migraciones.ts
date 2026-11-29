/**
 * Migraciones de datos que corren al arrancar el servidor.
 *
 * Cada una es **idempotente**: corre en cada arranque y, si no hay nada que
 * migrar, no toca nada. Así no hace falta acordarse de correrla a mano antes
 * del deploy, y un servidor nuevo nunca levanta contra datos que no entiende.
 */

import { type Modality, STAKES, validateTargetScore } from '@bal/shared';
import type { AnyBulkWriteOperation, Db, ObjectId } from 'mongodb';
import { COLLECTIONS } from './types.js';

export interface ResultadoDeMigracion {
  readonly archers: number;
  readonly participants: number;
  readonly standings: number;
  readonly tournaments: number;
}

const CLAVE_VIEJA = 'razo';
const CLAVE_NUEVA = 'raso';

/**
 * Renombra la categoría `razo` → `raso` (2026-11-11).
 *
 * La categoría es la clave que se guarda, no sólo la etiqueta. Un documento que
 * quedara con la clave vieja rompe la UI (`CATEGORY_INFO['razo']` no existe) y
 * desaparece en silencio de podios y rankings, que agrupan por `BOW_CATEGORIES`.
 *
 * Toca los cuatro lugares donde se guarda una categoría: el padrón, el snapshot
 * de cada participante, la liga materializada y el mapa de estacas de cada
 * torneo. El `auditLog` **no** se toca: es un registro histórico y se lee como
 * texto, nunca se agrupa por categoría.
 *
 * Los índices únicos que incluyen `category` (`uk_dni_category`,
 * `uk_temporada_archer`) no pueden chocar: antes de esta migración `raso` no
 * existía como clave.
 */
export async function migrarCategoriaRazoARaso(db: Db): Promise<ResultadoDeMigracion> {
  const renombrarCategoria = async (nombre: string) => {
    const r = await db
      .collection(nombre)
      .updateMany({ category: CLAVE_VIEJA }, { $set: { category: CLAVE_NUEVA } });
    return r.modifiedCount;
  };

  const archers = await renombrarCategoria(COLLECTIONS.archers);
  const participants = await renombrarCategoria(COLLECTIONS.participants);
  const standings = await renombrarCategoria(COLLECTIONS.standings);

  // Un mismo torneo puede tener la clave vieja en más de una estaca (el mapa es
  // editable). No se usa `stakeMap.<estaca>.$[c]`: un torneo viejo puede no
  // tener todas las estacas en el mapa, y Mongo rechaza el update entero si la
  // ruta no existe —lo que tumbaría el arranque—. El pipeline recorre las
  // estacas que el documento sí tiene.
  const r = await db
    .collection(COLLECTIONS.tournaments)
    .updateMany({ $or: STAKES.map((s) => ({ [`stakeMap.${s}`]: CLAVE_VIEJA })) }, [
      {
        $set: {
          stakeMap: {
            $arrayToObject: {
              $map: {
                input: { $objectToArray: '$stakeMap' },
                as: 'e',
                in: {
                  k: '$$e.k',
                  v: {
                    $map: {
                      input: '$$e.v',
                      as: 'c',
                      in: { $cond: [{ $eq: ['$$c', CLAVE_VIEJA] }, CLAVE_NUEVA, '$$c'] },
                    },
                  },
                },
              },
            },
          },
        },
      },
    ]);

  return { archers, participants, standings, tournaments: r.modifiedCount };
}

export interface ResultadoDeAnillos {
  /** Puntajes a los que se les derivaron los anillos. */
  readonly scores: number;
  /** Participantes a los que se les sumaron. */
  readonly participants: number;
  /**
   * Acumulados de la liga sin `totalFirstRing`. Esta migración **no** los
   * recalcula: eso es `publishService.reconcileStandings`, que sabe qué torneos
   * suman. Quien arranca el servidor lo llama si esto es mayor que 0.
   */
  readonly standingsSinAnillos: number;
}

/** Lo que hace falta de un puntaje viejo para derivarle los anillos. */
interface PuntajeSinAnillos {
  _id: ObjectId;
  participantId: ObjectId;
  modality: Modality;
  arrows: string[];
}

const SIN_ANILLOS = { firstRingCount: { $exists: false } };

/**
 * Backfill del 1er y 2do anillo (2026-11-29, `BE-32`).
 *
 * Con el desempate por anillos (`SH-14`), un documento sin `firstRingCount`
 * rompe el podio en silencio: `undefined - undefined` es `NaN`, que el
 * comparador toma como empate. Por eso corre al arrancar y no a mano.
 *
 * Los anillos se derivan **de las flechas** con `validateTargetScore`, que es la
 * misma cuenta que hace el servidor al recibir un puntaje: nunca de otro rollup.
 * Después, cada participante sin los campos recibe la suma de los suyos.
 */
export async function migrarAnillos(db: Db): Promise<ResultadoDeAnillos> {
  const scores = db.collection(COLLECTIONS.scores);
  const participants = db.collection(COLLECTIONS.participants);

  const viejos = await scores
    .find<PuntajeSinAnillos>(SIN_ANILLOS, {
      projection: { participantId: 1, modality: 1, arrows: 1 },
    })
    .toArray();

  const operaciones: AnyBulkWriteOperation[] = viejos.flatMap((s) => {
    const r = validateTargetScore(s.modality, s.arrows.length, s.arrows);
    // Un puntaje inválido no debería existir (se valida al escribir). Si existe,
    // se deja como está: inventarle anillos sería peor que no tenerlos.
    if (!r.ok) return [];
    const { firstRingCount, secondRingCount } = r.value;
    return [
      {
        updateOne: {
          filter: { _id: s._id },
          update: { $set: { firstRingCount, secondRingCount } },
        },
      },
    ];
  });
  if (operaciones.length > 0) await scores.bulkWrite(operaciones, { ordered: false });

  const pendientes = await participants
    .find<{ _id: ObjectId }>(SIN_ANILLOS, { projection: { _id: 1 } })
    .toArray();

  if (pendientes.length > 0) {
    const ids = pendientes.map((p) => p._id);
    const sumas = await scores
      .aggregate<{ _id: ObjectId; primero: number; segundo: number }>([
        { $match: { participantId: { $in: ids } } },
        {
          $group: {
            _id: '$participantId',
            primero: { $sum: '$firstRingCount' },
            segundo: { $sum: '$secondRingCount' },
          },
        },
      ])
      .toArray();
    const porId = new Map(sumas.map((x) => [x._id.toHexString(), x]));

    await participants.bulkWrite(
      ids.map((_id) => {
        const suma = porId.get(_id.toHexString());
        return {
          updateOne: {
            filter: { _id },
            update: {
              $set: { firstRingCount: suma?.primero ?? 0, secondRingCount: suma?.segundo ?? 0 },
            },
          },
        };
      }),
      { ordered: false },
    );
  }

  const standingsSinAnillos = await db
    .collection(COLLECTIONS.standings)
    .countDocuments({ totalFirstRing: { $exists: false } });

  return { scores: operaciones.length, participants: pendientes.length, standingsSinAnillos };
}
