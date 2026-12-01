import type { BowCategory } from '@bal/shared';
import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { auditLog, participants, patrols, standings, tournaments } from '../src/db/client.js';
import { seed } from '../src/db/seed.js';
import { resetEnvCache } from '../src/env.js';
import { decryptPin } from '../src/lib/crypto.js';
import { resetRateLimits } from '../src/middleware/rateLimit.js';
import * as publishService from '../src/services/publishService.js';
import { clearDb, startDb, stopDb, testEnv, testEnvRaw } from './helpers.js';

/**
 * Ciclo completo del torneo (BE-6, BE-7, BE-11, BE-12, BE-13).
 *
 * Crear → iniciar → anotar → firmar → cerrar → publicar → ver en la landing.
 */

const PASSWORD = 'password-de-test-1234';
const CSRF = 'c'.repeat(43);
let db: Db;
let uuidN = 0;
const uuid = () => `0192f3a1-8c4e-7000-9abc-${String(++uuidN).padStart(12, '0')}`;

const PNG = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]).toString('base64')}`;

beforeAll(async () => {
  Object.assign(process.env, testEnvRaw());
  resetEnvCache();
  db = await startDb();
}, 120_000);

afterAll(async () => stopDb());
afterEach(() => resetRateLimits());

beforeEach(async () => {
  await clearDb(db);
  await seed(db, testEnv());
});

function cliente() {
  const app = createApp();
  let sesion = '';
  const pedir = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set('cookie', [`bal_csrf=${CSRF}`, sesion].filter(Boolean).join('; '));
    headers.set('x-csrf-token', CSRF);
    if (init.body) headers.set('content-type', 'application/json');
    const res = await app.request(`http://localhost${path}`, { ...init, headers });
    const set = res.headers.get('set-cookie');
    if (set?.includes('bal_session=')) sesion = set.split(';')[0] ?? '';
    return res;
  };
  return {
    get: (p: string) => pedir(p),
    post: (p: string, b?: unknown) =>
      pedir(p, { method: 'POST', ...(b ? { body: JSON.stringify(b) } : {}) }),
    patch: (p: string, b: unknown) => pedir(p, { method: 'PATCH', body: JSON.stringify(b) }),
    del: (p: string) => pedir(p, { method: 'DELETE' }),
  };
}

async function admin() {
  const c = cliente();
  await c.post('/api/auth/admin/login', { username: 'admin', password: PASSWORD });
  await c.post('/api/auth/admin/password', {
    currentPassword: PASSWORD,
    newPassword: 'un-password-nuevo-largo',
  });
  return c;
}

const TARGETS = [
  { index: 1, modality: '3d', arrows: 2, description: null },
  { index: 2, modality: 'sala', arrows: 3, description: null },
];

/** Torneo creado con 2 raso, listo para iniciar. */
async function torneoNuevo(
  c: ReturnType<typeof cliente>,
  cats: [BowCategory, number][] = [['raso', 2]],
) {
  const s = await c.post('/api/admin/seasons', {
    name: 'Liga 2026',
    startsAt: '2026-01-01',
    endsAt: '2026-12-31',
  });
  const seasonId = ((await s.json()) as { season: { id: string } }).season.id;

  const archerIds: string[] = [];
  let n = 0;
  for (const [category, cantidad] of cats) {
    for (let i = 0; i < cantidad; i++) {
      n++;
      const r = await c.post('/api/admin/archers', {
        firstName: `Nombre${n}`,
        lastName: `Apellido${String(n).padStart(3, '0')}`,
        category,
      });
      archerIds.push(((await r.json()) as { archer: { id: string } }).archer.id);
    }
  }

  const t = await c.post('/api/admin/tournaments', {
    seasonId,
    name: 'Torneo',
    date: '2026-08-08',
    targets: TARGETS,
    archerIds,
  });
  return {
    seasonId,
    archerIds,
    tournamentId: ((await t.json()) as { tournament: { id: string } }).tournament.id,
  };
}

/** Otro torneo en la MISMA temporada, con los mismos arqueros. */
async function otroTorneoEn(
  c: ReturnType<typeof cliente>,
  seasonId: string,
  archerIds: string[],
  extra: Record<string, unknown> = {},
) {
  const t = await c.post('/api/admin/tournaments', {
    seasonId,
    name: 'Segunda fecha',
    date: '2026-09-08',
    targets: TARGETS,
    archerIds,
    ...extra,
  });
  return ((await t.json()) as { tournament: { id: string } }).tournament.id;
}

/** Recorre el torneo completo con la patrulla y lo deja cerrado. */
async function completarTorneo(tournamentId: string) {
  const todas = await patrols()
    .find({ tournamentId: new ObjectId(tournamentId) })
    .toArray();

  for (const p of todas) {
    const c = cliente();
    await c.post('/api/auth/patrol/login', {
      tournamentId,
      username: p.username,
      pin: decryptPin(p.pinEnc, testEnv().PIN_ENC_KEY),
    });

    const miembros = await participants().find({ patrolId: p._id }).toArray();

    // Puntajes distintos por arquero: si todos tiran igual empatan, y el
    // puesto compartido reparte los mismos puntos a todos. Ver DOMAIN_WA §9.1.
    const ops = miembros.flatMap((m, i) => [
      {
        type: 'score' as const,
        opId: uuid(),
        clientUpdatedAt: new Date().toISOString(),
        participantId: m._id.toHexString(),
        targetIndex: 1,
        arrows: i === 0 ? ['11', '11'] : ['10', '8'],
      },
      {
        type: 'score' as const,
        opId: uuid(),
        clientUpdatedAt: new Date().toISOString(),
        participantId: m._id.toHexString(),
        targetIndex: 2,
        arrows: i === 0 ? ['X', '10', '9'] : ['8', '7', '6'],
      },
    ]);
    await c.post('/api/wafl/sync', { ops });

    await c.post('/api/wafl/sync', {
      ops: miembros.map((m) => ({
        type: 'signature' as const,
        opId: uuid(),
        clientUpdatedAt: new Date().toISOString(),
        participantId: m._id.toHexString(),
        pngDataUrl: PNG,
      })),
    });

    await c.post('/api/wafl/sync', {
      ops: [{ type: 'close' as const, opId: uuid(), clientUpdatedAt: new Date().toISOString() }],
    });
  }
}

// ── BE-6 · Edición y bloqueo de blancos ──────────────────────────────────────

describe('edición del torneo', () => {
  it('permite editar libremente mientras está sin iniciar', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);

    const res = await c.patch(`/api/admin/tournaments/${tournamentId}`, {
      name: 'Nombre nuevo',
      targets: [{ index: 1, modality: 'campo', arrows: 3, description: null }],
    });

    expect(res.status).toBe(200);
    // 1 blanco de campo a 3 flechas × 6 = 18
    expect(
      ((await res.json()) as { tournament: { maxPossibleScore: number } }).tournament
        .maxPossibleScore,
    ).toBe(18);
  });

  it('BLOQUEA editar un blanco que ya tiene puntajes', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    // Cargar puntaje en el blanco 1.
    const p = await patrols().findOne({ tournamentId: new ObjectId(tournamentId) });
    const lider = cliente();
    await lider.post('/api/auth/patrol/login', {
      tournamentId,
      username: p?.username,
      pin: decryptPin(p?.pinEnc ?? '', testEnv().PIN_ENC_KEY),
    });
    const m = await participants().findOne({ patrolId: p?._id });
    await lider.post('/api/wafl/sync', {
      ops: [
        {
          type: 'score',
          opId: uuid(),
          clientUpdatedAt: new Date().toISOString(),
          participantId: m?._id.toHexString(),
          targetIndex: 1,
          arrows: ['11', '8'],
        },
      ],
    });

    const res = await c.patch(`/api/admin/tournaments/${tournamentId}`, {
      targets: [
        { index: 1, modality: 'sala', arrows: 3, description: null },
        { index: 2, modality: 'sala', arrows: 3, description: null },
      ],
    });

    expect(res.status).toBe(409);
    const body = (await res.json()) as {
      error: { code: string; details?: { targetIndex: number } };
    };
    expect(body.error.code).toBe('TARGET_LOCKED');
    expect(body.error.details?.targetIndex).toBe(1);
  });

  it('permite editar un blanco SIN puntajes con el torneo en proceso', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    // Nadie tiró todavía: los dos blancos son editables.
    const res = await c.patch(`/api/admin/tournaments/${tournamentId}`, {
      targets: [
        { index: 1, modality: '3d', arrows: 2, description: null },
        { index: 2, modality: 'campo', arrows: 3, description: null },
      ],
    });
    expect(res.status).toBe(200);
  });

  it('expone qué blancos están bloqueados', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    const res = await c.get(`/api/admin/tournaments/${tournamentId}/locked-targets`);
    expect(((await res.json()) as { lockedTargets: number[] }).lockedTargets).toEqual([]);
  });

  it('no deja eliminar un torneo ya iniciado', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    expect((await c.del(`/api/admin/tournaments/${tournamentId}`)).status).toBe(409);
  });
});

// ── BE-7 · Patrullas y credenciales ──────────────────────────────────────────

describe('patrullas y credenciales', () => {
  it('lista las patrullas con su PIN y su composición cuando se piden los PIN', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);

    const body = (await (
      await c.get(`/api/admin/tournaments/${tournamentId}/patrols?pins=1`)
    ).json()) as {
      patrols: { username: string; pin?: string; members: unknown[] }[];
      violations: unknown[];
    };

    expect(body.patrols[0]?.username).toBe('patrulla1');
    expect(body.patrols[0]?.pin).toMatch(/^\d{6}$/);
    expect(body.patrols[0]?.members).toHaveLength(2);
    expect(body.violations).toEqual([]);
  });

  it('registra en el audit log cada vez que se muestran los PIN', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.get(`/api/admin/tournaments/${tournamentId}/patrols?pins=1`);

    expect(await auditLog().countDocuments({ action: 'patrol.pin.reveal' })).toBe(1);
  });

  /**
   * `REF6-7` / `S-7`. La pantalla del torneo pedía esta lista para mostrar el avance,
   * y el endpoint descifraba y devolvía todos los PIN en cada visita (y escribía
   * `patrol.pin.reveal`). Si cada vistazo al avance cuenta como «visualización de un
   * PIN», el registro se llena de ruido y deja de servir para lo que está. Los PIN
   * se piden a propósito, desde la pantalla de credenciales.
   */
  it('sin pedir los PIN, la lista no los trae ni escribe en el audit log', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);

    const res = await c.get(`/api/admin/tournaments/${tournamentId}/patrols`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { patrols: Record<string, unknown>[] };

    expect(body.patrols.length).toBeGreaterThan(0);
    for (const patrulla of body.patrols) {
      // Ni el campo: que no esté es más fuerte que que esté vacío.
      expect(patrulla).not.toHaveProperty('pin');
    }
    expect(await auditLog().countDocuments({ action: 'patrol.pin.reveal' })).toBe(0);
  });

  it('el parámetro de los PIN es estricto: sólo pins=1, y nada más', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    const ruta = `/api/admin/tournaments/${tournamentId}/patrols`;

    for (const sufijo of ['?pins=0', '?pins=true', '?pins=', '?pins=2', '?otro=1']) {
      expect((await c.get(ruta + sufijo)).status, sufijo).toBe(400);
    }

    // Nada de eso devolvió PIN ni dejó rastro de que se hubieran mostrado.
    expect(await auditLog().countDocuments({ action: 'patrol.pin.reveal' })).toBe(0);
  });

  it('NO expone el PIN una vez publicado el torneo', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);
    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    // Aun pidiéndolos: publicado, la credencial no sirve para nada y no se expone.
    const body = (await (
      await c.get(`/api/admin/tournaments/${tournamentId}/patrols?pins=1`)
    ).json()) as {
      patrols: { pin?: string }[];
    };
    expect(body.patrols[0]?.pin).toBeUndefined();
    expect(await auditLog().countDocuments({ action: 'patrol.pin.reveal' })).toBe(0);
  });

  it('regenerar el PIN invalida la sesión de esa patrulla', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    const p = await patrols().findOne({ tournamentId: new ObjectId(tournamentId) });
    const lider = cliente();
    await lider.post('/api/auth/patrol/login', {
      tournamentId,
      username: p?.username,
      pin: decryptPin(p?.pinEnc ?? '', testEnv().PIN_ENC_KEY),
    });
    expect((await lider.get('/api/wafl/bundle')).status).toBe(200);

    const res = await c.post(`/api/admin/patrols/${p?._id.toHexString()}/pin/regenerate`);
    const nuevo = (await res.json()) as { pin: string };
    expect(nuevo.pin).toMatch(/^\d{6}$/);

    // La sesión vieja dejó de servir.
    expect((await lider.get('/api/wafl/bundle')).status).toBe(401);
  });
});

// ── BE-11 · Desbloqueo de firma ──────────────────────────────────────────────

describe('desbloqueo de firma', () => {
  it('permite cerrar cuando un arquero se fue sin firmar', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    const p = await patrols().findOne({ tournamentId: new ObjectId(tournamentId) });
    const lider = cliente();
    await lider.post('/api/auth/patrol/login', {
      tournamentId,
      username: p?.username,
      pin: decryptPin(p?.pinEnc ?? '', testEnv().PIN_ENC_KEY),
    });

    const miembros = await participants().find({ patrolId: p?._id }).toArray();
    await lider.post('/api/wafl/sync', {
      ops: miembros.flatMap((m) => [
        {
          type: 'score' as const,
          opId: uuid(),
          clientUpdatedAt: new Date().toISOString(),
          participantId: m._id.toHexString(),
          targetIndex: 1,
          arrows: ['11', '11'],
        },
        {
          type: 'score' as const,
          opId: uuid(),
          clientUpdatedAt: new Date().toISOString(),
          participantId: m._id.toHexString(),
          targetIndex: 2,
          arrows: ['X', '10', '9'],
        },
      ]),
    });

    // Sólo firma el primero.
    await lider.post('/api/wafl/sync', {
      ops: [
        {
          type: 'signature' as const,
          opId: uuid(),
          clientUpdatedAt: new Date().toISOString(),
          participantId: miembros[0]?._id.toHexString(),
          pngDataUrl: PNG,
        },
      ],
    });

    const sinFirmar = miembros[1];
    const desbloqueo = await c.post(
      `/api/admin/participants/${sinFirmar?._id.toHexString()}/signature/unlock`,
      { reason: 'Se fue antes de firmar, avisó al organizador.' },
    );
    expect(desbloqueo.status).toBe(200);

    const cierre = (await (
      await lider.post('/api/wafl/sync', {
        ops: [{ type: 'close', opId: uuid(), clientUpdatedAt: new Date().toISOString() }],
      })
    ).json()) as { results: { status: string }[] };

    expect(cierre.results[0]?.status).toBe('applied');
  });

  it('deja rastro de la excepción: quién y por qué', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    const m = await participants().findOne({ tournamentId: new ObjectId(tournamentId) });

    await c.post(`/api/admin/participants/${m?._id.toHexString()}/signature/unlock`, {
      reason: 'Se fue antes de firmar.',
    });

    const doc = await participants().findOne({ _id: m?._id });
    expect(doc?.signature?.unlockedBy).not.toBeNull();
    expect(doc?.signature?.unlockReason).toBe('Se fue antes de firmar.');

    const entrada = await auditLog().findOne({ action: 'signature.unlock' });
    expect(entrada?.meta.reason).toBe('Se fue antes de firmar.');
  });

  it('exige un motivo', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    const m = await participants().findOne({ tournamentId: new ObjectId(tournamentId) });

    const res = await c.post(`/api/admin/participants/${m?._id.toHexString()}/signature/unlock`, {
      reason: '',
    });
    expect(res.status).toBe(400);
  });

  it('rechaza desbloquear a alguien que ya firmó', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    const m = await participants().findOne({ tournamentId: new ObjectId(tournamentId) });

    await c.post(`/api/admin/participants/${m?._id.toHexString()}/signature/unlock`, {
      reason: 'Primera vez, con motivo.',
    });
    const res = await c.post(`/api/admin/participants/${m?._id.toHexString()}/signature/unlock`, {
      reason: 'Segunda vez, con motivo.',
    });
    expect(res.status).toBe(409);
  });
});

// ── BE-12 · Publicar ─────────────────────────────────────────────────────────

describe('publicar', () => {
  it('rechaza publicar un torneo que no está completado', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);

    const res = await c.post(`/api/admin/tournaments/${tournamentId}/publish`);
    expect(res.status).toBe(409);
  });

  it('el torneo pasa a completado solo cuando cierran todas las patrullas', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);

    expect((await tournaments().findOne({ _id: new ObjectId(tournamentId) }))?.status).toBe(
      'completado',
    );
  });

  it('publica y materializa el ranking de la temporada', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);

    const res = await c.post(`/api/admin/tournaments/${tournamentId}/publish`);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { status: string; standingsUpdated: number };
    expect(body.status).toBe('publicado');
    expect(body.standingsUpdated).toBe(2);

    const acumulado = await standings().find({}).toArray();
    expect(acumulado).toHaveLength(2);
    expect(acumulado.every((s) => s.tournamentsPlayed === 1)).toBe(true);
    expect(acumulado.every((s) => s.topNPcts.length === 1)).toBe(true);
  });

  it('con empate, el acumulado de los dos queda igual', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    // Los dos tiran exactamente lo mismo.
    const p = await patrols().findOne({ tournamentId: new ObjectId(tournamentId) });
    const lider = cliente();
    await lider.post('/api/auth/patrol/login', {
      tournamentId,
      username: p?.username,
      pin: decryptPin(p?.pinEnc ?? '', testEnv().PIN_ENC_KEY),
    });
    const miembros = await participants().find({ patrolId: p?._id }).toArray();

    await lider.post('/api/wafl/sync', {
      ops: miembros.flatMap((m) => [
        {
          type: 'score' as const,
          opId: uuid(),
          clientUpdatedAt: new Date().toISOString(),
          participantId: m._id.toHexString(),
          targetIndex: 1,
          arrows: ['11', '11'],
        },
        {
          type: 'score' as const,
          opId: uuid(),
          clientUpdatedAt: new Date().toISOString(),
          participantId: m._id.toHexString(),
          targetIndex: 2,
          arrows: ['X', '10', '9'],
        },
      ]),
    });
    await lider.post('/api/wafl/sync', {
      ops: miembros.map((m) => ({
        type: 'signature' as const,
        opId: uuid(),
        clientUpdatedAt: new Date().toISOString(),
        participantId: m._id.toHexString(),
        pngDataUrl: PNG,
      })),
    });
    await lider.post('/api/wafl/sync', {
      ops: [{ type: 'close' as const, opId: uuid(), clientUpdatedAt: new Date().toISOString() }],
    });

    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    // Tiraron exactamente lo mismo: el acumulado de los dos queda igual.
    const acumulado = await standings().find({}).toArray();
    expect(acumulado).toHaveLength(2);
    expect(acumulado[0]?.bestNormalizedPct).toBe(acumulado[1]?.bestNormalizedPct);
    expect(acumulado[0]?.bestNormalizedPct).toBeGreaterThan(0);
  });

  // Recalcular desde cero en vez de sumar el delta es lo que lo hace idempotente.
  it('publicar dos veces NO duplica el acumulado', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);

    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);
    const segunda = await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    expect(segunda.status).toBe(409);
    const acumulado = await standings().find({}).toArray();
    expect(acumulado).toHaveLength(2);
    expect(acumulado.every((s) => s.tournamentsPlayed === 1)).toBe(true);
  });

  it('despublicar revierte el impacto en la liga', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);
    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    expect(await standings().countDocuments()).toBe(2);

    const res = await c.post(`/api/admin/tournaments/${tournamentId}/unpublish`, {
      reason: 'Se cargó mal un puntaje.',
    });
    expect(res.status).toBe(200);

    expect(await standings().countDocuments()).toBe(0);
    expect((await tournaments().findOne({ _id: new ObjectId(tournamentId) }))?.status).toBe(
      'completado',
    );
  });

  it('despublicar exige motivo y queda en el audit log', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);
    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    expect(
      (await c.post(`/api/admin/tournaments/${tournamentId}/unpublish`, { reason: '' })).status,
    ).toBe(400);

    await c.post(`/api/admin/tournaments/${tournamentId}/unpublish`, {
      reason: 'Se cargó mal un puntaje.',
    });
    expect((await auditLog().findOne({ action: 'tournament.unpublish' }))?.meta.reason).toBe(
      'Se cargó mal un puntaje.',
    );
  });
});

// ── BE-13 · Endpoints públicos ───────────────────────────────────────────────

describe('endpoints públicos', () => {
  it('no exigen sesión', async () => {
    expect((await cliente().get('/api/public/tournaments')).status).toBe(200);
  });

  it('un torneo en proceso muestra patrullas pero NINGÚN puntaje', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    const body = (await (
      await cliente().get(`/api/public/tournaments/${tournamentId}`)
    ).json()) as { tournament: { patrols: unknown[]; results?: unknown } };

    expect(body.tournament.patrols).toHaveLength(1);
    expect(body.tournament.results).toBeUndefined();
  });

  /**
   * El usuario de cada patrulla, para la botonera de WAFL (REF-6).
   *
   * **No expone nada nuevo.** El `username` es `patrulla${number}` y el
   * `number` ya venía en esta misma respuesta: se agrega para que el cliente no
   * tenga que repetir la regla de nombrado, no porque antes fuera secreto. El
   * PIN sigue siendo el único factor, y el rate limit lo protege.
   */
  it('expone el usuario de cada patrulla, que ya se derivaba del número', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c, [['raso', 4]]);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    const body = (await (
      await cliente().get(`/api/public/tournaments/${tournamentId}`)
    ).json()) as { tournament: { patrols: { number: number; username: string }[] } };

    for (const p of body.tournament.patrols) {
      expect(p.username).toBe(`patrulla${p.number}`);
    }
  });

  /**
   * El valor de inscripción, para la landing (REF-7).
   *
   * Es información que el club publica igual en el grupo y en la puerta: quien
   * mira si va al torneo quiere saber cuánto sale. Lo que **no** sale de acá es
   * quién pagó, que es del club.
   */
  it('expone el valor de la inscripción', async () => {
    const c = await admin();
    const { seasonId, archerIds } = await torneoNuevo(c);
    const id = await otroTorneoEn(c, seasonId, archerIds, {
      payment: { required: true, amount: 15_000 },
    });
    await c.post(`/api/admin/tournaments/${id}/start`);

    const body = (await (await cliente().get(`/api/public/tournaments/${id}`)).json()) as {
      tournament: { payment: { required: boolean; amount: number } };
    };

    expect(body.tournament.payment).toEqual({ required: true, amount: 15_000 });
  });

  it('NO expone quién pagó: eso es del club', async () => {
    const c = await admin();
    const { seasonId, archerIds } = await torneoNuevo(c);
    const id = await otroTorneoEn(c, seasonId, archerIds, {
      payment: { required: true, amount: 15_000 },
    });
    await c.post(`/api/admin/tournaments/${id}/start`);

    const crudo = await (await cliente().get(`/api/public/tournaments/${id}`)).text();

    expect(crudo).not.toMatch(/"paid"/);
    expect(crudo).not.toMatch(/collected|paidCount/);
  });

  // El PIN es el único factor. Que se filtre hace inútil todo lo demás.
  it('NUNCA expone el PIN de una patrulla', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    const crudo = await (await cliente().get(`/api/public/tournaments/${tournamentId}`)).text();

    expect(crudo).not.toMatch(/"pin"/i);
    expect(crudo).not.toMatch(/pinHash|pinEnc/);
  });

  // `BE-29` lo abre sólo de hoy en adelante: uno sin iniciar con fecha pasada no se va a jugar.
  it('un torneo sin iniciar con fecha pasada no es visible desde afuera', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c); // 2026-08-08

    expect((await cliente().get(`/api/public/tournaments/${tournamentId}`)).status).toBe(404);
  });

  /**
   * La página de una próxima fecha (`BE-29`, decisión 1 de la Fase 10: revierte la 7 de la Fase 9).
   *
   * Lo que se ve es **la convocatoria y quién va**: nombre, apellido y categoría de cada inscripto,
   * y cómo quedan las patrullas hasta ahora. **Lista blanca**: cada clave está nombrada acá, para que
   * una clave nueva del documento no pueda filtrarse. Nada de usuario ni estado de patrulla (no se
   * entra a WAFL a un torneo sin iniciar), ni estaca, unidad, DNI, pago, PIN o `archerId`.
   */
  describe('próxima fecha', () => {
    /** Una fecha `YYYY-MM-DD` dentro de `dias` días: los tests no pueden depender del calendario. */
    const enDias = (dias: number) =>
      new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10);

    async function proxima() {
      const c = await admin();
      const { seasonId, archerIds } = await torneoNuevo(c, [['raso', 2]]);
      const id = await otroTorneoEn(c, seasonId, archerIds, {
        date: enDias(10),
        payment: { required: true, amount: 15_000 },
      });
      return id;
    }

    it('se ve, con la lista blanca exacta y sin resultados', async () => {
      const id = await proxima();

      const res = await cliente().get(`/api/public/tournaments/${id}`);
      expect(res.status).toBe(200);
      const { tournament } = (await res.json()) as { tournament: Record<string, unknown> };

      expect(Object.keys(tournament).sort()).toEqual(
        [
          'date',
          'description',
          'id',
          'maxPossibleScore',
          'name',
          'patrols',
          'payment',
          'registrationUrl',
          'status',
          'targets',
        ].sort(),
      );
      expect(tournament.status).toBe('sin_iniciar');

      const patrullas = tournament.patrols as Record<string, unknown>[];
      expect(patrullas.length).toBeGreaterThan(0);
      for (const p of patrullas) {
        expect(Object.keys(p).sort()).toEqual(['members', 'number', 'startTargetIndex']);
        for (const m of p.members as Record<string, unknown>[]) {
          expect(Object.keys(m).sort()).toEqual(['category', 'firstName', 'lastName']);
        }
      }
      expect(patrullas.flatMap((p) => p.members as unknown[])).toHaveLength(2);
    });

    it('no expone usuario, PIN, DNI, pagos ni ids del padrón', async () => {
      const id = await proxima();

      const res = await cliente().get(`/api/public/tournaments/${id}`);
      // Un 404 no expone nada: el chequeo vale sólo sobre la respuesta de verdad.
      expect(res.status).toBe(200);
      const crudo = await res.text();

      expect(crudo).not.toMatch(/"username"|patrulla\d/);
      expect(crudo).not.toMatch(/"pin"|pinHash|pinEnc/i);
      expect(crudo).not.toMatch(/"dni"|"archerId"|"paid"|"stake"|"unit"/);
    });

    it('un torneo en proceso sigue igual: con usuario y avance para WAFL', async () => {
      const c = await admin();
      const { tournamentId } = await torneoNuevo(c);
      await c.post(`/api/admin/tournaments/${tournamentId}/start`);

      const body = (await (
        await cliente().get(`/api/public/tournaments/${tournamentId}`)
      ).json()) as { tournament: { patrols: Record<string, unknown>[] } };

      expect(body.tournament.patrols[0]).toHaveProperty('username');
      expect(body.tournament.patrols[0]).toHaveProperty('targetsCompleted');
    });

    // `FE-79`, Fase 14: la landing dibuja la letra de cada arquero (turno y lado).
    it('en proceso, cada arquero trae su unidad y su lado, y nada más del padrón', async () => {
      const c = await admin();
      const { tournamentId } = await torneoNuevo(c);
      await c.post(`/api/admin/tournaments/${tournamentId}/start`);

      const body = (await (
        await cliente().get(`/api/public/tournaments/${tournamentId}`)
      ).json()) as { tournament: { patrols: { members: Record<string, unknown>[] }[] } };

      const miembros = body.tournament.patrols.flatMap((p) => p.members);
      expect(miembros.length).toBeGreaterThan(0);
      for (const m of miembros) {
        expect(Object.keys(m).sort()).toEqual(
          ['category', 'firstName', 'lastName', 'position', 'stake', 'unit'].sort(),
        );
        expect(['izquierda', 'derecha']).toContain(m.position);
      }
    });
  });

  // El admin sí tiene que poder mirar los puntajes de un torneo completado: es
  // lo que está por aplicar a la liga.
  it('el admin ve los resultados con sus rollups y el número de patrulla', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    const body = (await (await c.get(`/api/admin/tournaments/${tournamentId}/results`)).json()) as {
      maxPossibleScore: number;
      participants: {
        lastName: string;
        patrolNumber: number;
        total: number;
        signed: boolean;
        signatureUnlocked: boolean;
      }[];
    };

    expect(body.maxPossibleScore).toBeGreaterThan(0);
    expect(body.participants.length).toBeGreaterThan(0);
    expect(body.participants[0]?.patrolNumber).toBe(1);
    expect(body.participants[0]?.signed).toBe(false);
    expect(body.participants[0]?.signatureUnlocked).toBe(false);
  });

  it('una firma desbloqueada se marca como tal: el podio se mira distinto', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    const antes = (await (
      await c.get(`/api/admin/tournaments/${tournamentId}/results`)
    ).json()) as { participants: { id: string }[] };
    const participantId = antes.participants[0]?.id as string;

    await c.post(`/api/admin/participants/${participantId}/signature/unlock`, {
      reason: 'Se fue antes de firmar.',
    });

    const despues = (await (
      await c.get(`/api/admin/tournaments/${tournamentId}/results`)
    ).json()) as { participants: { id: string; signed: boolean; signatureUnlocked: boolean }[] };

    const quien = despues.participants.find((p) => p.id === participantId);
    expect(quien?.signed).toBe(true);
    expect(quien?.signatureUnlocked).toBe(true);
  });

  it('sin sesión de admin no se ven los resultados', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);

    expect((await cliente().get(`/api/admin/tournaments/${tournamentId}/results`)).status).toBe(
      401,
    );
  });

  it('un torneo completado pero SIN publicar tampoco expone resultados', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);

    expect((await cliente().get(`/api/public/tournaments/${tournamentId}`)).status).toBe(404);
  });

  it('un torneo publicado sí expone los resultados', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);
    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    const body = (await (
      await cliente().get(`/api/public/tournaments/${tournamentId}`)
    ).json()) as { tournament: { results: { total: number }[] } };

    expect(body.tournament.results).toHaveLength(2);
    // Primero: 3D 11+11 = 22 · sala X+10+9 = 29 → 51
    // Segundo: 3D 10+8 = 18 · sala 8+7+6 = 21 → 39
    expect(body.tournament.results.map((r) => r.total).sort((a, b) => b - a)).toEqual([51, 39]);
  });

  /**
   * Cada fila de resultados, por lista blanca (`BE-33`): los anillos en vez de los
   * dieces, que en campo y 3D daban siempre 0. Ni el inner ni el `tenCount` salen más.
   */
  it('cada resultado trae 1er anillo, 2do anillo, X y M, y nada más', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);
    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    const body = (await (
      await cliente().get(`/api/public/tournaments/${tournamentId}`)
    ).json()) as { tournament: { results: Record<string, unknown>[] } };

    const primero = body.tournament.results.find((r) => r.total === 51);
    expect(Object.keys(primero ?? {}).sort()).toEqual(
      [
        'category',
        'firstName',
        'firstRingCount',
        'id',
        'lastName',
        'mCount',
        'normalizedPct',
        'secondRingCount',
        'total',
        'xCount',
      ].sort(),
    );
    // 3D `11 11`: dos de 1er anillo. Sala `X 10 9`: dos de 1er anillo, uno de 2do y una X.
    expect(primero).toMatchObject({ firstRingCount: 4, secondRingCount: 1, xCount: 1, mCount: 0 });
  });

  it('el ranking separa a los que todavía no clasifican', async () => {
    const c = await admin();
    const { seasonId, tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);
    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    const body = (await (
      await cliente().get(`/api/public/rankings?seasonId=${seasonId}`)
    ).json()) as {
      categories: { category: string; general: { ranked: unknown[]; notYetEligible: unknown[] } }[];
    };

    // Con un solo torneo nadie clasifica todavía: hacen falta 2.
    expect(body.categories[0]?.general.ranked).toHaveLength(0);
    expect(body.categories[0]?.general.notYetEligible).toHaveLength(2);
  });

  it('las respuestas públicas llevan cabeceras de caché', async () => {
    const res = await cliente().get('/api/public/tournaments');
    expect(res.headers.get('cache-control')).toContain('max-age');
    expect(res.headers.get('etag')).toBeTruthy();
  });
});

// ── Tarjeta de puntajes de un arquero (flecha por flecha) ───────────────────

/**
 * Desde los resultados de un torneo publicado se entra a un arquero y se ve
 * qué sacó en cada flecha de cada blanco. La landing no lee ningún total de
 * ahí: el servidor deriva el valor de cada flecha desde su token.
 */
describe('tarjeta de puntajes de un arquero', () => {
  /** Deja el torneo publicado y devuelve los resultados tal como los ve la landing. */
  async function torneoPublicado(c: ReturnType<typeof cliente>) {
    const { seasonId, archerIds, tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);
    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    const detalle = (await (
      await cliente().get(`/api/public/tournaments/${tournamentId}`)
    ).json()) as { tournament: { results: { id: string; total: number }[] } };

    return { seasonId, archerIds, tournamentId, resultados: detalle.tournament.results };
  }

  interface Tarjeta {
    scorecard: {
      archer: { firstName: string; lastName: string; category: string };
      total: number;
      maxTotal: number;
      rows: {
        index: number;
        modality: string;
        arrows: { token: string; value: number }[] | null;
        total: number;
        maxTotal: number;
      }[];
    };
  }

  it('cada resultado trae el id con el que se abre su tarjeta', async () => {
    const c = await admin();
    const { resultados } = await torneoPublicado(c);

    expect(resultados.every((r) => /^[0-9a-f]{24}$/.test(r.id))).toBe(true);
    expect(new Set(resultados.map((r) => r.id)).size).toBe(2);
  });

  it('muestra cada flecha de cada blanco, con su valor, del arquero elegido', async () => {
    const c = await admin();
    const { tournamentId, resultados } = await torneoPublicado(c);
    const primero = resultados.find((r) => r.total === 51);

    const res = await cliente().get(
      `/api/public/tournaments/${tournamentId}/participants/${primero?.id}`,
    );
    expect(res.status).toBe(200);

    const { scorecard } = (await res.json()) as Tarjeta;
    expect(scorecard.rows).toEqual([
      {
        index: 1,
        modality: '3d',
        arrows: [
          { token: '11', value: 11 },
          { token: '11', value: 11 },
        ],
        total: 22,
        maxTotal: 22,
      },
      {
        index: 2,
        modality: 'sala',
        arrows: [
          { token: 'X', value: 10 },
          { token: '10', value: 10 },
          { token: '9', value: 9 },
        ],
        total: 29,
        maxTotal: 30,
      },
    ]);
    // El total sale de las flechas y coincide con el del listado de resultados.
    expect(scorecard.total).toBe(51);
    expect(scorecard.maxTotal).toBe(52);
  });

  // El detalle del torneo ya oculta los puntajes si no está publicado; la
  // tarjeta tiene que hacer lo mismo o sería la puerta de atrás.
  it('un torneo sin publicar NO expone la tarjeta: 404', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);

    const participante = await participants().findOne({ tournamentId: new ObjectId(tournamentId) });
    const res = await cliente().get(
      `/api/public/tournaments/${tournamentId}/participants/${participante?._id.toHexString()}`,
    );

    expect(res.status).toBe(404);
  });

  it('el participante de OTRO torneo no se abre bajo este: 404', async () => {
    const c = await admin();
    const { seasonId, archerIds, tournamentId } = await torneoPublicado(c);
    const otroId = await otroTorneoEn(c, seasonId, archerIds);
    await c.post(`/api/admin/tournaments/${otroId}/start`);
    await completarTorneo(otroId);
    await c.post(`/api/admin/tournaments/${otroId}/publish`);

    const ajeno = await participants().findOne({ tournamentId: new ObjectId(otroId) });
    const res = await cliente().get(
      `/api/public/tournaments/${tournamentId}/participants/${ajeno?._id.toHexString()}`,
    );

    expect(res.status).toBe(404);
  });

  it('un participante ausente no tiene tarjeta: 404', async () => {
    const c = await admin();
    const { tournamentId, resultados } = await torneoPublicado(c);
    const elegido = resultados[0]?.id ?? '';
    await participants().updateOne({ _id: new ObjectId(elegido) }, { $set: { status: 'ausente' } });

    const res = await cliente().get(
      `/api/public/tournaments/${tournamentId}/participants/${elegido}`,
    );

    expect(res.status).toBe(404);
  });

  it('un id malformado o inexistente responde 404, no 500', async () => {
    const c = await admin();
    const { tournamentId } = await torneoPublicado(c);

    for (const participante of ['no-es-un-id', '0'.repeat(24), '{"$ne":null}']) {
      const res = await cliente().get(
        `/api/public/tournaments/${tournamentId}/participants/${encodeURIComponent(participante)}`,
      );
      expect(res.status).toBe(404);
    }
  });

  /** Para ordenar el gráfico como se tiró (decisión 7 de la Fase 11). */
  it('trae el blanco de inicio de su patrulla y sus anillos', async () => {
    const c = await admin();
    const { tournamentId, resultados } = await torneoPublicado(c);
    const primero = resultados.find((r) => r.total === 51);

    const detalle = (await (
      await cliente().get(`/api/public/tournaments/${tournamentId}`)
    ).json()) as {
      tournament: { patrols: { startTargetIndex: number; members: { lastName: string }[] }[] };
    };
    const { scorecard } = (await (
      await cliente().get(`/api/public/tournaments/${tournamentId}/participants/${primero?.id}`)
    ).json()) as {
      scorecard: {
        archer: { lastName: string };
        startTargetIndex: number;
        firstRingCount: number;
        secondRingCount: number;
      };
    };

    const suPatrulla = detalle.tournament.patrols.find((p) =>
      p.members.some((m) => m.lastName === scorecard.archer.lastName),
    );
    expect(scorecard.startTargetIndex).toBe(suPatrulla?.startTargetIndex);
    expect([scorecard.firstRingCount, scorecard.secondRingCount]).toEqual([4, 1]);
  });

  // La ruta es pública: lo que se serializa va por lista blanca.
  it('NO expone la firma, si pagó, el DNI ni el id del arquero', async () => {
    const c = await admin();
    const { tournamentId, resultados } = await torneoPublicado(c);

    const crudo = await (
      await cliente().get(
        `/api/public/tournaments/${tournamentId}/participants/${resultados[0]?.id}`,
      )
    ).text();

    expect(crudo).not.toMatch(/signature|pngDataUrl|scorecardHash|"paid"|dni|archerId|patrolId/i);
  });
});

// ── SH-9 · Ranking «mejor de N» ──────────────────────────────────────────────

/**
 * El ranking de la liga promedia los `LEAGUE_BEST_N` mejores porcentajes de la
 * temporada. Reemplazó al ranking por posición (puntos 5-4-3-2-1), retirado el
 * 2026-10-24: un porcentaje suelto premia el día bueno; el promedio de los
 * mejores premia la regularidad.
 */
describe('ranking mejor de N', () => {
  /** Deja dos torneos publicados en la misma temporada. */
  async function dosTorneosPublicados(c: ReturnType<typeof cliente>) {
    const { seasonId, archerIds, tournamentId } = await torneoNuevo(c);

    for (const id of [tournamentId, await otroTorneoEn(c, seasonId, archerIds)]) {
      await c.post(`/api/admin/tournaments/${id}/start`);
      await completarTorneo(id);
      await c.post(`/api/admin/tournaments/${id}/publish`);
    }

    return seasonId;
  }

  it('rechaza un `mode` en la query — ya no existen modos', async () => {
    const c = await admin();
    const { seasonId } = await torneoNuevo(c);

    const res = await cliente().get(`/api/public/rankings?seasonId=${seasonId}&mode=best_two`);
    expect(res.status).toBe(400);
  });

  it('guarda los `LEAGUE_BEST_N` (default 2) mejores porcentajes al publicar', async () => {
    const seasonId = await dosTorneosPublicados(await admin());

    const doc = await standings().findOne({ seasonId: new ObjectId(seasonId) });
    expect(doc?.topNPcts).toHaveLength(2);
    expect(doc?.tournamentsPlayed).toBe(2);
  });

  /**
   * Los acumulados escritos ANTES de «mejor de N» no tienen `topNPcts`, y
   * ninguna publicación futura los toca si nadie vuelve a publicar esa
   * temporada. `db:reconcile` es lo que los alcanza.
   */
  it('`reconcile` recalcula los acumulados que quedaron con la forma vieja', async () => {
    const seasonId = await dosTorneosPublicados(await admin());

    // Se simula el documento viejo: sin el campo.
    await standings().updateMany({}, { $unset: { topNPcts: '' } });
    expect((await standings().findOne({}))?.topNPcts).toBeUndefined();

    const resultado = await publishService.reconcileStandings();

    expect(resultado.seasons).toBe(1);
    expect(resultado.standings).toBeGreaterThan(0);

    const doc = await standings().findOne({ seasonId: new ObjectId(seasonId) });
    expect(doc?.topNPcts).toHaveLength(2);
  });

  it('el ranking público expone el promedio de los mejores porcentajes', async () => {
    const seasonId = await dosTorneosPublicados(await admin());

    const res = (await (
      await cliente().get(`/api/public/rankings?seasonId=${seasonId}`)
    ).json()) as {
      categories: { general: { ranked: { bestNAvgPct: number; topNPcts: number[] }[] } }[];
    };

    const primero = res.categories[0]?.general.ranked[0];
    if (!primero) throw new Error('el ranking vino vacío');

    // Los dos torneos son idénticos, así que los dos porcentajes coinciden. Lo
    // que se verifica es que el valor sea el promedio de los que están
    // guardados, no un número suelto.
    const [a, b] = primero.topNPcts as [number, number];
    expect(primero.bestNAvgPct).toBe(Math.round(((a + b) / 2) * 100) / 100);
  });
});

// ── BE-19 · Sexo, de punta a punta ───────────────────────────────────────────

/**
 * El sexo nace en el arquero y viaja congelado por el torneo igual que
 * `category`: `ArcherDoc` → snapshot en `ParticipantDoc` → acumulado en
 * `StandingDoc`. Un arquero sin sexo cargado no rompe nada en el camino.
 */
describe('sexo: del arquero al standing', () => {
  it('viaja de punta a punta, y un arquero sin sexo no rompe nada', async () => {
    const c = await admin();
    const s = await c.post('/api/admin/seasons', {
      name: 'Liga 2026',
      startsAt: '2026-01-01',
      endsAt: '2026-12-31',
    });
    const seasonId = ((await s.json()) as { season: { id: string } }).season.id;

    const conSexo = await c.post('/api/admin/archers', {
      firstName: 'Ana',
      lastName: 'Arquera',
      category: 'raso',
      sex: 'femenino',
    });
    const sinSexo = await c.post('/api/admin/archers', {
      firstName: 'Beto',
      lastName: 'Arquero',
      category: 'raso',
    });
    const archerIds = [
      ((await conSexo.json()) as { archer: { id: string } }).archer.id,
      ((await sinSexo.json()) as { archer: { id: string } }).archer.id,
    ];

    const t = await c.post('/api/admin/tournaments', {
      seasonId,
      name: 'Torneo',
      date: '2026-08-08',
      targets: TARGETS,
      archerIds,
    });
    const tournamentId = ((await t.json()) as { tournament: { id: string } }).tournament.id;

    const miembros = await participants()
      .find({ tournamentId: new ObjectId(tournamentId) })
      .toArray();
    expect(miembros.find((m) => m.lastName === 'Arquera')?.sex).toBe('femenino');
    expect(miembros.find((m) => m.lastName === 'Arquero')?.sex).toBeNull();

    await c.post(`/api/admin/tournaments/${tournamentId}/start`);
    await completarTorneo(tournamentId);
    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    const acumulados = await standings()
      .find({ seasonId: new ObjectId(seasonId) })
      .toArray();
    expect(acumulados.find((a) => a.lastName === 'Arquera')?.sex).toBe('femenino');
    expect(acumulados.find((a) => a.lastName === 'Arquero')?.sex).toBeNull();
  });

  /**
   * El padrón viejo: arqueros que jugaron —y cuyos torneos ya se publicaron—
   * antes de que existiera `sex`. El admin les completa el dato después, y
   * tienen que pasar a contar en Femenino o Masculino sin republicar nada.
   */
  describe('cargado después de jugar', () => {
    type Ranking = {
      categories: {
        category: string;
        femenino: { notYetEligible: { lastName: string }[] };
        masculino: { notYetEligible: { lastName: string }[] };
      }[];
    };

    const vistasDeRaso = async (seasonId: string) => {
      const body = (await (
        await cliente().get(`/api/public/rankings?seasonId=${seasonId}`)
      ).json()) as Ranking;
      const raso = body.categories.find((cat) => cat.category === 'raso');
      return {
        femenino: raso?.femenino.notYetEligible.map((a) => a.lastName) ?? [],
        masculino: raso?.masculino.notYetEligible.map((a) => a.lastName) ?? [],
      };
    };

    /** Torneo de 2 raso sin sexo, jugado y publicado. */
    const publicadoSinSexo = async (c: ReturnType<typeof cliente>) => {
      const torneo = await torneoNuevo(c);
      await c.post(`/api/admin/tournaments/${torneo.tournamentId}/start`);
      await completarTorneo(torneo.tournamentId);
      await c.post(`/api/admin/tournaments/${torneo.tournamentId}/publish`);
      return torneo;
    };

    it('entra al ranking de su sexo apenas el admin lo carga', async () => {
      const c = await admin();
      const { seasonId, archerIds } = await publicadoSinSexo(c);
      expect(await vistasDeRaso(seasonId)).toEqual({ femenino: [], masculino: [] });

      const res = await c.patch(`/api/admin/archers/${archerIds[0]}`, {
        firstName: 'Nombre1',
        lastName: 'Apellido001',
        category: 'raso',
        sex: 'femenino',
      });
      expect(res.status).toBe(200);

      expect(await vistasDeRaso(seasonId)).toEqual({ femenino: ['Apellido001'], masculino: [] });
    });

    it('sigue ahí después de recalcular la liga desde los torneos', async () => {
      const c = await admin();
      const { seasonId, archerIds } = await publicadoSinSexo(c);

      await c.patch(`/api/admin/archers/${archerIds[0]}`, {
        firstName: 'Nombre1',
        lastName: 'Apellido001',
        category: 'raso',
        sex: 'masculino',
      });
      await publishService.reconcileStandings();

      expect(await vistasDeRaso(seasonId)).toEqual({ femenino: [], masculino: ['Apellido001'] });
    });

    it('un sexo mal cargado se corrige: cambia de vista, no queda en las dos', async () => {
      const c = await admin();
      const { seasonId, archerIds } = await publicadoSinSexo(c);
      const datos = { firstName: 'Nombre1', lastName: 'Apellido001', category: 'raso' };

      await c.patch(`/api/admin/archers/${archerIds[0]}`, { ...datos, sex: 'femenino' });
      await c.patch(`/api/admin/archers/${archerIds[0]}`, { ...datos, sex: 'masculino' });

      expect(await vistasDeRaso(seasonId)).toEqual({ femenino: [], masculino: ['Apellido001'] });
    });

    /**
     * Sólo `sex` viaja hacia atrás. El nombre del torneo es el de ese día:
     * `docs/ARCHITECTURE.md` §5, decisión 2, sigue en pie para todo lo demás.
     */
    it('corregir el nombre no reescribe el histórico del torneo', async () => {
      const c = await admin();
      const { tournamentId, archerIds } = await publicadoSinSexo(c);

      await c.patch(`/api/admin/archers/${archerIds[0]}`, {
        firstName: 'Nombre1',
        lastName: 'Corregido',
        category: 'raso',
        sex: 'femenino',
      });

      const miembro = await participants().findOne({
        tournamentId: new ObjectId(tournamentId),
        archerId: new ObjectId(archerIds[0]),
      });
      expect(miembro).toMatchObject({ lastName: 'Apellido001', sex: 'femenino' });
    });
  });
});

// ── BE-21 · Ranking público por sexo ─────────────────────────────────────────

/**
 * `GET /api/public/rankings` expone, por categoría, las tres vistas de
 * `SH-10`: `general`, `femenino`, `masculino`. Cada una es una pool rankeada
 * aparte, no el general filtrado — por eso cada una numera desde 1.
 */
describe('ranking público por sexo', () => {
  it('cada vista numera desde 1, sobre su propia pool', async () => {
    const c = await admin();
    const s = await c.post('/api/admin/seasons', {
      name: 'Liga 2026',
      startsAt: '2026-01-01',
      endsAt: '2026-12-31',
    });
    const seasonId = ((await s.json()) as { season: { id: string } }).season.id;

    const archero = async (lastName: string, sex: 'femenino' | 'masculino') => {
      const r = await c.post('/api/admin/archers', {
        firstName: 'Nombre',
        lastName,
        category: 'raso',
        sex,
      });
      return ((await r.json()) as { archer: { id: string } }).archer.id;
    };
    const archerIds = [
      await archero('Primera', 'femenino'),
      await archero('Segunda', 'femenino'),
      await archero('Tercero', 'masculino'),
      await archero('Cuarto', 'masculino'),
    ];

    const t = await c.post('/api/admin/tournaments', {
      seasonId,
      name: 'Torneo',
      date: '2026-08-08',
      targets: TARGETS,
      archerIds,
    });
    const tournamentId = ((await t.json()) as { tournament: { id: string } }).tournament.id;

    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    // Cuatro puntajes distintos, para que nadie empate.
    const patrulla = await patrols().findOne({ tournamentId: new ObjectId(tournamentId) });
    const lider = cliente();
    await lider.post('/api/auth/patrol/login', {
      tournamentId,
      username: patrulla?.username,
      pin: decryptPin(patrulla?.pinEnc ?? '', testEnv().PIN_ENC_KEY),
    });
    const miembros = await participants().find({ patrolId: patrulla?._id }).toArray();
    const puntaje: Record<string, [string, string]> = {
      Primera: ['11', '11'],
      Segunda: ['10', '8'],
      Tercero: ['10', '10'],
      Cuarto: ['5', '5'],
    };

    await lider.post('/api/wafl/sync', {
      ops: miembros.flatMap((m) => [
        {
          type: 'score' as const,
          opId: uuid(),
          clientUpdatedAt: new Date().toISOString(),
          participantId: m._id.toHexString(),
          targetIndex: 1,
          arrows: puntaje[m.lastName] ?? ['M', 'M'],
        },
        {
          type: 'score' as const,
          opId: uuid(),
          clientUpdatedAt: new Date().toISOString(),
          participantId: m._id.toHexString(),
          targetIndex: 2,
          arrows: ['5', '5', '5'],
        },
      ]),
    });
    await lider.post('/api/wafl/sync', {
      ops: miembros.map((m) => ({
        type: 'signature' as const,
        opId: uuid(),
        clientUpdatedAt: new Date().toISOString(),
        participantId: m._id.toHexString(),
        pngDataUrl: PNG,
      })),
    });
    await lider.post('/api/wafl/sync', {
      ops: [{ type: 'close' as const, opId: uuid(), clientUpdatedAt: new Date().toISOString() }],
    });

    await c.post(`/api/admin/tournaments/${tournamentId}/publish`);

    // Un solo torneo: nadie clasifica todavía (hace falta bestN=2), así que
    // se mira `notYetEligible`, que también está separado por sexo.
    const body = (await (
      await cliente().get(`/api/public/rankings?seasonId=${seasonId}`)
    ).json()) as {
      categories: {
        category: string;
        general: { notYetEligible: { lastName: string }[] };
        femenino: { notYetEligible: { lastName: string }[] };
        masculino: { notYetEligible: { lastName: string }[] };
      }[];
    };

    const raso = body.categories.find((cat) => cat.category === 'raso');
    expect(raso?.general.notYetEligible.map((a) => a.lastName).sort()).toEqual([
      'Cuarto',
      'Primera',
      'Segunda',
      'Tercero',
    ]);
    expect(raso?.femenino.notYetEligible.map((a) => a.lastName).sort()).toEqual([
      'Primera',
      'Segunda',
    ]);
    expect(raso?.masculino.notYetEligible.map((a) => a.lastName).sort()).toEqual([
      'Cuarto',
      'Tercero',
    ]);
  });
});

// ── REF-2 · Pago de inscripción ──────────────────────────────────────────────

/**
 * Monto único por torneo. La recaudación se DERIVA de los pagos, y el monto lo
 * lee el servidor del torneo: nunca se acepta del cliente. Ver SECURITY.md §2.
 */
describe('pago de inscripción', () => {
  const conPago = { payment: { required: true, amount: 15_000 } };

  /** Torneo iniciado que cobra inscripción, con sus participantes. */
  async function torneoConPago(c: ReturnType<typeof cliente>) {
    const { seasonId, archerIds } = await torneoNuevo(c);
    const id = await otroTorneoEn(c, seasonId, archerIds, conPago);
    await c.post(`/api/admin/tournaments/${id}/start`);

    const miembros = await participants()
      .find({ tournamentId: new ObjectId(id) })
      .toArray();

    return { id, miembros, seasonId, archerIds };
  }

  it('un torneo nuevo es gratuito si no se declara el pago', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);

    const res = (await (await c.get(`/api/admin/tournaments/${tournamentId}`)).json()) as {
      tournament: { payment: { required: boolean; amount: number } };
    };
    expect(res.tournament.payment).toEqual({ required: false, amount: 0 });
  });

  it('guarda el monto declarado al crear el torneo', async () => {
    const c = await admin();
    const { id } = await torneoConPago(c);

    const res = (await (await c.get(`/api/admin/tournaments/${id}`)).json()) as {
      tournament: { payment: { amount: number } };
    };
    expect(res.tournament.payment.amount).toBe(15_000);
  });

  it('rechaza cobrar inscripción con monto cero', async () => {
    const c = await admin();
    const { seasonId, archerIds } = await torneoNuevo(c);

    const t = await c.post('/api/admin/tournaments', {
      seasonId,
      name: 'Sin monto',
      date: '2026-10-08',
      targets: TARGETS,
      archerIds,
      payment: { required: true, amount: 0 },
    });
    expect(t.status).toBe(400);
  });

  it('marca a un arquero como pagado y lo deja registrado', async () => {
    const c = await admin();
    const { miembros } = await torneoConPago(c);
    const uno = miembros[0]?._id;

    const res = await c.post(`/api/admin/participants/${uno?.toHexString()}/payment`, {
      paid: true,
    });

    expect(res.status).toBe(200);
    expect((await participants().findOne({ _id: uno }))?.paid).toBe(true);
  });

  it('se puede desmarcar: cobrar de más también se corrige', async () => {
    const c = await admin();
    const { miembros } = await torneoConPago(c);
    const ruta = `/api/admin/participants/${miembros[0]?._id.toHexString()}/payment`;

    await c.post(ruta, { paid: true });
    await c.post(ruta, { paid: false });

    expect((await participants().findOne({ _id: miembros[0]?._id }))?.paid).toBe(false);
  });

  // El monto es del torneo. Aceptarlo del cliente sería dejar que cada quien
  // decida cuánto pagó.
  it('RECHAZA un monto mandado por el cliente', async () => {
    const c = await admin();
    const { miembros } = await torneoConPago(c);

    const res = await c.post(`/api/admin/participants/${miembros[0]?._id.toHexString()}/payment`, {
      paid: true,
      amount: 1,
    });

    expect(res.status).toBe(400);
  });

  it('la recaudación es cantidad de pagos × monto', async () => {
    const c = await admin();
    const { id, miembros } = await torneoConPago(c);

    await c.post(`/api/admin/participants/${miembros[0]?._id.toHexString()}/payment`, {
      paid: true,
    });

    const res = (await (await c.get(`/api/admin/tournaments/${id}/payments`)).json()) as {
      payment: { required: boolean; amount: number };
      paidCount: number;
      collected: number;
      participants: { id: string; paid: boolean }[];
    };

    expect(res.paidCount).toBe(1);
    expect(res.collected).toBe(15_000);
    expect(res.participants).toHaveLength(miembros.length);
    expect(res.participants.filter((p) => p.paid)).toHaveLength(1);
  });

  /**
   * `FE-71`: en un torneo que no cobra no se marca ningún pago. La pantalla ya no ofrece
   * «Arqueros y pagos»; el servidor tampoco lo acepta por fuera de ella. Antes lo guardaba y la
   * recaudación daba 0 sólo porque el monto era 0.
   */
  it('en un torneo gratuito no se puede marcar un pago', async () => {
    const c = await admin();
    const { tournamentId } = await torneoNuevo(c);
    await c.post(`/api/admin/tournaments/${tournamentId}/start`);

    const miembro = await participants().findOne({ tournamentId: new ObjectId(tournamentId) });
    const res = await c.post(`/api/admin/participants/${miembro?._id.toHexString()}/payment`, {
      paid: true,
    });

    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'PAYMENT_NOT_REQUIRED',
    );
    expect((await participants().findOne({ _id: miembro?._id }))?.paid).toBe(false);
  });

  /**
   * `FE-71`, decisión 8: si el admin desactiva el cobro con pagos marcados, los pagos quedan
   * guardados (vuelven a verse si lo reactiva), pero el torneo deja de recaudar aunque el monto
   * siga guardado.
   */
  it('desactivar el cobro deja los pagos guardados y la recaudación en cero', async () => {
    const c = await admin();
    const { id, miembros, seasonId } = await torneoConPago(c);
    await c.post(`/api/admin/participants/${miembros[0]?._id.toHexString()}/payment`, {
      paid: true,
    });

    await tournaments().updateOne(
      { _id: new ObjectId(id) },
      { $set: { 'payment.required': false } },
    );

    const resumen = (await (await c.get(`/api/admin/tournaments/${id}/payments`)).json()) as {
      collected: number;
      participants: { paid: boolean }[];
    };
    expect(resumen.collected).toBe(0);
    expect(resumen.participants.filter((p) => p.paid)).toHaveLength(1);

    const temporada = (await (await c.get(`/api/admin/seasons/${seasonId}/collection`)).json()) as {
      collected: number;
      tournaments: { id: string; collected: number }[];
    };
    expect(temporada.tournaments.find((t) => t.id === id)?.collected).toBe(0);

    // Reactivado, la recaudación vuelve con el pago que ya estaba.
    await tournaments().updateOne(
      { _id: new ObjectId(id) },
      { $set: { 'payment.required': true } },
    );
    const otraVez = (await (await c.get(`/api/admin/tournaments/${id}/payments`)).json()) as {
      collected: number;
    };
    expect(otraVez.collected).toBe(15_000);
  });

  it('los pagos NO son públicos', async () => {
    const c = await admin();
    const { id } = await torneoConPago(c);

    expect((await cliente().get(`/api/admin/tournaments/${id}/payments`)).status).toBe(401);
  });
});
