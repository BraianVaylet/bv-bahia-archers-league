/**
 * Endpoints públicos de la landing. Sin autenticación.
 *
 * **Un torneo que no está publicado NUNCA expone puntajes.** Sólo la
 * distribución de patrullas y el avance. Ver `docs/FUNCTIONAL.md` §5.3.
 */

import { ArcherSelfRegisterSchema, ObjectIdSchema } from '@bal/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { toObjectId } from '../lib/ids.js';
import { publicCache } from '../middleware/cache.js';
import { bodyValidado, consultaValidada } from '../middleware/validate.js';
import * as archerService from '../services/archerService.js';
import * as arquerosPublicosService from '../services/arquerosPublicosService.js';
import * as rankingService from '../services/rankingService.js';
import * as seasonService from '../services/seasonService.js';
import * as tarjetaService from '../services/tarjetaService.js';
import * as tournamentQueryService from '../services/tournamentQueryService.js';

const RankingQuery = z.strictObject({
  seasonId: ObjectIdSchema,
});

export const publico = new Hono()
  .use('*', publicCache({ maxAge: 60 }))
  /*
    Los torneos cambian **mientras se juega**: se larga uno, avanzan las patrullas. Con 60 s de
    frescura y 300 de `stale-while-revalidate`, un navegador podía mostrar hasta seis minutos un
    listado sin el torneo recién largado (`FE-41`, prueba 1). 15 + 30: el `ETag` mantiene barato
    el 304. El ranking y las temporadas sólo cambian al publicar y se quedan en 60.
  */
  .use('/tournaments/*', publicCache({ maxAge: 15, staleWhileRevalidate: 30 }))

  /**
   * Autoregistro público (`BE-20`, `docs/SECURITY.md` §15).
   *
   * Nace `pendiente`: no es inscripción a nada, es un pedido de alta que un
   * admin tiene que aprobar desde WAFA (`BE-22`) antes de que sirva para algo.
   * La respuesta nunca incluye `dni` ni `registrationStatus` — ninguna ruta
   * sin sesión los devuelve, ni siquiera el del propio request.
   */
  .post('/archers', bodyValidado(ArcherSelfRegisterSchema), async (c) => {
    const input = c.req.valid('json');
    return c.json({ archer: await archerService.registerPublic(input) });
  })

  .get('/seasons', async (c) => c.json({ seasons: await seasonService.listar() }))

  /**
   * Ranking de liga por categoría, en tres vistas: General, Femenino y Masculino
   * (`SH-10`). El armado vive en `rankingService`.
   */
  .get('/rankings', consultaValidada(RankingQuery), async (c) => {
    const { seasonId } = c.req.valid('query');
    return c.json(await rankingService.rankingDeTemporada(toObjectId(seasonId)));
  })

  .get('/tournaments', async (c) => c.json(await tournamentQueryService.listadoPublico()))

  /**
   * Próximas fechas: los torneos sin iniciar de hoy en adelante, sólo la convocatoria (`BE-28`).
   *
   * **Va antes de `/tournaments/:id`**: si no, `upcoming` se tomaría como un id.
   */
  .get('/tournaments/upcoming', async (c) => c.json(await tournamentQueryService.proximasFechas()))

  .get('/tournaments/:id', async (c) =>
    c.json(await tournamentQueryService.detallePublico(toObjectId(c.req.param('id')))),
  )
  /**
   * Estadísticas de puntaje del torneo (`BE-37`): sólo agregados, sólo si está publicado. Las pide
   * la pestaña «Estadísticas» al abrirse, no el detalle: no le suman tiempo a quien no las mira.
   */
  .get('/tournaments/:id/estadisticas', async (c) =>
    c.json(await tournamentQueryService.estadisticasPublicas(toObjectId(c.req.param('id')))),
  )
  /**
   * Los puntajes de un arquero en un torneo publicado: cada flecha de cada
   * blanco. Es a donde lleva cada fila de los resultados.
   *
   * Un torneo sin publicar responde 404, igual que su detalle: **ningún puntaje
   * sale antes de que el admin lo publique**.
   */
  .get('/tournaments/:id/participants/:participantId', async (c) => {
    const tarjeta = await tarjetaService.tarjetaDeParticipante(
      toObjectId(c.req.param('id')),
      toObjectId(c.req.param('participantId')),
    );

    return c.json({ scorecard: tarjeta });
  })

  /**
   * Los arqueros con al menos un torneo publicado y no archivado (`BE-34`). Sin paginar: el padrón
   * del club es chico. Se revisa si pasa de 500.
   */
  .get('/archers', async (c) => c.json(await arquerosPublicosService.listadoPublico()))

  /** Ficha histórica de un arquero. Sin torneos publicados no hay ficha (404). */
  .get('/archers/:id', async (c) =>
    c.json(await arquerosPublicosService.fichaHistoricaPublica(toObjectId(c.req.param('id')))),
  );
