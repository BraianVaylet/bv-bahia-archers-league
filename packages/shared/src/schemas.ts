/**
 * Schemas de validación, compartidos por backend y frontends.
 *
 * **Todos son estrictos**: una propiedad no declarada se rechaza. Es lo que
 * previene el mass assignment y, con tipos primitivos explícitos, la inyección
 * NoSQL — `{ $ne: null }` no es un `string`, así que nunca llega a un filtro
 * de Mongo.
 *
 * Ver `docs/SECURITY.md` §5 y §6 · `docs/TECHNICAL.md` §4.
 */

import { z } from 'zod';
import './configuracionZod.js';
import {
  CARAS_DE_CAMPO,
  MAX_ARROWS_PER_TARGET,
  MAX_PATROL_SIZE,
  MIN_ARROWS_PER_TARGET,
  MIN_PATROL_SIZE,
  TIPOS_DE_DISTANCIA,
} from './constants.js';
import { BOW_CATEGORIES, MODALITIES, SEXES, UNITS } from './domain.js';

// ── Primitivos ───────────────────────────────────────────────────────────────

/** `ObjectId` de Mongo en hexadecimal. Se valida antes de construir uno. */
export const ObjectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Identificador inválido.');

/**
 * Texto de una línea: recortado, no vacío, con tope.
 *
 * Mensajes propios, no el default de Zod: sin esto, un campo vacío devuelve
 * algo como «Too small: expected string to have >=1 characters» — en inglés,
 * y sin decir qué campo. `FE-27` fue el primer lugar que mostró el mensaje de
 * un error de Zod directo en una pantalla, y ahí se notó.
 */
const texto = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, min <= 1 ? 'No puede quedar vacío.' : `Tiene que tener al menos ${min} caracteres.`)
    .max(max, `No puede tener más de ${max} caracteres.`);

export const MAX_TARGETS = 60;
export const MAX_PARTICIPANTS = 200;
/**
 * Tope de la inscripción, en pesos.
 *
 * No es una regla del deporte: es un freno a que un cero de más convierta la
 * recaudación en un número que nadie puede leer. Se sube cuando haga falta.
 */
export const MAX_PAYMENT_AMOUNT = 10_000_000;
export const MAX_SYNC_OPS = 200;
/** Tope del data URL de una firma. Un trazo comprimido entra muy por debajo. */
export const MAX_SIGNATURE_BYTES = 60_000;
/** Tope del password. argon2id sobre un input enorme cuesta caro: es un vector de DoS. */
export const MAX_PASSWORD_LENGTH = 128;
export const MIN_PASSWORD_LENGTH = 12;

const CategorySchema = z.enum(BOW_CATEGORIES);
const ModalitySchema = z.enum(MODALITIES);
const SexSchema = z.enum(SEXES, 'Elegí femenino o masculino.');

/** DNI argentino: 7 u 8 dígitos, sin puntos. */
const DniSchema = z
  .string()
  .regex(/^\d{7,8}$/, 'El DNI tiene que ser de 7 u 8 dígitos, sin puntos.');

// ── Auth ─────────────────────────────────────────────────────────────────────

export const AdminLoginSchema = z.strictObject({
  username: z.string().trim().toLowerCase().min(3).max(60),
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

export const ChangePasswordSchema = z
  .strictObject({
    currentPassword: z.string().min(1).max(MAX_PASSWORD_LENGTH),
    newPassword: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'El password nuevo tiene que ser distinto del actual.',
    path: ['newPassword'],
  });

/**
 * Recuperar el password del admin con el código de `ADMIN_INITIAL_PASSWORD`.
 *
 * **Es la única ruta sin sesión que cambia una credencial.** El código lo conoce
 * quien tenga acceso al panel del proveedor, y reemplaza a la estrategia
 * anterior —resetear al arrancar— que exigía un redeploy: inútil el día del
 * torneo, que es el único momento en que esto hace falta.
 *
 * `.strictObject()` como todo lo que entra: nada que no esté acá llega a un
 * filtro de Mongo. Es la regla 5.
 */
export const RecoverAdminSchema = z.strictObject({
  recoverySecret: z.string().min(1).max(MAX_PASSWORD_LENGTH),
  newPassword: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
});

export const PatrolLoginSchema = z.strictObject({
  tournamentId: ObjectIdSchema,
  /** `patrulla` + número. Ver `docs/DOMAIN_WA.md` §6. */
  username: z.string().regex(/^patrulla\d{1,3}$/, 'Usuario de patrulla inválido.'),
  /** Seis dígitos. Ver `docs/SECURITY.md` §3.2. */
  pin: z.string().regex(/^\d{6}$/, 'El PIN tiene 6 dígitos.'),
});

// ── Padrón y temporadas ──────────────────────────────────────────────────────

export const ArcherInputSchema = z.strictObject({
  firstName: texto(1, 60),
  lastName: texto(1, 60),
  category: CategorySchema,
  /**
   * Opcionales: el padrón anterior a este campo no los tenía, y el alta del
   * admin todavía no los manda (`FE-29` sigue pendiente). El autoregistro
   * público (`BE-20`) usa su propio esquema, que sí los exige — es ahí donde
   * importa de verdad tenerlos desde el alta. Ver `docs/DOMAIN_WA.md` §9.
   */
  sex: SexSchema.nullable().default(null),
  dni: DniSchema.nullable().default(null),
});

/**
 * Autoregistro público (`BE-20`). A diferencia de `ArcherInputSchema`, acá
 * `sex` y `dni` son **obligatorios**: es un formulario nuevo, escrito para
 * pedir exactamente estos datos desde el primer día, y el DNI es lo que
 * permite deduplicar sin depender de nombre y apellido.
 *
 * `.strict()` es lo que impide que alguien se autoapruebe: no hay
 * `registrationStatus` en esta lista, así que mandarlo lo rechaza el schema
 * antes de que el servicio llegue a decidir nada.
 */
export const ArcherSelfRegisterSchema = z.strictObject({
  firstName: texto(1, 60),
  lastName: texto(1, 60),
  category: CategorySchema,
  sex: SexSchema,
  dni: DniSchema,
  /**
   * Campo trampa (`REF6-6`). El formulario lo trae oculto —fuera de pantalla, sin
   * foco, para lectores de pantalla—: un humano nunca lo llena, un bot que completa
   * todos los campos sí. El servidor lo **acepta en silencio** y descarta el alta:
   * rechazarlo con un 400 le enseñaría al bot que es una trampa.
   */
  sitioWeb: z.string().max(200).optional(),
});

export const SeasonInputSchema = z
  .strictObject({
    name: texto(3, 120),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
  })
  .refine((v) => v.endsAt > v.startsAt, {
    message: 'La temporada no puede terminar antes de empezar.',
    path: ['endsAt'],
  });

// ── Torneo ───────────────────────────────────────────────────────────────────

/**
 * Un blanco del recorrido.
 *
 * Desde `SH-20` (Fase 13) lleva tres datos descriptivos, opcionales («sin indicar» es `null`) y
 * cada uno de su modalidad: `cara` y `tipoDeDistancia` en campo, `animalId` en 3D. Uno en la
 * modalidad equivocada se **rechaza**, no se descarta en silencio: si el admin cambió la modalidad,
 * la pantalla tiene que borrar el dato de la otra (decisión 7).
 *
 * Del animal llega **sólo el id**: el nombre lo copia el servidor desde el catálogo (decisión 5),
 * como el monto de un pago. Ninguno de los tres entra en el puntaje ni en el máximo.
 */
export const TargetConfigSchema = z
  .strictObject({
    index: z.number().int().min(1).max(MAX_TARGETS),
    modality: ModalitySchema,
    arrows: z.number().int().min(MIN_ARROWS_PER_TARGET).max(MAX_ARROWS_PER_TARGET),
    description: texto(1, 120).nullable().default(null),
    cara: z.enum(CARAS_DE_CAMPO).nullable().default(null),
    tipoDeDistancia: z.enum(TIPOS_DE_DISTANCIA).nullable().default(null),
    animalId: ObjectIdSchema.nullable().default(null),
  })
  .superRefine((blanco, ctx) => {
    if (blanco.modality !== 'campo') {
      if (blanco.cara !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['cara'],
          message: 'La cara sólo se indica en los blancos de campo.',
        });
      }
      if (blanco.tipoDeDistancia !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['tipoDeDistancia'],
          message: 'El tipo de distancia sólo se indica en los blancos de campo.',
        });
      }
    }
    if (blanco.modality !== '3d' && blanco.animalId !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['animalId'],
        message: 'El animal sólo se indica en los blancos 3D.',
      });
    }
  });

/** Un animal del catálogo de 3D (`SH-20`). Lo gestiona el admin; se archiva, no se borra. */
export const AnimalInputSchema = z.strictObject({
  nombre: texto(1, 60),
});

// Escritos explícitos, no generados desde STAKES: las tres estacas son
// semántica fija del dominio y así el schema se lee de un vistazo.
const listaDeCategorias = z.array(CategorySchema).max(BOW_CATEGORIES.length);

const StakeMapSchema = z.strictObject({
  roja: listaDeCategorias,
  azul: listaDeCategorias,
  amarilla: listaDeCategorias,
  naranja: listaDeCategorias,
});

const metros = z.number().int().min(1).max(200);

const DistancesSchema = z.strictObject({
  roja: metros,
  azul: metros,
  amarilla: metros,
  naranja: metros,
});

/** Los índices de los blancos tienen que ser contiguos desde 1, sin repetidos. */
function indicesContiguos(targets: readonly { index: number }[]): boolean {
  const ordenados = targets.map((t) => t.index).sort((a, b) => a - b);
  return ordenados.every((valor, i) => valor === i + 1);
}

/**
 * Inscripción del torneo: **un monto único para todos**.
 *
 * La recaudación se deriva —cantidad de pagos × monto— en vez de acumularse,
 * así no hay un total que pueda quedar desfasado de los pagos que lo componen.
 *
 * El monto vive en el torneo, no en cada pago: al marcar un arquero como pagado
 * el servidor lo lee de la base. Ver `docs/SECURITY.md` §2.
 */
export const PaymentConfigSchema = z
  .strictObject({
    required: z.boolean(),
    /** En pesos, entero: la inscripción no tiene centavos. */
    amount: z.number().int().min(0).max(MAX_PAYMENT_AMOUNT),
  })
  .refine((v) => !v.required || v.amount > 0, {
    message: 'Si el torneo cobra inscripción, el monto tiene que ser mayor a cero.',
    path: ['amount'],
  });

/**
 * Marcar el pago de un arquero.
 *
 * **Sólo el booleano.** El monto no se acepta del cliente: es el del torneo.
 */
export const MarkPaymentSchema = z.strictObject({ paid: z.boolean() });

const SIN_PAGO = { required: false, amount: 0 } as const;

/**
 * El link donde los arqueros se pre-anotan: un formulario o una planilla externa (`BE-27`).
 *
 * La landing lo dibuja como `href` de un botón, así que **sólo `https:`**: un `javascript:` o un
 * `data:` en un `href` es XSS almacenado, y un `http:` manda al arquero a un formulario sin
 * cifrar. Ver `docs/SECURITY.md` §16.
 */
export const RegistrationUrlSchema = z
  .url({
    protocol: /^https$/,
    error: 'El link de pre-inscripción tiene que empezar con https://.',
  })
  .max(500, 'El link de pre-inscripción es demasiado largo.');

export const CreateTournamentSchema = z
  .strictObject({
    seasonId: ObjectIdSchema,
    name: texto(3, 120),
    date: z.coerce.date(),
    description: z.string().max(1000).default(''),
    registrationUrl: RegistrationUrlSchema.nullable().optional(),
    payment: PaymentConfigSchema.default(SIN_PAGO),
    targets: z.array(TargetConfigSchema).min(1).max(MAX_TARGETS),
    // Mínimo 2: con menos no se puede armar ni una patrulla (H1).
    archerIds: z.array(ObjectIdSchema).min(MIN_PATROL_SIZE).max(MAX_PARTICIPANTS),
    stakeMap: StakeMapSchema.optional(),
    distances: DistancesSchema.optional(),
  })
  .refine((v) => new Set(v.archerIds).size === v.archerIds.length, {
    message: 'Hay arqueros repetidos.',
    path: ['archerIds'],
  })
  .refine((v) => indicesContiguos(v.targets), {
    message: 'Los blancos tienen que estar numerados de 1 a N, sin huecos ni repetidos.',
    path: ['targets'],
  });

export const UpdateTournamentSchema = z
  .strictObject({
    name: texto(3, 120).optional(),
    date: z.coerce.date().optional(),
    description: z.string().max(1000).optional(),
    /** `null` lo borra: el formulario de pre-inscripción cerró. */
    registrationUrl: RegistrationUrlSchema.nullable().optional(),
    payment: PaymentConfigSchema.optional(),
    targets: z.array(TargetConfigSchema).min(1).max(MAX_TARGETS).optional(),
    /**
     * Cambiar quiénes participan.
     *
     * **Sólo con el torneo `sin_iniciar`**, y eso lo verifica el servicio, no
     * este esquema: acá no se sabe en qué estado está el torneo. Cambiar la
     * lista **rearma las patrullas**, porque las patrullas se derivan de ella.
     */
    archerIds: z.array(ObjectIdSchema).min(MIN_PATROL_SIZE).max(MAX_PARTICIPANTS).optional(),
    /**
     * Qué estaca le toca a cada categoría, y a qué distancia está cada estaca (`BE-24`).
     *
     * Igual que `archerIds`, **qué estado lo permite lo decide el servicio** (`camposEditables`).
     * Cambiar el mapa re-snapshotea la estaca de cada participante y, si alguno cambia, rearma
     * las patrullas.
     */
    stakeMap: StakeMapSchema.optional(),
    distances: DistancesSchema.optional(),
  })
  .refine((v) => v.archerIds === undefined || new Set(v.archerIds).size === v.archerIds.length, {
    message: 'Hay arqueros repetidos.',
    path: ['archerIds'],
  })
  // La misma regla que al crear: editando se podía dejar un recorrido con huecos (`BE-24`).
  .refine((v) => v.targets === undefined || indicesContiguos(v.targets), {
    message: 'Los blancos tienen que estar numerados de 1 a N, sin huecos ni repetidos.',
    path: ['targets'],
  });

// ── Patrullas ────────────────────────────────────────────────────────────────

const PlannedUnitSchema = z.strictObject({
  label: z.enum(UNITS),
  /** Una unidad tira de a uno o de a dos. */
  members: z.array(ObjectIdSchema).min(1).max(2),
});

const PlannedPatrolSchema = z.strictObject({
  /**
   * **Cuál patrulla es.**
   *
   * Antes se mapeaba por `number`, y el cliente renumera al eliminar una: los
   * arqueros de la vieja patrulla 3 terminaban en el documento de la 2, con el
   * PIN de la 2 —que puede estar impreso—. El número es un dato editable; la
   * identidad es el id.
   *
   * **Sin `id`, es una patrulla nueva** (`BE-30`): el servidor le crea usuario y
   * PIN. Antes, una patrulla eliminada no se podía volver a crear.
   */
  id: ObjectIdSchema.optional(),
  number: z.number().int().min(1).max(MAX_PARTICIPANTS),
  startTargetIndex: z.number().int().min(1).max(MAX_TARGETS),
  /** Una patrulla tiene una o dos unidades: `A` y `B`. */
  units: z.array(PlannedUnitSchema).min(1).max(2),
});

/**
 * Distribución manual de patrullas.
 *
 * Valida la **forma**; las restricciones de dominio `H1`..`H4` las verifica
 * `validatePatrols`, que informa sin bloquear porque el admin puede tener
 * motivos para una excepción. Ver `docs/FUNCTIONAL.md` §6.6.
 */
export const PatrolDistributionSchema = z
  .strictObject({
    patrols: z
      .array(PlannedPatrolSchema)
      .min(1)
      .max(MAX_PARTICIPANTS / MIN_PATROL_SIZE),
  })
  .refine(
    (v) => {
      const todos = v.patrols.flatMap((p) => p.units.flatMap((u) => u.members));
      return new Set(todos).size === todos.length;
    },
    { message: 'Hay arqueros repetidos entre patrullas.', path: ['patrols'] },
  )
  .refine(
    (v) => v.patrols.every((p) => p.units.flatMap((u) => u.members).length <= MAX_PATROL_SIZE),
    {
      message: `Una patrulla no puede tener más de ${MAX_PATROL_SIZE} arqueros.`,
      path: ['patrols'],
    },
  );

// ── Sincronización ───────────────────────────────────────────────────────────

const opBase = {
  opId: z.uuid('El identificador de la operación tiene que ser un UUID.'),
  clientUpdatedAt: z.coerce.date(),
};

export const SyncOpSchema = z.discriminatedUnion('type', [
  z.strictObject({
    ...opBase,
    type: z.literal('score'),
    participantId: ObjectIdSchema,
    targetIndex: z.number().int().min(1).max(MAX_TARGETS),
    /**
     * Los tokens **no** se validan acá contra una lista fija: el set válido
     * depende de la modalidad **de ese blanco**, que el servidor lee del torneo
     * en base. Acá sólo se acota la forma. Ver `docs/DOMAIN_WA.md` §7.
     */
    arrows: z.array(z.string().min(1).max(2)).min(1).max(MAX_ARROWS_PER_TARGET),
  }),

  z.strictObject({
    ...opBase,
    type: z.literal('signature'),
    participantId: ObjectIdSchema,
    pngDataUrl: z
      .string()
      .max(MAX_SIGNATURE_BYTES)
      .startsWith('data:image/png;base64,', 'La firma tiene que ser un PNG.'),
  }),

  z.strictObject({ ...opBase, type: z.literal('close') }),
]);

export const SyncBatchSchema = z
  .strictObject({
    ops: z.array(SyncOpSchema).min(1).max(MAX_SYNC_OPS),
  })
  .refine((v) => new Set(v.ops.map((o) => o.opId)).size === v.ops.length, {
    message: 'Hay operaciones repetidas en el batch.',
    path: ['ops'],
  });

/**
 * Corrección de un puntaje por el admin, contra la planilla de papel (`BE-25`).
 *
 * **Sólo tokens y motivo.** Igual que en el sync, ningún total viaja del cliente (regla 1): el
 * servidor deriva los valores con la modalidad **de ese blanco**, leída del torneo en base. Los
 * tokens se acotan en forma, no contra una lista fija. El motivo es obligatorio: es lo que el audit
 * log va a tener que explicar si alguien pregunta por qué cambió un resultado.
 */
export const ScoreCorrectionSchema = z.strictObject({
  arrows: z.array(z.string().min(1).max(2)).min(1).max(MAX_ARROWS_PER_TARGET),
  reason: z.string().trim().min(5, 'Contá en pocas palabras por qué se corrige.').max(500),
});

// ── Tipos inferidos ──────────────────────────────────────────────────────────

export type AdminLoginInput = z.infer<typeof AdminLoginSchema>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;
export type RecoverAdminInput = z.infer<typeof RecoverAdminSchema>;
export type PatrolLoginInput = z.infer<typeof PatrolLoginSchema>;
export type ArcherInput = z.infer<typeof ArcherInputSchema>;
export type ArcherSelfRegisterInput = z.infer<typeof ArcherSelfRegisterSchema>;
export type SeasonInput = z.infer<typeof SeasonInputSchema>;
export type AnimalInput = z.infer<typeof AnimalInputSchema>;
export type TargetConfigInput = z.infer<typeof TargetConfigSchema>;
export type CreateTournamentInput = z.infer<typeof CreateTournamentSchema>;
export type UpdateTournamentInput = z.infer<typeof UpdateTournamentSchema>;
export type PatrolDistributionInput = z.infer<typeof PatrolDistributionSchema>;
export type SyncOpInput = z.infer<typeof SyncOpSchema>;
export type SyncBatchInput = z.infer<typeof SyncBatchSchema>;
export type ScoreCorrectionInput = z.infer<typeof ScoreCorrectionSchema>;
