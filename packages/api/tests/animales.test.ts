import type { Db } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLog } from '../src/db/client.js';
import { seed } from '../src/db/seed.js';
import { resetEnvCache } from '../src/env.js';
import { resetBloqueos } from '../src/lib/bloqueoDeIngreso.js';
import { resetRateLimits } from '../src/middleware/rateLimit.js';
import {
  adminListo,
  type Cliente,
  clearDb,
  cliente,
  startDb,
  stopDb,
  testEnv,
  testEnvRaw,
} from './helpers.js';

/**
 * Catálogo de animales de 3D (`BE-40`, Fase 13).
 *
 * Lo gestiona el admin y alimenta el selector de animal de los blancos 3D. Un animal **no se
 * borra, se archiva** (decisión 6): los torneos que lo usan lo tienen copiado, y uno archivado
 * sale del selector. El nombre es único sin importar mayúsculas ni tildes: «Ciervo» y «ciérvo»
 * son el mismo animal en un selector.
 */

let db: Db;

beforeAll(async () => {
  Object.assign(process.env, testEnvRaw());
  resetEnvCache();
  db = await startDb();
}, 120_000);

afterAll(async () => {
  await stopDb();
});

afterEach(() => {
  resetRateLimits();
  resetBloqueos();
});

beforeEach(async () => {
  await clearDb(db);
  await seed(db, testEnv());
});

interface Animal {
  readonly id: string;
  readonly nombre: string;
  readonly activo: boolean;
}

async function alta(c: Cliente, nombre: string): Promise<Animal> {
  const res = await c.post('/api/admin/animals', { nombre });
  expect(res.status).toBe(201);
  return ((await res.json()) as { animal: Animal }).animal;
}

const listado = async (c: Cliente) =>
  ((await (await c.get('/api/admin/animals')).json()) as { animals: Animal[] }).animals;

describe('catálogo de animales (BE-40)', () => {
  it('da de alta un animal activo, sin los espacios del borde', async () => {
    const c = await adminListo();

    const ciervo = await alta(c, '  Ciervo  ');

    expect(ciervo).toEqual({ id: expect.any(String), nombre: 'Ciervo', activo: true });
    expect(await listado(c)).toEqual([ciervo]);
  });

  it('lista por nombre, sin importar el orden de alta', async () => {
    const c = await adminListo();
    await alta(c, 'Jabalí');
    await alta(c, 'ciervo');
    await alta(c, 'Oso');

    expect((await listado(c)).map((a) => a.nombre)).toEqual(['ciervo', 'Jabalí', 'Oso']);
  });

  it('un nombre repetido, con otras mayúsculas o tildes, es el mismo animal', async () => {
    const c = await adminListo();
    await alta(c, 'Jabalí');

    for (const repetido of ['Jabalí', 'jabali', 'JABALÍ ']) {
      const res = await c.post('/api/admin/animals', { nombre: repetido });
      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
        'ANIMAL_DUPLICATE',
      );
    }
    expect(await listado(c)).toHaveLength(1);
  });

  it('se renombra, y el nombre nuevo tampoco puede repetir otro', async () => {
    const c = await adminListo();
    const ciervo = await alta(c, 'Cierbo');
    await alta(c, 'Oso');

    const ok = await c.patch(`/api/admin/animals/${ciervo.id}`, { nombre: 'Ciervo' });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { animal: Animal }).animal.nombre).toBe('Ciervo');

    const choca = await c.patch(`/api/admin/animals/${ciervo.id}`, { nombre: 'oso' });
    expect(choca.status).toBe(409);
  });

  it('se archiva y se reactiva; nunca se borra', async () => {
    const c = await adminListo();
    const oso = await alta(c, 'Oso');

    const archivado = await c.post(`/api/admin/animals/${oso.id}/archive`);
    expect(((await archivado.json()) as { animal: Animal }).animal.activo).toBe(false);
    expect(await listado(c)).toEqual([{ ...oso, activo: false }]);

    const reactivado = await c.post(`/api/admin/animals/${oso.id}/restore`);
    expect(((await reactivado.json()) as { animal: Animal }).animal.activo).toBe(true);

    expect((await c.del(`/api/admin/animals/${oso.id}`)).status).toBe(404);
  });

  it('un animal que no existe responde 404', async () => {
    const c = await adminListo();
    const id = 'a'.repeat(24);

    expect((await c.patch(`/api/admin/animals/${id}`, { nombre: 'Oso' })).status).toBe(404);
    expect((await c.post(`/api/admin/animals/${id}/archive`)).status).toBe(404);
  });

  it('cada cambio deja su entrada en la auditoría', async () => {
    const c = await adminListo();
    const oso = await alta(c, 'Oso');
    await c.patch(`/api/admin/animals/${oso.id}`, { nombre: 'Oso pardo' });
    await c.post(`/api/admin/animals/${oso.id}/archive`);
    await c.post(`/api/admin/animals/${oso.id}/restore`);

    const entradas = await auditLog().find({ entity: 'animal' }).sort({ at: 1 }).toArray();
    expect(entradas.map((e) => e.action)).toEqual([
      'animal.create',
      'animal.update',
      'animal.archive',
      'animal.restore',
    ]);
    expect(entradas[1]?.meta).toEqual({ nombre: 'Oso pardo' });
  });

  describe('entrada', () => {
    it('sin sesión de admin: 401', async () => {
      const c = cliente();
      expect((await c.get('/api/admin/animals')).status).toBe(401);
      expect((await c.post('/api/admin/animals', { nombre: 'Oso' })).status).toBe(401);
    });

    it('campos de más, operadores de Mongo o un nombre vacío: 400', async () => {
      const c = await adminListo();

      for (const cuerpo of [
        { nombre: 'Oso', activo: false },
        { nombre: { $ne: null } },
        { nombre: '   ' },
        {},
      ]) {
        expect((await c.post('/api/admin/animals', cuerpo)).status).toBe(400);
      }
    });

    it('un id mal formado: 400 o 404, nunca un error de Mongo', async () => {
      const c = await adminListo();
      const res = await c.patch('/api/admin/animals/no-es-un-id', { nombre: 'Oso' });
      expect([400, 404]).toContain(res.status);
    });
  });
});
