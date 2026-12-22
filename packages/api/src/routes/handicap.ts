/**
 * Hándicap, público y sin autenticación (`BE-44`, Fase 16).
 *
 * Archivo aparte de `publico.ts` porque el módulo se puede sacar: `app.ts` lo monta sólo si
 * `HANDICAP_SISTEMAS` lo prende. Ver `docs/handicap/HANDICAP_V1.md`.
 */

import { ObjectIdSchema } from '@bal/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { toObjectId } from '../lib/ids.js';
import { publicCache } from '../middleware/cache.js';
import { consultaValidada } from '../middleware/validate.js';
import { fichaDeHandicapV1, handicapV1Publico } from '../services/handicap/v1.js';

const HandicapQuery = z.strictObject({ torneo: ObjectIdSchema.optional() });

export const handicap = new Hono()
  .use('*', publicCache({ maxAge: 60 }))
  .get('/v1', consultaValidada(HandicapQuery), async (c) =>
    c.json(await handicapV1Publico(c.req.valid('query').torneo)),
  )
  .get('/v1/arqueros/:id', async (c) =>
    c.json(await fichaDeHandicapV1(toObjectId(c.req.param('id')).toHexString())),
  );
