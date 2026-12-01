import { describe, expect, it } from 'vitest';
import {
  AdminLoginSchema,
  AnimalInputSchema,
  ArcherInputSchema,
  ArcherSelfRegisterSchema,
  CARA_DE_CAMPO_INFO,
  CARAS_DE_CAMPO,
  ChangePasswordSchema,
  CreateTournamentSchema,
  MAX_SIGNATURE_BYTES,
  MarkPaymentSchema,
  ObjectIdSchema,
  PatrolDistributionSchema,
  PatrolLoginSchema,
  PaymentConfigSchema,
  SeasonInputSchema,
  SyncBatchSchema,
  SyncOpSchema,
  TargetConfigSchema,
  TIPO_DE_DISTANCIA_INFO,
  TIPOS_DE_DISTANCIA,
  UpdateTournamentSchema,
} from '../src/index.js';

/**
 * Schemas de validación (SH-7).
 *
 * Todo input pasa por acá antes de tocar un servicio. Son `.strict()`, así que
 * una propiedad no declarada se rechaza: es lo que previene el mass assignment
 * y, con tipos primitivos explícitos, la inyección NoSQL.
 *
 * Ver docs/SECURITY.md §5 y §6 · docs/TECHNICAL.md §4.
 */

const OID = 'a'.repeat(24);
const UUID = '0192f3a1-8c4e-7000-9abc-1234567890ab';

const torneoValido = {
  seasonId: OID,
  name: '3ª fecha — Liga Bahiense',
  date: '2026-08-08T00:00:00.000Z',
  targets: [{ index: 1, modality: '3d', arrows: 2, description: null }],
  archerIds: [OID, 'b'.repeat(24)],
};

// ── El control transversal ───────────────────────────────────────────────────

describe('inyección NoSQL', () => {
  // Sin esto, { $ne: null } llegaría a un filtro de Mongo y devolvería el
  // primer documento que encuentre.
  it.each([
    [
      'AdminLoginSchema.username',
      AdminLoginSchema,
      { username: { $ne: null }, password: 'x'.repeat(12) },
    ],
    [
      'PatrolLoginSchema.username',
      PatrolLoginSchema,
      { tournamentId: OID, username: { $ne: null }, pin: '123456' },
    ],
    [
      'ArcherInputSchema.firstName',
      ArcherInputSchema,
      { firstName: { $ne: null }, lastName: 'Pérez', category: 'raso' },
    ],
    [
      'CreateTournamentSchema.seasonId',
      CreateTournamentSchema,
      { ...torneoValido, seasonId: { $ne: null } },
    ],
  ])('%s rechaza un operador de Mongo', (_desc, schema, payload) => {
    expect(schema.safeParse(payload).success).toBe(false);
  });

  it('un array de ids rechaza un objeto en lugar de un string', () => {
    const r = CreateTournamentSchema.safeParse({
      ...torneoValido,
      archerIds: [OID, { $ne: null }],
    });
    expect(r.success).toBe(false);
  });

  it('un $where no puede colarse como propiedad extra', () => {
    const r = ArcherInputSchema.safeParse({
      firstName: 'Juan',
      lastName: 'Pérez',
      category: 'raso',
      $where: 'this.password.length > 0',
    });
    expect(r.success).toBe(false);
  });
});

describe('propiedades no declaradas', () => {
  it.each([
    ['AdminLoginSchema', AdminLoginSchema, { username: 'admin', password: 'x'.repeat(12) }],
    [
      'ArcherInputSchema',
      ArcherInputSchema,
      { firstName: 'Juan', lastName: 'Pérez', category: 'raso' },
    ],
    [
      'SeasonInputSchema',
      SeasonInputSchema,
      { name: 'Liga 2026', startsAt: '2026-01-01', endsAt: '2026-12-31' },
    ],
    ['CreateTournamentSchema', CreateTournamentSchema, torneoValido],
  ])('%s rechaza una propiedad extra', (_desc, schema, valido) => {
    expect(schema.safeParse(valido).success).toBe(true);
    expect(schema.safeParse({ ...valido, esAdmin: true }).success).toBe(false);
  });
});

// ── ObjectId ─────────────────────────────────────────────────────────────────

describe('ObjectIdSchema', () => {
  it('acepta 24 caracteres hexadecimales', () => {
    expect(ObjectIdSchema.safeParse(OID).success).toBe(true);
    expect(ObjectIdSchema.safeParse('507f1f77bcf86cd799439011').success).toBe(true);
  });

  it.each([
    ['muy corto', 'abc'],
    ['muy largo', 'a'.repeat(25)],
    ['no hexadecimal', 'z'.repeat(24)],
    ['vacío', ''],
    ['con espacios', ` ${'a'.repeat(23)}`],
  ])('rechaza un id %s', (_desc, valor) => {
    expect(ObjectIdSchema.safeParse(valor).success).toBe(false);
  });

  it('rechaza un objeto', () => {
    expect(ObjectIdSchema.safeParse({ $oid: OID }).success).toBe(false);
  });
});

// ── Auth ─────────────────────────────────────────────────────────────────────

describe('AdminLoginSchema', () => {
  it('acepta credenciales válidas', () => {
    expect(
      AdminLoginSchema.safeParse({ username: 'admin', password: 'CBA2026-largo' }).success,
    ).toBe(true);
  });

  it('normaliza el usuario a minúscula y sin espacios alrededor', () => {
    const r = AdminLoginSchema.parse({ username: '  AdMin  ', password: 'x'.repeat(12) });
    expect(r.username).toBe('admin');
  });

  it('rechaza un password vacío', () => {
    expect(AdminLoginSchema.safeParse({ username: 'admin', password: '' }).success).toBe(false);
  });

  it('acota el largo del password para que no sirva como vector de DoS', () => {
    // argon2id sobre un input enorme cuesta caro.
    expect(
      AdminLoginSchema.safeParse({ username: 'admin', password: 'x'.repeat(500) }).success,
    ).toBe(false);
  });
});

describe('ChangePasswordSchema', () => {
  it('exige al menos 12 caracteres en el nuevo password', () => {
    const base = { currentPassword: 'actual-1234' };
    expect(ChangePasswordSchema.safeParse({ ...base, newPassword: 'corto' }).success).toBe(false);
    expect(ChangePasswordSchema.safeParse({ ...base, newPassword: 'x'.repeat(12) }).success).toBe(
      true,
    );
  });

  it('rechaza que el nuevo password sea igual al actual', () => {
    const igual = 'el-mismo-password';
    expect(
      ChangePasswordSchema.safeParse({ currentPassword: igual, newPassword: igual }).success,
    ).toBe(false);
  });
});

describe('PatrolLoginSchema', () => {
  it('acepta un PIN de 6 dígitos', () => {
    expect(
      PatrolLoginSchema.safeParse({ tournamentId: OID, username: 'patrulla3', pin: '481902' })
        .success,
    ).toBe(true);
  });

  it.each([
    ['de 4 dígitos', '1234'],
    ['de 7 dígitos', '1234567'],
    ['con letras', '12a456'],
    ['vacío', ''],
  ])('rechaza un PIN %s', (_desc, pin) => {
    expect(
      PatrolLoginSchema.safeParse({ tournamentId: OID, username: 'patrulla3', pin }).success,
    ).toBe(false);
  });

  it('rechaza un usuario que no tenga la forma patrullaN', () => {
    for (const username of ['admin', 'patrulla', 'patrulla-3', 'Patrulla3 ']) {
      expect(
        PatrolLoginSchema.safeParse({ tournamentId: OID, username, pin: '123456' }).success,
      ).toBe(false);
    }
  });
});

// ── Torneo ───────────────────────────────────────────────────────────────────

describe('TargetConfigSchema', () => {
  it('acepta un blanco válido', () => {
    expect(
      TargetConfigSchema.safeParse({ index: 1, modality: '3d', arrows: 2, description: null })
        .success,
    ).toBe(true);
  });

  it('rechaza una modalidad inventada', () => {
    expect(
      TargetConfigSchema.safeParse({ index: 1, modality: 'ballesta', arrows: 2, description: null })
        .success,
    ).toBe(false);
  });

  it('acota las flechas al rango configurable de 1 a 12', () => {
    const base = { index: 1, modality: 'sala', description: null };
    expect(TargetConfigSchema.safeParse({ ...base, arrows: 0 }).success).toBe(false);
    expect(TargetConfigSchema.safeParse({ ...base, arrows: 13 }).success).toBe(false);
    expect(TargetConfigSchema.safeParse({ ...base, arrows: 1 }).success).toBe(true);
    expect(TargetConfigSchema.safeParse({ ...base, arrows: 12 }).success).toBe(true);
  });

  it('rechaza flechas decimales', () => {
    expect(
      TargetConfigSchema.safeParse({ index: 1, modality: 'sala', arrows: 2.5, description: null })
        .success,
    ).toBe(false);
  });

  /**
   * `SH-20`, Fase 13: datos descriptivos del blanco. Opcionales —«sin indicar» es `null`— y cada
   * uno de su modalidad: la cara y la distancia son de campo, el animal es de 3D. No cambian el
   * puntaje ni el máximo (decisiones 3, 5 y 7).
   */
  describe('cara, distancia y animal (`SH-20`)', () => {
    const campo = { index: 1, modality: 'campo', arrows: 3, description: null };
    const tresD = { index: 2, modality: '3d', arrows: 2, description: null };

    it('un blanco de campo acepta cara y tipo de distancia', () => {
      const r = TargetConfigSchema.safeParse({
        ...campo,
        cara: 'triple',
        tipoDeDistancia: 'desconocida',
      });
      expect(r.success && r.data).toMatchObject({ cara: 'triple', tipoDeDistancia: 'desconocida' });
    });

    it('sin indicarlos quedan en null: los torneos de antes siguen siendo válidos', () => {
      const r = TargetConfigSchema.safeParse(tresD);
      expect(r.success && r.data).toMatchObject({
        cara: null,
        tipoDeDistancia: null,
        animalId: null,
      });
    });

    it('rechaza una cara o una distancia fuera de la lista', () => {
      expect(TargetConfigSchema.safeParse({ ...campo, cara: '20' }).success).toBe(false);
      expect(TargetConfigSchema.safeParse({ ...campo, tipoDeDistancia: 'a ojo' }).success).toBe(
        false,
      );
    });

    it('un blanco 3D acepta el id de un animal, nunca su nombre', () => {
      const r = TargetConfigSchema.safeParse({ ...tresD, animalId: OID });
      expect(r.success && r.data.animalId).toBe(OID);
      // El nombre lo escribe el servidor desde el catálogo (decisión 5): mandarlo es rechazado.
      expect(
        TargetConfigSchema.safeParse({ ...tresD, animal: { id: OID, nombre: 'Ciervo' } }).success,
      ).toBe(false);
      expect(TargetConfigSchema.safeParse({ ...tresD, animalId: { $ne: null } }).success).toBe(
        false,
      );
    });

    it.each([
      ['una cara en un 3D', { ...tresD, cara: '40' }, 'cara'],
      ['una distancia en un 3D', { ...tresD, tipoDeDistancia: 'conocida' }, 'tipoDeDistancia'],
      ['un animal en un campo', { ...campo, animalId: OID }, 'animalId'],
      ['un animal en 18 m', { ...campo, modality: 'sala', animalId: OID }, 'animalId'],
    ])('rechaza %s, señalando el campo', (_caso, blanco, campoConError) => {
      const r = TargetConfigSchema.safeParse(blanco);
      expect(r.success).toBe(false);
      expect(r.error?.issues.map((i) => i.path.join('.'))).toContain(campoConError);
    });
  });
});

describe('AnimalInputSchema (`SH-20`)', () => {
  it('acepta un nombre y le saca los espacios del borde', () => {
    const r = AnimalInputSchema.safeParse({ nombre: '  Ciervo  ' });
    expect(r.success && r.data.nombre).toBe('Ciervo');
  });

  it('rechaza un nombre vacío o de más de 60 caracteres', () => {
    expect(AnimalInputSchema.safeParse({ nombre: '   ' }).success).toBe(false);
    expect(AnimalInputSchema.safeParse({ nombre: 'x'.repeat(61) }).success).toBe(false);
  });

  it('rechaza campos de más y operadores de Mongo', () => {
    expect(AnimalInputSchema.safeParse({ nombre: 'Ciervo', activo: false }).success).toBe(false);
    expect(AnimalInputSchema.safeParse({ nombre: { $ne: null } }).success).toBe(false);
  });
});

describe('CARAS_DE_CAMPO y TIPOS_DE_DISTANCIA (`SH-20`)', () => {
  it('cada opción tiene su rótulo para la pantalla', () => {
    expect(CARAS_DE_CAMPO.map((c) => CARA_DE_CAMPO_INFO[c].label)).toEqual([
      'Triple spot',
      '40 cm',
      '60 cm',
      '80 cm',
    ]);
    expect(TIPOS_DE_DISTANCIA.map((t) => TIPO_DE_DISTANCIA_INFO[t].label)).toEqual([
      'Distancia conocida',
      'Distancia desconocida',
    ]);
  });
});

describe('CreateTournamentSchema', () => {
  it('acepta un torneo válido', () => {
    expect(CreateTournamentSchema.safeParse(torneoValido).success).toBe(true);
  });

  it('exige al menos 2 arqueros: con menos no se puede armar ni una patrulla', () => {
    expect(CreateTournamentSchema.safeParse({ ...torneoValido, archerIds: [OID] }).success).toBe(
      false,
    );
  });

  it('rechaza arqueros repetidos', () => {
    expect(
      CreateTournamentSchema.safeParse({ ...torneoValido, archerIds: [OID, OID] }).success,
    ).toBe(false);
  });

  it('exige al menos un blanco', () => {
    expect(CreateTournamentSchema.safeParse({ ...torneoValido, targets: [] }).success).toBe(false);
  });

  it('exige que los índices de los blancos sean contiguos desde 1', () => {
    const conHueco = {
      ...torneoValido,
      targets: [
        { index: 1, modality: 'sala', arrows: 3, description: null },
        { index: 3, modality: 'sala', arrows: 3, description: null },
      ],
    };
    expect(CreateTournamentSchema.safeParse(conHueco).success).toBe(false);
  });

  it('rechaza índices de blanco repetidos', () => {
    const repetido = {
      ...torneoValido,
      targets: [
        { index: 1, modality: 'sala', arrows: 3, description: null },
        { index: 1, modality: '3d', arrows: 2, description: null },
      ],
    };
    expect(CreateTournamentSchema.safeParse(repetido).success).toBe(false);
  });

  it('acepta el recorrido de referencia del brief, de 14 blancos', () => {
    const targets = [
      ...Array.from({ length: 6 }, (_, i) => ({
        index: i + 1,
        modality: '3d',
        arrows: 2,
        description: null,
      })),
      ...Array.from({ length: 6 }, (_, i) => ({
        index: i + 7,
        modality: 'campo',
        arrows: 3,
        description: null,
      })),
      { index: 13, modality: 'aire_libre', arrows: 6, description: null },
      { index: 14, modality: 'sala', arrows: 3, description: null },
    ];
    expect(CreateTournamentSchema.safeParse({ ...torneoValido, targets }).success).toBe(true);
  });

  it('acota el nombre y la descripción', () => {
    expect(CreateTournamentSchema.safeParse({ ...torneoValido, name: 'ab' }).success).toBe(false);
    expect(
      CreateTournamentSchema.safeParse({ ...torneoValido, name: 'x'.repeat(200) }).success,
    ).toBe(false);
  });

  it('la descripción es opcional y por defecto queda vacía', () => {
    expect(CreateTournamentSchema.parse(torneoValido).description).toBe('');
  });
});

describe('PatrolDistributionSchema', () => {
  const valida = {
    patrols: [
      {
        // El id identifica la patrulla; el número es editable y lo renumera
        // eliminar una. Ver `REF3-1`.
        id: 'c'.repeat(24),
        number: 1,
        startTargetIndex: 1,
        units: [{ label: 'A', members: [OID, 'b'.repeat(24)] }],
      },
    ],
  };

  it('acepta una distribución válida', () => {
    expect(PatrolDistributionSchema.safeParse(valida).success).toBe(true);
  });

  it('rechaza una unidad de más de 2 arqueros', () => {
    const conTres = {
      patrols: [
        {
          id: 'c'.repeat(24),
          number: 1,
          startTargetIndex: 1,
          units: [{ label: 'A', members: [OID, 'b'.repeat(24), 'c'.repeat(24)] }],
        },
      ],
    };
    expect(PatrolDistributionSchema.safeParse(conTres).success).toBe(false);
  });

  it('rechaza una patrulla con más de 2 unidades', () => {
    const conTres = {
      patrols: [
        {
          id: 'c'.repeat(24),
          number: 1,
          startTargetIndex: 1,
          units: [
            { label: 'A', members: [OID] },
            { label: 'B', members: ['b'.repeat(24)] },
            { label: 'A', members: ['c'.repeat(24)] },
          ],
        },
      ],
    };
    expect(PatrolDistributionSchema.safeParse(conTres).success).toBe(false);
  });

  it('rechaza una etiqueta de unidad que no sea A o B', () => {
    const mala = {
      patrols: [{ number: 1, startTargetIndex: 1, units: [{ label: 'C', members: [OID] }] }],
    };
    expect(PatrolDistributionSchema.safeParse(mala).success).toBe(false);
  });

  it('rechaza el mismo arquero en dos patrullas', () => {
    const duplicado = {
      patrols: [
        { number: 1, startTargetIndex: 1, units: [{ label: 'A', members: [OID] }] },
        { number: 2, startTargetIndex: 5, units: [{ label: 'A', members: [OID] }] },
      ],
    };
    expect(PatrolDistributionSchema.safeParse(duplicado).success).toBe(false);
  });
});

// ── Sincronización ───────────────────────────────────────────────────────────

describe('SyncOpSchema', () => {
  const scoreOp = {
    type: 'score',
    opId: UUID,
    clientUpdatedAt: '2026-08-10T14:22:31.004Z',
    participantId: OID,
    targetIndex: 7,
    arrows: ['6', '5', 'M'],
  };

  it('acepta una op de puntaje', () => {
    expect(SyncOpSchema.safeParse(scoreOp).success).toBe(true);
  });

  it('rechaza un opId que no sea uuid', () => {
    expect(SyncOpSchema.safeParse({ ...scoreOp, opId: 'no-es-uuid' }).success).toBe(false);
  });

  // Los tokens NO se validan acá contra una lista fija: dependen de la
  // modalidad DEL BLANCO, que el servidor lee del torneo. Ver DOMAIN_WA.md §7.
  it('acepta cualquier token corto: la validación real es por modalidad, en el servidor', () => {
    expect(SyncOpSchema.safeParse({ ...scoreOp, arrows: ['11', '8'] }).success).toBe(true);
    expect(SyncOpSchema.safeParse({ ...scoreOp, arrows: ['ZZ', '6'] }).success).toBe(true);
  });

  it('acota el largo de cada token, para que no sirva de vector', () => {
    expect(SyncOpSchema.safeParse({ ...scoreOp, arrows: ['x'.repeat(50)] }).success).toBe(false);
  });

  it('acota la cantidad de flechas al máximo configurable', () => {
    expect(
      SyncOpSchema.safeParse({ ...scoreOp, arrows: Array.from({ length: 13 }, () => '5') }).success,
    ).toBe(false);
    expect(SyncOpSchema.safeParse({ ...scoreOp, arrows: [] }).success).toBe(false);
  });

  it('acepta una op de firma', () => {
    const firma = {
      type: 'signature',
      opId: UUID,
      clientUpdatedAt: '2026-08-10T16:10:02.500Z',
      participantId: OID,
      pngDataUrl: `data:image/png;base64,${'A'.repeat(100)}`,
    };
    expect(SyncOpSchema.safeParse(firma).success).toBe(true);
  });

  it('rechaza una firma que no declare ser PNG', () => {
    const falsa = {
      type: 'signature',
      opId: UUID,
      clientUpdatedAt: '2026-08-10T16:10:02.500Z',
      participantId: OID,
      pngDataUrl: 'data:text/html;base64,PHNjcmlwdD4=',
    };
    expect(SyncOpSchema.safeParse(falsa).success).toBe(false);
  });

  it('acota el tamaño de la firma', () => {
    const enorme = {
      type: 'signature',
      opId: UUID,
      clientUpdatedAt: '2026-08-10T16:10:02.500Z',
      participantId: OID,
      pngDataUrl: `data:image/png;base64,${'A'.repeat(MAX_SIGNATURE_BYTES + 1)}`,
    };
    expect(SyncOpSchema.safeParse(enorme).success).toBe(false);
  });

  it('acepta una op de cierre', () => {
    const cierre = { type: 'close', opId: UUID, clientUpdatedAt: '2026-08-10T16:12:00.000Z' };
    expect(SyncOpSchema.safeParse(cierre).success).toBe(true);
  });

  it('rechaza un tipo de op desconocido', () => {
    expect(SyncOpSchema.safeParse({ ...scoreOp, type: 'borrarTodo' }).success).toBe(false);
  });

  it('rechaza una op de cierre con campos de puntaje colados', () => {
    const mezclada = {
      type: 'close',
      opId: UUID,
      clientUpdatedAt: '2026-08-10T16:12:00.000Z',
      participantId: OID,
    };
    expect(SyncOpSchema.safeParse(mezclada).success).toBe(false);
  });
});

describe('SyncBatchSchema', () => {
  const op = (i: number) => ({
    type: 'score' as const,
    opId: `0192f3a1-8c4e-7000-9abc-${String(i).padStart(12, '0')}`,
    clientUpdatedAt: '2026-08-10T14:22:31.004Z',
    participantId: OID,
    targetIndex: 1,
    arrows: ['5'],
  });

  it('acepta un batch de 200 ops', () => {
    // Una patrulla que vuelve de tres horas sin señal manda cientos de golpe.
    const ops = Array.from({ length: 200 }, (_, i) => op(i));
    expect(SyncBatchSchema.safeParse({ ops }).success).toBe(true);
  });

  it('rechaza un batch de más de 200', () => {
    const ops = Array.from({ length: 201 }, (_, i) => op(i));
    expect(SyncBatchSchema.safeParse({ ops }).success).toBe(false);
  });

  it('rechaza un batch vacío', () => {
    expect(SyncBatchSchema.safeParse({ ops: [] }).success).toBe(false);
  });

  it('rechaza opIds repetidos dentro del mismo batch', () => {
    expect(SyncBatchSchema.safeParse({ ops: [op(1), op(1)] }).success).toBe(false);
  });
});

// ── Padrón ───────────────────────────────────────────────────────────────────

describe('ArcherInputSchema', () => {
  it('acepta un arquero válido', () => {
    expect(
      ArcherInputSchema.safeParse({ firstName: 'Juan', lastName: 'Pérez', category: 'raso' })
        .success,
    ).toBe(true);
  });

  it('recorta espacios alrededor del nombre', () => {
    const r = ArcherInputSchema.parse({
      firstName: '  Juan  ',
      lastName: ' Pérez ',
      category: 'raso',
    });
    expect(r.firstName).toBe('Juan');
    expect(r.lastName).toBe('Pérez');
  });

  it('rechaza una categoría inventada', () => {
    expect(
      ArcherInputSchema.safeParse({ firstName: 'Juan', lastName: 'Pérez', category: 'ballesta' })
        .success,
    ).toBe(false);
  });

  it('rechaza nombres vacíos o sólo espacios', () => {
    expect(
      ArcherInputSchema.safeParse({ firstName: '   ', lastName: 'Pérez', category: 'raso' })
        .success,
    ).toBe(false);
  });

  /**
   * `FE-27` fue el primer lugar del proyecto que muestra el mensaje de un
   * error de Zod directo en una pantalla, y ahí apareció: sin mensaje propio,
   * `texto()` devuelve el default de Zod en inglés — algo como «Too small:
   * expected string to have >=1 characters». Viola la regla de español de
   * `CLAUDE.md`, y nadie lo había notado porque nada lo mostraba.
   */
  it('el error de un nombre vacío está en español, no es el default de Zod', () => {
    const r = ArcherInputSchema.safeParse({ firstName: '', lastName: 'Pérez', category: 'raso' });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.message).toMatch(/vacío/i);
      expect(r.error.issues[0]?.message).not.toMatch(/too small/i);
    }
  });

  // Decisión del 2026-10-24 (Fase 8): opcionales para no romper el alta del
  // admin, que todavía no manda estos campos (FE-29 sigue pendiente).
  it('sexo y DNI son opcionales, y por defecto quedan en null', () => {
    const r = ArcherInputSchema.parse({ firstName: 'Juan', lastName: 'Pérez', category: 'raso' });
    expect(r.sex).toBeNull();
    expect(r.dni).toBeNull();
  });

  it('acepta un arquero con sexo y DNI', () => {
    const r = ArcherInputSchema.safeParse({
      firstName: 'Juan',
      lastName: 'Pérez',
      category: 'raso',
      sex: 'masculino',
      dni: '30123456',
    });
    expect(r.success).toBe(true);
  });

  it('rechaza un sexo que no sea femenino o masculino, con mensaje en español', () => {
    const r = ArcherInputSchema.safeParse({
      firstName: 'Juan',
      lastName: 'Pérez',
      category: 'raso',
      sex: 'otro',
    });
    expect(r.success).toBe(false);
    // Mismo hallazgo que el de los nombres vacíos: sin mensaje propio, Zod
    // devuelve «Invalid option: expected one of ...» en inglés. Que la lista
    // de valores aparezca no alcanza —son las mismas palabras en los dos
    // idiomas— así que se verifica que el armazón del mensaje no sea inglés.
    if (!r.success) {
      expect(r.error.issues[0]?.message).not.toMatch(/invalid option|expected/i);
    }
  });

  it.each(['3012345', '1234567', '12345678'])('acepta un DNI de 7 u 8 dígitos (%s)', (dni) => {
    expect(
      ArcherInputSchema.safeParse({ firstName: 'Juan', lastName: 'Pérez', category: 'raso', dni })
        .success,
    ).toBe(true);
  });

  it.each(['123456', '123456789', '30.123.456', 'abcdefgh'])(
    'rechaza un DNI mal formado (%s)',
    (dni) => {
      expect(
        ArcherInputSchema.safeParse({ firstName: 'Juan', lastName: 'Pérez', category: 'raso', dni })
          .success,
      ).toBe(false);
    },
  );
});

describe('ArcherSelfRegisterSchema', () => {
  const valido = {
    firstName: 'Juan',
    lastName: 'Pérez',
    category: 'raso',
    sex: 'masculino',
    dni: '30123456',
  } as const;

  it('acepta un alta completa', () => {
    expect(ArcherSelfRegisterSchema.safeParse(valido).success).toBe(true);
  });

  // A diferencia de ArcherInputSchema (alta del admin), acá son obligatorios.
  it.each(['sex', 'dni'] as const)('rechaza sin %s — acá es obligatorio', (campo) => {
    const { [campo]: _omitido, ...sinCampo } = valido;
    expect(ArcherSelfRegisterSchema.safeParse(sinCampo).success).toBe(false);
  });

  it('rechaza un DNI mal formado', () => {
    expect(ArcherSelfRegisterSchema.safeParse({ ...valido, dni: '30.123.456' }).success).toBe(
      false,
    );
  });

  // Es la razón de ser del .strict() acá: quien se autoregistra no puede
  // decidir su propio estado de aprobación.
  it('rechaza `registrationStatus`: nadie se autoaprueba', () => {
    expect(
      ArcherSelfRegisterSchema.safeParse({ ...valido, registrationStatus: 'aprobado' }).success,
    ).toBe(false);
  });

  it('rechaza una propiedad extra cualquiera', () => {
    expect(ArcherSelfRegisterSchema.safeParse({ ...valido, isAdmin: true }).success).toBe(false);
  });
});

describe('SeasonInputSchema', () => {
  it('acepta una temporada válida', () => {
    expect(
      SeasonInputSchema.safeParse({
        name: 'Liga Bahiense 2026',
        startsAt: '2026-01-01',
        endsAt: '2026-12-31',
      }).success,
    ).toBe(true);
  });

  it('rechaza una temporada que termina antes de empezar', () => {
    expect(
      SeasonInputSchema.safeParse({
        name: 'Liga Bahiense 2026',
        startsAt: '2026-12-31',
        endsAt: '2026-01-01',
      }).success,
    ).toBe(false);
  });
});

// ── Pago de inscripción ──────────────────────────────────────────────────────

/**
 * Monto **único por torneo**: la recaudación es cantidad de pagos × monto.
 *
 * El schema valida la forma; lo que importa para la seguridad es que el monto
 * se lea del torneo en base y **nunca del cliente** al marcar un pago. Ver
 * docs/SECURITY.md §2.
 */
describe('PaymentConfigSchema', () => {
  it('acepta un torneo que cobra inscripción', () => {
    expect(PaymentConfigSchema.safeParse({ required: true, amount: 15000 }).success).toBe(true);
  });

  it('acepta un torneo gratuito', () => {
    expect(PaymentConfigSchema.safeParse({ required: false, amount: 0 }).success).toBe(true);
  });

  it('rechaza cobrar inscripción con monto cero', () => {
    expect(PaymentConfigSchema.safeParse({ required: true, amount: 0 }).success).toBe(false);
  });

  it('rechaza un monto negativo', () => {
    expect(PaymentConfigSchema.safeParse({ required: true, amount: -1 }).success).toBe(false);
  });

  // La inscripción no tiene centavos, y un decimal acá se arrastra a la
  // recaudación multiplicado por la cantidad de arqueros.
  it('rechaza un monto con decimales', () => {
    expect(PaymentConfigSchema.safeParse({ required: true, amount: 1500.5 }).success).toBe(false);
  });

  it('rechaza una propiedad extra', () => {
    expect(
      PaymentConfigSchema.safeParse({ required: true, amount: 15000, moneda: 'ARS' }).success,
    ).toBe(false);
  });
});

describe('MarkPaymentSchema', () => {
  it('acepta marcar como pagado', () => {
    expect(MarkPaymentSchema.safeParse({ paid: true }).success).toBe(true);
  });

  // El monto lo pone el servidor leyendo el torneo. Aceptarlo del cliente sería
  // dejar que cada quien decida cuánto pagó.
  it('RECHAZA un monto mandado por el cliente', () => {
    expect(MarkPaymentSchema.safeParse({ paid: true, amount: 1 }).success).toBe(false);
  });
});

describe('CreateTournamentSchema · pago', () => {
  it('sin `payment` el torneo queda gratuito', () => {
    const r = CreateTournamentSchema.safeParse(torneoValido);
    expect(r.success && r.data.payment).toEqual({ required: false, amount: 0 });
  });

  it('acepta el pago declarado', () => {
    const r = CreateTournamentSchema.safeParse({
      ...torneoValido,
      payment: { required: true, amount: 15000 },
    });
    expect(r.success && r.data.payment.amount).toBe(15000);
  });
});

/**
 * El link de pre-inscripción (`BE-27`).
 *
 * Lo carga el admin y la landing lo dibuja como `href` de un botón: es el primer dato que entra
 * por WAFA y sale como enlace en el sitio público. **Sólo `https:`**: un `javascript:` en un `href`
 * es XSS almacenado, un `data:` también, y un `http:` manda al arquero a un formulario sin cifrar.
 */
describe('link de pre-inscripción', () => {
  const FORMULARIO = 'https://forms.gle/AbCdEf123';

  it.each([
    [
      'CreateTournamentSchema',
      (u: unknown) => CreateTournamentSchema.safeParse({ ...torneoValido, registrationUrl: u }),
    ],
    [
      'UpdateTournamentSchema',
      (u: unknown) => UpdateTournamentSchema.safeParse({ registrationUrl: u }),
    ],
  ] as const)('%s acepta un link https', (_, validar) => {
    const r = validar(FORMULARIO);
    expect(r.success && r.data.registrationUrl).toBe(FORMULARIO);
  });

  it.each([
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['http:', 'http://forms.gle/AbCdEf123'],
    ['un texto que no es URL', 'anotate en el grupo'],
    ['vacío', ''],
    ['de más de 500 caracteres', `https://example.com/${'a'.repeat(500)}`],
  ])('rechaza %s', (_, url) => {
    expect(
      CreateTournamentSchema.safeParse({ ...torneoValido, registrationUrl: url }).success,
    ).toBe(false);
    expect(UpdateTournamentSchema.safeParse({ registrationUrl: url }).success).toBe(false);
  });

  it('es opcional al crear', () => {
    expect(CreateTournamentSchema.safeParse(torneoValido).success).toBe(true);
  });

  /** `null` al editar es «sacar el link»: el formulario de pre-inscripción cerró. */
  it('al editar, null lo borra', () => {
    const r = UpdateTournamentSchema.safeParse({ registrationUrl: null });
    expect(r.success && r.data.registrationUrl).toBeNull();
  });
});
