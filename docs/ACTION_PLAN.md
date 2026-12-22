# Plan de acción — BV Bahía Archers League

Tareas pequeñas, priorizadas y **autocontenidas**. Cada una se puede tomar de forma aislada, sin leer las demás ni la conversación que las originó.

**Convención de IDs:** `INF` infra · `SH` dominio compartido · `BE` backend · `FE` frontend · `TEST` calidad.
**Prioridad:** `P0` bloqueante (MVP) → `P1` necesario → `P2` mejora.
**Estado:** `[ ]` pendiente · `[~]` en curso · `[x]` hecho.

---

## Antes de empezar cualquier tarea

1. Leer [`CLAUDE.md`](../CLAUDE.md) — reglas del proyecto.
2. Leer el documento que la tarea referencia.
3. Si la tarea toca lógica de dominio, **usar la skill `tdd`**: el test se escribe primero y se lo ve fallar.
4. Al terminar, marcar la tarea acá y **anotar en [`BITACORA.md`](BITACORA.md)** qué se hizo y qué se decidió.
5. Antes de mergear: `pnpm lint && pnpm typecheck && pnpm test`, más `/security-review` si la tarea toca auth, datos o entrada del usuario.

**Reglas que no se rompen:**
- Ninguna consulta a MongoDB fuera de `repositories/`.
- Ninguna regla de negocio fuera de `@bal/shared`.
- El servidor nunca acepta un `total` del cliente.
- Ningún `await fetch()` en el camino de anotar un puntaje.
- Ningún objeto del request llega a un filtro de Mongo sin pasar por Zod.

---

# Fase 0 — Fundaciones · P0

### `[x] INF-1` · Monorepo
**Objetivo:** dejar el repositorio listo para trabajar.
**Archivos:** `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `biome.json`, `.gitignore`, `.env.example`
**Cómo:** portar la configuración de `bv-easy-archery-battle` (raíz). Cuatro paquetes: `shared`, `api`, `app`, `landing`.
**DoD:** `pnpm install` sin errores · `pnpm lint` corre · `.env.example` con todas las variables de [`CONFIG.md`](CONFIG.md) §2.
_(Hecho. `pnpm install` ok; `pnpm lint` sale 0 sobre Biome 2.5.7 con config v2 (`files.includes` con negaciones, `assist.actions.source.organizeImports`, `linter.rules.preset`). `tsconfig.base.json` con `strict` + `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noUnusedLocals/Parameters` y alias `@bal/shared`. Las 22 variables de `CONFIG.md` §2 verificadas contra `.env.example`. Versiones fijadas: TS 5.9.3, Biome 2.5.7, pnpm 9.15.0.)_

### `[x] INF-2` · Scaffolds de los paquetes
**Objetivo:** los cuatro paquetes existen y compilan vacíos.
**Archivos:** `packages/{shared,api,app,landing}/package.json` + `tsconfig.json` + `src/index.ts`
**DoD:** `pnpm -r build` pasa · `pnpm -r typecheck` pasa · los nombres son `@bal/shared`, `@bal/api`, `@bal/app`, `@bal/landing`.
_(Hecho. `shared` emite a `dist` con `tsc`; `api` usa `module: NodeNext` para que `node dist/index.js` corra sin bundler (imports relativos con `.js`); `app` y `landing` con Vite 8 + React 19, `base: '/app/'` y `base: '/'` respectivamente, y proxy de `/api` en dev. `pnpm typecheck` 4/4 · `pnpm build` completo · `pnpm start` arranca · `pnpm lint` limpio sobre 25 archivos. Bundle inicial de ambos frontends: 60 KB gz (baseline de React), contra presupuestos de 150 KB y 120 KB.)_

### `[x] SH-1` · Catálogos de dominio
**Objetivo:** modalidades, categorías y estacas como única fuente de verdad.
**Archivos:** `packages/shared/src/{constants,domain,types}.ts`
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §1, §3, §4
**Contenido:** las 4 modalidades con `defaultArrows`, `maxPerArrow`, `scoringSet`, `innerToken`, `tiebreakTokens`; las 7 categorías con su orden; el `stakeMap` por defecto.
**DoD:** exports tipados, sin `any` · un test verifica que cada modalidad tiene el set y los defaults de la tabla de `DOMAIN_WA.md` §1.
_(Hecho con TDD. `domain.ts`: tipos, tokens y catálogos (`MODALITIES`, `BOW_CATEGORIES`, `STAKES`, `UNITS`, `POSITIONS`, estados, `DomainError`). `constants.ts`: `SCORING` con las 4 modalidades escritas explícitas para poder cotejarlas contra el reglamento, `CATEGORY_INFO` con `senior` (sostiene `H3`), `DEFAULT_STAKE_MAP`, `stakeForCategory` con mapeo editable, `LEAGUE_POINTS_BY_POSITION`, `MIN_TOURNAMENTS_FOR_RANKING`. **56 tests, cobertura 100%** de líneas, ramas y funciones. Los tests se vieron fallar primero, y además se verificó que no son vacuos mutando `defaultArrows` del 3D y el `stakeMap` — ambas mutaciones detectadas.)_

### `[x] SH-2` · Scoring · **TDD**
**Objetivo:** validar y computar el puntaje de un blanco.
**Archivos:** `packages/shared/src/scoring.ts` + `tests/scoring.test.ts`
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §1, §7 · casos en [`TESTING.md`](TESTING.md) §3.1
**Base:** portar de `bv-easy-archery-battle/packages/shared/src/scoring.ts`, renombrando `end` → `target` y agregando el token `X6`.
**API:** `tokenValue` · `isValidToken` · `validateTargetScore` · `maxTargetScore` · `maxPossibleScore` · `sortArrowsDescending`
**DoD:** todos los casos de `TESTING.md` §3.1 verdes, incluidos los cruces de token entre modalidades (`11` en sala, `X` en 3D, `7` en campo) · cobertura de ramas ≥ 95%.
_(Hecho con TDD. **107 tests en el paquete, cobertura 100%** de líneas, ramas y funciones. Los 9 cruces de token entre modalidades cubiertos. `maxPossibleScore` verificado contra el caso de referencia del brief: 6×3D(2) + 6×campo(3) + aire libre(6) + sala(3) = **330**. Guarda de prototipo con `Object.hasOwn`: sin ella un token `"toString"` pasaba por válido. Se documentó en [`DOMAIN_WA.md`](DOMAIN_WA.md) §8 qué cuenta como "10" (la `X` entra porque vale 10), que estaba ambiguo. Tres mutaciones verificadas: `tenCount` sobre el token equivocado, `lookupValue` sin guarda de prototipo, y `sortArrowsDescending` ignorando el inner — las tres detectadas.)_

### `[x] BE-1` · Conexión e índices de MongoDB
_(Hecho. `env.ts` valida con Zod y reúne **todos** los problemas juntos; en producción rechaza los valores de desarrollo del `.env.example`. `client.ts` con pool a nivel de módulo y accesores tipados por colección. `indexes.ts` con los 26 índices de [`TECHNICAL.md`](TECHNICAL.md) §2, idempotente. `seed.ts` idempotente que **no pisa** un password ya cambiado. `reset.ts` que falla en producción sin flag para forzarlo. `reconcile.ts` que recomputa los rollups desde `scores`. `lib/crypto.ts` con argon2id, AES-256-GCM para el PIN, `sha256` y generación de tokens. **29 tests contra un MongoDB real en modo replica set**, con transacciones verificadas. Se encontró y corrigió un bug latente: el build de `@bal/shared` era incargable por Node — ver [`BITACORA.md`](BITACORA.md).)_
**Objetivo:** conectar, crear índices, sembrar, resetear.
**Archivos:** `packages/api/src/db/{client,indexes,seed,reset,reconcile}.ts`, `packages/api/src/env.ts`
**Referencia:** [`TECHNICAL.md`](TECHNICAL.md) §2 · [`CONFIG.md`](CONFIG.md) §2
**Contenido:** pool a nivel de módulo (nunca por request); `createIndexes` idempotente con **todos** los índices de `TECHNICAL.md` §2; `env.ts` valida las variables con Zod y **falla el arranque** si falta una requerida en producción.
**DoD:** `db:indexes` crea todos los índices · `db:seed` crea el admin con `mustChangePassword: true` · `db:reset` **falla** si `NODE_ENV=production` · test de que arrancar sin `ADMIN_INITIAL_PASSWORD` en producción tira error.

### `[x] BE-2` · Base de Hono y middlewares de seguridad
_(Hecho. `app.ts` con el orden de middlewares documentado, `index.ts` con arranque y apagado ordenado, `lib/{errors,csrf}.ts`, `middleware/{error,security,csrf,rateLimit,validate,cache}.ts` y `routes/health.ts`. **56 tests**, que cubren la parte de esta capa del checklist de [`SECURITY.md`](SECURITY.md) §13. Hallazgo: en Hono los errores del handler **no se propagan** a un `try/catch` en middleware — se enganchan con `app.onError`. El healthcheck queda **fuera** del rate limit a propósito. Ver [`BITACORA.md`](BITACORA.md).)_
**Objetivo:** el servidor arranca seguro desde el primer commit.
**Archivos:** `packages/api/src/{app,index}.ts`, `src/lib/{crypto,session,csrf,tokens,errors,time}.ts`, `src/middleware/{error,security,validate,rateLimit,cache}.ts`, `src/routes/health.ts`
**Referencia:** [`SECURITY.md`](SECURITY.md) §3, §5, §10 · [`TECHNICAL.md`](TECHNICAL.md) §7
**Base:** portar de `bv-easy-archery-battle/packages/api/src/{lib,middleware}/*`.
**Contenido:** argon2id, AES-256-GCM para `PIN_ENC_KEY`, sesión con `sha256(token)`, CSRF, headers de seguridad, rate limit configurable por env, manejador de errores tipados.
**DoD:** `GET /api/health` responde 200 con `db: "ok"` · todos los headers de `SECURITY.md` §10 presentes · una mutación sin `x-csrf-token` devuelve 403 · errores en producción sin stack trace.

---

# Fase 1 — Dominio puro · P0

> Toda esta fase es **TDD estricto**. El dominio es la columna vertebral del sistema y el lugar más barato de encontrar un bug.

### `[x] SH-3` · Armado de patrullas · **TDD** ⭐
_(Hecho. **152 tests en el paquete, cobertura 100%** de líneas, ramas y funciones. Los 12 casos normativos verdes, determinismo probado con el input barajado, y los casos extremos cubiertos. Dos reglas que el documento no explicitaba y que el código descubrió: escuela toma primero las unidades senior **solitarias** (consumir las de a dos deja solitarias huérfanas), y una unidad solitaria sólo puede llevarse una de a dos si la paridad del resto cierra. Ambas documentadas en [`DOMAIN_WA.md`](DOMAIN_WA.md) §5. Los arqueros que no se pueden ubicar quedan en `unassigned` con warning, en vez de perderse. Cinco mutaciones probadas: tres detectadas, una era un hueco real que se cubrió, y una resultó equivalente — ver [`BITACORA.md`](BITACORA.md).)_

**Objetivo:** la tarea más crítica del dominio.
**Archivos:** `packages/shared/src/patrolling.ts` + `tests/patrolling.test.ts`
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §5 · casos en [`TESTING.md`](TESTING.md) §3.2
**API:** `buildPatrols(participants, stakeMap, targetCount): PatrolPlan` · `validatePatrols(patrols): Violation[]`
**Escribir primero** los 12 casos normativos de `TESTING.md` §3.2 (5 válidos + 7 inválidos), verlos fallar, y recién ahí implementar.
**DoD:**
- Los 12 casos normativos verdes.
- **Determinismo probado**: el mismo input barajado produce el mismo output, byte a byte.
- Ninguna patrulla generada automáticamente viola `H1..H4`.
- Sin seniors suficientes → `requiresManualReview: true` + warning `ESCUELA_SIN_SENIOR`, y **cero patrullas 100% escuela**.
- Casos extremos cubiertos: todos escuela, 2 participantes, impares en cada categoría.
- Cobertura de ramas **≥ 95%**.

### `[x] SH-4` · Ranking de torneo · **TDD**
_(Hecho. `compareForRanking`, `rankParticipants`, `rankByCategory`, `rankByStake`, `rankAllByCategory`. Puesto compartido verificado: 1, 2, 2, **4**. Los participantes `ausente` quedan afuera del podio. Se extrajo `text.ts` con la comparación determinista sin `localeCompare`, que `patrolling.ts` tenía duplicada.)_
**Archivos:** `packages/shared/src/ranking.ts` + tests
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §8 · [`TESTING.md`](TESTING.md) §3.3
**Base:** portar de `bv-easy-archery-battle/packages/shared/src/ranking.ts`.
**DoD:** orden y desempate (inner → 10 → menos M) correctos · **puesto compartido** verificado: dos primeros, el siguiente es 3º · ranking por categoría y por estaca.

### `[x] SH-5` · Liga y temporada · **TDD**
_(Hecho. `leaguePointsForPosition`, `normalizedPct`, `applyTournamentToStandings`, `eligibleForRanking`, `sortStandings`. **204 tests en el paquete, cobertura 100%** de líneas, ramas y funciones. El puesto compartido reparte los puntos de esa posición a todos los empatados y el siguiente salta: dos primeros con 5 cada uno, el tercero con 3. El mejor puntaje se compara por **porcentaje**, no por bruto. Los que no llegan al mínimo de 2 torneos van en `notYetEligible`, no se ocultan. Cinco mutaciones probadas, las cinco detectadas.)_
**Archivos:** `packages/shared/src/league.ts` + tests
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §9 · [`TESTING.md`](TESTING.md) §3.4
**API:** `leaguePointsForPosition` · `normalizedPct` · `buildStandings` · `sortStandings(mode)`
**DoD:** reparto 5-4-3-2-1 · puesto compartido reparte los puntos de esa posición a ambos · mínimo de 2 torneos aplicado · el mejor `%` no se pisa con uno peor · escuela rankea igual.

### `[x] SH-6` · Estadísticas · **TDD**
_(Hecho. `participantStats`, `tournamentStats`, `patrolProgress`, `archerCareerStats`. **301 tests en el paquete, cobertura 100%** de líneas, ramas y funciones. **Mejor y peor se miden en porcentaje, nunca en bruto**: un blanco 3D tiene techo 22 y uno de sala 30, así que comparar brutos entre modalidades es el mismo error que comparar torneos entre sí. La evolución respeta el orden en que se tiró, no el número de blanco: la patrulla que arranca en el 7 tiró el 7 primero. El avance de una patrulla es el del arquero **más atrasado**. Los ausentes no entran en los promedios. Un token que no pertenece a la modalidad **revienta** en vez de valer 0: el dato ya pasó por la validación del servidor, así que sólo puede ser corrupción, y un total equivocado con cara de correcto es peor que un error. Nueve mutaciones probadas, las nueve detectadas.)_
**Archivos:** `packages/shared/src/stats.ts` + tests
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §10 · [`TESTING.md`](TESTING.md) §3.5
**Base:** portar de `bv-easy-archery-battle/packages/shared/src/stats.ts`, agregando el desglose por modalidad.
**DoD:** la suma del desglose por modalidad es igual al total · mejor y peor blanco · evolución en orden.

### `[x] SH-7` · Schemas Zod compartidos
_(Hecho. `schemas.ts` con auth, padrón, temporadas, torneo, patrullas y sincronización. **Todos `z.strictObject`**, con topes de largo y de cantidad. **272 tests en el paquete, cobertura 100%.** Los cuatro schemas que reciben identificadores rechazan `{ $ne: null }`, verificado con test. Los tokens de flecha **no** se validan acá contra una lista fija: dependen de la modalidad del blanco, que el servidor lee del torneo. Verificado que los tres paquetes (`api`, `app`, `landing`) los importan desde el build. Se movieron `MIN/MAX_PATROL_SIZE` a `constants.ts`, ver [`BITACORA.md`](BITACORA.md).)_
**Archivos:** `packages/shared/src/schemas/*.ts`
**Referencia:** [`TECHNICAL.md`](TECHNICAL.md) §4
**Contenido:** `auth`, `archer`, `season`, `tournament`, `patrol`, `sync`. **Todos `.strict()`**, con longitudes y cantidades máximas.
**DoD:** un objeto con propiedad extra es rechazado · `{ $ne: null }` en un campo string es rechazado · los mismos schemas se importan desde `api`, `app` y `landing`.

---

# Fase 2 — Backend núcleo · P0

### `[x] BE-3` · Autenticación de admin
_(Hecho. `userRepo`, `sessionRepo`, `lib/session.ts`, `middleware/auth.ts`, `authService`, `routes/auth.ts`. **83 tests en `@bal/api`.** Login timing-safe verificado **midiendo tiempos**, no sólo por inspección. Bloqueo tras 5 intentos que rechaza incluso el password correcto. `mustChangePassword` bloquea toda ruta protegida con 403 salvo el propio cambio. Cambiar el password **invalida las demás sesiones**. Logout invalida en la base, no sólo la cookie. Seis mutaciones probadas, las seis detectadas.)_
**Archivos:** `src/routes/auth.ts`, `src/services/authService.ts`, `src/repositories/userRepo.ts`, `src/middleware/auth.ts`
**Referencia:** [`SECURITY.md`](SECURITY.md) §3.1, §8 · [`TESTING.md`](TESTING.md) §4.1
**DoD:** register no existe (el admin se siembra) · login timing-safe verificado con comparación estadística · `mustChangePassword` bloquea toda otra ruta · bloqueo tras 5 intentos · logout invalida en base · en base **no** existe el password en claro.

### `[x] BE-4` · Arqueros y temporadas
_(Hecho. CRUD de arqueros y temporadas, archivar y restaurar, búsqueda normalizada sin acentos. **Eliminar un arquero que participó devuelve `ARCHER_IN_USE`**, verificado. Los metacaracteres del término de búsqueda se escapan: sin eso una regex del usuario es un vector de ReDoS.)_
**Archivos:** `src/routes/admin/{archers,seasons}.ts`, servicios y repositorios correspondientes
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.4, §6.5 · [`TECHNICAL.md`](TECHNICAL.md) §3.2
**DoD:** CRUD completo · archivar y restaurar · **eliminar un arquero que participó devuelve `ARCHER_IN_USE`** · búsqueda por `searchKey` normalizado · todas las rutas exigen sesión de admin.

### `[x] BE-5` · Crear torneo ⭐
_(Hecho. Transacción completa: torneo → participantes con snapshot → patrullas → credenciales → audit log. **106 tests en `@bal/api`.** `maxPossibleScore` = **330** en el caso de referencia del brief. **Rollback probado** inyectando un fallo: no queda ni torneo, ni patrullas, ni participantes. El PIN se guarda hasheado y cifrado, nunca en claro. Cuatro mutaciones probadas, las cuatro detectadas.)_
**Archivos:** `src/routes/admin/tournaments.ts`, `src/services/tournamentService.ts`, `src/repositories/{tournamentRepo,patrolRepo,participantRepo}.ts`
**Referencia:** [`ARCHITECTURE.md`](ARCHITECTURE.md) §6.1 · [`TESTING.md`](TESTING.md) §4.4
**Contenido:** transacción completa — insertar torneo → `buildPatrols` → insertar participantes con snapshot y estaca → generar PIN de 6 dígitos con `crypto.randomInt` → argon2id + AES-GCM → insertar patrullas con blanco de inicio → audit log.
**DoD:**
- `maxPossibleScore` correcto en el caso de referencia (6×3D+6×campo+1×aire libre+1×sala = **330**).
- Snapshot verificado: cambiar la categoría del arquero **no** altera el participante.
- **Rollback probado**: si el armado falla, no queda ningún documento huérfano.
- Descifrar `pinEnc` devuelve el PIN original.
- Los warnings del armado llegan en la respuesta.

### `[x] BE-6` · Estados y edición del torneo
_(Hecho. Matriz de transiciones completa; toda transición fuera de la tabla devuelve `INVALID_STATE_TRANSITION`. **`TARGET_LOCKED`** verificado: un blanco con puntajes no se puede editar ni eliminar. El `updateOne` filtra también por el estado actual, así dos clicks simultáneos no se pisan.)_
**Archivos:** `src/services/tournamentService.ts`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §8
**DoD:** matriz completa de transiciones; toda inválida devuelve `INVALID_STATE_TRANSITION` · editar un blanco con puntajes devuelve `TARGET_LOCKED` · editar un blanco virgen en `en_proceso` recalcula `maxPossibleScore` · eliminar solo permitido en `sin_iniciar`.

### `[x] BE-7` · Patrullas y credenciales
_(Hecho. Listado con composición, validación `H1..H4` en vivo y PIN descifrado. **El PIN deja de exponerse una vez publicado el torneo** y cada visualización queda en el audit log. Regenerar el PIN invalida las sesiones de esa patrulla, verificado.)_
**Archivos:** `src/routes/admin/patrols.ts`, `src/services/patrolService.ts`
**Referencia:** [`TECHNICAL.md`](TECHNICAL.md) §3.4 · [`SECURITY.md`](SECURITY.md) §9
**DoD:** listar patrullas con el PIN descifrado, **solo** bajo sesión de admin y con el torneo no publicado, **registrando en el audit log** · `PUT` de la distribución solo en `sin_iniciar`, devolviendo violaciones sin bloquear · regenerar PIN invalida las sesiones de esa patrulla.

### `[x] BE-8` · Login de patrulla
_(Hecho. PIN de 6 dígitos, timing-safe con hash de referencia, bloqueo tras 5 intentos por patrulla e IP. **La credencial sólo vale con el torneo `en_proceso`**: antes no hay nada que anotar, después los puntajes están cerrados.)_
**Archivos:** `src/routes/auth.ts`, `src/services/authService.ts`, `src/middleware/auth.ts`
**Referencia:** [`SECURITY.md`](SECURITY.md) §3.2, §3.3
**DoD:** solo autentica con el torneo `en_proceso` · bloqueo por patrulla **y** por IP, independientes · la sesión lleva `patrolId` y `tournamentId` · una sesión de patrulla en `/api/admin/*` devuelve 403.

### `[x] BE-9` · Bundle de WAFL
_(Hecho. Todo el recorrido en una descarga, con los blancos **rotados desde el blanco de inicio** de la patrulla. Incluye `serverTime` para que el cliente corrija el desfase de su reloj.)_
**Archivos:** `src/routes/wafl/bundle.ts`
**Referencia:** [`TECHNICAL.md`](TECHNICAL.md) §3.5
**DoD:** devuelve todo lo del contrato, con los blancos **ordenados desde `startTargetIndex`** · incluye `serverTime` · responde en < 300 ms con 20 participantes · nunca expone datos de otra patrulla.

### `[x] BE-10` · Sincronización ⭐⭐
_(Hecho. Los 6 pasos de [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §6. **136 tests en `@bal/api`.** Dedup por `opId` con índice único, autorización **por op** dentro del loop, validación contra la modalidad del blanco leída de la base, LWW con desempate determinista, rollups por delta en la misma transacción. **El batch nunca falla entero.** Seis mutaciones probadas, las seis detectadas. Hallazgo: en Mongo un `E11000` dentro de una transacción la aborta, así que el dedup vive fuera — ver [`BITACORA.md`](BITACORA.md).)_
**La tarea más crítica del backend.**
**Archivos:** `src/routes/wafl/sync.ts`, `src/services/syncService.ts`, `src/repositories/{scoreRepo,syncOpRepo}.ts`
**Referencia:** [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §6 · [`TESTING.md`](TESTING.md) §4.5
**Los 6 pasos por op** están especificados en `OFFLINE_SYNC.md` §6. Implementarlos en ese orden exacto.
**DoD:**
- Dedup por `_id = opId`, aprovechando el `E11000` (**sin** `findOne` previo).
- **Autorización dentro del loop**, por op: participante de otra patrulla → `rejected` + audit log.
- Validación contra la modalidad del blanco **leída del torneo en base**.
- El servidor **recalcula** los totales; enviar `total: 999` no cambia nada.
- LWW por `clientUpdatedAt`, desempate determinista por `opId` mayor.
- Rollups actualizados por delta en la **misma transacción**.
- **El batch nunca falla entero**: siempre 200 con el resultado individual de cada op.
- Batch de 200 ops procesado sin caer en rate limit.
- Todos los casos de `TESTING.md` §4.5 verdes.

### `[x] BE-11` · Firmas y cierre de circuito
_(Hecho en `BE-10` (firmas y cierre desde WAFL) y acá el desbloqueo del admin. **El desbloqueo calcula el mismo hash que una firma real**, así que sigue detectando si el puntaje cambia después. Exige motivo, queda en `unlockedBy`/`unlockReason` y en el audit log.)_
**Archivos:** `src/services/signatureService.ts`
**Referencia:** [`SECURITY.md`](SECURITY.md) §7 · [`TESTING.md`](TESTING.md) §4.6
**DoD:** `scorecardHash` calculado **server-side** · modificar un score post-firma → `SIGNATURE_MISMATCH` al cerrar · cerrar sin todas las firmas → `SIGNATURES_MISSING` · cerrar sin todos los blancos → rechazado · la última patrulla cerrada pasa el torneo a `completado` · desbloqueo del admin registra `unlockedBy`, `unlockReason` y audit log · un PNG falso es rechazado (magic bytes).

### `[x] BE-12` · Publicar y despublicar
_(Hecho. Transacción que materializa `standings`. **Recalcula la temporada desde cero**, no por delta: eso hace que publicar sea idempotente y que despublicar sea exacto. Verificado que publicar dos veces no duplica puntos y que despublicar revierte del todo.)_
**Archivos:** `src/services/publishService.ts`, `src/repositories/standingRepo.ts`
**Referencia:** [`ARCHITECTURE.md`](ARCHITECTURE.md) §6.5 · [`TESTING.md`](TESTING.md) §4.7
**DoD:** transacción que materializa `standings` · publicar dos veces **nunca** duplica puntos · **despublicar revierte exactamente** al estado previo (verificado comparando snapshots) · invalida la caché pública · audit log en ambas.

### `[x] BE-13` · Endpoints públicos
_(Hecho. **163 tests en `@bal/api`.** Un torneo sin publicar NUNCA expone puntajes, verificado en los tres estados previos. El ranking separa a los que no llegan al mínimo de torneos en `notYetEligible`. `Cache-Control` + `ETag` en todas las respuestas.)_
**Archivos:** `src/routes/public/*.ts`, `src/services/{rankingService,statsService}.ts`
**Referencia:** [`TECHNICAL.md`](TECHNICAL.md) §3.6
**DoD:** un torneo no publicado **no** expone puntajes · el ranking excluye a quienes tienen < 2 torneos y los devuelve en una lista aparte · `Cache-Control` + `ETag` · caché en memoria invalidada al publicar · p95 < 200 ms · `explain()` sin `COLLSCAN`.

---

# Fase 3 — WAFL · P0 · **la app crítica**

### `[x] FE-1` · Bootstrap de la PWA
_(Hecho. Vite 8 + React 19 + Tailwind 4 con los tokens del design system, tema claro/oscuro con anti-FOUC, y VitePWA con **`registerType: prompt`** y `scope: /app/`. El endpoint de sync queda **excluido** del runtime caching: cachear una escritura podría enmascarar fallos. Build genera precache de 6 entradas.)_
**Archivos:** `packages/app/{vite.config.ts,index.html}`, `src/{main,App,theme}.tsx`, `src/styles/index.css`, `public/*`
**Referencia:** [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) · [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §8
**Contenido:** Vite + React + Tailwind 4 + tokens CSS del design system + tema claro/oscuro con anti-FOUC (**hash en CSP**, no `unsafe-inline`) + VitePWA con **`registerType: 'prompt'`** y `scope: '/app/'` + fuentes autohospedadas.
**DoD:** la app monta · conmutador de tema funciona sin parpadeo · manifest válido y app instalable · `registerType` es `prompt`, verificado en un test · versión visible en la UI.

### `[x] FE-2` · Capa offline ⭐⭐
_(Hecho. `db.ts` (IndexedDB con `idb`), `outbox.ts`, `syncWorker.ts` y `useSyncStatus.ts`. **24 tests.** El puntaje y su op se escriben en **una sola transacción de IndexedDB**. Validación en el cliente antes de encolar. Backoff con jitter; **un error de red o un 401 nunca descartan ops**. El total del servidor pisa al local. El cierre se bloquea con ops pendientes. Cinco mutaciones probadas: tres detectadas de entrada, dos revelaron tests débiles que se corrigieron.)_
**La tarea más crítica del frontend.**
**Archivos:** `src/offline/{db,outbox,syncWorker,useSyncStatus}.ts`
**Referencia:** [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §3, §4, §5
**Contenido:** esquema de IndexedDB con `idb` · `writeScore` / `writeSignature` / `requestClose` escribiendo score **y** op en **una sola transacción de IndexedDB** · `syncWorker` con backoff, jitter y los cuatro disparadores · corrección de reloj con `clockSkewMs` · `navigator.storage.persist()`.
**DoD:**
- Escribir con `onLine === false` persiste y encola, sin error.
- El outbox sobrevive a remontaje, recarga y actualización del service worker.
- Un **401 no descarta ops**.
- Backoff exponencial con jitter verificado.
- `nudge()` **no se espera con `await`** desde la UI.
- Todos los casos de `TESTING.md` §5.3 verdes.
- Cobertura ≥ 90%.

### `[x] FE-3` · Infraestructura de frontend
_(Hecho. `apiClient` que adjunta el token CSRF automáticamente en toda mutación, y componentes base con los objetivos táctiles del design system. `StakeChip` lleva **siempre** el nombre de la estaca escrito junto al color.)_
**Archivos:** `src/lib/{apiClient,queryClient,cn,errorMessage}.ts`, `src/auth/{useSession,AdminRoute,PatrolRoute}.tsx`, `src/components/{AppShell,ui/*}.tsx`
**Base:** portar de `bv-easy-archery-battle/packages/web/src/{lib,auth,components/ui}`.
**DoD:** `apiClient` adjunta el token CSRF automáticamente · rutas protegidas por rol redirigen correctamente · componentes de UI con los tokens del design system.

### `[x] FE-4` · Login de WAFL
_(Hecho. `LoginPage` + el shell de la app. **Sólo ofrece los torneos `en_proceso`**: mandar al líder a uno publicado sería mandarlo a un rechazo del servidor. El PIN filtra a seis dígitos al tipear. Si el recorrido ya está descargado, la pantalla ofrece **seguir sin conexión** diciendo de cuándo son los datos en palabras («hace 5 horas»), no con una fecha que haya que interpretar. Los errores del servidor se repiten tal cual. **11 tests.**)_
**Archivos:** `src/wafl/pages/Login.tsx`
**DoD:** entra con usuario y PIN, descarga el bundle y lo persiste en IndexedDB · con el bundle ya presente permite entrar **sin conexión**, avisando la fecha de los datos · errores claros: torneo no iniciado, credencial incorrecta, bloqueo temporal.

### `[x] FE-5` · Home de WAFL — el circuito
_(Hecho. `CircuitPage`. Los blancos salen en el orden que manda el backend, desde el de inicio de la patrulla. Un blanco se marca completo **sólo cuando todos** los arqueros lo cargaron: con media patrulla no está listo. Todo leído de IndexedDB.)_
**Archivos:** `src/wafl/pages/Circuit.tsx`, `src/wafl/components/{CircuitRing,SyncBadge}.tsx`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §7.2 · [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) §6.4, §6.5
**DoD:** los blancos aparecen **ordenados desde el de inicio** de la patrulla · cada uno con número, glifo de modalidad, flechas y estado · `SyncBadge` fijo con los cuatro estados · `CircuitRing` refleja el avance real · todo leído de IndexedDB.

### `[x] FE-6` · Página de blanco y teclado ⭐
_(Hecho. **46 tests en `@bal/app`.** El teclado ofrece los tokens de la modalidad **de ese blanco**; arcos para 3D y campo, grilla para sala y aire libre, conmutable por prop. Teclas de **56px verificadas sobre el estilo computado**. Cada toque escribe en IndexedDB, sin `await fetch` y sin spinner. Continuar dice **quién** falta. Se encontró y corrigió un bug de doble toque — ver [`BITACORA.md`](BITACORA.md).)_
**Archivos:** `src/wafl/pages/Target.tsx`, `src/wafl/components/{ScoreKeypad,ArrowRow,UnitCard,TargetHeader}.tsx`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §7.3 · [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) §6.1, §7 · [`TESTING.md`](TESTING.md) §5.1, §5.2
**DoD:**
- El teclado ofrece **los tokens de la modalidad de ese blanco**.
- Disposición en arcos para 3D y campo, grilla para sala y aire libre, **detrás de una prop** para poder cambiar con una línea.
- Flechas ordenadas de mayor a menor.
- Se puede corregir una flecha cargada.
- **Cada toque escribe en IndexedDB. Sin `await fetch`. Sin spinner.**
- Continuar deshabilitado hasta que todos tengan puntaje, indicando quién falta.
- Objetivos táctiles **≥ 56px verificados sobre estilos computados** en un test.
- Feedback háptico donde esté disponible.

### `[x] FE-7` · Seguimiento y resultados finales
_(Hecho. `ResultsPage`. Total, inner, dieces y emes de cada arquero, con el desglose por blanco. Resultados finales se habilita sólo con el recorrido completo. Todo desde IndexedDB.)_
**Archivos:** `src/wafl/pages/{Progress,FinalResults}.tsx`
**DoD:** puntaje acumulado, `X`, `10`, `M` y desglose por blanco de cada arquero · resultados finales habilitados solo con el recorrido completo · todo desde IndexedDB.

### `[x] FE-8` · Firma y cierre
_(Hecho. `SignaturePad`. El canvas muestra el puntaje que se está firmando **arriba del trazo**: nadie firma algo que no está viendo. No se puede confirmar sin trazo. El cierre exige todas las firmas y dice **quiénes** faltan; con ops pendientes no cierra y aclara que los puntajes ya están guardados. Cinco mutaciones probadas: cuatro detectadas, una reveló un test que pasaba antes de que cargaran los datos — ver [`BITACORA.md`](BITACORA.md).)_
**Archivos:** `src/wafl/pages/Sign.tsx`, `src/wafl/components/SignaturePad.tsx`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §7.5 · [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §5.5
**DoD:** canvas captura el trazo y genera PNG · el puntaje que se firma está visible sobre el canvas · Finalizar habilitado solo con todas las firmas · **el cierre se bloquea si hay ops pendientes**, mostrando el progreso de sincronización · sin señal, avisa que hace falta conexión aclarando que los puntajes ya están guardados.

---

# Fase 4 — WAFA · P0 / P1

### `[x] FE-9` · Login y cambio de password · P0
_(Hecho. La guarda de `mustChangePassword` vive **en un solo lugar**, `WafaApp`: con el cambio pendiente las demás rutas **ni se montan**, así que no hay ruta que se escape. Sin cancelar y sin salir: no hay a dónde ir. Los 12 caracteres se validan en cliente y servidor. Verificado entrando directo a `/wafa/arqueros`: igual aparece el cambio de password.)_
**Archivos:** `src/wafa/pages/{Login,ChangePassword}.tsx`
**DoD:** `mustChangePassword` redirige y **no deja navegar** a ninguna otra ruta hasta cambiarlo · mínimo 12 caracteres validado en cliente y servidor.

### `[x] FE-10` · Home de WAFA · P0
_(Hecho. Los torneos van agrupados por estado con **el que está en proceso arriba**: si hay uno corriendo, es lo único que le importa al admin en ese momento. Los grupos vacíos **dicen que están vacíos** en vez de desaparecer, para que nadie dude de si se perdió algo.)_
**Archivos:** `src/wafa/pages/Home.tsx`
**DoD:** torneos agrupados por estado · accesos a crear torneo, arqueros y temporadas.

### `[x] FE-11` · Crear torneo (wizard) · P0
_(Hecho. Los cuatro pasos, con la lógica en `wizard.ts` —puro, sin React— y la pantalla sólo pintando. Al elegir la modalidad de un blanco **se reponen las flechas del reglamento**, incluso pisando las que el admin había tocado: quien pasa un blanco a 3D espera 2 flechas, no las 3 que traía de sala. Agregar, eliminar y reordenar **renumeran de 1 a N**, porque el backend exige índices contiguos y un hueco se rechazaría recién al confirmar. El **máximo posible se recalcula en vivo**. Se pueden crear arqueros sin salir del wizard. Desde la revisión se vuelve a cualquier paso sin perder nada. El aviso de la regla de escuela **corre `buildPatrols`, el mismo algoritmo que el servidor**, así que no adivina: si quedarían arqueros sin patrulla dice **quiénes** y qué hacer. Un error frena; un aviso no. **46 tests** (29 de lógica + 17 de pantalla). Seis mutaciones probadas, las seis detectadas.)_
**Archivos:** `src/wafa/pages/TournamentCreate.tsx` + componentes de paso
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.3 · [`TESTING.md`](TESTING.md) §5.5
**DoD:** los 4 pasos · las flechas se precargan con el default al elegir la modalidad de cada blanco · se pueden reordenar, agregar y eliminar blancos · **el máximo posible se actualiza en vivo** · se pueden crear arqueros sin salir del wizard · paso de revisión editable.

### `[x] FE-12` · Arqueros y temporadas · P0
_(Hecho. CRUD, archivar, restaurar y búsqueda **contra el servidor**, no filtrando en el cliente: el padrón viene topeado a 500. Eliminar aparece deshabilitado **con el motivo escrito al lado** y ofreciendo archivar, que es lo que sí sirve — un botón gris sin explicación es una pared, no una respuesta. Hizo falta agregar `participated` a la API: sin eso la interfaz sólo podía fallar al apretar el botón. Una sola consulta para todo el padrón.)_
**Archivos:** `src/wafa/pages/{Archers,ArcherForm,Seasons}.tsx`
**DoD:** CRUD, archivar, restaurar, búsqueda · eliminar deshabilitado con explicación si el arquero participó.

### `[x] BE-15` · Redistribución manual de patrullas · P0
_(Hecho con TDD. `PUT /admin/tournaments/:id/patrols`, transaccional, sólo en `sin_iniciar`. **Avisa pero no bloquea**: la respuesta trae las violaciones que el admin acaba de aceptar y quedan en el audit log. Lo que sí bloquea es **perder un arquero**: exige la lista completa y, si falta alguno, dice **quién**. La posición sale del **orden dentro de la unidad**, no de lo que mande el cliente. No crea ni borra patrullas: sus credenciales pueden estar repartidas en papel. **13 tests de integración**, siete mutaciones probadas y detectadas.)_
**Archivos:** `src/routes/admin.ts`, `src/services/patrolAdminService.ts`, `src/repositories/{patrolRepo,tournamentRepo}.ts`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.6 · [`DOMAIN_WA.md`](DOMAIN_WA.md) §5

### `[x] FE-13` · Patrullas y credenciales · P0
_(Hecho. Composición completa con unidades, posiciones, estacas y blanco de inicio. La lógica va en `patrullas.ts`, pura. El **validador en vivo corre `validatePatrols`, el mismo del servidor**, así que lo que se ve es lo que va a quedar registrado. Avisa sin bloquear; lo único que frena es lo que el servidor rechazaría. El destino de un arquero se elige de una lista y no arrastrando: arrastrar con guantes en un celular no es confiable. Credenciales visibles con regenerar, y vista imprimible. **32 tests** (20 de lógica + 12 de pantalla). Seis mutaciones probadas y detectadas; una encontró un bug real de orden — ver [`BITACORA.md`](BITACORA.md).)_
**Archivos:** `src/wafa/pages/Patrols.tsx`, `src/wafa/components/PatrolEditor.tsx`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.6
**DoD:** composición completa con unidades, posiciones, estacas y blanco de inicio · edición manual solo en `sin_iniciar` · **validador en vivo que muestra las violaciones sin bloquear el guardado** · credenciales visibles con botón de regenerar · vista imprimible para repartir en el club.

### `[x] BE-16` · Resultados para WAFA · P0
_(Hecho. `GET /admin/tournaments/:id/results` con los rollups de cada participante y su número de patrulla. A diferencia del endpoint público, acá **sí** se ven los puntajes de un torneo `completado`: el admin tiene que poder revisar lo que está por aplicar a la liga. Marca las firmas **desbloqueadas** como tales, porque el podio se mira distinto si alguien no firmó de puño y letra. Detectado al hacer `FE-15`.)_
**Archivos:** `src/routes/admin.ts`

### `[x] FE-14` · Detalle y seguimiento del torneo · P0
_(Hecho. La pantalla cambia según el estado. En proceso es una **pantalla de mirar**: avance por patrulla con barra, quiénes faltan firmar, y el recorrido con los blancos bloqueados **explicando el motivo** — un blanco gris sin explicación parece un error de la app. El desbloqueo de firma exige un motivo de al menos 5 caracteres, que queda en el audit log. Terminado el torneo no se toca ningún blanco, aunque no tenga puntajes.)_
**Archivos:** `src/wafa/pages/Tournament.tsx`
**DoD:** vista por estado según `FUNCTIONAL.md` §6.7 · avance por patrulla · un blanco con puntajes aparece bloqueado con explicación · desbloqueo de firma pidiendo motivo.

### `[x] FE-15` · Publicar · P0
_(Hecho. Los podios y los puntos de liga se calculan con **las mismas funciones que usa el servidor al publicar** (`rankByCategory`, `leaguePointsForPosition`), así que la vista previa no es una estimación. El empate se muestra como tal: dos primeros con 5 puntos cada uno no es un error de carga. Publicar pide **una confirmación aparte** — aplica los resultados a la liga, no puede pasar de un toque. Despublicar dice **exactamente qué revierte**, no un «¿estás seguro?» genérico, y exige un motivo.)_
**Archivos:** `src/wafa/pages/Publish.tsx`
**DoD:** vista previa de podios y de los puntos de liga que se aplicarían · confirmación explícita · despublicar disponible con advertencia clara de lo que revierte.

### `[x] FE-16` · Ranking en WAFA · P1
_(**Los mismos datos y modos que la landing, contra los mismos endpoints públicos.** Reutilizar los componentes no se pudo literalmente —la landing y la PWA no comparten bundle, a propósito— así que se compartió **la decisión**: `medallaDe` y `ETIQUETA_DE_MODO` salieron a `@bal/shared/src/podio.ts` y la landing dejó de tener su copia. Lo duplicado es el JSX, que además difiere: tabla en la landing, lista en WAFA. El presupuesto de la PWA pasó de 114,45 a 114,46 KB gz — diez bytes, porque sacar el podio compensó lo que sumó la pantalla. 3 controles de mutación, los 3 detectados.)_
**Nota original:** duplica lo que va a mostrar la landing. Conviene hacerlo **después de `FE-18`** y reutilizar sus componentes en vez de escribirlo dos veces.
**Archivos:** `src/wafa/pages/Ranking.tsx`
**DoD:** mismos datos y modos que la landing.

---

# Fase 5 — Landing · P1

### `[x] FE-17` · Bootstrap de la landing
_(Hecho. Vite + React + Tailwind, **sin service worker**. Los tokens del design system se movieron a `@bal/shared/tokens.css`: la PWA y la landing son builds separados y con una copia cada una los colores se irían separando sin que nadie lo note. **97 KB gz** contra el presupuesto de 120. Se conectó el tema claro/oscuro anti-FOUC, que estaba escrito en los tokens pero **nada lo activaba**. Y se encontró que la PWA **nunca importó su CSS** — ver [`BITACORA.md`](BITACORA.md).)_
**Archivos:** `packages/landing/*`
**DoD:** Vite + React + tokens compartidos · **sin service worker** · JS inicial < 120 KB gz · LCP < 2.5 s.

### `[x] FE-18` · Introducción y ranking
_(Hecho. El acceso a **anotar puntajes va primero y grande**: es lo que hace falta el día del torneo. Ranking por categoría con los dos modos y selector de temporada, **pidiéndoselos al servidor** — la landing no reordena por su cuenta. Los que no llegan al mínimo van en una lista aparte **con la explicación del requisito**: esconderlos haría creer que se perdió su resultado.)_
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §5.1, §5.2
**DoD:** accesos a WAFA y WAFL · ranking por categoría con los dos modos y selector de temporada · los de < 2 torneos en una lista aparte con la explicación del requisito.

### `[x] FE-19` · Torneos
_(Hecho. Listado y detalle. Un torneo **en proceso muestra patrullas y avance, ningún puntaje** — lo garantiza el backend, y la pantalla lo explica para que nadie crea que está rota. Los podios se ordenan con `rankByCategory`, el mismo del servidor.)_
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §5.3
**DoD:** listado y detalle · un torneo en proceso muestra patrullas y avance, **nunca puntajes**.

### `[x] FE-20` · Ficha de arquero
_(Hecho. Estadísticas por temporada desde los acumulados. El **porcentaje va primero** y el bruto entre paréntesis: uno es lo comparable, el otro es lo que el arquero recuerda. Un arquero sin torneos publicados **no tiene ficha**: el padrón del club no se filtra hacia afuera.)_
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §5.4
**DoD:** estadísticas históricas y evolución torneo a torneo.

---

# Fase 6 — Calidad, seguridad y deploy

### `[x] BE-17` · La API sirve los frontends · P0
_(Hecho. `/` la landing, `/app/` la PWA, con fallback de SPA en las dos: recargar en `/app/wafl` tenía que devolver el index, no un 404. Un `/api/...` inexistente sigue respondiendo JSON. **Faltaba desde el principio** —`ARCHITECTURE.md` §3 lo pedía— y sin eso no hay stack real que testear ni contenedor que desplegar. 9 tests.)_
**Archivos:** `src/middleware/estaticos.ts`, `src/app.ts`

### `[x] TEST-1` · E2E con tramo offline · **P0** ⭐
_(Hecho. Los 23 pasos, contra el stack real: MongoDB efímero en replica set más la API sirviendo los dos frontends construidos, en un solo origen. **47 s.** Encontró tres bugs que ninguna otra prueba podía encontrar: la sincronización no estaba enchufada, la barra fija tapaba el botón de firmar del último arquero, y `setOffline` no bloquea `localhost`. Ver [`BITACORA.md`](BITACORA.md).)_
**Archivos:** `packages/app/tests/e2e/flujo-completo.spec.ts`, `playwright.config.ts`
**Referencia:** [`TESTING.md`](TESTING.md) §6
**DoD:** los 23 pasos del flujo, **incluyendo `context.setOffline(true)` para cargar el recorrido completo sin conexión** y la verificación de que todo sincroniza al reconectar · verde en CI.

### `[x] TEST-2` · E2E de escenarios adicionales · P1
_(**Los cinco, más los helpers compartidos en `e2e/ayudas.ts`.** Ocho tests E2E en total, 1,7 minutos. Cuatro controles de mutación, uno por escenario, los cuatro detectados. Dos hallazgos: el test de la PWA prohibía `skipWaiting()` a secas y fallaba contra un service worker correcto —con `prompt`, Workbox lo emite detrás del mensaje `SKIP_WAITING`, que es justo lo que hay que verificar— y el flujo original se rompió al compartir la base efímera, por cambiar el password sin fijarse y por abrir el ranking sin decir qué temporada. Ver [`BITACORA.md`](BITACORA.md).)_
**DoD:** los 5 escenarios de `TESTING.md` §6 (recarga offline, dos dispositivos, sesión vencida, blanco bloqueado, PWA instalable).

### `[~] BE-14` · Auditoría de seguridad · **P0**
_(**37 de 38 ítems del checklist verdes, cada uno con su test señalado en [`SECURITY.md`](SECURITY.md) §13.** La mayoría ya estaba cubierta y se mapeó; faltaban cinco, que se escribieron en `tests/seguridad.test.ts`: el rastro en el audit log de una op de otra patrulla, el 404 —no 403— de un recurso ajeno, `SIGNATURE_MISMATCH` al cambiar un puntaje ya firmado, la clave con `$` en un objeto anidado, y HSTS presente en producción. Cuatro mutaciones probadas, las cuatro detectadas. **El pendiente no depende del código:** `aikido:scan` exige iniciar sesión desde el navegador. («Contenedor no root» quedó verde al agregar el job `imagen` al CI, que construye la imagen y mira el `uid` corriendo el contenedor.) `/security-review` corrió sobre el diff sin hallazgos, pero **el diff sólo tiene docs y tests**: el código con superficie de seguridad de esta sesión ya está en `main`, así que esa parte del DoD queda sin cumplir de verdad.)_
**Referencia:** [`SECURITY.md`](SECURITY.md) §13
**DoD:** **el checklist completo de `SECURITY.md` §13 verde**, cada ítem con su test · `/security-review` sobre el diff sin HIGH ni MEDIUM · `aikido:scan` limpio.

### `[~] FE-21` · Auditoría de UI y accesibilidad · P1
**Referencia:** [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) §11
**DoD:** skills `web-design-guidelines` y `audit-website` sin issues críticos · contraste verificado en ambos temas · objetivos táctiles medidos · probado en Android e iPhone reales.

_(Hecho salvo un punto que no depende del código: **nadie puede probar en un Android ni un iPhone reales desde acá.** Todo lo demás, sí:

**`web-design-guidelines`** encontró bugs reales, no sólo estilo:
- `<Button>` (→`<button>`) anidado dentro de `<Link>` (→`<a>`) en `App.tsx` (el selector de rol), `Home.tsx` (4 veces) y `Tournament.tsx` (3 veces) — HTML inválido; el navegador repara el DOM de formas que rompen el foco y el objetivo táctil. Se separó `botonClases()` de `Button` en `components/ui.tsx` para que un `<Link>` que navega pueda **verse** como botón sin **ser** uno anidado. `ingreso.spec.ts` consultaba estos dos por `role: 'button'`; el rol correcto ahora es `'link'` —navegan, no accionan— y el test se corrigió, no se ocultó el cambio.
- `Archers.tsx`: eliminar un arquero pegaba al servidor **sin segundo toque**, la única acción irreversible de esa pantalla sin el patrón que ya usa el resto de la app (borrar un torneo, rechazar un alta). Agregado, con test —nadie lo había probado clickeando de verdad—.
- Autocomplete/`name` faltante en Apellido/Nombre/DNI, en los dos formularios que los piden (`Archers.tsx` del admin, `ArcherRegister.tsx` público).
- `ArcherRegister.tsx`: al fallar la validación, el foco se quedaba en «Enviar» — se agregó `enfocarPrimerError`, en el orden **visual** del formulario (Apellido antes que Nombre), no el orden en que el schema declara los campos, que es al revés.
- `TournamentCreatePage`: «Atrás» en el header salía sin avisar aunque hubiera un torneo a medio armar —hasta 60 blancos, hasta 200 arqueros—. Mismo patrón de dos toques que el resto de la app, reusando el propio texto del botón (`Encabezado.textoVolver`) para el segundo toque.
- Hallazgos de bajo impacto, documentados y no tocados: `Archers.tsx` (padrón, tope 500) y `Payments.tsx` (tope 200) renderizan sin virtualizar — por debajo de donde importa con esos topes.

**Contraste en ambos temas:** el test de AAA del teclado de scoring sólo corría en el tema que trae el navegador por default (claro). Se separó en un `for` sobre `['light', 'dark']` con `page.emulateMedia({ colorScheme })` antes de navegar —el script anti-FOUC de `index.html` lee esa preferencia de forma síncrona—. Los dos pasan.

**Objetivos táctiles medidos:** existía sólo para WAFA. Se agregó la landing (`/`, `/alta`, `/ranking`, `/torneos`) y encontró dos bugs reales —no hipótesis—: el link del logo en el header de la landing (`min-h-[44px]` estaba en el `<div>` padre, no en el `<Link>`, así que el `<a>` real medía 26px) y los links de arquero en `/ranking` (sin `min-h` propio, heredaban sólo la altura del texto). Los dos corregidos.

**Navegación por teclado:** antes probaba un solo `Tab`. Se agregó un test que completa el alta pública **entera** por teclado —Tab, tipear, `Espacio` para el radio `sr-only`, `Enter` para enviar—, sin un solo click. Encontró, de paso, que el radio de sexo (ya corregido en `TEST-3` para el click del mouse) también necesitaba el camino de teclado probado por separado.

**`audit-website`:** `squirrel` no estaba instalado y no hay deploy en vivo (`INF-4` pendiente) — consultado con el usuario, que pidió instalarlo y auditar un build de producción local (`e2e/servidor.ts`, el mismo stack que usa `TEST-1`). Encontró y se corrigieron: favicon sin enlazar (ya existía el asset, faltaba el `<link>`), título y descripción demasiado cortos, y sin `robots.txt` en ninguna de las dos apps (ahora `Allow: /` en la landing, `Disallow: /` + `<meta name="robots" content="noindex, nofollow">` en la PWA, que no tiene nada que buscar en un buscador). Lo que **no** se tocó, a propósito:
  - Canonical y OG tags: la landing es una SPA con un único `index.html` servido para todas las rutas — un canonical fijo ahí sería correcto para `/` y **incorrecto** para `/ranking`, `/torneos/:id`, etc. Necesita gestión de `<head>` por ruta (o SSR), que es más que esta tarea.
  - Sitemap.xml: las rutas dinámicas (`/torneos/:id`, `/arqueros/:id`) necesitarían generarlo del lado del servidor; no tiene sentido antes de que `INF-4` dé un dominio real.
  - `H1`/contenido/links «faltantes»: el crawler de `squirrel` no ejecuta JavaScript y ve el HTML crudo antes de que React pinte algo — es inherente a ser una SPA sin SSR, no un bug de esta pantalla. Confirmado comparando el crawl contra el dev server (sin seguridad de producción) y contra el stack real: el hallazgo persiste en los dos, el de CSP/minificación no.
  - E-E-A-T (página Acerca de, Contacto, Política de privacidad, autoría, fechas de publicación): señales genéricas de SEO de contenido/marketing que no aplican a los resultados de una liga de club. No se agregó relleno para subir un puntaje.

`pnpm -r typecheck`, `pnpm -r test` (1331 tests) y `pnpm lint` verdes en los cinco paquetes. Las 10 specs E2E (21 tests) completas, verdes contra el stack real, dos veces —antes y después de esta tanda de arreglos—. `/security-review`: sin hallazgos, es UI/navegación/metadata, sin ruta ni dato nuevo.)_

### `[x] INF-3` · Dockerfile · P0
_(**Construido y verificado, en CI.** El job `imagen` lo construye en cada PR, comprueba el `uid` corriendo el contenedor y que sin configuración falle ruidosamente. Al construirlo por primera vez apareció que **no construía**: la etapa de dependencias no copiaba `packages/ui/package.json`, y `@bal/ui` nació después de escribir el Dockerfile. Lo que sigue sin verificarse es servir tráfico real contra Atlas, que es `INF-4`. Detalle original:  Multi-stage en tres etapas (deps → build → runner) sobre `node:22-bookworm-slim`, `USER node`, sin toolchain, `HEALTHCHECK` a `/api/health`, y `.dockerignore`. Los frontends se copian a `packages/api/public/{app,landing}`, que es donde los busca `estaticos.ts` dentro de la imagen — esa detección **sí** está probada (`elegirRutas`). **No se pudo correr `docker build`: no hay Docker en la máquina de desarrollo.** Queda pendiente construir la imagen y arrancarla una vez antes de dar la tarea por cerrada.» — resuelto por el job `imagen`.)_
**Referencia:** [`CONFIG.md`](CONFIG.md) §6
**DoD:** multi-stage · imagen final slim, **usuario no root**, sin toolchain · sirve `/api` + `/app` + `/` · `HEALTHCHECK` a `/api/health` · `.dockerignore` correcto.

### `[~] INF-4` · Deploy en Railway · P0
_(**`railway.json` listo**, con healthcheck y política de reinicio. El deploy en sí **no se hizo**: necesita la cuenta de Railway y el cluster de Atlas, que son del dueño del proyecto. El checklist de puesta en producción de [`CONFIG.md`](CONFIG.md) §10 sigue sin correr.)_
**Referencia:** [`CONFIG.md`](CONFIG.md) §7
**DoD:** `railway.json` · desplegado y accesible por HTTPS · variables seteadas · healthcheck verde · **checklist de puesta en producción de `CONFIG.md` §10 completo**.

### `[x] INF-5` · CI · P0
_(Hecho. `.github/workflows/ci.yml` con los cuatro jobs: `quality` (lint + tipos + tests), `budget` (tamaño de bundle **y que cada frontend emita su `.css`**), `e2e` (Playwright con el tramo offline, subiendo el reporte si falla) y `audit`. El chequeo del `.css` se verificó **borrando la hoja de estilos del build**: falla con exit 1 y explica el motivo probable. Los cuatro corren en verde localmente; el workflow en sí se estrena con este PR.)_
**Referencia:** [`CONFIG.md`](CONFIG.md) §8
**Urgencia comprobada, dos veces:** en `SH-6` se descubrió que `pnpm lint` venía **fallando en `main`** desde `FE-3`, y en `FE-17` que la PWA **se estaba construyendo sin hoja de estilos** desde el mismo momento. Nada lo bloqueaba. Ver [`BITACORA.md`](BITACORA.md).
**Sumar al job `budget`:** verificar que **cada frontend emita su `.css`**. Es lo que habría delatado el segundo problema el día que apareció.
**DoD:** los 4 jobs (`quality`, `e2e`, `audit`, `budget`) · bloquean el merge según `TESTING.md` §8 · umbrales de cobertura aplicados.

### `[x] INF-6` · Backups · P1
**Referencia:** [`CONFIG.md`](CONFIG.md) §9
**DoD:** procedimiento documentado y **restauración verificada al menos una vez**.

_(Hecho. El procedimiento ya estaba documentado desde antes; lo que faltaba era correrlo. `mongodump`/`mongorestore` no estaban instalados —consultado con el usuario, que pidió instalarlos (binario oficial de mongodb.com, zip verificado contra el SHA-256 publicado en `downloads.mongodb.org/tools/db/release.json`) y verificar de punta a punta, igual que `squirrel` en `FE-21`—.

Verificación real, no simulada: un `mongod` efímero (`mongodb-memory-server`, el mismo paquete que ya usa `e2e/servidor.ts`), una temporada y un arquero insertados a mano, `mongodump` con los comandos **exactos** de `CONFIG.md` §9, se borró la base entera (`dropDatabase`, confirmado en 0 documentos antes de seguir), `mongorestore --drop`, y los dos documentos volvieron —mismo `_id`, mismos campos—.

Encontrado en el camino: con `mongodump`/`mongorestore` 100.19.1 en Windows, pasar `--uri` con un espacio en vez de `=` (`--uri "mongodb://…"` en lugar de `--uri=mongodb://…`) falla con *"provide only one MongoDB connection string"* — un error que no menciona el espacio y hace sospechar primero de la URI. Los comandos documentados en `CONFIG.md` §9 ya usaban `=`, así que el procedimiento tal como está escrito nunca tuvo el problema; se agregó la nota ahí para que nadie lo reintroduzca "arreglando el estilo" en una emergencia real.

El script de verificación y los archivos `.gz` que generó eran scratch, fuera del repo desde el principio salvo un paso intermedio en `packages/api/` —necesario para que Node resolviera el driver `mongodb`—, borrado antes de este commit.)_

---

# Fase 7 — Mejoras · P2

- `[ ] FE-40` Editor de estacas y distancias en WAFA (salió de `FE-32`, 2026-11-11). El backend ya lo acepta sin iniciar (`PATCH` con `stakeMap`/`distances`, `BE-24`), rearma si alguien cambia de estaca y conserva los pagos. Falta la pantalla: qué categoría tira desde qué estaca y a cuántos metros, en el wizard y en la ficha. **DoD:** test de UI, aviso de rearmado antes de guardar, sin colores de estaca fuera de las estacas (regla 8).
- `[ ] FE-22` QR de acceso a patrulla (elimina la necesidad de mostrar el PIN — ver [`SECURITY.md`](SECURITY.md) §9).
- `[ ] FE-23` Exportar y compartir podios (Web Share API + impresión).
- `[ ] FE-24` Gráficos de evolución en la ficha de arquero (SVG puro, sin dependencias).
- `[ ] FE-25` Comparativas entre arqueros y contra el promedio de la categoría.
- `[ ] BE-15` Exportación del torneo a CSV.
- `[ ] FE-26` Modo pantalla grande para proyectar resultados en el club.
- `[ ] INF-7` Migrar a **TypeScript 7** (reescritura nativa). Verificar antes que Vite, Vitest y Biome lo soporten. **DoD:** `pnpm typecheck` y `pnpm test` verdes en los cuatro paquetes; tiempo de compilación medido antes y después. Ver [`BITACORA.md`](BITACORA.md), entrada `INF-1`.

---

# Fase 8 — Padrón público, categoría y estaca nuevas, ranking por sexo y mejor-de-N · P1

> Pedido del 2026-10-24: alta de arqueros desde la landing, categoría `principiantes` (estaca `naranja`), eliminar el ranking de liga **por puntos**, «mejor de 2» configurable por entorno, y rankings Femenino / Masculino / General.

### Decisiones — confirmadas el 2026-10-24

| # | Pregunta | Decisión |
|---|---|---|
| 1 | `principiantes`, ¿`senior: false` como `escuela`? | **Sí.** Se une a la misma bolsa de armado; `H3` la protege igual que a `escuela`. |
| 2 | ¿Generalizar `ESCUELA_SIN_SENIOR`? | **Sí** → `CATEGORIA_SIN_SENIOR`. Cubre `escuela` y `principiantes` con un nombre que no miente. |
| 3 | ¿Qué se borra del ranking por puntos? | **Todo**: `leaguePoints` **y** `podiums` (1º/2º/3º acumulados por temporada). No queda ningún resabio de «puntos de liga» — ni el dato, ni el comparador, ni la columna en ninguna pantalla. |
| 4 | ¿Mínimo de torneos para el ranking = N (mejor-de-N)? | **Sí.** Con `LEAGUE_BEST_N=3`, hacen falta 3 torneos jugados para figurar. |
| 5 | ¿Femenino/Masculino/General también en el podio por torneo? | **No**, sólo en el ranking de liga por temporada. El podio de un torneo individual sigue siendo uno por categoría. |
| 6 | ¿Padrón viejo sin `sexo`/`dni`? | **Quedan opcionales** (`null`), con aviso en el listado de WAFA señalando a quién le falta completar. No se fuerza nada retroactivo. |
| 7 | ¿El alta pública requiere aprobación del admin? | **Sí.** Queda `pendiente` hasta que un admin la aprueba desde WAFA. No se puede sumar a un torneo mientras esté pendiente. **Esto agrega las tareas `BE-22` y `FE-30`, y cambia el alcance de `BE-20` y `FE-27` respecto de la primera versión de este plan.** |

---

### `[x] SH-8` · Dominio: categoría `principiantes`, estaca `naranja` · **TDD**
_(Hecho **parcialmente**: estaca `naranja` y categoría `principiantes`, con TDD. El campo `sexo` del arquero queda para `BE-19`/`SH-10`, que es donde vive el resto del padrón — este ítem sólo cubre lo que es dominio puro. `isEscuela()` ya generalizaba por el flag `senior` de `CATEGORY_INFO`, no por el nombre: el test de que `principiantes` dispara el mismo warning que `escuela` pasó con el primer intento de implementación, sin ajustar la función. Lo que sí hizo falta tocar, fuera de `packages/shared`, para que la estaca no quedara a medio andar: `StakeMapSchema`/`DistancesSchema` en `schemas.ts` (sin la clave `naranja`, un `stakeMap` personalizado con `principiantes` se rechazaba por `.strict()`), el snapshot de `stakeMap` en `tournamentService.ts` (copiaba las tres claves viejas a mano), `StakeChip.tsx` y `tokens.css` (sin esto, la estaca naranja renderizaba `null`), y `ICONO_DE_CATEGORIA` en `packages/ui` (typecheck lo exigía). La etiqueta de `principiantes` es «Iniciación», no «Principiantes»: 13 caracteres no entran en el límite de 11 de `tests/etiquetas.test.ts`. El warning `ESCUELA_SIN_SENIOR` se renombró a `CATEGORIA_SIN_SENIOR` en todo el repo — código y tests, no sólo el comentario.)_
**Objetivo:** estaca y categoría nuevas sin romper el armado de patrullas ni el reglamento de estacas; sexo como dato de dominio.
**Cómo:** primero actualizar `DOMAIN_WA.md` §3 (tabla de categorías: agregar `principiantes` → `naranja`) y §4 (tabla de estacas: agregar `naranja`), y la regla 8 de `CLAUDE.md` (la lista de colores reservados pasa a cuatro). Recién ahí tocar código.
**Archivos:** `packages/shared/src/{domain,constants,paleta}.ts` + tests
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §3, §4, §5 (actualizar primero) · decisiones 1 y 2
**Contenido:**
- `STAKES`: agregar `'naranja'`. `BOW_CATEGORIES`: agregar `'principiantes'`.
- `CATEGORY_INFO.principiantes`: `sort: 8`, `senior: false`.
- `DEFAULT_STAKE_MAP.naranja = ['principiantes']`.
- `paleta.ts`: `TONOS_DE_ESTACA` pasa a cuatro valores; `COLOR_DE_CATEGORIA.principiantes` con un tono que el test de contraste AA apruebe en los dos temas.
- `patrolling.ts`: `ESCUELA_SIN_SENIOR` → `CATEGORIA_SIN_SENIOR` (renombrar el código, no sólo documentarlo).
**DoD:**
- Test que `stakeForCategory('principiantes')` devuelve `'naranja'`.
- Test de armado: una patrulla 100% `principiantes` sin senior dispara el mismo warning que una 100% `escuela` — prueba que `H3` ya generaliza por el flag `senior`, no por nombre.
- Test de contraste del nuevo tono de `paleta.ts`, igual que los otros seis.
- `pnpm test` en `@bal/shared` sigue en 100% de cobertura.

### `[x] SH-9` · Liga: eliminar el ranking por puntos, «mejor de N» configurable · **TDD**
_(Hecho, con un alcance más grande que el escrito: `leaguePointsForPosition` no era sólo del modo retirado, así que la limpieza llegó también a `stats.ts` (`ArcherTournamentResult`/`ArcherCareerStats`, sin llamadores reales), `podio.ts` (`ETIQUETA_DE_MODO` → `etiquetaDeMejorDeN(bestN)`) y `compartir.ts` (`RankingParaCompartir.modo` → `bestN`). Fuera de `@bal/shared`, el compilador obligó a adelantar partes de `BE-18`/`BE-19`/`BE-21`/`FE-28` en el mismo cambio —TypeScript no permite dejar media migración a medio camino—: `env.ts` tiene `LEAGUE_BEST_N`; `db/types.ts` le borró `leaguePoints`/`podiums` a `StandingDoc` (le falta `sex`/`dni`/`registrationStatus`, eso sigue en `BE-19`); `publishService.ts`/`standingRepo.ts`/`indexes.ts` actualizados; `publico.ts` perdió `mode` y expone `bestN` (le falta el split por sexo, eso sigue en `BE-21`); `torneo.ts`/`Publish.tsx`/ambos `Ranking.tsx`/`Tournaments.tsx`/`Archer.tsx` perdieron toda mención a puntos de liga (les falta las pestañas de sexo, eso sigue en `FE-28`). `pnpm -r typecheck`, `pnpm -r test` (1258 tests) y `pnpm lint` verdes en los cinco paquetes. Ver `docs/BITACORA.md`, entrada del 2026-10-24.)_
**Objetivo:** un solo modo de ranking de liga, con el tamaño del promedio como parámetro, no como constante.
**Cómo:** reescribir `DOMAIN_WA.md` §9.1 y §9.2 primero (el §9.1 de puntos por posición se retira del ranking; el §9.2 pasa a hablar de «mejor de N», con N configurable). Actualizar la fila de `DOMAIN_WA.md` §11 que referencia "ranking por puntos".
**Archivos:** `packages/shared/src/{league,stats}.ts` + tests
**Alcance real, más grande de lo que parece:** `leaguePointsForPosition` no es sólo del modo `position` — es una función de **puntos por posición en un torneo**, y se usa también fuera del ranking de temporada: landing `Tournaments.tsx` (columna de puntos en el resultado de un torneo), WAFA `torneo.ts`/`Publish.tsx` (vista previa de «puntos que se aplicarían» al publicar), y `stats.ts` (`ArcherTournamentResult.leaguePoints`, `ArcherCareerStats.leaguePoints` — esto último **sin ningún llamador en `api` ni en los frontends**, confirmado por búsqueda; se le borra el campo sin que haga falta tocar otro paquete). El resto de los consumidores se actualiza en `FE-28`.
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §9 (reescribir primero) · decisiones 3 y 4
**Contenido:**
- `CUANTOS_MEJORES` deja de ser una constante del módulo: `bestTwoAvgPct` y `applyTournamentToStandings` pasan a recibir `bestN: number` como parámetro (igual que `buildPatrols` recibe `stakeMap` — el dominio no lee configuración, la configuración se la pasan). Renombrar a `bestNAvgPct` / `mejoresCon(pcts, nuevo, n)`.
- `StandingsMode` desaparece por completo: `sortStandings` ya no recibe modo, queda con un solo comparador (`compararPorMejorDeN`).
- Se borran: `leaguePointsForPosition`, `compararPorPosicion`, `sumarPodio`, `LEAGUE_POINTS_BY_POSITION` (de `constants.ts`).
- `eligibleForRanking` compara contra el mismo `bestN` recibido, no contra una constante — `MIN_TOURNAMENTS_FOR_RANKING` se borra de `constants.ts`.
- `ArcherStanding` pierde `leaguePoints` **y** `podiums` (decisión 3). Queda: `tournamentsPlayed`, `bestNormalizedPct`/`bestRawScore`/`bestTournamentId`, `topTwoPcts` (renombrar a `topNPcts`), `totalX`/`totalTens`/`totalM`.
**DoD:**
- Con `bestN = 3`: el promedio toma las tres mejores marcas, y con 2 torneos el arquero queda en `notYetEligible` (antes clasificaba con 2).
- Con `bestN = 2` el comportamiento es idéntico al actual — ningún test viejo de «mejor de 2» cambia de resultado, sólo de firma.
- No queda ninguna referencia a `'position'`, `leaguePoints`, `podiums` ni `leaguePointsForPosition` en `@bal/shared` ni en su API pública (`index.ts`).
- Cobertura ≥ 95% de ramas en `league.ts`.

### `[x] SH-10` · Dominio: ranking de liga por sexo (general / femenino / masculino)
_(Hecho. `Sex`/`SEXES` nuevos en `domain.ts`; `Rankable.sex` y `ArcherStanding.sex` opcionales — ningún otro llamador de esos tipos tuvo que cambiar. `sortStandingsByGender` filtra la pool antes de ordenar, no filtra un resultado ya ordenado, verificado con el caso de una arquera 4ª en el general y 1ª en el femenino. `exactOptionalPropertyTypes` —activo en este monorepo— obligó a omitir la clave `sex` en vez de escribirla como `undefined`; el fix quedó en `nuevoStanding` y en el merge de `applyTournamentToStandings`, con comentario explicando por qué. Todavía no hay ningún dato real de `sex` en la base: eso es `BE-19`.)_
**Objetivo:** las mismas funciones de `league.ts`, aplicadas a tres recortes del padrón.
**Archivos:** `packages/shared/src/league.ts` (o un módulo nuevo `genero.ts` si `league.ts` ya es grande) + tests
**Referencia:** decisión 5 de esta fase
**Contenido:** `ArcherStanding` y `Rankable`/`TournamentContribution` incorporan `sex: 'femenino' | 'masculino'` (tipo nuevo en `domain.ts`, ver `SH-8`). Una función `sortStandingsByGender(standings, bestN): { general, femenino, masculino }` que llama a `sortStandings` tres veces: una con la lista completa y dos filtrando por `sex` antes de ordenar — **no** filtrando el resultado ya ordenado, porque el puesto compartido y el salto de posición dependen de la pool exacta que se está rankeando.
**DoD:**
- Con 3 mujeres y 5 hombres en una categoría, el ranking femenino tiene 3 posiciones (1, 2, 3) y el general tiene 8 — ninguno es un subconjunto del otro con los mismos números de puesto.
- Test de que un arquero sin `sex` cargado (padrón viejo, decisión 6) no rompe el cálculo: se excluye de femenino y de masculino, pero aparece en general con un aviso, no con un throw.

### `[x] BE-18` · Variable de entorno `LEAGUE_BEST_N`
_(Hecho como parte de `SH-9` — ver esa entrada. `entero(2)` con `.positive()` ya rechazaba 0 y negativos sin código nuevo. Agregada a `.env.example` y a `CONFIG.md` §2.)_
**Objetivo:** el tamaño del promedio de liga es configuración, no un número en el código.
**Archivos:** `packages/api/src/env.ts`, `.env.example`
**Referencia:** [`CONFIG.md`](CONFIG.md) §2 (agregar la variable a la tabla primero) · decisión 4
**Contenido:** `LEAGUE_BEST_N: entero(2)`, con `min(1)`. Todo el código de `@bal/api` que hoy importaría `MIN_TOURNAMENTS_FOR_RANKING` pasa a leer `env().LEAGUE_BEST_N` y lo inyecta donde `SH-9` pide el parámetro `bestN`.
**DoD:** cambiar `LEAGUE_BEST_N=3` sin tocar código cambia el ranking en `/api/public/rankings` y en `pnpm --filter @bal/api db:reconcile` · con `LEAGUE_BEST_N=0` el arranque falla (Zod) con mensaje claro.

### `[x] BE-19` · Padrón: campos `sexo` y `dni`, propagados a participante y standing
_(Hecho. `ArcherInputSchema.sex`/`.dni` **opcionales** —no obligatorios como decía el plan original— porque el alta del admin (`FE-12`, ya en producción) todavía no manda estos campos; exigirlos habría roto el único flujo de alta que existe hoy, antes de que `FE-29` actualice ese formulario. El autoregistro público (`BE-20`) va a tener su propio esquema, que sí los exige desde el vamos. Probado de punta a punta en `ciclo.test.ts`: `ArcherDoc.sex` → snapshot en `ParticipantDoc` → acumulado en `StandingDoc`, con un arquero sin sexo cargado en el medio sin que nada se rompa. `db:reconcile` no necesitó tocarse: ya recalculaba desde los snapshots con la lógica de merge que dejó `SH-9`/`SH-10`, que es exactamente lo que pedía el DoD. Índice único parcial `uk_dni` con `$type: 'string'` —no `$exists`, que también matchea `null`. **Actualización 2026-10-27:** el índice pasó a ser `{dni, category}`, no `dni` solo — una misma persona puede anotarse en más de una categoría, pero no dos veces en la misma. Ver bitácora.)_
> **Parcial ya hecho en `SH-9`:** `StandingDoc` perdió `leaguePoints`/`podiums`, `topTwoPcts` → `topNPcts`, `standingRepo.ts`/`indexes.ts` al día. Lo que queda es todo lo de `sexo`/`dni`/`registrationStatus`: `ArcherDoc`, `ParticipantDoc`, `ArcherInputSchema`, `archerRepo.ts`, `archerService.ts`, snapshot en `tournamentService.ts`.
**Objetivo:** el dato nace en el arquero y viaja congelado por snapshot, igual que `category`.
**Cómo:** actualizar `TECHNICAL.md` §2 (`archers`, `participants`, `standings`) y §3.2 primero.
**Archivos:** `packages/api/src/db/{types,indexes,seed,reconcile}.ts`, `packages/api/src/repositories/{archerRepo,standingRepo}.ts`, `packages/api/src/services/archerService.ts`, `packages/shared/src/schemas.ts` (`ArcherInputSchema` +`sex`+`dni`), `tournamentService.ts` (snapshot)
**Referencia:** [`TECHNICAL.md`](TECHNICAL.md) §2, §3.2 (actualizar primero) · decisiones 3 y 6
**Contenido:**
- `ArcherDoc`: `+ sex: 'femenino' | 'masculino' | null` · `+ dni: string | null`. En el esquema (`ArcherInputSchema`) son **opcionales**: el alta del admin todavía no los manda (`FE-29` pendiente) y exigirlos la habría roto. Los viejos —y los nuevos hasta que alguien los complete— quedan en `null`.
- `dni`: formato argentino, 7–8 dígitos, sin puntos. Índice **único parcial** (sólo sobre documentos con `dni` no nulo) en `indexes.ts`, idempotente — desde el 2026-10-27, único por `{dni, category}`, no por `dni` solo.
- `ParticipantDoc` y `StandingDoc`: `+ sex` (snapshot, igual que `firstName`/`lastName`/`category`). `StandingDoc` pierde `leaguePoints` **y** `podiums` (decisión 3, `SH-9`) — `standingRepo.toDomain`/`fromDomain` se actualizan junto.
- `indexes.ts`: se borra `ix_ranking_posicion` (`{seasonId, category, leaguePoints: -1}`), que ordenaba un campo que deja de existir.
- `archerService.ArcherView`: expone `sex`, `dni`, un flag `profileIncomplete` (decisión 6) y `registrationStatus: 'pendiente' | 'aprobado'` (decisión 7, ver `BE-22`). Un arquero creado por el admin nace `aprobado`.
**DoD:**
- Crear un arquero con DNI repetido devuelve un error tipado (`ARCHER_DNI_DUPLICATE`), no un 500 de Mongo.
- Un arquero viejo (sin `dni`/`sex`) sigue participando de torneos sin romper nada; `profileIncomplete: true` en su `ArcherView`.
- `archerRepo.list` (la que alimenta el wizard de `FE-11` para elegir participantes) **excluye por defecto** a los `pendiente` — no se puede sumar a un torneo un arquero sin aprobar.
- `db:reconcile` recalcula `standings` con el `sex` vigente de cada arquero, sin `leaguePoints` ni `podiums`.

### `[x] BE-20` · Alta pública de arqueros desde la landing (queda `pendiente`)
_(Hecho. Encontró y corrigió un bug latente en `middleware/cache.ts`: `publicCache` le agregaba `Cache-Control`/`ETag` a **cualquier** respuesta 200 de `/api/public/*`, sin mirar el método — hasta ahora esa ruta sólo tenía GETs, así que nunca importó. Se lo acotó a `GET` antes de agregar el primer POST. La respuesta nunca devuelve `dni` ni `registrationStatus`, ni siquiera el del propio request — se actualizó `docs/SECURITY.md` §11 y se agregó §15 documentando la superficie nueva. `docs/FUNCTIONAL.md` §5.2 y `docs/TESTING.md` §4.8 estaban desactualizados desde `SH-9` —seguían describiendo el modo "por posición" retirado— y se corrigieron de paso.)_
**Objetivo:** cualquiera puede inscribirse al padrón sin sesión; el registro **no** lo hace usable todavía (decisión 7).
**Cómo:** escribir primero la sección nueva de `FUNCTIONAL.md` §5 (flujo de alta pública) y la entrada correspondiente en `SECURITY.md` (es la primera ruta pública que **escribe**, no sólo lee — documentar qué la distingue de `/api/public/*` existente).
**Archivos:** `packages/api/src/routes/publico.ts`, `packages/shared/src/schemas.ts` (`ArcherSelfRegisterSchema`)
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §5 (nueva sección) · [`SECURITY.md`](SECURITY.md) (nueva entrada) · decisión 7
**Contenido:** `POST /api/public/archers`, cuerpo `{ firstName, lastName, dni, sex, category }` validado con `.strict()`. Reusa `RATE_LIMIT_PUBLIC`. Crea el arquero con `registrationStatus: 'pendiente'` (`BE-19`). DNI duplicado → 409 tipado, mensaje que no confirma ni niega si ese DNI ya existe con otro nombre (evitar que el endpoint sirva para buscar gente por DNI).
**DoD:**
- 200 con el arquero creado **en estado `pendiente`** — no aparece en `archerRepo.list` del wizard de torneo hasta que `BE-22` lo apruebe.
- DNI duplicado → 409 `ARCHER_DNI_DUPLICATE`, sin filtrar el nombre con el que ya está cargado. *(Reemplazado en `REF6-6`: el alta pública responde igual para un DNI nuevo y uno repetido, porque el 409 ya confirmaba que el DNI estaba en el padrón. `POST /api/admin/archers` conserva el 409. Ver `post/ref-6/ACTION_PLAN.md` y `BITACORA.md`.)*
- Un objeto con una propiedad extra (ej. `isAdmin: true`, `registrationStatus: 'aprobado'`) es rechazado por el `.strict()` — **quien se autoregistra no puede autoaprobarse**.
- Todos los casos de `TESTING.md` §4.x (agregar la subsección) verdes.

### `[x] BE-21` · Endpoint público de ranking: por sexo, sin `mode` ni puntos de liga
_(Hecho. Cambiar la forma de la respuesta (de `{ranked, notYetEligible}` plano a `{general, femenino, masculino}`) rompía en runtime las dos pantallas de Ranking ya en producción —ningún typecheck lo iba a atrapar, son interfaces TS del frontend, no verificadas contra el contrato real del backend—, así que `FE-28` se adelantó parcialmente: ambas pantallas leen de `.general` ahora, sin pestañas todavía. `/security-review` sin hallazgos: trazado `dni`/`registrationStatus` por `standingRepo.toDomain`/`replaceSeason` y ninguno de los dos existe en `StandingDoc`/`ArcherStanding`, así que no hay forma de que se filtren por la anidación nueva.)_
> **Parcial ya hecho en `SH-9`:** `RankingQuery` perdió `mode`, la respuesta trae `bestN`, `/archers/:id` perdió `leaguePoints`/`podiums`. Lo que queda es el split `general`/`femenino`/`masculino` de `SH-10`.
**Archivos:** `packages/api/src/routes/publico.ts`
**Referencia:** decisiones 3 y 5
**Contenido:** `RankingQuery` pierde `mode` (ya no hay dos modos, `SH-9`). `GET /api/public/rankings` devuelve, por categoría, las tres vistas de `SH-10`: `general`, `femenino`, `masculino`. `GET /api/public/archers/:id` deja de devolver `leaguePoints` y `podiums`.
**DoD:** la respuesta trae `bestN` (el vigente, de `BE-18`) para que la landing no lo tenga que adivinar ni hardcodear "2" en ningún texto.

### `[x] BE-22` · Aprobar o rechazar altas pendientes · P1
_(Hecho. `approveArcher`/`rejectArcher` en `archerService.ts`, mismo patrón que `patrolAdminService.regeneratePin` (actorId por parámetro, sin transacción). `rejectArcher` duplica la guarda de `remove` —`hasParticipated` → `ARCHER_IN_USE`— en vez de reusar `remove` directo, porque son dos acciones semánticamente distintas que comparten la misma regla; no se abstrajo. `GET /admin/archers?status=pendiente` ya funcionaba desde `BE-19`, no hizo falta tocarlo.)_
**Objetivo:** el admin modera el padrón autoregistrado antes de que entre a cualquier torneo.
**Cómo:** agregar `archer.approve` y `archer.reject` a `AuditAction` (`db/types.ts`) y documentar el flujo en `FUNCTIONAL.md` §6.4, junto al CRUD de arqueros.
**Archivos:** `packages/api/src/routes/admin.ts`, `packages/api/src/services/archerService.ts`, `packages/api/src/repositories/archerRepo.ts`, `packages/api/src/repositories/auditRepo.ts`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.4 (ampliar) · decisión 7
**Contenido:** `GET /admin/archers?status=pendiente` (filtro existente, nuevo valor) · `POST /admin/archers/:id/approve` → `registrationStatus: 'aprobado'`, audit log · `POST /admin/archers/:id/reject` → reusa `archerRepo.remove` (un `pendiente` nunca participó, así que siempre se puede borrar), audit log con quién y cuándo. Las dos rutas exigen sesión de admin, como el resto de `/admin/*`.
**DoD:**
- Aprobar un arquero `pendiente` lo hace aparecer en la lista del wizard de torneo (`FE-11`) sin recargar nada manual.
- Rechazar lo borra del padrón; intentar rechazar uno que ya participó (no debería poder pasar, pero se verifica) devuelve `ARCHER_IN_USE`, no un borrado silencioso.
- Las dos acciones quedan en el audit log con `actorId` del admin.

### `[x] FE-27` · Landing: alta de arquero (queda pendiente de aprobación)
**Objetivo:** el formulario que pide el brief, en la landing, sin autenticación.
**Archivos:** `packages/landing/src/pages/ArcherRegister.tsx`, ruta en `App.tsx`, acceso desde `Home.tsx`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §5 (la sección que escribe `BE-20`) · decisión 7
**DoD:** nombre, apellido, DNI, sexo (femenino/masculino) y categoría — incluida `principiantes` — validados en cliente y servidor · errores del servidor (DNI duplicado) se muestran tal cual, sin reinterpretarlos · la confirmación dice explícitamente que **queda pendiente de que el club lo apruebe** — no "ya estás anotado", porque todavía no lo está.

_(Hecho. La validación del cliente usa `ArcherSelfRegisterSchema` de `@bal/shared` tal cual —no una copia a mano— así que cliente y servidor nunca pueden desalinearse. `lib/api.ts` ganó `post()`: la landing no tenía hasta ahora ninguna mutación, así que no existía el envío de CSRF (`x-csrf-token` desde la cookie `bal_csrf`, pidiéndola primero si falta) que el middleware exige en todo `/api/*`.

Dos hallazgos reales, probando el formulario en el navegador, no sólo con tests:
1. El campo DNI tenía `maxLength={8}` **y** un `onChange` que filtra letras; el atributo nativo trunca el valor crudo antes de que el filtro corra, así que tipear algo con letras intercaladas (`"30ab123cd456"`) perdía dígitos de más. Se sacó el `maxLength`; el tope de 8 lo pone el `.slice(0, 8)` sobre el valor ya filtrado.
2. Un campo vacío o un sexo inválido mostraban el mensaje default de Zod, en inglés y sin mencionar el campo (`"Too small: expected string to have >=1 characters"`). Es la primera pantalla del proyecto que muestra un mensaje de Zod directo en una pantalla, y ahí se notó que `texto()` y `SexSchema` —en `packages/shared/src/schemas.ts`, usados también por `ArcherInputSchema`— nunca habían tenido mensajes propios. Se les agregaron, en español; tests en `schemas.test.ts` confirman que no es el armazón en inglés de Zod, no sólo que el mensaje contenga alguna palabra del dominio.

5 tests nuevos en `landing.test.tsx`. `pnpm -r typecheck`, `pnpm -r test` (1307 tests) y `pnpm lint` verdes en los cinco paquetes. `/security-review` sobre el diff: sin hallazgos — no hay ruta ni persistencia nueva, sólo el formulario, el cliente CSRF y los mensajes de Zod.)_

### `[x] FE-28` · Quitar puntos de liga de todas las pantallas; ranking con pestañas de sexo
> **Dos de tres partes ya hechas.** «Quitar puntos de liga» (`SH-9`): `torneo.ts`, `Publish.tsx`, los dos `Ranking.tsx`, `Tournaments.tsx` y `Archer.tsx` ya no mencionan puntos de liga. «Leer la respuesta nueva» (`BE-21`): los dos `Ranking.tsx` ya leen `categoria.general.{ranked,notYetEligible}` — lo exigió el cambio de forma de la respuesta, no se podía dejar roto hasta esta tarea. Lo que queda de verdad: **las pestañas General/Femenino/Masculino** en la UI (ahora mismo `femenino`/`masculino` llegan en la respuesta y no se usan para nada).
**Archivos:** `packages/landing/src/pages/{Ranking,Tournaments,Archer}.tsx`, `packages/app/src/wafa/pages/{Ranking,Publish}.tsx`, `packages/app/src/wafa/torneo.ts`
**Referencia:** decisiones 3 y 5 · [`FUNCTIONAL.md`](FUNCTIONAL.md) §5.2 (reescribir)
**Contenido:**
- **Ranking de temporada** (landing y WAFA `Ranking.tsx`): se borra el `<fieldset>` de modo (`position` / `best_two`) y su explicación condicional, y la columna «Puntos». En su lugar, pestañas **General / Femenino / Masculino** por encima de las tarjetas de categoría. El texto de «mejor de N» usa el `bestN` que trae la respuesta (`BE-21`), nunca un «2» escrito en el JSX.
- **Resultado de un torneo** (landing `Tournaments.tsx`): se borra la columna que mostraba `leaguePointsForPosition(e.position)`.
- **Vista previa de publicar** (WAFA `torneo.ts` + `Publish.tsx`): se borra la fila de «puntos que se aplicarían» (`+{f.leaguePoints}`); la vista previa de podios por categoría queda igual.
- **Ficha de arquero** (landing `Archer.tsx`): se borra `<Dato etiqueta="Puntos de liga">` y el componente `<Podios>` con su conteo de 1º/2º/3º (decisión 3 incluyó borrar `podiums`, no sólo `leaguePoints`).
**DoD:** ninguna pantalla de `app` ni de `landing` muestra la palabra «puntos» referida a liga · con `LEAGUE_BEST_N=3` el texto explicativo dice «tres mejores», no «dos» · `data-testid` de cada tarjeta de categoría sigue siendo estable para los tests E2E existentes.

_(Hecho. Una sola tira de pestañas por pantalla —General/Femenino/Masculino, `role="tablist"`/`role="tab"`— arriba de todas las tarjetas de categoría, no una por tarjeta: se elige la vista una vez y aplica a las ocho. `c[vista]` reemplaza a `c.general` en ambos `Ranking.tsx`; el componente está duplicado entre landing y WAFA a propósito, misma razón que el resto del JSX de cada paquete (no comparten bundle). `data-testid` de cada tarjeta (`cat-${category}`) no se tocó: sigue siendo `c.category`, no depende de la vista.

El DoD de "ninguna pantalla muestra «puntos» referida a liga" encontró un sobrante real que `SH-9` había dejado pasar: `Publish.tsx` todavía decía "los puntos que sumó cada arquero se recalculan" al despublicar un torneo —lenguaje del sistema por posición que ya no existe—, corregido a "el promedio de cada arquero se recalcula". El resto de los "puntos" que aparecían en `grep` (`Archer.tsx`, `Tournaments.tsx`, `torneo.ts`) son puntaje de arco o puntos de un gráfico, no puntos de liga; se verificaron uno por uno antes de tocar nada.

Hallazgo no pedido por el plan pero necesario para que las pestañas sirvan de algo: `compartir()` en WAFA `Ranking.tsx` siempre armaba el texto con `c.general`, sin mirar qué pestaña estaba mostrando la pantalla — tocar "Compartir" en Femenino mandaba igual el ranking General por WhatsApp. Se corrigió para que use `c[vista]`, y el nombre de la vista se suma al de la temporada en el texto compartido (`textoDeRanking` es dominio puro de puntajes, no sabe de sexo, así que la etiqueta se arma antes de llamarlo, no dentro).

`pnpm -r typecheck`, `pnpm -r test` (1327 tests) y `pnpm lint` verdes en los cinco paquetes. Probado en el navegador con un backend simulado en ambas apps: las tres pestañas muestran cada una su propio arquero, y "Compartir" en Femenino manda el texto de Femenino, no el de General. `/security-review` sobre el diff: sin hallazgos — puramente presentacional, sin ruta nueva, `vista` es una unión cerrada de tres literales, no una clave que llegue del usuario.)_

### `[x] FE-29` · WAFA: sexo y DNI en el padrón
**Archivos:** `packages/wafa/.../pages/{Archers,ArcherForm}.tsx` (`FE-12`)
**Referencia:** decisión 6
**DoD:** alta y edición piden sexo y DNI · el listado marca con un aviso a quién le falta completar alguno de los dos (arqueros viejos) · búsqueda por DNI además de por nombre.

_(Hecho. No hay `ArcherForm.tsx` separado: el formulario vive dentro de `Archers.tsx` (`ArcherForm`, componente local), que es donde se agregó el radio de Sexo y el campo DNI —reusando el mismo filtro de dígitos sin `maxLength` nativo que `FE-27` tuvo que corregir, escrito bien desde el vamos acá. Ninguno de los dos bloquea el guardado si quedan en blanco: decisión 6 dice explícitamente que no se fuerza nada retroactivo, así que el `completo` que habilita "Guardar" sigue dependiendo sólo de nombre y apellido, igual que antes.

El aviso de incompleto (`profileIncomplete`, que ya traía `BE-19`) se agregó **a la vista** en cada fila, no detrás de un `<details>` como el de "por qué no se puede eliminar": ese otro se consulta cuando hace falta, éste es para escanear el padrón entero y ver de un vistazo a quién le falta completar.

"Búsqueda por DNI" no estaba en los archivos listados porque vive en el backend: `archerRepo.list` sólo filtraba por `searchKey` (nombre y apellido). Se le agregó un `$or` con el mismo término escapado contra `dni` — no hacía falta tocar `ListArchersQuery` ni la ruta, el parámetro `q` ya existía. Con TDD: el test se escribió primero, confirmado en rojo (devolvía `[]`), y el fix fue una línea.

`pnpm -r typecheck`, `pnpm -r test` (1312 tests) y `pnpm lint` verdes en los cinco paquetes. Probado en el navegador contra un backend simulado con `fetch` stub (login, CSRF, listado y alta): el aviso aparece sólo en el arquero incompleto, el filtro de DNI corta en 8 dígitos limpios tipeando con letras intercaladas, y el body del POST llega con `sex`/`dni`. `/security-review` sobre el diff: sin hallazgos — misma clase que `BE-20`/`BE-21`/`FE-27`, ruta ya protegida por `requireAdmin()`, término de búsqueda ya venía escapado contra regex.)_

### `[x] FE-30` · WAFA: cola de aprobación de altas pendientes
**Objetivo:** pantalla para que el admin revise y decida sobre lo que llega de la landing.
**Archivos:** `packages/app/src/wafa/pages/Archers.tsx` (sección nueva o pestaña), consume `BE-22`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.4 · decisión 7
**DoD:** lista separada (o filtro) de arqueros `pendiente`, con los datos que mandó —nombre, DNI, sexo, categoría— y dos acciones, **Aprobar** y **Rechazar**, cada una con su confirmación · un arquero recién aprobado aparece de inmediato disponible en el wizard de torneo (`FE-11`) sin recargar la página.

_(Hecho, como filtro: un checkbox «Ver pendientes de aprobar» junto al de «Ver archivados» —mutuamente excluyentes, marcar uno destilda el otro— que pide `?status=pendiente` y cambia el render de cada fila a `FilaPendiente` (nombre, DNI, sexo, categoría, Aprobar/Rechazar) en vez de la `Fila` normal (Editar/Archivar/Eliminar). Cada acción pide un segundo toque antes de pegarle al servidor, el mismo patrón que ya usa el borrado de un torneo en `Tournament.tsx` —un estado local por fila, no un diálogo aparte—; el texto de confirmar Rechazar dice explícitamente que no tiene vuelta atrás, porque no la tiene (`archerService.rejectArcher` borra el documento).

«Disponible de inmediato en el wizard sin recargar» no hizo falta construirlo: se verificó que `SelectorDeArqueros.tsx` —el componente del wizard que lista arqueros elegibles— ya pide `/admin/archers` de nuevo cada vez que se monta, sin ningún caché entre medio. Como `archerRepo.list` ya excluye `pendiente` por defecto, aprobar en esta pantalla y después abrir el wizard alcanza: nada que cachear, nada que invalidar.

`pnpm -r typecheck`, `pnpm -r test` (1318 tests) y `pnpm lint` verdes en los cinco paquetes. Probado en el navegador con un backend simulado: la fila pendiente muestra sus cuatro datos, el primer toque en «Aprobar» NO pega al servidor (sólo cambia a «Sí, aprobar» con el texto de confirmación) y el segundo sí. `/security-review` sobre el diff: sin hallazgos — consume rutas de `BE-22` ya revisadas, sin backend nuevo.)_

### `[x] TEST-3` · Tests de la fase
**Archivos:** `e2e/alta-publica.spec.ts` (nuevo), ajustes en `TEST-1`/`TEST-2` si tocan textos del ranking que cambiaron.
**Referencia:** [`TESTING.md`](TESTING.md) (agregar la subsección de esta fase)
**DoD:** el flujo completo nuevo — alta pública (queda `pendiente`) → admin la aprueba (`FE-30`) → admin lo suma a un torneo → publica → aparece en el ranking de su categoría y de su sexo, sin ningún «puntos de liga» en pantalla — probado de punta a punta, contra el stack real como `TEST-1`. Un segundo caso corto: un alta rechazada **no** aparece nunca en el wizard de torneo.

_(Hecho. Dos casos en `e2e/alta-publica.spec.ts`, contra el stack real (34 s). `entrarComoAdmin` se sacó de `flujo-completo.spec.ts` a `ayudas.ts`, exportada —era la segunda copia, la misma razón por la que el resto de los helpers ya vive ahí—.

El `TEST-1`/`TEST-2` que el plan preveía ajustar "si tocan textos" resultó ser más que texto: el paso 23 de `flujo-completo.spec.ts` todavía pedía `?mode=position` y leía `leaguePoints`, los dos retirados por `SH-9` hace dos días sin que nadie hubiera vuelto a correr el E2E completo —ni `pnpm -r test` lo iba a atrapar, `e2e/` no es parte de esos workspaces—. El E2E es la única red que cubre ese campo. Reescrito para pedir `/public/rankings` sin `mode` y verificar `tournamentsPlayed`/`bestNormalizedPct` en `notYetEligible`, que es el equivalente correcto del chequeo original ("el resultado se aplicó aunque nadie llegue todavía a `bestN`"). `TESTING.md` §6 actualizado en el mismo lugar.

Dos hallazgos reales corriendo el primer intento contra Chromium de verdad, no contra jsdom:
- El radio de sexo es `sr-only` —la etiqueta visible es el control, como lo toca quien usa el mouse—. `.check()` directo sobre el input choca con la etiqueta que lo envuelve y Playwright reintenta 300 segundos hasta el timeout; jsdom no hace hit-testing real, así que los tests de componente (`landing.test.tsx`) nunca lo iban a encontrar. Se cambió a clickear la etiqueta por su texto.
- El caso "rechazada no aparece en el wizard" se verifica contra `GET /admin/archers` (sin filtro) y `?status=pendiente`: es exactamente lo que pide `SelectorDeArqueros` al abrir el paso 3 del wizard, así que comprobar la respuesta es comprobar lo que el wizard va a mostrar —abrir el wizard de verdad exigía llenar los pasos 1 y 2 primero (temporada, recorrido) sólo para confirmar una ausencia que la API ya prueba.

`pnpm -r typecheck`, `pnpm -r test` (1327 tests) y `pnpm lint` verdes en los cinco paquetes. Las 18 specs E2E del repo, completas, verdes contra el stack real (2,7 min). `/security-review`: fuera de alcance —son tests y docs, sin código de aplicación nuevo.)_

### `[x]` `FE-31` · Tarjeta de puntajes de un arquero: cada flecha de cada blanco · **TDD** (dominio)
> Pedido urgente del 2026-10-29, fuera del plan original. Los puntajes por flecha ya estaban en la base (`scores.arrows`) pero no se veían en ningún lado.

**Archivos:** `packages/shared/src/tarjeta.ts` (dominio puro), `packages/api/src/services/tarjetaService.ts` + `routes/publico.ts` + `scoreRepo.ts`, `packages/landing/src/pages/Scorecard.tsx` + enlace en `Tournaments.tsx`, `e2e/tarjeta-de-puntajes.spec.ts`.
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §5.3.1 · [`TECHNICAL.md`](TECHNICAL.md) §3.6
**DoD:** del podio de un torneo **publicado** se entra a cada arquero y se ve el puntaje de cada flecha en cada blanco; un torneo sin publicar, un participante ajeno o ausente dan 404; la respuesta es lista blanca (sin firma, pago, DNI ni `archerId`); sin scroll horizontal a 360 px.

_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-10-29.)_

### `[x]` `BE-23` · Padrón viejo: visible, editable desde WAFA y en el ranking por sexo · **TDD**
> Pedido del 2026-11-09, fuera del plan original. Los arqueros cargados antes de `BE-19` no aparecían en el padrón de WAFA ni en la búsqueda, y no había forma de completarles el sexo para que entren al ranking Femenino o Masculino.

**Archivos:** `packages/api/src/repositories/archerRepo.ts`, `standingRepo.ts`, `tournamentRepo.ts`, `services/archerService.ts`; `packages/app/src/wafa/pages/Archers.tsx` y `wafa/padron/*`.
**Referencia:** [`ARCHITECTURE.md`](ARCHITECTURE.md) §5, decisión 2 (excepción de `sex`) · [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.4
**DoD:** un arquero sin `registrationStatus`, `sex` ni `dni` (las claves ausentes, no `null`) aparece en el padrón, en la búsqueda y en el wizard, marcado como incompleto; el admin lo edita en el lugar de la fila y el sexo cargado lo pone en el ranking de su sexo sin republicar, y sigue ahí después de `db:reconcile`; corregir el nombre no reescribe el histórico.

_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-09.)_

---

# Fase 9 — Edición por estado, archivo, pre-inscripción y próximas fechas · P1

> Pedido del 2026-11-10. WAFA: editar un torneo según su estado, corregir puntajes contra la planilla de papel antes de publicar, eliminar los sin iniciar, archivar los publicados; link de pre-inscripción. Las planillas impresas son las de FATARCO: no se generan desde la app. Landing: link al repositorio en el pie y sección «Próximas fechas».

### Qué ya existe (relevado el 2026-11-10, no se vuelve a construir)

| Pedido | Estado hoy |
|---|---|
| Eliminar un torneo `sin_iniciar` | **Hecho.** `DELETE /admin/tournaments/:id` (`tournamentEditService.removeTournament`, guarda de estado + audit `tournament.delete`) y botón de dos toques en `detalle/EdicionDelTorneo.tsx`. Sólo falta cubrirlo en el E2E de `TEST-4`. |
| Editar `sin_iniciar` | **Parcial.** El backend (`PATCH /admin/tournaments/:id`) ya acepta nombre, fecha, descripción, pago, blancos y participantes (rearma patrullas). La UI sólo edita **nombre y fecha** (`EdicionDelTorneo.tsx`) y **participantes** (`EdicionDeParticipantes.tsx`). La redistribución manual de patrullas ya existe (`BE-15`/`FE-13`). Faltan en la UI: descripción, pago, blancos; y en el backend: `stakeMap` y `distances`. |
| Editar `en_proceso` | **Backend sí, UI no.** El servicio acepta nombre, fecha, descripción, pago y blancos **sin puntajes**; la UI no muestra «Editar» fuera de `sin_iniciar`. |
| Editar `completado` | **No.** `updateTournament` rechaza `completado` y `publicado` con `INVALID_STATE_TRANSITION`. |
| Corregir puntajes desde WAFA | **No existe.** Hoy sólo escribe puntajes `/wafl/sync`. |
| Archivar torneos | **No existe.** Lo más parecido es despublicar, que no es lo mismo (ver decisión 4). |

### Decisiones — confirmadas el 2026-11-10

Las siete, como estaban propuestas, **salvo la 5**: el autor eligió ocultar el torneo archivado de la landing en vez de mostrarlo con una marca.

| # | Pregunta | Decisión |
|---|---|---|
| 1 | En `en_proceso`, ¿sólo nombre y fecha, o se conserva lo que el backend ya permite (descripción, pago, link, blancos vírgenes)? | **Se conserva.** El pedido marca el mínimo; restringir rompería `REF2`/`FE-14` (editar blancos vírgenes con el torneo en marcha) sin que nadie lo haya pedido. |
| 2 | «Sin publicar» = `completado`. ¿Se pueden corregir puntajes también en `en_proceso` o en `publicado`? | **Sólo en `completado`.** En `en_proceso` el líder todavía está anotando y una corrección del admin competiría con el outbox (last-write-wins) — el líder no la vería o la pisaría. En `publicado`, primero se **despublica** (ya existe, auditado), se corrige y se vuelve a publicar: el ranking se recalcula entero, sin delta. |
| 3 | Una corrección del admin sobre una tarjeta ya firmada, ¿invalida la firma? | **No la borra, la marca.** La planilla de papel es la fuente de verdad y la firma del arquero está ahí. El puntaje guarda `correctedBy`/`correctedAt`, la firma queda con un aviso «corregida por el admin después de firmar» en WAFA, y el audit log guarda los tokens de antes y de después. |
| 4 | Archivar vs. despublicar | **Archivar no cambia el estado**: el torneo sigue `publicado`, con sus resultados, pero `archivedAt != null` lo saca de `recalcularTemporada` (ranking de temporada y ficha del arquero). Desarchivar lo devuelve y recalcula. Despublicar, en cambio, lo vuelve a `completado` y oculta los resultados. |
| 5 | ¿Un torneo archivado se sigue viendo en la landing? | **No, se oculta** (elección del autor; la propuesta era mostrarlo con «No suma al ranking»). Sale del listado público; su detalle, sus tarjetas de puntaje (`FE-31`) y su fila en el historial de la ficha de arquero responden como si no existiera (404 / ausente). En WAFA sigue visible, marcado como archivado, para poder desarchivarlo. |
| 6 | «Completados y publicados» para archivar: ¿también `completado`? | **Sólo `publicado`.** Un `completado` todavía no está en el ranking, no hay nada que sacar. |
| 7 | ¿Próximas fechas expone torneos `sin_iniciar`? Hoy `ESTADO_DE_TORNEO.sin_iniciar.publico` es `null` («un torneo que no arrancó no es noticia»). | **Sí, con lista blanca estricta**: nombre, fecha, descripción, link de pre-inscripción, monto de inscripción, cantidad de blancos y modalidades. **Nunca** participantes, patrullas, PIN ni usuarios. Filtro: `sin_iniciar` **y** fecha ≥ hoy en `America/Argentina/Buenos_Aires`. Cambia `FUNCTIONAL.md` §5.3 y §8 (columna «Visible en landing»). |

---

### `[x] SH-11` · Dominio: qué se puede editar en cada estado · **TDD**
_(Hecho. `camposEditables(status)` sin el parámetro `{ archivado }` —no cambiaba ningún resultado—; los campos rechazados viajan en `CampoNoEditableError.campos` porque `DomainError` no tiene `details`. Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
**Objetivo:** una sola tabla de permisos por estado, que leen el servicio y la UI — hoy está repartida entre `tournamentEditService` (backend) y condiciones `status === 'sin_iniciar'` sueltas en tres componentes de WAFA.
**Archivos:** `packages/shared/src/edicion.ts` (nuevo) + `tests/edicion.test.ts`, export en `index.ts`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.7 y §8 (actualizar primero la tabla de §8: columna «Quién escribe») · decisiones 1, 2 y 6
**Contenido:** `camposEditables(status, { archivado }): ReadonlySet<CampoDeTorneo>` con `CampoDeTorneo = 'name' | 'date' | 'description' | 'registrationUrl' | 'payment' | 'targets' | 'archerIds' | 'stakeMap' | 'distances' | 'scores'`. Más `puedeEliminar(status)` (sólo `sin_iniciar`) y `puedeArchivar(status, archivado)` / `puedeDesarchivar(...)` (sólo `publicado`). Un campo pedido que no está en el set es un `DomainError` con `code: 'FIELD_NOT_EDITABLE'` y el campo en `details`.
**DoD:**
- Tabla completa: 4 estados × 10 campos, un test por celda que importa (no uno por estado).
- `targets` en `en_proceso` está permitido **a nivel de campo**; la regla de «blanco con puntajes bloqueado» sigue en el servicio (necesita I/O) — el test lo documenta.
- `scores` sólo en `completado`.
- Cobertura 100% del módulo.

### `[x] BE-24` · Edición por estado en el backend
_(Hecho. Además de lo pedido: `UpdateTournamentSchema` exige blancos contiguos como al crear —editando se podía dejar un recorrido con huecos—, un mapa de estacas que no ubica a un inscripto da 400 en vez de un 500 del dominio, y si el mismo pedido cambia el recorrido y rearma, las patrullas arrancan sobre el recorrido nuevo. **Deuda:** rearmar recrea los participantes y pierde las marcas de pago (ya pasaba con `archerIds`; ahora también con `stakeMap`). Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
**Objetivo:** `updateTournament` aplica la tabla de `SH-11` en vez de su propia lógica; `completado` pasa a aceptar nombre y fecha.
**Archivos:** `packages/api/src/services/tournamentEditService.ts`, `packages/shared/src/schemas.ts` (`UpdateTournamentSchema` + `stakeMap`, `distances`), tests del servicio
**Referencia:** `SH-11` · [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.7
**Contenido:**
- Rechazo temprano: si el body trae un campo fuera de `camposEditables(torneo.status)` → `409 FIELD_NOT_EDITABLE` con el campo, **antes** de tocar nada (no aplicar los permitidos y descartar el resto en silencio).
- `stakeMap`/`distances` sólo en `sin_iniciar`, y cambiar el `stakeMap` **re-snapshotea la estaca de cada participante** (y, si cambia la estaca de alguien, rearma patrullas como con `archerIds` — misma transacción).
- `publicado` sigue sin aceptar nada salvo lo que pida `BE-26`.
- Audit: `tournament.update` con la lista de campos cambiados (no los valores de `payment`).
**DoD:** test por estado con un campo permitido y uno no permitido · `completado` acepta `{name, date}` y rechaza `{targets}` · el `updateIfStatus` sigue protegiendo la carrera de estado · `/security-review`.

### `[x] FE-32` · WAFA: edición completa de un torneo sin iniciar
_(Hecho **salvo el editor de estacas y distancias**, que pasa a `FE-40`: no existe ni en el wizard, el backend ya lo acepta (`BE-24`) y el mapa por defecto cubre el uso normal. Además, el backend conserva los pagos al rearmar y rearma si cambia la cantidad de blancos. Ver `docs/BITACORA.md`, entrada del 2026-11-11.)_
**Objetivo:** que todo lo que el backend acepta en `sin_iniciar` se pueda editar desde la ficha, reusando los pasos del wizard.
**Archivos:** `packages/app/src/wafa/detalle/EdicionDelTorneo.tsx`, `packages/app/src/wafa/crear/{PasoDatos,PasoRecorrido}.tsx` (extraer lo reusable), `wafa/torneo.ts`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §6.3 y §6.7 · `SH-11`
**Contenido:** «Editar» abre los mismos controles que el paso de datos (nombre, fecha, descripción, link de `BE-27`, pago, estacas/distancias) y el de recorrido (blancos: modalidad, flechas, descripción). Qué se muestra lo decide `camposEditables`, no un `status ===` en el JSX. Cambiar blancos o estacas muestra antes de guardar que **las patrullas y los PIN se rehacen** (igual que participantes hoy).
**DoD:** test de UI por campo · `web-design-guidelines` sobre la pantalla · objetivos táctiles de 44px.

### `[x] FE-33` · WAFA: editar nombre y fecha en proceso y esperando publicación
_(Hecho. El formulario edita nombre, fecha y —si el estado lo deja— el link. Descripción y pago quedan para `FE-32`, que suma esos campos para todos los estados por la misma tabla. Ver `docs/BITACORA.md`, entrada del 2026-11-11.)_
**Objetivo:** el botón «Editar» deja de existir sólo para `sin_iniciar`.
**Archivos:** `packages/app/src/wafa/detalle/EdicionDelTorneo.tsx`
**Contenido:** mismo formulario que `FE-32`, filtrado por `camposEditables`: en `en_proceso` nombre, fecha, descripción, pago y link (decisión 1); en `completado` nombre y fecha. «Eliminar» sigue sólo en `sin_iniciar` (`puedeEliminar`). Un `409 FIELD_NOT_EDITABLE` o `INVALID_STATE_TRANSITION` (el torneo cambió de estado entre la carga y el guardado) se muestra tal cual y recarga la ficha.
**DoD:** test de UI con los tres estados · en `publicado` no aparece «Editar».

### `[x] BE-25` · Corrección de puntajes por el admin, contra la planilla de papel · **TDD** ⭐
_(Hecho. La guarda de estado responde `FIELD_NOT_EDITABLE` vía `camposEditables` (no `INVALID_STATE_TRANSITION`, como decía el plan): una sola tabla. Además, `GET .../participants/:pid/scorecard` para `FE-34`. Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
**Objetivo:** con el torneo `completado`, el admin reemplaza las flechas de un participante en un blanco y el servidor recalcula todo, igual que si lo hubiera mandado el líder.
**Archivos:** `packages/api/src/services/scoreCorrectionService.ts` (nuevo), `repositories/scoreRepo.ts`, `routes/admin.ts`, `db/types.ts` (`ScoreDoc.correctedBy/correctedAt`, `AuditAction` + `score.admin_correct`), `packages/shared/src/schemas.ts` (`ScoreCorrectionSchema`)
**Referencia:** [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §6 (cómo `syncService` aplica un puntaje y actualiza los rollups por delta) · regla 1 de `CLAUDE.md` · decisiones 2 y 3
**Contenido:**
- `PUT /admin/tournaments/:id/participants/:participantId/scores/:targetIndex`, cuerpo `{ arrows: string[], reason: string }` con `.strict()`. **Nunca** acepta `total`.
- Valida los tokens contra el set de la modalidad **de ese blanco** (leída del torneo en base) con `validateTargetScore` de `@bal/shared` — el mismo camino que el sync, no una copia.
- Upsert del `ScoreDoc` (puede no existir: un blanco que el líder no anotó) y actualización por delta de los rollups del `ParticipantDoc` (`total`, `xCount`, `tenCount`, `mCount`, `targetsCompleted`, `normalizedPct`, `byModality`) **en la misma transacción**. Extraer de `syncService` la función que hace eso, si hoy está embebida, para que haya un solo lugar.
- Guarda: torneo `completado` (con `updateIfStatus`-style o leyendo dentro de la transacción) → si no, `409 INVALID_STATE_TRANSITION`. Participante `ausente` → `409`.
- Audit `score.admin_correct` con `before`/`after` (tokens), `reason`, `actorId`.
- La firma no se toca (decisión 3); la vista de resultados de WAFA (`BE-16`) expone `correctedAt` por blanco.
**DoD:**
- Test que el `total` del body, si viniera, es rechazado por `.strict()`.
- Test que `11` en un blanco de sala y `X` en uno 3D del **mismo** torneo se rechazan.
- Test que corregir y volver a corregir al valor original deja los rollups idénticos a los de antes (sin residuos de delta).
- Test que con el torneo `publicado` o `en_proceso` responde `409`.
- `db:reconcile` sobre un torneo corregido da los mismos rollups.
- `/security-review` (ruta nueva que escribe puntajes).

### `[x] FE-34` · WAFA: pantalla de corrección de puntajes
_(Hecho. El borrador de un blanco arranca vacío: se tipea lo que dice el papel, no se edita lo que dice la app. El DoD de «la vista previa de publicar refleja el total nuevo» sale solo: esa pantalla pide los resultados al montarse. Ver `docs/BITACORA.md`, entrada del 2026-11-11.)_
**Objetivo:** el admin, con la planilla de papel al lado, ve las flechas de un arquero blanco por blanco y corrige las que no coinciden.
**Archivos:** `packages/app/src/wafa/pages/Corregir.tsx` (nueva, ruta `/wafa/torneos/:id/corregir`), acceso desde `Tournament.tsx` sólo si `camposEditables` incluye `scores`
**Referencia:** `BE-25` · [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) §6.1 (teclado de scoring, reusar)
**Contenido:** elegir participante → tabla de blancos con flechas, subtotal y acumulado (en orden de blanco, para leerla fila contra fila con la planilla de FATARCO) → tocar un blanco abre el teclado de `FE-6` con el set de **esa** modalidad → motivo obligatorio → guardar. Los blancos ya corregidos se marcan. **Esto es WAFA en el escritorio, no WAFL en el predio**: acá sí se espera la respuesta del servidor (es una acción del admin con red, como publicar), pero sin spinner bloqueante: el botón pasa a «Guardando…» y el error se muestra en línea.
**DoD:** test de UI · el teclado mantiene 56px · tras guardar, el podio de la vista previa de publicar (`FE-15`) refleja el total nuevo sin recargar a mano.

### `[x] BE-26` · Archivar y desarchivar torneos publicados · **TDD** (ranking)
_(Hecho. Qué suma al ranking es una sola consulta, `tournamentRepo.listQueSuman`; qué se ve en la landing, una sola regla, `resultadosVisibles` en `@bal/shared`. Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
**Objetivo:** sacar un torneo publicado del ranking de la temporada sin despublicarlo, de forma reversible.
**Archivos:** `db/types.ts` (`TournamentDoc.archivedAt/archivedBy`, `AuditAction` + `tournament.archive`/`tournament.unarchive`), `db/indexes.ts`, `repositories/tournamentRepo.ts`, `services/publishService.ts` (o `tournamentStateService.ts`), `routes/admin.ts`, `routes/publico.ts`
**Referencia:** decisiones 4, 5 y 6 · [`FUNCTIONAL.md`](FUNCTIONAL.md) §8 (agregar el flag, no un estado nuevo) · [`TECHNICAL.md`](TECHNICAL.md) §2 (`tournaments`)
**Contenido:**
- `POST /admin/tournaments/:id/archive` y `/unarchive`, ambas con `{ reason }`. Sólo `publicado` (`puedeArchivar`).
- La consulta de «publicados de la temporada» que alimenta `recalcularTemporada` (publicar, despublicar, `reconcileStandings`, `db:reconcile`) excluye `archivedAt != null` **en el repositorio**, en un solo lugar — si cada llamador filtrara por su cuenta, `db:reconcile` volvería a meter el torneo archivado.
- Archivar/desarchivar recalcula la temporada entera en transacción (mismo patrón que publicar).
- Endpoints públicos (decisión 5, **se oculta**): `listPublicos` excluye `archivedAt != null` en el repositorio; `detallePublico` y la tarjeta de puntajes (`tarjetaService`, `FE-31`) dan 404 como con un torneo sin publicar; el historial de torneos de la ficha de arquero (`rankingService.fichaDeArquero`) no lo lista. El ranking no lo cuenta (sale solo del recálculo). Los endpoints de admin sí lo devuelven, con `archived: true`.
- Despublicar un torneo archivado: lo desarchiva en la misma operación (un `completado` archivado no tiene sentido).
**DoD:** test que archivar baja `tournamentsPlayed` y cambia el `bestNAvgPct` del arquero afectado · desarchivar deja los standings idénticos a los de antes de archivar · `db:reconcile` respeta el archivo · `409` sobre `sin_iniciar`/`en_proceso`/`completado` · test que un archivado no sale en `/public/tournaments`, que su detalle y su tarjeta dan 404 y que no aparece en el historial de la ficha de arquero · `/security-review`.

### `[x] FE-35` · WAFA: archivar y desarchivar
_(Hecho. «Archivar»/«Desarchivar» en la pantalla de resultados de un publicado, al lado de «Despublicar», no en `ControlesDeEstado`: ahí ya vive la otra acción con motivo sobre un publicado. Ver `docs/BITACORA.md`, entrada del 2026-11-11.)_
**Archivos:** `packages/app/src/wafa/detalle/ControlesDeEstado.tsx`, `packages/app/src/wafa/pages/Home.tsx` (listado: filtro «Ver archivados», como el de arqueros)
**Contenido:** «Archivar» / «Desarchivar» con motivo y dos toques, igual que despublicar; el texto de confirmar dice que el torneo **deja de verse en la landing y sale del ranking**. En el listado de WAFA los archivados quedan fuera por defecto y se ven con el filtro, marcados «Archivado» — chip con texto y token neutro, **sin color de estaca** (regla 8). La landing no cambia: el archivado ya no le llega (`BE-26`).
**DoD:** test de UI · el chip tiene texto, no sólo color.

### `[x] BE-27` · Link de pre-inscripción en el torneo
_(Hecho. `RegistrationUrlSchema` exportado de `@bal/shared` para que el formulario de WAFA (`FE-36`) valide con el mismo esquema. `SECURITY.md` §16. Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
**Objetivo:** un campo opcional para el link a un formulario o planilla externa donde los arqueros se pre-anotan.
**Archivos:** `packages/shared/src/schemas.ts` (`CreateTournamentSchema`, `UpdateTournamentSchema`), `db/types.ts` (`TournamentDoc.registrationUrl: string | null`), `tournamentService.ts`, `tournamentQueryService.ts` (detalle admin y público)
**Referencia:** [`SECURITY.md`](SECURITY.md) (agregar entrada: primer dato del admin que la landing renderiza como `href`)
**Contenido:** `registrationUrl: z.url({ protocol: /^https$/ }).max(500).nullable().optional()` — **sólo `https:`**: un `javascript:` o `data:` en un `href` es XSS almacenado. Torneos viejos sin el campo → `null` al leer (claves ausentes, mismo cuidado que `BE-23`). Editable en `sin_iniciar` y `en_proceso` (`SH-11`).
**DoD:** test que rechaza `javascript:alert(1)`, `http://…`, `data:…` y un string que no es URL · test que un torneo sin el campo se lee como `null` · `/security-review`.

### `[x] FE-36` · Link de pre-inscripción: carga en WAFA y botón en la landing
_(Hecho. El botón es un componente propio, `BotonPreinscripcion` en `landing/src/components/`, para que «Próximas fechas» (`FE-38`) lo reuse. Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
**Archivos:** `packages/app/src/wafa/crear/PasoDatos.tsx`, `EdicionDelTorneo.tsx`, `packages/landing/src/pages/Tournaments.tsx` (detalle), sección de `FE-38`
**Contenido:** campo «Link de pre-inscripción (opcional)» debajo de la descripción, con el error de Zod en español. En la landing, si existe: botón «Pre-inscribirme» con `target="_blank" rel="noopener noreferrer"` y el dominio visible al lado (que se vea a dónde lleva). Si no existe, no se renderiza nada — ni botón deshabilitado ni texto «sin link».
**DoD:** test de UI con y sin link · 44px · el `href` que llega al DOM es el que validó el servidor (sin reconstruirlo en el cliente).

### `[x] FE-37` · Pie de la landing: link al repositorio
_(Hecho. «Código fuente en GitHub» va en la línea legal, a la derecha (abajo en el celular), con `IconoEnlaceExterno` (nuevo, en `iconos/navegacion.tsx`) y «(se abre en otra pestaña)» en texto oculto. `REPOSITORIO` se exporta de `Footer.tsx`. Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
**Archivos:** `packages/ui/src/Footer.tsx`, test en `packages/ui/src`
**Contenido:** «Código fuente» en la línea legal (o en la columna de páginas), apuntando a `https://github.com/BraianVaylet/bv-bahia-archers-league`, `target="_blank" rel="noopener noreferrer"`, con un ícono de enlace externo de `iconos/` y texto (no sólo el logo de GitHub). La URL como constante exportada, no repetida en el JSX.
**DoD:** test que el enlace existe con su nombre accesible · 44px · el pie sigue sin imprimirse.

### `[x] BE-28` · Endpoint público de próximas fechas
_(Hecho. `payment` sale entero (`{ required, amount }`), igual que en el detalle público, no sólo el monto: la landing tiene que poder decir «sin costo». «Hoy» lo calcula `hoyEnArgentina` de `@bal/shared`. Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
**Objetivo:** que la landing sepa qué torneos vienen, sin exponer nada de la organización interna.
**Archivos:** `repositories/tournamentRepo.ts` (`listProximos`), `services/tournamentQueryService.ts`, `routes/publico.ts`, `db/indexes.ts` (reusa `ix_status_date` si alcanza)
**Referencia:** decisión 7 · [`FUNCTIONAL.md`](FUNCTIONAL.md) §5.3 y §8 (actualizar primero) · [`SECURITY.md`](SECURITY.md) §11 (lista blanca pública)
**Contenido:** `GET /api/public/tournaments/upcoming` → `sin_iniciar` con `date >= hoy` (inicio del día en `America/Argentina/Buenos_Aires`), orden ascendente, máximo 6. Proyección en el repositorio, no filtrado en el servicio: `name`, `date`, `description`, `registrationUrl`, `payment.amount` (si `required`), cantidad de blancos, modalidades. Pasa por `publicCache` como el resto. `detallePublico` sigue dando 404 para `sin_iniciar`.
**DoD:** test que la respuesta no trae `participantCount`, patrullas, `stakeMap` ni ningún `_id` interno salvo el del torneo · un `sin_iniciar` con fecha de ayer no aparece · un `en_proceso` con fecha futura no aparece (ya está en «En curso») · `/security-review`.

### `[x] FE-38` · Landing: sección «Próximas fechas»
_(Hecho. En su propio archivo, `components/portada/ProximasFechas.tsx`, montado desde `Home.tsx` y `Tournaments.tsx`: `Secciones.tsx` no se tocó. `estados.ts` no se tocó: la sección no usa `ESTADO_DE_TORNEO`. Si el pedido falla, la sección no aparece. Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
**Archivos:** `packages/landing/src/components/portada/Secciones.tsx` (o `ProximasFechas.tsx` nuevo), `packages/landing/src/pages/Tournaments.tsx` (grupo arriba del listado), `packages/landing/src/lib/portada.ts`, `packages/shared/src/estados.ts` (`sin_iniciar.publico: 'Próximamente'`)
**Referencia:** `BE-28` · `BE-27`/`FE-36` (el botón de pre-inscripción vive acá) · [`post/ref-7/DISENO.md`](post/ref-7/DISENO.md) (estilo de la portada)
**Contenido:** en la portada, entre el hero y «Cómo se juega» (o donde lo defina `frontend-design`), hasta 3 tarjetas: fecha grande, nombre, modalidades (`BarraDeModalidades`), inscripción y botón «Pre-inscribirme» si hay link. Sin próximos torneos, la sección no se renderiza (no un «no hay fechas»). En `/torneos`, el mismo bloque como primer grupo.
**DoD:** test de UI con 0, 1 y 4 torneos (muestra 3 en portada) · fechas formateadas con `fechas.ts` · sin scroll horizontal a 360 px · `web-design-guidelines`.

### `[x] FE-39` · Fix: el alta rápida del wizard no pide DNI ni sexo · P1
_(Hecho. `AltaRapida` quedó como un botón que abre `FormularioDeArquero` (título `h3`, botón «Crear y sumar»); el cuerpo lo arma `aCuerpoDeArquero` en `padron/tipos.ts`, y los dos `POST /admin/archers` de WAFA —padrón y wizard— pasan por ella. El formulario pasó a `useId()` para el `select` de categoría y el grupo de radios de sexo: con ids fijos, dos instancias en la misma página se pisaban la asociación etiqueta-control. Ver `docs/BITACORA.md`, entrada del 2026-11-10.)_
> Pedido del 2026-11-10. Desde el padrón (`/wafa/arqueros`) el alta pide DNI y sexo (`FE-29`); desde el paso de participantes del wizard (botón «Arquero nuevo») no. Los arqueros creados ahí nacen incompletos y quedan fuera del ranking Femenino/Masculino hasta que alguien los complete a mano en el padrón.

**Causa:** son dos formularios distintos. `AltaRapida`, dentro de `packages/app/src/wafa/components/SelectorDeArqueros.tsx`, es una copia anterior a `FE-29`: manda `{ firstName, lastName, category }` y nada más. El del padrón es `packages/app/src/wafa/padron/FormularioDeArquero.tsx`, y el armado del cuerpo (`sex: b.sex || null`, `dni: b.dni.trim() || null`) vive suelto en `guardar()` de `pages/Archers.tsx`.
**Objetivo:** un solo formulario y una sola lógica de alta de arquero en WAFA. Afecta a los dos lugares donde se usa `SelectorDeArqueros`: crear torneo y editar participantes de un `sin_iniciar`.
**Archivos:** `wafa/components/SelectorDeArqueros.tsx` (borrar `AltaRapida`), `wafa/padron/FormularioDeArquero.tsx`, `wafa/padron/tipos.ts`, `wafa/pages/Archers.tsx`, `wafa/wizard-ui.test.tsx`
**Referencia:** `FE-29` · `BE-19` · decisión 6 de la Fase 8 (sexo y DNI opcionales: no se fuerza)
**Contenido:**
- Extraer el armado del cuerpo a una función pura de `padron/` (por ejemplo `aCuerpoDeArquero(borrador)` en `tipos.ts`) y usarla en los dos lados. Así `Archers.tsx` y el wizard no pueden volver a divergir.
- El wizard monta `FormularioDeArquero` con `BORRADOR_VACIO`. `onGuardar` hace el `POST` con ese cuerpo y le pasa el arquero creado a `onCambio` (queda elegido, como hoy). `onCancelar` cierra el formulario.
- `FormularioDeArquero` recibe el nivel de encabezado (o el título) por prop. En el padrón es un `h2`; dentro del paso del wizard tiene que ser un `h3`.
- Revisar si el `<form>` queda anidado en otro. Hoy ni `TournamentCreate.tsx` ni los pasos de `crear/` usan `<form>`, pero si alguno lo agrega, un `<form>` adentro de otro es HTML inválido y el submit se va al de afuera.
- El foco al abrirse (primer campo) y el error tipado del servidor (`ARCHER_DNI_DUPLICATE` → 409) salen solos del formulario reusado. Se verifica, no se reescribe.
- Sexo y DNI siguen opcionales (decisión 6). El fix es que **se pidan**, no que sean obligatorios.
**DoD:**
- Test de UI del wizard, visto fallar primero: el alta desde «Arquero nuevo» muestra Sexo y DNI, y el body del `POST` llega con `sex` y `dni`.
- Test que un DNI repetido desde el wizard muestra el mensaje del servidor sin perder lo ya cargado en el wizard.
- `grep` sin coincidencias de `rpc.admin.archers.$post` fuera del punto único que use la función extraída.
- El test del padrón (`FE-29`) sigue verde sin cambios de comportamiento.

### `[x] TEST-4` · E2E de la fase
_(Hecho, en un solo archivo, `e2e/fase-9.spec.ts`, con dos casos. Encontró dos bugs, corregidos con test de unidad: corregir a un arquero que ya firmó trababa la publicación (`BE-25`), y el selector de temporada del ranking de la landing desbordaba a 320 px. Ver `docs/BITACORA.md`, entrada del 2026-11-11.)_
**Archivos:** `e2e/edicion-por-estado.spec.ts`, `e2e/correccion-y-archivo.spec.ts`, `e2e/proximas-fechas.spec.ts`
**Referencia:** [`TESTING.md`](TESTING.md) (agregar la subsección)
**DoD:** contra el stack real, como `TEST-1`:
1. Crear torneo con link → aparece en «Próximas fechas» con el botón → editar blancos y estacas → eliminar → desaparece de la landing.
2. Torneo completo → corregir una flecha desde WAFA → el total y el podio cambian → publicar → el ranking refleja el valor corregido → archivar → sale del ranking y desaparece de la landing (listado, detalle y tarjetas) → desarchivar → vuelve idéntico.
3. Intentar corregir un puntaje con el torneo `publicado` → 409.

---

# Fase 10 — Ajustes de la prueba 1 · P0 / P1

> Devolución de la primera prueba en el predio, 2026-11-16. Cinco frentes: la landing no mostró el torneo en curso, la tarjeta de los torneos, el doble toque de «Finalizar torneo», toques perdidos en el teclado y el editor de patrullas. **Las cinco decisiones de abajo quedaron confirmadas el 2026-11-16, como estaban propuestas.**

### Qué ya existe (relevado el 2026-11-16)

| Pedido | Estado hoy |
|---|---|
| ¿Cuántos torneos muestra cada sección de la landing? | **Portada:** «Próximas fechas» hasta 3 (`PROXIMAS_EN_PORTADA`); «Torneos» hasta 3, los en curso primero y después del más nuevo al más viejo (`torneosDeLaPortada`). **`/torneos`:** todas las próximas que mande la API (tope 6, `MAX_PROXIMAS`) y todos los en curso y publicados no archivados (tope 200, `listPublicos`). |
| ¿Cuál va sobre el banner? | **Ya es el en curso**: `torneoDestacado` toma el primer `en_proceso` (el de fecha más nueva si hay varios); si no hay, el último `publicado`. La regla está bien; el problema es otro (ver `FE-41`). |
| Torneo en curso que no aparece | El backend lo lista (`listPublicos` incluye `en_proceso`) y el detalle público lo sirve. Pero: **(a)** `useRecurso` pide una sola vez al montar —sin refresco por foco ni por intervalo—, así que quien tenía la landing abierta desde antes de largar nunca lo ve; **(b)** `/api/public/*` sale con `max-age=60, stale-while-revalidate=300` (`routes/publico.ts:25`): hasta 6 minutos de dato viejo. Falta confirmar contra producción cuál de las dos fue. |
| «2 blancos · 3 arqueros» | `TarjetaDeTorneo` (`@bal/ui`, compartida con WAFA) y `TarjetaDeProxima` (`ProximasFechas.tsx`) arman el texto número-primero. «Próximas fechas» no muestra inscriptos: la decisión 7 de la Fase 9 los excluye de la lista blanca. |
| Página de un torneo `sin_iniciar` | **No existe.** `detallePublico` da 404 salvo `en_proceso` o resultados visibles (decisión 7 de la Fase 9: «nunca participantes ni patrullas»). |
| Doble toque en «Finalizar torneo» | **Es el diseño, mal comunicado.** `requestClose` rechaza con `PENDING_OPS` mientras el outbox tenga ops (`OFFLINE_SYNC.md` §5.5). La última firma se acaba de encolar, así que el primer toque **siempre** choca, muestra «Falta sincronizar…» y empuja el sync; el segundo, ya con el outbox vacío, cierra. |
| Toques que se pierden en el teclado | Tres causas en el código (ver `FE-45`): sin `touch-action: manipulation`, carrera en el paso automático al siguiente arquero, y una cadena de 4-5 lecturas/escrituras de IndexedDB por toque antes de repintar. |
| Mover un arquero a otra patrulla | Botones «A la 2», «A la 3»… sin cantidad (`distribucion/TarjetaDePatrulla.tsx:197`). |
| Crear una patrulla en el editor | **No se puede.** El editor sólo mueve y elimina; `PlannedPatrolSchema` exige `id` en cada patrulla, así que el servidor tampoco acepta una nueva. |
| Agregar un arquero con las patrullas ya ajustadas | **Se pierde el ajuste.** Editar participantes vuelve a correr `buildPatrols` desde cero (`tournamentEditService.ts:397`): reordena todo y crea patrullas nuevas (PIN y usuario nuevos, aunque estén impresos). |

### Decisiones — confirmadas el 2026-11-16

| # | Pregunta | Decisión |
|---|---|---|
| 1 | Página de próxima fecha con inscriptos, patrullas y gráficos: **revierte la decisión 7 de la Fase 9**. ¿Qué se muestra? | Nombre, apellido y categoría de cada inscripto; patrullas con sus miembros y blanco de inicio; tortas de modalidades y categorías; aviso «Inscripción abierta: las patrullas pueden cambiar hasta el día del torneo». **Nunca** DNI, pago, PIN, usuario ni estado de patrulla. Cambia `FUNCTIONAL.md` §5.3 y §8. |
| 2 | El formato «Blancos 2 · Arqueros 3», ¿también en WAFA? | **Sí**: la tarjeta es una sola (`@bal/ui`); dos formatos para el mismo dato confunden. |
| 3 | «Acomodar textos en los box de torneos»: ¿qué se ve mal? | `FE-42` revisa las tarjetas a 320/360/760/1280 px y corrige lo que se corte o desalinee. Si el autor manda captura del caso puntual, se suma al DoD. |
| 4 | Finalizar: ¿sólo cambiar el texto, o que cierre solo? | **Que cierre solo.** Un toque: si hay pendientes, el botón pasa a «Sincronizando N cambios…» y el cierre se encola apenas el outbox queda vacío. §5.5 sigue valiendo: el `close` nunca se encola con ops pendientes. |
| 5 | Agregar/quitar arqueros con patrullas existentes: ¿incremental siempre, o sólo si el admin las tocó a mano? | **Siempre incremental** después del primer armado: conserva el orden, los ids y los PIN impresos. El rearmado completo queda como acción explícita («Rearmar patrullas», con confirmación). |

### Hilo A — Landing

### `[x] FE-41` · El torneo en curso aparece sin recargar · P0
_(Hecho. El E2E quedó en `TEST-5` caso 1: con la portada abierta, el torneo largado aparece en el hero en ~20 s sin recargar. El diagnóstico contra los logs de producción no se hizo: el arreglo cubre las dos causas. Ver `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/cliente/src/useCarga.ts` (o `useRecurso` de la landing), `packages/landing/src/pages/Home.tsx`, `packages/api/src/routes/publico.ts`
**Referencia:** [`FUNCTIONAL.md`](FUNCTIONAL.md) §5.3
1. **Diagnóstico primero:** logs de Railway de `GET /api/public/tournaments` durante la prueba y audit `tournament.start`: ¿la API ya lo devolvía y el cliente no volvió a pedir, o hubo otra causa?
2. Refresco de la portada y del listado al volver el foco (`visibilitychange`) y cada 60 s mientras la página esté visible.
3. Bajar la caché de `/tournaments` y `/tournaments/:id` (propuesta: `max-age=15, stale-while-revalidate=30`); el `ETag` mantiene barato el 304.
**DoD:** test de UI: con la portada abierta, el listado pasa de «sin en curso» a «en curso» al recuperar el foco y el hero muestra la tarjeta en vivo; test del middleware con los headers nuevos; E2E: largar un torneo desde WAFA con la landing abierta → aparece en el hero en ≤ 75 s sin recargar.

### `[x] FE-42` · Tarjetas de torneo: rótulo primero y textos acomodados · P1
_(Hecho. Se adelantó de `BE-29` la parte de `participantCount` en próximas fechas. Revisado sólo en tema oscuro. Ver `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/ui/src/TarjetaDeTorneo.tsx`, `packages/landing/src/components/portada/ProximasFechas.tsx`
- «Blancos 2 · Arqueros 3 · Patrullas 4» en vez de «2 blancos · 3 arqueros» (decisión 2).
- En «Próximas fechas»: «Blancos 6 · Inscriptos 12 · Inscripción $ 15.000» (necesita `BE-29`).
- Ajuste de textos según la decisión 3.
**DoD:** tests de componente actualizados; sin scroll horizontal ni cortes a 320 px; captura a 360 y 1280 px en claro y oscuro.

### `[x] BE-29` · Detalle público de un torneo sin iniciar · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/api/src/services/tournamentQueryService.ts`, `routes/publico.ts`, `repositories/tournamentRepo.ts`
- ~~`proximasFechas` suma `participantCount`.~~ Hecho en `FE-42`.
- `detallePublico` acepta `sin_iniciar` con fecha ≥ hoy: lista blanca de la decisión 1.
**DoD:** tests de servicio: la respuesta no trae DNI, pago, PIN, usuario ni `archerId`; un `sin_iniciar` con fecha pasada o archivado da 404; `/security-review`.

### `[x] FE-43` · Landing: página de la próxima fecha · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/landing/src/pages/Tournaments.tsx`, `ProximasFechas.tsx`
- La tarjeta de «Próximas fechas» enlaza a `/torneos/:id`.
- Misma estructura que la del torneo: estado arriba («Inscripción abierta»), datos, botón de pre-inscripción, inscriptos, patrullas y las tortas (`De qué está hecho`).
**DoD:** test de página con un `sin_iniciar`; el badge de estado es explícito; sin podio ni puntajes; sin scroll horizontal a 360 px.

### Hilo B — WAFL: cerrar el circuito

### `[x] FE-44` · «Finalizar torneo» en un solo toque · P0
_(Hecho. La espera vive en `wafl/useFinalizar.ts`; el sync worker suma `intentosFallidos` para distinguir «enviando» de «falló». Ver `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/app/src/wafl/ResultsPage.tsx`, `packages/app/src/offline/outbox.ts`, `syncWorker.ts`
**Referencia:** [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §5.5
- Al tocar con pendientes: el botón queda en «Sincronizando N cambios…» (deshabilitado) y se suscribe al estado del sync; cuando el outbox llega a 0, llama a `requestClose` solo.
- Sin señal o con rechazo del servidor: el aviso de hoy (`motivoDelPendiente`) y el botón vuelve a «Reintentar finalizar».
- Texto de ayuda bajo el botón cuando hay pendientes: «Primero se envían los puntajes y las firmas; el torneo se finaliza solo al terminar».
**DoD:** test: firmar al último y tocar «Finalizar» **una vez** → cuando el outbox se vacía se encola el `close` y se llama a `onCerrado`; test sin red: no cierra, muestra el motivo, conserva todo; test de que el `close` nunca se encola con ops pendientes (§5.5 intacto).

### Hilo C — WAFL: teclado ⭐

### `[~] FE-45` · Toques rápidos que no se pierden · P0 ⭐
_(Hecho en código y tests; **falta la prueba con guantes en un Android y un iPhone**. Sin caché del bundle ni `nudge` diferido: ver `docs/BITACORA.md`, entrada del 2026-11-16.)_
**Archivos:** `packages/app/src/wafl/ScoreKeypad.tsx`, `TargetPage.tsx`, `packages/app/src/offline/outbox.ts`, `rendimiento.test.tsx`
**Referencia:** [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) §6.1 · [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §12
Causas encontradas en el código, a confirmar en un celular real (preguntar modelo y navegador de la prueba):
1. **Sin `touch-action: manipulation`** en las teclas: dos toques rápidos sobre la misma tecla («10», «10») el navegador los puede tomar como doble toque de zoom y descartar el segundo `click` (iOS Safari, sobre todo).
2. **Carrera al pasar al siguiente arquero:** `agregarFlecha` captura `seleccionado` del render. Al completar un arquero, el cambio al siguiente recién ocurre al final de la tarea encolada (después de tres lecturas de IndexedDB); los toques de ese intervalo quedan encolados para el arquero ya completo, chocan con `siguientes.length > target.arrows` y **se descartan en silencio**. En el mismo intervalo el teclado aparece deshabilitado («Ya cargaste las N flechas»).
3. **Latencia por toque:** cada uno hace `readScore` + `readBundle` (el bundle entero, clonado) + transacción de escritura + `readScoresDeBlanco` + `readSignatures`, y recién ahí repinta; además `nudge` dispara un `flush` que compite por IndexedDB. Se siente lento y el líder vuelve a tocar.
Arreglo:
- `touch-action: manipulation` en el teclado.
- El destinatario se resuelve **dentro** de la cola (ref con el seleccionado vigente; el avance al siguiente se decide en la cola, no en el cierre del render). Un toque que sobra va al siguiente arquero que falte; si no falta ninguno, se avisa, no se descarta mudo.
- Las flechas tocadas se ven al instante (estado optimista local) mientras la cola escribe; IndexedDB sigue siendo la fuente de verdad y el estado se reconcilia al leer.
- `readBundle` en memoria durante el blanco; `nudge` con espera de ~500 ms desde el último toque.
- Regla 4 intacta: ningún `fetch` en el camino.
**DoD:** test: 8 toques sin esperas para dos arqueros de 4 flechas → 4 y 4, en orden, sin pérdidas; test: la misma tecla dos veces seguidas → dos flechas; test: el teclado no queda deshabilitado durante el paso al siguiente; `rendimiento.test.tsx` mide toque → repintado; prueba manual con guantes en un Android y un iPhone, 3 blancos seguidos.

### Hilo D — WAFA: editor de patrullas

### `[x] FE-46` · Mover a otra patrulla: con la cantidad a la vista · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/app/src/wafa/distribucion/TarjetaDePatrulla.tsx`
- «A la 2 · 3 arqueros»; si tiene 4, se marca «llena» (se puede mover igual: `problemaDelBorrador` frena el guardado, como hoy).
**DoD:** test de UI con las cantidades; botón de 44 px.

### `[x] BE-30` · Crear patrullas desde la redistribución · P1
_(Hecho. De paso, `patrolCount` ahora se actualiza también al eliminar. Ver `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/shared/src/schemas.ts` (`PlannedPatrolSchema`), `packages/api/src/services/` (distribución de patrullas), `repositories/patrolRepo.ts`
- Una patrulla sin `id` en `PUT /tournaments/:id/patrols` es nueva: el servidor le crea usuario y PIN. Sólo en `sin_iniciar`.
**DoD:** tests: patrulla nueva sale con usuario y PIN propios; las existentes conservan los suyos; un `id` ajeno al torneo → 400; Zod `.strict()`; audit; `/security-review`.

### `[x] FE-47` · Editor: «Nueva patrulla» · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/app/src/wafa/patrullas.ts`, `distribucion/TarjetaDePatrulla.tsx`, `BarraDeAcciones.tsx`
- Entre los destinos de «Mover» aparece «A una nueva»; y un botón «Agregar patrulla» en la barra. Una patrulla vacía no se guarda (`problemaDelBorrador`).
**DoD:** tests puros de `patrullas.ts` (crear, mover a la nueva, eliminar y volver a crear) y test de UI.

### `[x] SH-12` · Dominio: incorporar y quitar arqueros sin rearmar · **TDD**
_(Hecho. Ver `docs/DOMAIN_WA.md` §5.x y `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/shared/src/patrolling.ts`
- `incorporarArqueros(patrullasActuales, nuevos, quitados, stakeMap, blancos)`: conserva patrullas, orden e ids; quita a los que se bajan; ubica a cada nuevo en una patrulla de su estaca con lugar, respetando `H3` y el máximo de 4; si no hay, abre una patrulla nueva. Devuelve las violaciones que queden para que el admin las resuelva a mano.
**DoD:** tests vistos fallar primero: agregar uno no mueve a nadie más; quitar uno no mueve a nadie más; un no senior que quedaría solo se reporta; estaca sin lugar → patrulla nueva.

### `[x] BE-31` · Editar participantes conserva las patrullas · P1
_(Hecho, con el endpoint de «Rearmar patrullas» para `FE-48`. Ver `docs/BITACORA.md`, entrada del 2026-11-17.)_
**Archivos:** `packages/api/src/services/tournamentEditService.ts`
- Editar participantes usa `incorporarArqueros` (decisión 5); `buildPatrols` sólo en el armado inicial y en «Rearmar patrullas» explícito.
**DoD:** test de servicio: con patrullas ajustadas a mano, agregar un arquero deja a los demás donde estaban, con el mismo PIN; audit.

### `[x] FE-48` · WAFA: aviso y «Rearmar patrullas» · P1
_(Hecho. WAFA queda en 139,8 de 140 KB. Ver `docs/BITACORA.md`, entrada del 2026-11-18.)_
**Archivos:** `packages/app/src/wafa/detalle/EdicionDeParticipantes.tsx`, `pages/Patrols.tsx`
- Al guardar participantes: «Se agregaron N arqueros a patrullas existentes» y, si quedan violaciones, link directo al editor.
- Botón «Rearmar patrullas» con confirmación de dos toques: avisa que cambian los PIN.
**DoD:** test de UI de ambos flujos.

### `[x] TEST-5` · E2E de la fase
_(Hecho: `e2e/fase-10.spec.ts`, 4 casos, verdes contra el stack real. Ver `docs/TESTING.md` y `docs/BITACORA.md`, entrada del 2026-11-18.)_
**Archivos:** `e2e/fase-10.spec.ts`
1. Landing abierta → WAFA larga el torneo → aparece en el hero sin recargar.
2. WAFL: anotar un blanco a toques rápidos → todas las flechas → firmar → «Finalizar» una vez → cerrado.
3. WAFA: ajustar patrullas a mano → crear una nueva → agregar un arquero al torneo → los ajustes siguen.
4. Landing: una próxima fecha muestra inscriptos y patrullas, sin DNI ni PIN.

---

# Fase 11 — Anillos, tarjeta por modalidad y sección «Arqueros» · P1

> Pedido del autor, 2026-11-29. Tres frentes de la landing: la página del torneo (blancos y máximo a la vista, columnas que sirvan para todas las modalidades), la tarjeta del arquero (desglose por modalidad y gráfico del recorrido) y una sección pública nueva con la ficha histórica de cada arquero. **Las diez decisiones quedaron confirmadas el 2026-11-29.**

### Qué ya existe (relevado el 2026-11-29)

| Pedido | Estado hoy |
|---|---|
| Columnas `X` y `10` | Se leen de los rollups `xCount` y `tenCount` de `participants` (`Tournaments.tsx:207`, `Scorecard.tsx:165`). En campo las dos dan siempre 0, y en 3D la `X` también, así que en un torneo multitarget la columna no dice nada de esos blancos. |
| «1er anillo» | **Casi existe**: `innerCount` cuenta `X` + `6` (campo) + `11` (3D), que es la zona central de cada cara. Pero en 18 m y aire libre deja afuera el `10`, y la decisión 1 lo suma. |
| «2do anillo» | **No existe como dato.** `validateTargetScore` calcula `tiebreakCounts` (`[X,10]`, `[6,5]`, `[11,10]`) pero no se guarda en ningún lado. |
| Desempate del podio | `compareForRanking` (`shared/src/ranking.ts:47`): total → `innerCount` → `tenCount` → menos `M`. El podio se calcula **al leer** (no está guardado), así que cambiar el criterio reordena solo los podios ya publicados. La liga sí está materializada (`standings`) y hay que recalcularla. |
| Desempate de la liga | `sortStandings` (`shared/src/league.ts:184`): mejor de N → `totalX` → menos `M`. **`totalX` guarda en realidad `innerCount`** (`league.ts:174`): el nombre engaña. |
| Desglose por modalidad y evolución de un participante | **Ya está escrito y nadie lo usa:** `participantStats` (`shared/src/stats.ts:228`) devuelve `byModality` con su distribución, mejor y peor blanco y `evolution` en el orden en que se tiró. Ningún servicio ni página lo llama. |
| Tarjeta del arquero | `GET /api/public/tournaments/:id/participants/:pid` trae cada flecha de cada blanco (`armarTarjetaDePuntajes`). Alcanza para calcular todo el desglose y el gráfico **en el cliente**, sin endpoint nuevo. Falta el blanco de inicio de la patrulla para ordenar el gráfico como se tiró. |
| Ficha histórica | **Ya está escrita y nadie la usa:** `archerCareerStats` (`stats.ts:464`). La ficha pública de hoy (`rankingService.fichaDeArquero`) la arma a mano desde `standings` (por temporada) más una serie de `normalizedPct`. Sin podios, sin modalidades, sin anillos. |
| Gráfico | `GraficoDeEvolucion` (`@bal/ui`) dibuja una serie de `normalizedPct` con nombre. Es SVG propio, sin librería. |
| Listado de arqueros | **No existe** endpoint público. `GET /api/public/archers/:id` da 404 si el arquero no tiene torneos publicados: el padrón no sale para afuera. |
| Presupuesto de la landing | JS inicial ~115 de 120 KB gz (`BITACORA.md`, Fase 9). Dos páginas nuevas con gráficos no entran sin cargar bajo demanda. |
| WAFL | `ResultsPage.tsx:68` muestra «inner» y «dieces» de la patrulla, calculados desde IndexedDB. |

### Decisiones

| # | Pregunta | Decisión |
|---|---|---|
| 1 | ¿Qué es el 1er y el 2do anillo? | **Por valor.** 1er anillo: las flechas que valen el máximo de la modalidad. 2do anillo: las que valen el valor siguiente. 18 m y aire libre: `X` o `10` / `9`. Campo: `6` / `5`. 3D: `11` / `10`. **La `X` se sigue contando aparte**, con la aclaración de que sólo existe en 18 m y aire libre. La columna `10` desaparece. Confirmada 2026-11-29. |
| 2 | ¿Cambia el desempate del podio? | **Sí:** total → 1er anillo → 2do anillo → menos `M`. Reemplaza `DOMAIN_WA.md` §8. **Consecuencias aceptadas:** en 18 m la `X` deja de desempatar antes que el `10` (el club se aparta de World Archery), y los podios de torneos ya publicados pueden reordenarse. Confirmada 2026-11-29. |
| 3 | ¿Quién aparece en «Arqueros»? | Sólo quien tenga **al menos un torneo publicado y no archivado**. Se mantiene la regla de no sacar el padrón para afuera. Confirmada 2026-11-29. |
| 4 | ¿Qué pasa con la ficha de temporada? | **Una sola ficha histórica** en `/arqueros/:id`, con una sección «Por temporada» que conserva lo que se ve hoy. El ranking enlaza a la misma página. Confirmada 2026-11-29. |
| 5 | Desempate de la **liga** (§9.3) | Igual que el podio: mejor de N → 1er anillo acumulado → 2do anillo acumulado → menos `M`. Confirmada 2026-11-29. |
| 6 | ¿Qué cuenta como «podio» en la ficha? | Confirmada 2026-11-29. Puesto 1, 2 o 3 **en su categoría** de un torneo publicado, que es el podio con medalla. Los puestos compartidos cuentan (dos segundos son dos podios). Se muestran por medalla: 🥇 N · 🥈 N · 🥉 N. |
| 7 | Gráfico de la tarjeta: ¿qué ejes? | Confirmada 2026-11-29. Eje X, los blancos **en el orden en que los tiró** (desde su blanco de inicio), rotulados con el número de blanco. Eje Y, el `%` de cada blanco (puntaje / máximo del blanco) y una segunda línea con el `%` acumulado. Si el torneo es multitarget, el punto lleva la modalidad en el tooltip y en la tabla alternativa. |
| 8 | ¿Cuándo se ve la columna `X`? | Confirmada 2026-11-29. Sólo si el torneo tiene al menos un blanco de 18 m o aire libre. El encabezado lleva la nota «sólo 18 m y aire libre» cuando el torneo además tiene blancos de campo o 3D. |
| 9 | ¿Cómo se explican los términos? | Confirmada 2026-11-29. Un componente `LeyendaDeAnillos` que se arma **desde `SCORING`** (el texto nunca se separa del dominio) con una fila por modalidad del torneo: «1er anillo», «2do anillo», «X». Se muestra plegado (`<details>`) debajo de cada tabla de resultados, de la tarjeta y de la ficha. Los encabezados llevan `<abbr title>`. |
| 10 | ¿Dónde viven los datos nuevos? | Implementada en `BE-32`. Rollups nuevos `firstRingCount` y `secondRingCount` en `scores` y `participants`, calculados por el servidor como el resto (regla 1), con backfill desde las flechas (`db/reconcile.ts`). En `standings`: `totalFirstRing`, `totalSecondRing`, y `totalX` pasa a guardar **de verdad** las `X`. `innerCount` y `tenCount` se conservan hasta `BE-36`. El desglose por modalidad de la ficha histórica se calcula **al leer**, agrupando `scores` en el repositorio. |

### Antes de deployar la fase

- **Avisarle al club** que los podios ya publicados pueden cambiar de orden por el desempate nuevo (decisión 2), y cuáles cambian: `BE-32` deja un script que lo lista **antes** de aplicar nada.
- **Backup de Atlas** (`INF-6`) antes de correr el backfill de `BE-32` en producción.
- **No deployar un día de torneo.** El backfill y el recálculo de la liga se corren con ningún torneo `en_proceso`.

### Hilo A — Dominio y datos

### `[x] SH-13` · Dominio: 1er y 2do anillo por modalidad · **TDD**
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/shared/src/constants.ts`, `scoring.ts`, `scoring.test.ts`
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §1, §7 · decisión 1
- `valoresDeAnillo(modalidad)`: `{ primero, segundo }` **derivados** de `SCORING[m].values` (el máximo y el valor siguiente), no escritos a mano: si algún día cambia una cara, no se desincroniza.
- `validateTargetScore` devuelve además `firstRingCount` y `secondRingCount`. `xCount` sigue igual.
- `DOMAIN_WA.md` §1 suma las columnas «1er anillo» y «2do anillo» a la tabla de modalidades; §7 documenta los campos nuevos.
**DoD:** tests vistos fallar primero: sala `X 10 9` → 1er 2, 2do 1, X 1; aire libre con `M` → no suma a ninguno; campo `6 5 5` → 1 y 2; 3D `11 10` → 1 y 1; 3D `8` no suma a ninguno; los valores salen de `SCORING` (un test que recorre las cuatro modalidades).

### `[x] SH-14` · Dominio: desempate por anillos en el podio y en la liga · **TDD**
_(Hecho, en el mismo PR que `BE-32`: sin los rollups, la API desempataría contra `NaN`. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/shared/src/ranking.ts`, `league.ts` y sus tests
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §8, §9.3 · decisiones 2 y 5
**Depende de:** `SH-13`. **Confirmar la decisión 5 antes de tocar `league.ts`.**
- `Rankable` cambia `innerCount`/`tenCount` por `firstRingCount`/`secondRingCount`. `compareForRanking`: total → 1er anillo → 2do anillo → menos `M`.
- `ArcherStanding` suma `totalFirstRing` y `totalSecondRing`; `applyTournamentToStandings` acumula las `X` reales en `totalX` (hoy acumula `innerCount`). `sortStandings` según la decisión 5.
- `DOMAIN_WA.md` §8 reescrito (incluye la consecuencia de la `X` en 18 m) y §9.3.
**DoD:** tests vistos fallar primero: dos arqueros empatados en total y 1er anillo los separa el 2do; el caso que **cambia** respecto del criterio viejo (18 m: uno con más `X`, el otro con más `9`); un `5` de campo ahora desempata (antes aportaba 0); puesto compartido intacto; liga con el mismo caso.

### `[x] BE-32` · Rollups de anillos, backfill y recálculo de la liga · P1 ⭐
_(Hecho. **Desvío:** el backfill es una migración al arrancar (`migrarAnillos`), no un script manual; el listado de podios que cambian es `db:podios-anillos`, de sólo lectura. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/api/src/db/types.ts`, `services/escrituraDePuntaje.ts`, `syncService.ts`, `correccionService.ts`, `publishService.ts`, `repositories/scoreRepo.ts`, `participantRepo.ts`, `standingRepo.ts`, `db/reconcile.ts`, `scripts/`
**Referencia:** [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §6 · [`ARCHITECTURE.md`](ARCHITECTURE.md) §5, decisión 3 · decisión 10
**Depende de:** `SH-13`, `SH-14`.
- `firstRingCount` y `secondRingCount` en `ScoreDoc` y `ParticipantDoc`, por delta en la **misma transacción** que el puntaje (sync y corrección del admin). El cliente sigue mandando sólo tokens (regla 1).
- `reconcile.ts` recalcula los campos nuevos desde las flechas. Un script de una sola vez (`pnpm --filter @bal/api backfill-anillos`) que: (1) **en modo `--dry-run` lista los podios publicados que cambiarían de orden**; (2) sin `--dry-run`, corre el reconcile y recalcula `standings` de todas las temporadas con `replaceSeason`. Idempotente.
- `standings`: `totalFirstRing`, `totalSecondRing`, `totalX` con las `X` reales.
**DoD:** tests de servicio: anotar, corregir y reanotar un blanco dejan los rollups iguales a recalcularlos desde cero; el sync no cambia de forma (los tests de `BE-10` verdes sin tocarlos); el script dos veces seguidas no cambia nada la segunda; `--dry-run` no escribe; `docs/TECHNICAL.md` (modelo de datos) actualizado; `/security-review`.

### `[x] BE-33` · Detalle y tarjeta públicos con los anillos · P1
_(Hecho, en el mismo PR que `FE-49` y `FE-50`. **Desvío:** sin campo `modalidades`: el detalle ya trae `targets` y la landing los cuenta con `distribucionDeModalidades`. La tarjeta conserva `innerCount`/`tenCount` hasta `FE-51`. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/api/src/services/tournamentQueryService.ts`, `tarjetaService.ts`, `routes/publico.ts`
**Depende de:** `BE-32`.
- Cada fila de resultados lleva `firstRingCount`, `secondRingCount`, `xCount` y `mCount`; **sale** `tenCount`. El detalle suma `modalidades`: cuántos blancos de cada una (para el encabezado de `FE-50` y la decisión 8).
- La tarjeta suma el blanco de inicio de la patrulla (`startTargetIndex`), para el orden del gráfico (decisión 7). Ya es público desde la decisión 1 de la Fase 10.
**DoD:** tests de servicio de la lista blanca (siguen sin salir DNI, PIN, usuario ni `archerId`); test de que `modalidades` cuenta bien un torneo multitarget; `FUNCTIONAL.md` §5.3 actualizado.

### `[x] SH-15` · Dominio: resumen de la tarjeta por modalidad y evolución · **TDD**
_(Hecho. **Desvío:** `resumenDeTarjeta` es nueva, en `shared/src/resumenDeTarjeta.ts`: `participantStats` recibe otra forma de entrada y cuenta inner y dieces. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/shared/src/stats.ts`, `stats.test.ts`
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §10 · decisión 7
**Depende de:** `SH-13`.
- Retomar `participantStats` (hoy sin uso) en vez de escribir otra: `resumenDeTarjeta(filas, blancoDeInicio)` devuelve `general` y una entrada por modalidad con `total`, `maxPossible`, `pct`, `firstRingCount`, `secondRingCount`, `xCount` (sólo 18 m y aire libre; `null` en las otras), `mCount`; y `evolucion` en el orden en que se tiró: `{ index, modality, pct, pctAcumulado }`.
- Los blancos sin tirar no entran a la evolución ni al `pct` (mismo criterio que hoy: un recorrido a medias no rinde de menos).
**DoD:** tests vistos fallar primero: torneo de una sola modalidad → una entrada; multitarget → una por modalidad, y la suma de las modalidades da el general; arrancar en el blanco 5 de 8 → la evolución va 5, 6, 7, 8, 1, 2, 3, 4; `pctAcumulado` del último punto = `pct` general.

### `[x] SH-16` · Dominio: ficha histórica del arquero · **TDD**
_(Hecho. **Desvío:** `fichaHistorica` es nueva (`shared/src/fichaHistorica.ts`) y `archerCareerStats`, que nadie usaba, se borró. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/shared/src/stats.ts`, `stats.test.ts`
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §10 · decisiones 4 y 6
**Depende de:** `SH-13`.
- Retomar `archerCareerStats` (hoy sin uso). Entrada: por torneo publicado, `{ torneo, fecha, temporada, categoría, puesto en la categoría, total, maxPossibleScore, conteos, porModalidad: { total, max, conteos } }`.
- Salida: temporadas y torneos disputados; podios por medalla (decisión 6); mejor puntaje bruto y mejor `%` con su torneo; por modalidad: blancos tirados, `%` acumulado, mejor `%` en un torneo y conteos; totales de 1er anillo, 2do anillo, `X` y `M`; evolución general (`%` por torneo) y por modalidad (`%` de esa modalidad en cada torneo donde la tiró).
**DoD:** tests vistos fallar primero: puesto compartido 2 y 2 → dos 🥈; una modalidad que el arquero nunca tiró no aparece; el mejor se mide en `%`, no en bruto (§9); orden por fecha estable ante dos torneos el mismo día; `DOMAIN_WA.md` §10 «Por arquero» reescrito.

### `[x] BE-34` · Listado público de arqueros · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/api/src/routes/publico.ts`, `services/archerService.ts` (o `rankingService.ts`), `repositories/tournamentRepo.ts`
**Referencia:** [`SECURITY.md`](SECURITY.md) §15 · decisión 3
- `GET /api/public/archers`: sólo arqueros con al menos un torneo **visible** (publicado y no archivado, `resultadosVisibles`). Por cada uno: `id`, nombre, apellido, categoría de su última participación, torneos disputados, fecha del último. **Nunca** DNI, sexo, estado de alta ni datos de contacto. Datos del snapshot de `participants`, no del padrón.
- Caché pública de 60 s, como el ranking. Sin paginar: el padrón del club es chico; se revisa si pasa de 500.
**DoD:** test de servicio: un arquero sólo con torneos sin publicar o archivados no aparece; un aprobado sin torneos no aparece; la respuesta no trae campos fuera de la lista blanca; `SECURITY.md` §15 actualizado; `/security-review`.

### `[x] BE-35` · Ficha histórica pública · P1
_(Hecho. Las modalidades salen de `armarTarjetaDePuntajes` + `resumenDeTarjeta`; un torneo con una flecha inválida queda sin desglose en vez de tumbar la ficha. El p95 con el padrón real **todavía no se midió**. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/api/src/services/rankingService.ts` (`fichaDeArquero`), `repositories/scoreRepo.ts`, `participantRepo.ts`, `tournamentRepo.ts`
**Depende de:** `SH-16`, `BE-32`.
- `GET /api/public/archers/:id` arma la entrada de `SH-16`: participaciones visibles, el puesto en su categoría (`rankByCategory` sobre los participantes de cada torneo), y los conteos por modalidad agrupando `scores` en el repositorio (`$group` por torneo y modalidad, regla 3). El máximo por modalidad sale de los blancos del torneo.
- Conserva `seasons` (decisión 4) para la sección «Por temporada».
- Se calcula al leer. Medir con el padrón real: si el p95 pasa de 300 ms, se materializa el puesto al publicar (tarea aparte).
**DoD:** tests de servicio: podios y modalidades contra un fixture de tres torneos (uno multitarget, uno con puesto compartido, uno archivado que no cuenta); sigue el 404 sin torneos visibles; la respuesta no trae DNI ni sexo; `/security-review`.

### Hilo B — Landing

### `[x] FE-49` · Leyenda de anillos · P1
_(Hecho. Los tokens de cada anillo salen de `tokensDeAnillo`, nuevo en `@bal/shared`. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/landing/src/components/LeyendaDeAnillos.tsx`
**Referencia:** decisión 9
**Depende de:** `SH-13`.
- Recibe las modalidades presentes y arma, desde `SCORING`, una fila por modalidad: «1er anillo: X o 10», «2do anillo: 9», y la nota «La X sólo existe en 18 m y aire libre». Plegada por defecto, con `<details>`/`<summary>` («¿Qué es el 1er anillo?»).
- Ningún color de estaca (regla 8). El `summary` llega a 44 px (regla 9).
**DoD:** test de componente: con campo y 3D no muestra la nota de la `X`; con 18 m la muestra; el texto cambia si cambia `SCORING` (sin strings de valores escritos a mano).

### `[x] FE-50` · Página del torneo: blancos y máximo a la vista, columnas nuevas · P1
_(Hecho. Verificado contra datos locales a 360 y 1280 px. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/landing/src/pages/Tournaments.tsx`
**Depende de:** `BE-33`, `FE-49`.
- El encabezado deja de decir «20 blancos · máximo 540» en una línea gris y pasa a dos datos destacados («Blancos 20», «Puntaje máximo 540»), más la mezcla de modalidades si es multitarget («8 de 3D · 6 de campo · 6 de 18 m»).
- Tablas: `Puntaje · 1er anillo · 2do anillo · X · M · %`, con la `X` según la decisión 8. Encabezados con `<abbr>`; si a 320 px no entran, «1er» / «2do» con el título completo en el `abbr`. La leyenda debajo de la primera tabla.
**DoD:** tests de página: torneo sólo de 3D → sin columna `X`; multitarget → columna `X` con la nota; los dos datos destacados; sin scroll horizontal del cuerpo a 320 px (la tabla en su contenedor con `overflow-x: auto`); captura a 360 y 1280 px en claro y oscuro; `web-design-guidelines`.

### `[x] FE-51` · Tarjeta del arquero: anillos, desglose por modalidad y gráfico · P1
_(Hecho. El gráfico es `GraficoDelRecorrido`, nuevo en `@bal/ui`. La tarjeta, la ficha y el alta se cargan bajo demanda: la landing bajó a 96,82 KB. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/landing/src/pages/Scorecard.tsx`, `packages/ui/src/GraficoDeEvolucion.tsx` (o uno nuevo `GraficoDelRecorrido.tsx`)
**Depende de:** `BE-33`, `SH-15`, `FE-49`.
- Las cajas `X` y `10` pasan a «1er anillo», «2do anillo», `X` (si corresponde) y `M`.
- **Multitarget:** una sección «Por modalidad» con puntaje, `%`, 1er anillo, 2do anillo, `X` (sólo en 18 m y aire libre) y `M`, para el recorrido entero y para cada modalidad. En el celular, una tarjeta por modalidad; en escritorio, una tabla.
- **Gráfico del recorrido** arriba de «Flechas por blanco» (decisión 7). Generalizar `GraficoDeEvolucion` a dos series si queda limpio; si no, componente nuevo en `@bal/ui`. `role="img"` con `aria-label` que resume, y la tabla de datos en un `<details>` para lector de pantalla y para quien no lee gráficos.
**DoD:** tests de página: una sola modalidad → sin sección «Por modalidad»; multitarget → una fila por modalidad más la general; el gráfico tiene tantos puntos como blancos tirados, en orden de tiro; captura a 360 y 1280 px en claro y oscuro; presupuesto de la landing verde.

### `[x] FE-52` · Sección «Arqueros» en el header y listado · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/landing/src/components/ui.tsx` (navegación), `packages/ui/src/Footer.tsx`, `packages/landing/src/App.tsx`, `pages/Archers.tsx` (nuevo)
**Depende de:** `BE-34`.
- «Arqueros» en el header (entre «Torneos» y «Ranking») y en el pie. Ruta `/arqueros`.
- Buscador por nombre (sin distinguir acentos: `normalizeText` de `shared/text.ts`) y filtro por categoría. Cada arquero, una tarjeta que lleva a `/arqueros/:id` con categoría, torneos disputados y último torneo.
- **Carga bajo demanda** (`React.lazy`) junto con `FE-53`: son páginas nuevas, así que esta vez sí bajan el inicial.
**DoD:** test de página: busca «Pérez» y encuentra «Perez»; filtro por categoría; lista vacía con mensaje; header sin desbordar a 320 px con cuatro secciones; foco visible; presupuesto de la landing verde.

### `[x] FE-53` · Ficha histórica del arquero · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/landing/src/pages/Archer.tsx`
**Referencia:** decisiones 4 y 6
**Depende de:** `BE-35`, `FE-49`.
- Arriba: nombre, categoría actual y datos destacados: temporadas, torneos, podios (🥇 · 🥈 · 🥉 con `medallaDe`), mejor puntaje y mejor `%` con el torneo donde salieron.
- **Evolución:** el gráfico general de `%` por torneo y, debajo, uno por modalidad (selector de modalidad con las que tiró; 44 px).
- **Por modalidad:** tabla con blancos tirados, `%` acumulado, mejor `%`, 1er anillo, 2do anillo, `X` y `M`.
- **Torneos:** fecha, torneo, categoría, puesto, puntaje, `%`; cada fila lleva a su tarjeta (`/torneos/:id/participantes/:pid`).
- **Por temporada:** lo que muestra la ficha de hoy (mejor de N, mejor `%`), sin cambios.
- La leyenda de anillos al pie. El ranking sigue enlazando acá.
**DoD:** tests de página contra el fixture de `BE-35`; un arquero de una sola modalidad no muestra el selector; captura a 360 y 1280 px en claro y oscuro; `web-design-guidelines`; presupuesto de la landing verde.

### Hilo C — WAFL y WAFA

### `[x] FE-54` · Los mismos rótulos en WAFL y WAFA · P2
_(Hecho. WAFA no mostraba «X» ni «10» en ninguna pantalla: sólo los usaba para ordenar, y eso ya lo resolvió `SH-14`. Ver `docs/BITACORA.md`, entrada del 2026-11-29.)_
**Archivos:** `packages/app/src/wafl/ResultsPage.tsx`, pantallas de podio y resultados de WAFA que muestren `X`/`10`
**Depende de:** `SH-13`, `SH-14`.
- «inner» y «dieces» pasan a «1er anillo» y «2do anillo». En WAFL se calculan **desde las flechas guardadas** con `validateTargetScore`: no se agregan campos al esquema de IndexedDB ni se toca el outbox (reglas 4 y 6).
**DoD:** tests de UI; la versión de la base de IndexedDB no cambia; presupuestos de WAFL (125) y WAFA (145) verdes.

### Hilo D — Cierre

### `[x] TEST-6` · E2E de la fase
_(Hecho: `e2e/fase-11.spec.ts` cubre los cuatro puntos y pasó en verde en chromium el 2026-11-30, junto con los de las fases 10 y 12. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `e2e/fase-11.spec.ts`
1. Torneo multitarget publicado: la tabla muestra 1er anillo, 2do anillo y `X` con la nota; la leyenda abre y explica cada modalidad.
2. Tarjeta de ese arquero: sección «Por modalidad» y gráfico con un punto por blanco tirado, en orden de tiro.
3. Dos arqueros empatados en total y 1er anillo: el podio los ordena por 2do anillo.
4. `/arqueros` desde el header: el arquero con torneos publicados aparece, el que no tiene no; la ficha muestra podios y evolución; la API no trae DNI ni sexo.

### `[ ] BE-36` · Limpieza: retirar `innerCount` y `tenCount` · P2
**Depende de:** todo lo anterior, deployado y con un torneo jugado encima.
- Quitar los dos rollups de `scores`, `participants`, `reconcile.ts` y de las respuestas que los sigan trayendo. En WAFL quedan en IndexedDB hasta la próxima migración de su esquema; no se fuerza una sólo por esto.
**DoD:** `grep` sin usos fuera de IndexedDB; tests verdes.

---

# Fase 12 — Página del torneo en pestañas y estadísticas de puntaje · P1

> Pedido del autor, 2026-11-30. Dos páginas de la landing: `/torneos/:id` (pestañas «Puntajes», «Información» y «Estadísticas», estadísticas nuevas de puntaje y la fila de resultados entera tocable) y `/torneos/:id/participantes/:pid` (promedio de la categoría con indicador y barras pintadas por modalidad). En las dos, iconos y colores de modalidad y de categoría donde ayuden a leer. **Las diez decisiones quedaron confirmadas el 2026-11-30.**

### Qué ya existe (relevado el 2026-11-30)

| Pedido | Estado hoy |
|---|---|
| Pestañas | **No hay en la página del torneo**: todo va en una sola columna (`Tournaments.tsx:344-476`): encabezado, avisos, resultados por categoría, inscriptos, patrullas, recorrido y donas. Hay dos implementaciones de pestañas escritas a mano: `Pestañas` en `landing/src/pages/Ranking.tsx:77` (con `useSearchParams`) y `app/src/wafa/ranking/Pestañas.tsx`. Ninguna es compartida. |
| Donas de modalidades y categorías | Existen: `DeQueEstuvoHecho` (`Tournaments.tsx:491`), con `GraficoDeTorta` y `COLOR_DE_MODALIDAD` / `COLOR_DE_CATEGORIA`. Salen de datos que ya trae el detalle. |
| Estadísticas 1-4 (% por modalidad, por categoría y modalidad, por blanco, por categoría y blanco) | **No hay datos para calcularlas en el cliente.** El detalle público (`tournamentQueryService.ts:149`) trae de cada participante sólo los totales (`total`, `normalizedPct`, anillos, `M`), no el puntaje de cada blanco. Hace falta un endpoint nuevo que lea `scores`. |
| Dominio de estadísticas | `tournamentStats` (`shared/src/stats.ts:327`) promedia **puntajes brutos** por categoría desde los rollups, con `innerCount`/`tenCount` (que `BE-36` retira) y sin modalidades ni blancos. Nadie lo llama. `maxTargetScore(modalidad, flechas)` (`scoring.ts:117`) da el máximo de cada blanco. |
| Gráfico de barras | `GraficoDelRecorrido` (`@bal/ui`, `FE-51`): barras en `--serie-1` (un solo color) y línea del acumulado en `--serie-2`. Cada punto ya trae la modalidad, en texto. **`--serie-2` (`#6250D6`) es casi el violeta de `sala` (`#5f39ad`)**: si las barras pasan a colorearse por modalidad, la línea se confunde con las barras de 18 m. |
| Iconos y colores | `ICONO_DE_MODALIDAD`, `ICONO_DE_CATEGORIA`, `COLOR_DE_MODALIDAD`, `COLOR_DE_CATEGORIA`, `ChipModalidad`, `ChipCategoria` en `@bal/ui`. La página del torneo muestra las modalidades y categorías **sólo en texto** (encabezados de resultados, diagrama del recorrido, miembros de patrulla). |
| Fila de resultados | Sólo el nombre es enlace (`Tournaments.tsx:263`). En el celular la fila se ve como tarjeta, y tocar fuera del nombre no hace nada. |
| Promedio de la categoría en la tarjeta | **No existe.** La tarjeta (`tarjetaService.ts:24`) lee el participante, sus puntajes y su patrulla; no sabe nada de los demás de su categoría. |
| Latencia | Cada consulta a Mongo en producción cuesta ~195 ms (regiones distintas, ver bitácora del 2026-11-29). Una consulta nueva **en serie** se nota; en el `Promise.all` que ya existe, casi no. |
| Presupuesto de la landing | JS inicial 96,82 / 120 KB gz (`FE-51`). |

### Decisiones (confirmadas el 2026-11-30)

| # | Pregunta | Decisión |
|---|---|---|
| 1 | ¿Cómo se promedia un `%`? | **Promedio de los `%` de cada arquero**: cada arquero pesa lo mismo. El `%` de un arquero en una modalidad (o un blanco) es su puntaje sobre el máximo **de los blancos que tiró** de esa modalidad, el mismo criterio que `resumenDeTarjeta`. Los ausentes no entran. Si todos completaron, da igual que sumar puntos sobre máximos. |
| 2 | ¿Las barras del torneo van en orden de tiro? | **No: por número de blanco (1…N).** Cada patrulla arrancó en un blanco distinto; en el torneo no hay un «orden de tiro» común. La tarjeta del arquero sigue en su orden de tiro (decisión 7 de la Fase 11). |
| 3 | ¿Qué queda arriba de las pestañas? | El encabezado entero: nombre, estado, fecha, inscripción, «Blancos» y «Puntaje máximo», mezcla de modalidades, descripción y preinscripción. Es lo que identifica al torneo en cualquier pestaña. |
| 4 | ¿Qué pestañas hay según el estado? | **Publicado:** las tres, abre en «Puntajes». **En curso o próxima fecha:** «Información» y «Estadísticas» (sólo las donas, con la nota de que los puntajes se ven al publicar); abre en «Información». Nunca una pestaña vacía. |
| 5 | ¿La pestaña queda en la URL? | Sí, `?vista=puntajes|informacion|estadisticas`, como el ranking. Un enlace compartido abre en la misma pestaña y «atrás» desde la tarjeta vuelve a ella. Un valor inválido cae en la pestaña por defecto. |
| 6 | ¿De dónde salen los datos de las estadísticas 1-4? | **Endpoint aparte, pedido al abrir la pestaña** (`BE-37`), no dentro del detalle: el detalle lo pide todo visitante y sumarle una consulta a `scores` lo hace más lento para quien sólo mira los puntajes. |
| 7 | ¿Cómo se ve «categoría × modalidad» (estadística 2)? | Una tabla: una fila por categoría, una columna por modalidad, el `%` en cada celda con una barra corta. En cada columna, la mejor categoría marcada con un ícono y el texto «mejor» (no sólo con color). En el celular, una tarjeta por modalidad con las categorías ordenadas de mayor a menor. Torneo de una sola modalidad: no se muestra (repetiría «por categoría»). |
| 8 | ¿Cómo se elige la categoría en «por categoría y blanco» (estadística 4)? | Un selector de chips de categoría (ícono + color + nombre, 44 px), un gráfico a la vez. Con una sola categoría, sin selector. Siete gráficos apilados serían ilegibles en el celular. |
| 9 | Promedio de la categoría en la tarjeta | **Incluye al propio arquero** (es el promedio de la categoría del torneo). Se compara en **puntos porcentuales**: «▲ 8 puntos arriba», «▼ 3 abajo», «En el promedio» si la diferencia redondeada es 0. Si el arquero es el único de su categoría, «Único en su categoría» y sin indicador. El sentido lo dicen el ícono y el texto; el color acompaña (`--ok` arriba, `--ink-muted` abajo), **nunca rojo** (regla 8). |
| 10 | Línea del acumulado al colorear por modalidad | Deja `--serie-2` y pasa a **tinta neutra punteada** (`--ink`), que no se confunde con ningún color de modalidad. En el gráfico del torneo no hay línea (no hay acumulado que tenga sentido). |

### Hilo A — Dominio y datos

### `[x] SH-17` · Dominio: estadísticas del torneo por modalidad, categoría y blanco · **TDD**
_(Hecho. **Desvío:** las modalidades van en el orden de `MODALITIES`, como en `resumenDeTarjeta`, no en el de `distribucionDeModalidades` (que ordena por cantidad). Un blanco que nadie tiró queda con `pct: null`. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/shared/src/estadisticasDelTorneo.ts` (nuevo) y su test
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §10 · decisiones 1 y 2
- `estadisticasDelTorneo(blancos, participantes, puntajes)`. Entrada: los blancos del torneo (`index`, `modality`, `arrows`), los participantes (`id`, `category`, `status`) y los puntajes (`participantId`, `targetIndex`, `total`). Sin I/O.
- Salida: `porModalidad` (`modality`, `pct`, `arqueros`), `porCategoriaYModalidad` (`category`, `modality`, `pct`, `arqueros`), `porBlanco` (`index`, `modality`, `pct`, `tiraron`) y `porCategoriaYBlanco` (por categoría, la misma lista). Modalidades en el orden de `distribucionDeModalidades`, categorías en el de `BOW_CATEGORIES`.
- El máximo de cada blanco sale de `maxTargetScore`, nunca de un número escrito a mano.
- Reemplaza a `tournamentStats`, que nadie usa y depende de `innerCount`/`tenCount`: se borra en esta tarea (como `archerCareerStats` en `SH-16`).
**DoD:** tests vistos fallar primero: dos arqueros, 3D y campo → un `%` por modalidad; un ausente no baja el promedio; un blanco que nadie tiró no aparece en `porBlanco` (o aparece con `tiraron: 0` y `pct: null`, a definir en el test); un arquero que no terminó el recorrido no rinde de menos (decisión 1); categoría sin arqueros no aparece; los `%` de un torneo donde todos completaron coinciden con sumar puntos sobre máximos; `DOMAIN_WA.md` §10 «Por torneo» reescrito.

### `[x] SH-18` · Dominio: comparación con el promedio de la categoría · **TDD**
_(Hecho. Se redondea el valor absoluto de la diferencia: medio punto se ve igual arriba que abajo. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/shared/src/estadisticasDelTorneo.ts`, su test
**Referencia:** decisión 9
- `compararConLaCategoria(pctPropio, pctsDeLaCategoria)` → `{ promedio, diferencia, sentido: 'arriba' | 'abajo' | 'igual' | 'unico', arqueros }`. `diferencia` en puntos porcentuales, redondeada a entero con `redondear`.
**DoD:** tests vistos fallar primero: solo en su categoría → `unico`; diferencia de 0,4 → `igual`; el propio arquero cuenta en el promedio; los ausentes no.

### `[x] BE-37` · Estadísticas públicas del torneo · P1
_(Hecho, en `tournamentQueryService.estadisticasPublicas`. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/api/src/routes/publico.ts`, `services/tournamentQueryService.ts` (o `estadisticasService.ts` nuevo), `repositories/scoreRepo.ts`, `participantRepo.ts`
**Referencia:** [`SECURITY.md`](SECURITY.md) §15 · decisión 6
**Depende de:** `SH-17`.
- `GET /api/public/tournaments/:id/estadisticas`. Sólo si `resultadosVisibles(torneo)`; si no, 404 como la tarjeta (no distingue «no existe» de «no publicado»).
- Dos consultas **en paralelo** con proyección mínima (regla 3): participantes del torneo (`_id`, `category`, `status`; nunca la firma) y puntajes (`participantId`, `targetIndex`, `total`). El servicio llama a `estadisticasDelTorneo` (regla 2).
- La respuesta es **sólo agregados**: ningún id de participante, nombre ni puntaje individual. Caché pública de 60 s, como el ranking. `:id` validado con Zod `.strict()` (regla 5).
**DoD:** tests de servicio: torneo no publicado o archivado → 404; la respuesta no trae ids ni nombres (test de lista blanca); un torneo multitarget de fixture da los `%` esperados; dos idas a Mongo, no tres (se cuenta en el test o se documenta); `FUNCTIONAL.md` §5.3 actualizado; `/security-review`.

### `[x] BE-38` · Tarjeta con el promedio de su categoría · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/api/src/services/tarjetaService.ts`, `repositories/participantRepo.ts`
**Depende de:** `SH-18`.
- La tarjeta suma `categoria: { promedioPct, diferencia, sentido, arqueros }`. Los `normalizedPct` de la categoría salen de una consulta (proyección `normalizedPct`, `status`, filtro torneo + categoría) **dentro del `Promise.all` que ya existe**: sin ida a Mongo en serie.
**DoD:** tests de servicio: el promedio de un fixture con tres arqueros de la categoría; un ausente no cuenta; solo en su categoría → `unico`; la lista blanca de la tarjeta sigue igual más el campo nuevo.

### Hilo B — Landing

### `[x] FE-56` · Pestañas compartidas · P1
_(Hecho. **Desvío:** la pestaña elegida va en `--nock-soft`, como ya la tenía el ranking, y no subrayada: es el mismo componente en las dos páginas. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/ui/src/Pestañas.tsx` (nuevo), `landing/src/pages/Ranking.tsx`, test de componente
**Referencia:** [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) · decisión 5
- Un componente de pestañas para la landing, con el patrón de WAI-ARIA: `role="tablist"`/`tab`/`tabpanel`, `aria-selected`, `aria-controls`, foco itinerante (flechas, Inicio, Fin), 44 px (regla 9). Cada pestaña puede llevar un ícono.
- El ranking pasa a usarlo (hoy tiene el suyo): una sola implementación en la landing. WAFA queda como está.
- Ningún color de estaca para la pestaña activa (regla 8): subrayado con el acento.
**DoD:** test de componente: flechas mueven el foco y activan; `Tab` entra a la pestaña activa y sale al panel; tests del ranking verdes sin tocarlos; `DESIGN_SYSTEM.md` documenta el componente.

### `[x] FE-57` · Página del torneo en tres pestañas · P1
_(Hecho. Los tipos del detalle pasaron a `pages/torneo/tipos.ts` y el panel a `pages/torneo/Estadisticas.tsx`. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/landing/src/pages/Tournaments.tsx` (partir en `pages/torneo/` si pasa de ~700 líneas)
**Depende de:** `FE-56`.
**Referencia:** decisiones 3, 4 y 5
- **Puntajes:** los resultados por categoría y la leyenda de anillos.
- **Información:** avisos de en curso y próxima fecha, inscriptos, patrullas y recorrido.
- **Estadísticas:** las donas de hoy (`DeQueEstuvoHecho`) y, si el torneo está publicado, las estadísticas de `FE-60`. El panel se carga **bajo demanda** (`React.lazy`): los gráficos nuevos no pesan en quien sólo mira los puntajes.
- `?vista=` según la decisión 5. Un torneo en curso que se refresca cada tanto no salta de pestaña.
**DoD:** tests de página: publicado abre en «Puntajes»; próxima fecha no tiene «Puntajes» y abre en «Información»; `?vista=estadisticas` abre ahí; `?vista=cualquiercosa` cae en la por defecto; «atrás» desde la tarjeta vuelve a la pestaña; captura a 360 y 1280 px en claro y oscuro; presupuesto de la landing verde.

### `[x] FE-58` · Puntajes: fila entera tocable, con categoría a la vista · P1
_(Hecho. **Desvío:** el resto de la fila navega con un `onClick` (`FilaEnlazada`) en vez de un enlace estirado con `::after`: `position: relative` en un `<tr>` no es confiable, y la fila deja de ser tabla en el celular. Sigue habiendo un solo enlace por fila. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/landing/src/pages/Tournaments.tsx`, `components/ui.tsx` (`Fila`)
**Depende de:** `FE-57`.
- Toda la fila (tarjeta en el celular) abre la tarjeta del arquero. **Un solo enlace por fila**, el del nombre, estirado sobre la fila con un pseudoelemento (`after:absolute after:inset-0` sobre una fila `relative`): un lector de pantalla oye un enlace por arquero, no seis celdas tocables, y no hay elementos interactivos anidados.
- Hover y `:focus-within` marcan la fila entera. El nombre sigue subrayado: se tiene que ver que es un enlace.
- Cada encabezado de categoría lleva su ícono y su color (`ICONO_DE_CATEGORIA`, `COLOR_DE_CATEGORIA`).
**DoD:** test de página: tocar la celda del puntaje navega a la tarjeta; hay un solo enlace por fila; el foco visible abarca la fila; `web-design-guidelines`.

### `[x] FE-59` · Gráfico de barras por blanco, coloreado por modalidad · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/ui/src/GraficoDelRecorrido.tsx`, `grafico-recorrido.test.tsx`, `paleta.ts`
**Referencia:** decisión 10 · [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) (tokens de serie)
- Cada barra toma el color de su modalidad (`COLOR_DE_MODALIDAD`, por tema). El punto pasa a traer la clave de la modalidad, no sólo la etiqueta.
- La línea del acumulado es **opcional** (el gráfico del torneo no la lleva) y pasa a tinta neutra punteada (decisión 10).
- Leyenda arriba con el **ícono y el nombre** de cada modalidad presente: el color nunca va solo. El dato de cada barra en el `title` y en la tabla del `<details>`, como hoy.
- Si el torneo tiene una sola modalidad, una sola leyenda; el gráfico se ve igual que hoy salvo el color.
**DoD:** tests de componente: barras de dos modalidades con dos colores; sin `pctAcumulado` no dibuja línea; la leyenda lista sólo las modalidades presentes; test de contraste de cada color de modalidad contra `--bg` en los dos temas (3:1 para marcas gráficas); la tarjeta del arquero (`FE-51`) sigue verde.

### `[x] FE-60` · Pestaña «Estadísticas» · P1
_(Hecho. **Desvío:** la tabla de categoría por modalidad usa la `Tabla` del proyecto: en el celular es una tarjeta **por categoría** (no por modalidad) con una fila por modalidad. Un solo DOM y sin scroll de costado. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/landing/src/pages/torneo/Estadisticas.tsx` (nuevo, carga bajo demanda)
**Depende de:** `BE-37`, `FE-57`, `FE-59`.
**Referencia:** decisiones 2, 7 y 8
- Se pide `BE-37` al abrir la pestaña. Mientras carga, el estado de carga de la landing; si falla, el mensaje con «Reintentar». Las donas se ven igual (no dependen de ese pedido).
- **1. Cómo le fue al torneo en cada modalidad:** una barra horizontal por modalidad con su ícono, su color y el `%`. Torneo de una sola modalidad: un dato destacado en vez de un gráfico de una barra.
- **2. Qué categoría rindió mejor en cada modalidad:** la tabla de la decisión 7.
- **3. Blancos fáciles y difíciles:** `GraficoDelRecorrido` con el `%` promedio de cada blanco, en orden de blanco (decisión 2), pintado por modalidad. Debajo, el más fácil y el más difícil con su número y modalidad.
- **4. Lo mismo, por categoría:** el selector de la decisión 8 y el mismo gráfico.
- Las donas de hoy, al final de la pestaña.
**DoD:** tests de página contra un fixture de `BE-37`: multitarget muestra las cuatro secciones; una sola modalidad oculta la 2 y muestra la 1 como dato; una sola categoría oculta el selector; error con «Reintentar»; sin scroll horizontal del cuerpo a 320 px (la tabla en su contenedor); captura a 360 y 1280 px en claro y oscuro; `web-design-guidelines`; presupuesto de la landing verde (el chunk no cuenta en el inicial).

### `[x] FE-61` · Información: iconos y colores de modalidad y categoría · P2
_(Hecho. Los inscriptos de una próxima fecha también llevan el chip de su categoría. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/landing/src/pages/Tournaments.tsx` (`DiagramaDelRecorrido`, patrullas, inscriptos, mezcla de modalidades)
**Depende de:** `FE-57`.
- Cada caja del recorrido lleva el ícono de su modalidad y un borde de su color; la mezcla de modalidades del encabezado pasa a `ChipModalidad`.
- En patrullas e inscriptos, la categoría con su ícono (`ChipCategoria` compacto o el ícono junto al nombre). **La estaca sigue con `StakeChip`**: es el único lugar con color de estaca (regla 8).
**DoD:** test de página: cada blanco del diagrama nombra su modalidad con texto además del ícono; captura a 320 px sin desbordes en patrullas de cuatro; `web-design-guidelines`.

### `[x] FE-62` · Tarjeta del arquero: promedio de su categoría y barras por modalidad · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/landing/src/pages/Scorecard.tsx`
**Depende de:** `BE-38`, `FE-59`.
**Referencia:** decisión 9
- Un dato más junto a Puntaje, Porcentaje, 1er anillo, 2do anillo, `X` y `M`: «Promedio de Recurvo · 62%», con el indicador de la decisión 9 debajo («▲ 8 puntos arriba»). La categoría lleva su ícono.
- El gráfico del recorrido pinta cada barra por modalidad (`FE-59`). Sigue en orden de tiro, con la línea del acumulado.
**DoD:** tests de página: arriba, abajo, igual y único en su categoría; el indicador se entiende sin color (texto e ícono); captura a 360 y 1280 px en claro y oscuro.

### Hilo C — Cierre

### `[x] TEST-7` · E2E de la fase
_(Hecho: `e2e/fase-12.spec.ts`, verde en chromium junto con las fases 10 y 11. El punto 3 (próxima fecha sin «Puntajes») quedó en `fase-10.spec.ts`, que ya arma la próxima fecha. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `e2e/fase-12.spec.ts`
1. Torneo multitarget publicado: abre en «Puntajes»; tocar el puntaje de una fila (no el nombre) abre la tarjeta; «atrás» vuelve a «Puntajes».
2. «Estadísticas»: se ven las cuatro secciones y las donas; `?vista=estadisticas` abre ahí directamente; la respuesta de la API no trae ids ni nombres.
3. Próxima fecha: no tiene «Puntajes» y abre en «Información».
4. Tarjeta: el promedio de la categoría con su indicador y las barras con la leyenda de modalidades.

---

# Fase 13 — Landing más clara, estadísticas sin ceros y blancos de campo y 3D descritos · P1

> Pedido del autor, 2026-11-30. Nueve puntos: esqueletos de carga en la landing, textos que expliquen cada sección (con «Más info» para lo largo), los 0 puntos fuera de las estadísticas, un nombre corto para el 1er y 2do anillo, columnas alineadas entre categorías en «Puntajes», documentación para el arquero sobre anillos y `%`, cara y distancia opcionales en los blancos de campo, animal opcional en los de 3D (con un catálogo que gestiona el admin), y «Arqueros y pagos» visible sólo en torneos que cobran. **Las diez decisiones quedaron confirmadas el 2026-11-30.**

### Qué ya existe (relevado el 2026-11-30)

| Pedido | Estado hoy |
|---|---|
| Carga en la landing | Un único `Cargando` de texto («Cargando…», `landing/src/components/ui.tsx:131`), usado en nueve lugares: portada (torneos y ranking), torneos, detalle, estadísticas, ranking, arqueros, ficha y tarjeta. **La app ya tiene el bueno:** `app/src/components/Cargando.tsx` espera 250 ms antes de mostrarse, dice qué carga y dibuja un esqueleto con la forma del contenido (`lista`, `detalle`, `linea`, `pantalla`). No está en `@bal/ui`, así que la landing no lo puede usar. **La lentitud de fondo es la latencia a Mongo** (~190 ms por consulta en producción, regiones distintas): el esqueleto la hace tolerable, no la elimina. |
| Textos de la landing | Portada: `Hero`, `ProximasFechas`, `ComoSeJuega`, `SeccionTorneos`, `RankingDeLaPortada`, `Modalidades`, `Sumate` (`components/portada/`). Páginas: torneos, detalle en tres pestañas, ranking, arqueros, ficha, tarjeta. El único texto plegable es `LeyendaDeAnillos` (un `<details>`); no hay un componente de «Más info». |
| 0 puntos en las estadísticas | Todas las cuentas filtran sólo por `status === 'activo'`: `estadisticasDelTorneo` (`shared/src/estadisticasDelTorneo.ts:98`), `compararConLaCategoria` (`:196`, alimentado por `tarjetaService.ts`) y la ficha histórica (`fichaHistorica.ts`, acumulado y mejor `%` por modalidad). Un arquero activo que no anotó nada entra con 0 % y baja el promedio. |
| Nombre de los anillos | «1er anillo» y «2do anillo» en encabezados de la landing (`Tournaments.tsx:230`, `Scorecard.tsx`, `Archer.tsx`, `torneo/tipos.ts`), en `LeyendaDeAnillos`, en WAFL (`ResultsPage.tsx`) y en tests. Por dentro son `firstRingCount` / `secondRingCount` y no cambian. |
| Columnas de «Puntajes» | Una `Tabla` por categoría (`Tournaments.tsx:224`), con `table-layout` automático: cada tabla reparte el ancho según sus nombres y números, y las columnas no coinciden de una categoría a la siguiente. En el celular cada fila es una tarjeta y el problema no existe. |
| Documentación de `%` y anillos | La leyenda de anillos (plegada) y nada más. Ningún texto dice qué es el `%` de un arquero, el promedio de la categoría, ni qué mide «blancos fáciles y difíciles». |
| Blancos | `TargetConfigSchema` (`shared/src/schemas.ts:162`) y `TargetDoc` (`api/src/db/types.ts:99`): `index`, `modality`, `arrows`, `description`. Nada más. El detalle público pasa `torneo.targets` entero (`tournamentQueryService.ts:158`) y WAFL los guarda en IndexedDB (`offline/db.ts`, `DB_VERSION = 1`) y muestra modalidad y descripción en cada blanco (`CircuitPage.tsx:188`). Un blanco con puntajes queda bloqueado (`tournamentEditService.ts:55`, `blancosBloqueados`). |
| Animales | No existen: ni colección, ni rutas, ni pantalla. |
| «Arqueros y pagos» | El enlace se muestra siempre (`wafa/pages/Tournament.tsx:95`). El torneo ya sabe si cobra: `payment.required` (`PaymentConfigSchema`, `schemas.ts:204`). |

### Decisiones (confirmadas el 2026-11-30)

| # | Pregunta | Decisión |
|---|---|---|
| 1 | ¿Cómo se llaman el 1er y el 2do anillo? | **«Máx» y «2°»**. «Máx»: flechas que valen el máximo del blanco (`X`/`10` en 18 m y aire libre, `6` en campo, `11` en 3D). «2°»: las que valen el valor siguiente (`9`, `5`, `10`). Se descartaron «Y/Z» (el 1er anillo incluye a la `X` y en campo y 3D la letra no existe en la cara), «C1/C2» (el 9 no es «centro») y «A1/A2» (en WAFL, `A` y `B` son las unidades de tiro). La columna de posición sigue siendo `#`, nunca `1°`, para que «2°» no se lea como un puesto. Los nombres internos no cambian. |
| 2 | ¿Dónde no cuenta un arquero con 0 puntos? | **Sólo en las estadísticas**: los `%` del torneo, el promedio de su categoría en la tarjeta y los acumulados de su ficha histórica. En «Puntajes» sigue apareciendo con su 0, y el podio y la liga no cambian (no hay que recalcular rankings publicados). Un 0 en **un blanco** de un arquero que sumó en otros es un dato real y cuenta. |
| 3 | ¿Se edita la cara, la distancia o el animal de un blanco con puntajes? | **Sí**: son descriptivos, no cambian el puntaje ni el máximo. El bloqueo sigue cubriendo modalidad y flechas. |
| 4 | ¿Dónde se ven? | **WAFA, la landing (diagrama del recorrido) y WAFL (en cada blanco)**. |
| 5 | ¿Cómo guarda el blanco su animal? | `animal: { id, nombre }` embebido en el blanco, una copia del nombre. El detalle público y WAFL lo leen sin otra consulta (cada una cuesta ~190 ms) y WAFL lo tiene sin red. Renombrar un animal no reescribe torneos ya creados. |
| 6 | ¿Se borra un animal? | **No, se archiva.** Un archivado no aparece en el selector y sigue en los torneos que lo usan. Sin borrado físico: no hay referencias rotas que cuidar. |
| 7 | ¿Valores por defecto de los campos nuevos? | «Sin indicar» (`null`). Cambiar la modalidad de un blanco borra los campos de la otra. Un campo de una modalidad que no le corresponde (cara en un 3D) es un error de validación, no se ignora en silencio. |
| 8 | ¿Qué pasa en `/wafa/torneos/:id/pagos` si el torneo no cobra? | El enlace no aparece; si se entra por URL, un mensaje «Este torneo no cobra inscripción» con «Volver», no una pantalla vacía. Si el admin desactiva el cobro con pagos ya marcados, los pagos quedan guardados y vuelven a verse al reactivarlo. |
| 9 | ¿Quién aprueba los textos nuevos? | El autor, **antes del merge**: la tarea entrega los textos en una tabla (sección, texto corto, «Más info») en la descripción del PR. Los textos hablan por el club. |
| 10 | ¿Cómo se alinean las columnas entre categorías? | las tablas de una página comparten `table-layout: fixed` y un `<colgroup>` con los mismos anchos (`#`, nombre flexible, columnas numéricas en `ch`). Se descarta juntar todo en una tabla: se perderían los encabezados de categoría como títulos navegables. |

### Hilo A — 0 puntos fuera de las estadísticas

### `[x] SH-19` · Dominio: quién cuenta para las estadísticas · **TDD**
_(Hecho. **Desvíos:** `estadisticasDelTorneo` no suma `total` a los participantes: lo saca de sumar sus puntajes del recorrido, así `BE-37` no cambia. `compararConLaCategoria` recibe al propio arquero (`{ normalizedPct, total }`) en vez de su `%`. En la ficha, un torneo en 0 sigue contando en `torneos`, `temporadas` y `podios`. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/shared/src/estadisticasDelTorneo.ts`, `fichaHistorica.ts`, sus tests
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §10 · decisión 2
- `cuentaParaEstadisticas(p)`: `status === 'activo'` **y** `total > 0`. Un solo predicado, exportado, usado por las tres cuentas; nadie vuelve a escribir el filtro a mano.
- `estadisticasDelTorneo`: los participantes con 0 no entran en ningún `%` (modalidad, categoría, blanco). Los participantes pasan a traer `total`.
- `compararConLaCategoria`: un 0 no entra en el promedio ni en `arqueros`. Si el propio arquero tiene 0, no se lo compara (`sentido: 'sin-puntaje'`, el texto lo decide `FE-64`).
- Ficha histórica: un torneo con 0 no entra en el acumulado, el mejor `%` ni la evolución por modalidad. Sigue en la lista de torneos jugados, porque figura en «Puntajes».
**DoD:** tests vistos fallar primero: un arquero con 0 no baja el `%` de su modalidad ni el de su categoría; un 0 en un blanco de alguien que sumó en otros **sí** cuenta en ese blanco; el promedio de la categoría ignora al de 0; arquero con 0 → `sin-puntaje`; la ficha con un torneo en 0 da el mismo acumulado que sin él; `DOMAIN_WA.md` §10 lo dice.

### `[x] BE-39` · Las tres lecturas usan el predicado · P1
_(Hecho. Sólo la tarjeta cambió de consulta (proyecta `total`); estadísticas y ficha ya le pasaban al dominio lo que necesita. La tarjeta de la landing muestra `sin-puntaje` sin indicador, con un texto provisorio hasta `FE-64`. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/api/src/services/tournamentQueryService.ts` (`estadisticasPublicas`), `tarjetaService.ts`, el servicio de la ficha (`BE-35`), `repositories/participantRepo.ts`
**Depende de:** `SH-19`.
- Las proyecciones suman `total` donde haga falta. Ninguna ida a Mongo nueva ni en serie.
- Sin migración: es una cuenta, no un dato guardado. La caché pública (60 s) se renueva sola.
**DoD:** tests de servicio con un fixture que tiene un arquero activo en 0: estadísticas, tarjeta y ficha no lo cuentan; la lista blanca de cada respuesta sigue igual (salvo `sentido` nuevo); `FUNCTIONAL.md` §5.3.

### Hilo B — Anillos con nombre corto y documentación para el arquero

### `[x] FE-63` · «Máx» y «2°» en todas las pantallas · P1
_(Hecho. WAFA ya no tenía rótulos de anillos (los sacó `FE-54`). Los `Dato` del resumen usan el corto; la leyenda explica los dos. **El tope de la pantalla de elegir rol pasó de 90 a 91 KB** (decisión del autor): estaba en 89,98 y los rótulos, que usa sólo WAFL, caen en el chunk compartido. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/ui/src/anillos.ts` (nuevo), `landing/src/pages/Tournaments.tsx`, `Scorecard.tsx`, `Archer.tsx`, `pages/torneo/tipos.ts`, `components/LeyendaDeAnillos.tsx`, `app/src/wafl/ResultsPage.tsx`, los lugares de WAFA de `FE-54`, tests
**Referencia:** decisión 1
- Un solo lugar con los rótulos: `ROTULO_DE_ANILLO.primero = { corto: 'Máx', largo: 'Flechas al máximo' }`, igual para `segundo`. Ninguna pantalla escribe el texto a mano.
- En las tablas, el encabezado corto dentro de un `<abbr title>` con el largo; en las tarjetas del celular, el largo.
- La leyenda pasa a «¿Qué cuentan Máx y 2°?» y conserva la tabla por modalidad, que sigue saliendo de `tokensDeAnillo`.
**DoD:** `grep` sin «1er anillo» ni «2do anillo» fuera de comentarios y de `docs/BITACORA.md`; tests de landing, WAFL y WAFA verdes con los rótulos nuevos; captura a 360 px sin columnas cortadas; `DOMAIN_WA.md` §1 registra el nombre y por qué.

### `[x] FE-64` · Cómo se leen los números: anillos, `%` y promedios · P1
_(Hecho; **textos aprobados por el autor el 2026-12-01** (decisión 9). **Desvío:** las explicaciones van en `components/Explicaciones.tsx` (son JSX con `MasInfo`), no en `lib/explicaciones.ts`. Máx y 2° no suman otra explicación: la tarjeta y los resultados ya tienen la leyenda. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/components/MasInfo.tsx` (de `FE-66`), `pages/torneo/Estadisticas.tsx`, `Scorecard.tsx`, `Archer.tsx`, `landing/src/lib/explicaciones.ts` (nuevo)
**Depende de:** `FE-63`, `FE-66` (el componente), `SH-19` (el texto del 0).
- Cada número que el arquero puede no entender lleva al lado un «¿Qué es?» plegado (`MasInfo`). Textos en un solo módulo, en lenguaje de club, con un ejemplo concreto:
  - **`%` de un arquero:** «De cada 100 puntos que podía hacer en los blancos que tiró, hizo 62». Por qué se usa (recorridos de largo distinto no se comparan en bruto).
  - **Promedio de la categoría:** quiénes entran (los que sumaron puntos, él incluido) y qué significa «▲ 8 puntos arriba» (puntos porcentuales, no puntos de flecha).
  - **Por modalidad / por blanco:** qué es un blanco «fácil» o «difícil» (el `%` promedio de todos los que lo tiraron).
  - **Máx y 2°:** remite a la leyenda.
  - **Por qué falta alguien:** «Los arqueros sin puntaje no entran en las estadísticas».
- `FUNCTIONAL.md` suma un glosario público con los mismos textos, para que landing y documentación no se contradigan.
**DoD:** tests de página: cada sección de «Estadísticas» y la tarjeta tienen su explicación, plegada por defecto; el texto del `%` incluye el ejemplo; `web-design-guidelines`; el autor revisa los textos (decisión 9).

### Hilo C — Landing: carga, textos y tablas

### `[x] FE-65` · Esqueletos de carga en la landing · P1
_(Hecho. **Desvío:** `tabla` y `tarjetas` no viven dentro de `Cargando` sino en `ui/src/Esqueletos.tsx`, y la landing las pasa por la prop `esqueleto` (envoltorio en `landing/src/components/ui.tsx`): dentro del componente sumaban 0,17 KB al arranque de la PWA, cuya pantalla de elegir rol tenía 0,03 KB de margen. `app/src/components/Cargando.tsx` se borró (la app importa de `@bal/ui`). La verificación encontró `/ranking` en blanco mientras llegaban las temporadas; quedó cubierto. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/ui/src/Cargando.tsx` (movido desde `app/src/components/`), `app/src/components/Cargando.tsx` (reexporta o se borra), los nueve usos de la landing
**Referencia:** [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) §8
- El `Cargando` de la app pasa a `@bal/ui` sin cambiar su comportamiento (demora de 250 ms, texto que dice qué carga, esqueleto oculto al lector, pulso sólo con movimiento permitido). Suma las formas que la landing necesita: `tabla` (filas de puntajes o ranking) y `tarjetas` (torneos, arqueros, próximas fechas).
- Cada uso de la landing elige su forma y su texto: «Cargando los resultados…», no «Cargando…». El esqueleto ocupa el alto aproximado de lo que llega: nada salta al cargar.
- Un refresco periódico (`useRecurso` con `refrescarCadaMs`) **nunca** vuelve a mostrar el esqueleto si ya hay datos.
- Antes de cerrar: medir con DevTools qué secciones tardan más en producción y anotarlo en la bitácora. Si alguna pasa de 1 s con la latencia a Mongo descontada, va a una tarea aparte; esta no la arregla.
**DoD:** test del componente en `@bal/ui` (los de `cargando.test.tsx` mudados, verdes); test de página: con la respuesta demorada se ve el esqueleto con su texto y con datos no; un refresco con datos no lo muestra; presupuestos de la landing (120 KB) y de WAFA (145 KB) verdes; captura a 360 px en claro y oscuro.

### `[x] FE-66` · Textos de la landing y «Más info» · P1
_(Hecho; **textos aprobados por el autor el 2026-12-01** (decisión 9). Las pestañas del torneo, la ficha y la tarjeta no se tocaron: sus explicaciones son `FE-64`. `/ranking` ya tenía su recuadro explicativo con el N real; no se le sumó otro. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/components/MasInfo.tsx` (nuevo), `components/portada/*`, las páginas de la landing
**Referencia:** decisión 9 · skill `frontend-design`
- `MasInfo`: un `<details>` plegado con «Más info» de 44 px (regla 9). El contenido está en el DOM aunque esté plegado (lo leen el buscador y el lector de pantalla). Sin colores de estaca.
- Inventario de secciones con un texto corto que diga **qué es y para qué sirve**, y el resto detrás de «Más info»: hero, «Lo que viene», «Cómo se juega», «Fechas de la temporada», «Ranking de la liga», «Modalidades», «Sumate»; y las páginas de torneos, detalle (cada pestaña), ranking, arqueros, ficha y tarjeta.
- Regla: el texto visible cabe en dos líneas a 360 px; lo que no, va a «Más info».
**DoD:** test del componente (plegado por defecto, se abre con teclado, `aria-expanded` del `summary`); tests de la portada verdes con los textos nuevos; la tabla de textos en el PR aprobada por el autor; `web-design-guidelines`.

### `[x] FE-67` · «Puntajes»: columnas alineadas entre categorías · P2
_(Hecho. Anchos en `rem` de Tailwind (`w-12`, `w-16`, `w-20`) en vez de `ch`: el encabezado es de otra fuente y otro tamaño que las cifras. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/landing/src/components/ui.tsx` (`Tabla`), `pages/Tournaments.tsx`
**Referencia:** decisión 10
- `Tabla` acepta un `<colgroup>` y `table-layout: fixed` (a partir de `sm`; en el celular sigue siendo tarjeta). Las tablas de categorías comparten el mismo: `#` angosta, el nombre se lleva el resto, las numéricas con ancho fijo en `ch` y números `tabular-nums`.
- La columna `X` aparece o no para todo el torneo (ya es así): todas las tablas tienen las mismas columnas.
- Un nombre largo se corta con elipsis y el nombre completo en `title`; nunca empuja las columnas.
**DoD:** test de página: todas las tablas de categoría tienen el mismo `colgroup`; verificación en el navegador a 768 y 1280 px con captura (jsdom no calcula anchos); el ranking, que usa la misma `Tabla`, sin cambios visibles.

### Hilo D — Blancos de campo y 3D descritos

### `[x] SH-20` · Dominio: cara, distancia y animal del blanco · **TDD**
_(Hecho. **Desvío:** el request trae `animalId`, no `animal: { id, nombre }`: el nombre lo escribe el servidor desde el catálogo (decisión 5), así que el esquema de entrada ni lo acepta. El esquema de animales se llama `AnimalInputSchema`. Hasta `BE-41` el servidor valida los tres datos pero no los guarda. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/shared/src/schemas.ts` (`TargetConfigSchema`), `constants.ts`, sus tests
**Referencia:** decisiones 3, 5 y 7
- Constantes: `CARAS_DE_CAMPO` (`triple`, `40`, `60`, `80` con su rótulo: «Triple spot», «40 cm»…) y `TIPOS_DE_DISTANCIA` (`conocida`, `desconocida`).
- El blanco suma tres campos opcionales, `null` por defecto: `cara` y `tipoDeDistancia` (sólo campo) y `animal: { id, nombre }` (sólo 3D). Un campo en una modalidad que no le corresponde es un error de validación con `code`.
- `AnimalSchema` (nombre 1-60, sin espacios al borde) para el catálogo.
- Ninguno entra en el puntaje ni en `maxTargetScore`.
**DoD:** tests vistos fallar primero: cara en un blanco 3D rechazada; animal en un campo rechazado; los tres ausentes es válido (torneos viejos); un valor fuera de la lista rechazado; `DOMAIN_WA.md` describe los campos.

### `[x] BE-40` · Catálogo de animales · P1
_(Hecho. **Desvíos:** archivar y reactivar son `POST /animals/:id/archive` y `/restore`, como las temporadas, en vez de un `PATCH` con `activo`; el `PATCH` sólo renombra. El índice va en `db/indexes.ts` (donde están todos), no en `migraciones.ts`. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/api/src/repositories/animalRepo.ts` (nuevo), `services/animalService.ts` (nuevo), `routes/admin.ts`, `db/migraciones.ts` (índice), tests
**Referencia:** [`SECURITY.md`](SECURITY.md) · decisión 6
**Depende de:** `SH-20`.
- Colección `animals`: `nombre`, `nombreNormalizado` (único, sin tildes ni mayúsculas), `activo`, `createdAt`. Índice único sobre `nombreNormalizado`.
- `GET /api/admin/animals`, `POST` (alta), `PATCH /:id` (renombrar, archivar o reactivar). Sin `DELETE` (decisión 6). Zod `.strict()`, sesión de admin y CSRF como el resto de `/admin`; cada cambio queda en la auditoría.
**DoD:** tests de servicio y ruta: nombre repetido (con otra mayúscula o tilde) → error con `code`; archivar y reactivar; sin sesión → 401; cuerpo con campos de más → 400; `/security-review`.

### `[x] BE-41` · El torneo guarda y expone cara, distancia y animal · P1
_(Hecho. Un animal que se archivó **después** de ponerlo en un blanco se conserva al reenviar el recorrido (sólo se exige activo al elegirlo). `blancosBloqueados` no cambió: `mismoBlanco` ya comparaba sólo modalidad, flechas y descripción. El detalle público y el bundle de WAFL pasan los blancos enteros: no hubo lista blanca que tocar. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/api/src/services/tournamentService.ts`, `tournamentEditService.ts`, `db/types.ts` (`TargetDoc`), tests
**Depende de:** `SH-20`, `BE-40`.
- Al crear o editar el torneo, un `animal.id` tiene que existir y estar activo; el servidor escribe el `nombre` desde la base, nunca el del request (como el monto de un pago).
- `blancosBloqueados` deja editar cara, distancia y animal de un blanco con puntajes (decisión 3); modalidad y flechas siguen bloqueadas.
- El detalle público y la sesión de WAFL ya pasan los blancos enteros: se agregan los campos a sus listas blancas y a sus tests.
- Sin migración: los torneos existentes leen los campos como `null`.
**DoD:** tests: animal inexistente o archivado → error con `code`; el nombre viene de la base aunque el request mande otro; editar el animal de un blanco con puntajes funciona y cambiar sus flechas no; detalle público y sesión de WAFL incluyen los campos; `FUNCTIONAL.md`; `/security-review`.

### `[x] FE-68` · WAFA: sección «Animales» · P1
_(Hecho. **Desvío:** archivar **no** pide confirmación, ni siquiera con el animal en uso: el catálogo no sabe en qué torneos está (cada blanco tiene su copia), y archivar es reversible y no cambia ningún torneo. «Animales» se sumó a `e2e/objetivos-tactiles.spec.ts` en vez de una captura suelta. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/app/src/wafa/pages/Animales.tsx` (nuevo), `WafaApp.tsx` (ruta `/wafa/animales`), `pages/Home.tsx` (enlace), test
**Depende de:** `BE-40`.
- Lista de animales activos y, aparte, los archivados. Alta con un campo, renombrar en el lugar, archivar y reactivar. `Cargando forma="lista"` mientras carga; error con «Reintentar».
- Botones de 44 px (regla 9). Archivar pide confirmación sólo si el animal está en uso en un torneo que no terminó.
**DoD:** test de UI: alta, nombre repetido muestra el error del servidor, archivar lo pasa a la otra lista; captura a 360 px; presupuesto de WAFA verde.

### `[x] FE-69` · WAFA: cara, distancia y animal al crear y editar el recorrido · P1
_(Hecho. **Desvíos:** sin enlace a «Animales» cuando el catálogo está vacío (salir del wizard perdía el borrador): se dice dónde se cargan. «Editar el animal de un blanco bloqueado» no tiene camino en la UI: `EdicionDelRecorrido` sólo aparece sin iniciar (cuando no hay puntajes); el servidor sí lo permite (`BE-41`). La ficha del torneo en WAFA también muestra los datos. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/app/src/wafa/crear/PasoRecorrido.tsx`, `PasoRevision.tsx`, `detalle/EdicionDelRecorrido.tsx`, `wizard.ts`, tests
**Depende de:** `SH-20`, `BE-41`, `FE-68`.
- Blanco de campo: selector de cara (cuatro opciones y «Sin indicar») y de distancia (conocida, desconocida, «Sin indicar»). Blanco 3D: selector de animal con los activos; si no hay ninguno, un enlace a «Animales».
- «Aplicar a todos los blancos de campo» (y «a todos los 3D»): cargar 20 blancos uno por uno con guantes no es razonable.
- Cambiar la modalidad borra los campos de la otra (decisión 7). La revisión los muestra.
- En la edición, un blanco bloqueado deja cambiar estos tres campos y nada más.
**DoD:** tests del wizard (`wizard.test.ts`) y de UI: crear un torneo con un campo «Triple spot · desconocida» y un 3D «Ciervo»; cambiar de campo a 3D borra la cara; «aplicar a todos»; editar el animal de un blanco bloqueado; objetivos de 44 px.

### `[x] FE-70` · Landing y WAFL muestran cara, distancia y animal · P2
_(Hecho. Los textos salen de `datosDelBlanco` en `@bal/shared` (nuevo, con test), así landing y WAFL dicen lo mismo. En WAFL van en el recorrido **y** en la pantalla del blanco, junto a las flechas y la descripción. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/landing/src/pages/Tournaments.tsx` (`DiagramaDelRecorrido`), `app/src/wafl/CircuitPage.tsx`, tests
**Depende de:** `BE-41`.
- Landing: cada caja del recorrido suma, en texto, «Triple spot · distancia desconocida» o «Ciervo». Sin datos, como hoy.
- WAFL: en el encabezado de cada blanco, junto a la modalidad y la descripción. **Se lee de IndexedDB** (regla 6); sin subir `DB_VERSION` (son campos opcionales de un objeto ya guardado). Una sesión vieja sin los campos se ve como hoy. El teclado de scoring no se toca (56 px, regla 9).
**DoD:** tests de página y de WAFL con y sin los campos; captura de WAFL a 360 px con un nombre de animal largo sin empujar el teclado.

### Hilo E — WAFA: pagos

### `[x] FE-71` · «Arqueros y pagos» sólo en torneos que cobran · P2
_(Hecho. La pantalla de pagos ya decía «no cobra inscripción» por URL. **Encontrado:** el servidor marcaba pagos en un torneo gratuito, y un torneo que dejaba de cobrar con el monto guardado seguía recaudando. Los dos quedaron cerrados con test de API. Ver `docs/BITACORA.md`, entrada del 2026-11-30.)_
**Archivos:** `packages/app/src/wafa/pages/Tournament.tsx`, `Payments.tsx`, `pagos-ui.test.tsx`, `torneo-ui.test.tsx`
**Referencia:** decisión 8
- El enlace aparece sólo con `payment.required`. Entrando por URL a un torneo que no cobra: «Este torneo no cobra inscripción» y «Volver».
- Verificar que marcar un pago en un torneo que no cobra lo rechaza el servidor; si no, sumarlo acá con su test de API.
- Revisar que la recaudación de la temporada (`temporadas/Recaudacion.tsx`) no sume torneos que no cobran.
**DoD:** tests de UI: torneo gratuito sin enlace; torneo pago con enlace; URL directa en gratuito muestra el mensaje; desactivar y reactivar el cobro conserva los pagos.

### Hilo F — Cierre

### `[x] TEST-8` · E2E de la fase
_(Hecho: `e2e/fase-13.spec.ts`, tres casos (landing, WAFA y WAFL, pagos), verdes en chromium. El paso 5 da de alta el animal desde la UI y arma el torneo por API: el wizard con los tres datos ya lo cubren los tests de UI de `FE-69`. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `e2e/fase-13.spec.ts`
1. Landing con la API demorada (`page.route`): se ve el esqueleto con su texto y después los datos.
2. «Más info» en la portada se abre y se cierra con teclado.
3. Torneo con un arquero en 0: no baja el promedio de su categoría en la tarjeta de otro arquero ni en «Estadísticas»; sigue en «Puntajes».
4. Encabezados «Máx» y «2°» en «Puntajes» y la leyenda abierta con su tabla.
5. WAFA: alta de un animal; torneo nuevo con un blanco de campo «Triple spot · desconocida» y un 3D con ese animal; la landing y WAFL los muestran.
6. WAFA: torneo gratuito sin «Arqueros y pagos».

---

# Fase 14 — Estadísticas por categoría, letras de la patrulla y edición de un torneo iniciado · P1

> Pedido del autor, 2026-12-01. Cinco puntos: el blanco más fácil y el más difícil de cada categoría, «Ver los datos» con cara de accionable, el promedio de la categoría como línea en el gráfico blanco a blanco de la tarjeta, las letras `A`, `B`, `C` y `D` de cada arquero de la patrulla, y editar la información descriptiva de un torneo que ya no está sin iniciar. **Las decisiones 1-3 las confirmó el autor el 2026-12-01; 4-8 son de diseño y se pueden revisar antes de la tarea que las usa.**

### Qué ya existe (relevado el 2026-12-01)

| Pedido | Estado hoy |
|---|---|
| Fácil y difícil por categoría | La sección «Cada blanco» muestra el más fácil y el más difícil del torneo (`Extremos`, `landing/src/pages/torneo/Estadisticas.tsx:299`). La de «Cada blanco, por categoría» (`PorCategoriaYBlanco`, `:369`) ya recibe los blancos de la categoría elegida (`porCategoriaYBlanco` de `estadisticasDelTorneo`), pero no los extremos. **El dato ya llega**: no hace falta backend. El cálculo del extremo vive en el componente (una regla de dominio fuera de `@bal/shared`, regla 2) y un empate lo gana el primero que aparece. |
| «Ver los datos» | Dos `<details>` con un `summary` de texto plano, sin borde, ícono ni color: `Scorecard.tsx:278` y `torneo/Estadisticas.tsx:317`. No se distingue de un rótulo. `MasInfo` (`FE-66`) es otro `<details>`, con apariencia de enlace subrayado. |
| Promedio de la categoría en el gráfico | `GraficoDelRecorrido` (`@bal/ui`) dibuja barras por modalidad y, si todos los puntos traen `pctAcumulado`, una línea punteada de tinta neutra. La tarjeta (`tarjetaService.ts`) trae el promedio de la categoría **del recorrido entero** (`compararConLaCategoria`), no blanco a blanco. La evolución va en **orden de tiro**, no por número de blanco. |
| Letras de la patrulla | Cada participante guarda `unit` (`A`/`B`, `A` tira primero) y `position` (`izquierda`/`derecha`) (`db/types.ts:238`), derivadas por `patrolling.ts`. WAFL muestra la unidad en cada fila (`TargetPage.tsx:310`); la landing, la posición (`Tournaments.tsx:280`); WAFA, unidad y posición en la tarjeta de patrulla y la credencial. Ninguna pantalla dice `A`, `B`, `C`, `D`. |
| Editar un torneo iniciado | `EDITABLES` (`shared/src/edicion.ts:32`): en proceso, nombre, fecha, descripción, link, pago y blancos (los que tienen puntajes, bloqueados salvo cara, distancia y animal); completado, nombre, fecha y puntajes; publicado, **nada**. `mismoBlanco` (`tournamentEditService.ts:67`) bloquea la descripción de un blanco con puntajes. **WAFL no se entera** de un cambio de blancos hecho después de que la patrulla bajó su sesión: la lee de IndexedDB. |

### Decisiones

| # | Pregunta | Decisión |
|---|---|---|
| 1 | ¿Cómo se llaman las letras y las unidades? | **El arquero es `A`, `B`, `C` o `D`; la unidad pasa a llamarse «turno AB» y «turno CD»** (confirmado 2026-12-01). Así «el arquero B» nunca convive con «la unidad A». Por dentro `unit` sigue siendo `A`/`B`: sin migración ni cambio de esquema. |
| 2 | ¿Cómo se deriva la letra? | `unit A + izquierda = A`, `unit A + derecha = B`, `unit B + izquierda = C`, `unit B + derecha = D`. Una función pura de `@bal/shared`; nadie la escribe a mano. Una unidad de uno es izquierda (ya es así). **La letra es un lugar, no un orden**: una patrulla de tres cuyo primer turno es de un solo arquero queda `A`, `C`, `D` (corregido en `SH-23`: el armado pone primero la unidad de la categoría de menor orden, que puede ser la de uno). Cuando alguien se baja y las posiciones se re-derivan (`DOMAIN_WA.md` §5), las letras las siguen. |
| 3 | ¿Dónde se ven las letras? | **WAFL en cada blanco, WAFA (patrullas, tarjeta de patrulla y credencial impresa) y la landing (patrullas del torneo)** (confirmado 2026-12-01). |
| 4 | ¿Qué se edita con el torneo completado o publicado? | **Sólo lo descriptivo** (confirmado 2026-12-01): nombre, descripción y, de cada blanco, descripción, cara, distancia y animal. Nunca modalidad, flechas, cantidad o número de blancos, fecha, pago ni arqueros. La fecha queda afuera porque ubica al torneo en su temporada y en el orden del ranking. |
| 5 | ¿La descripción de un blanco con puntajes se edita? | **Sí, en todos los estados.** Es texto libre, no cambia el puntaje ni el máximo: entra en la misma bolsa que cara, distancia y animal (amplía la decisión 3 de la Fase 13). `mismoBlanco` pasa a comparar sólo modalidad y flechas. |
| 6 | ¿Quién gana un empate de fácil o difícil? | **El de número de blanco más bajo**, determinista. Con menos de dos blancos tirados, no se muestra (como hoy en la general). Una categoría con un solo arquero también tiene extremos: son los suyos. |
| 7 | ¿Qué promedio dibuja la línea de la categoría? | **El mismo que «Cada blanco, por categoría»** de la pestaña «Estadísticas»: el `%` promedio de los arqueros de su categoría que cuentan para estadísticas (`cuentaParaEstadisticas`, `SH-19`), él incluido. Un blanco que nadie de la categoría tiró corta la línea. Dos pantallas, un número. |
| 8 | ¿Cómo se distingue la línea del promedio de la del acumulado? | Acumulado: tinta neutra punteada (como hoy). Promedio de la categoría: línea continua de `--ink-muted` con un punto por blanco. Ninguna de las dos usa un color de modalidad ni de estaca (regla 8). Cada una en la leyenda con su nombre y una muestra del trazo, no sólo por color. |

### Hilo A — Estadísticas por categoría

### `[x] SH-21` · Dominio: el blanco más fácil y el más difícil · **TDD**
_(Hecho. Vive en `estadisticasDelTorneo.ts`, con `BlancoTirado` exportado. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/shared/src/estadisticasDelTorneo.ts` (o `extremosDelRecorrido.ts` nuevo), sus tests
**Referencia:** [`DOMAIN_WA.md`](DOMAIN_WA.md) §10 · decisión 6
- `extremosDelRecorrido(blancos: readonly PctDeBlanco[])` → `{ facil, dificil } | null`. Ignora los `pct === null`; con menos de dos tirados, `null`; empate → número de blanco más bajo.
- La landing deja de calcularlo (`Extremos` lo importa).
**DoD:** tests vistos fallar primero: dos o más tirados; uno solo → `null`; blancos sin tirar ignorados; empate de fácil y empate de difícil resueltos por número; `DOMAIN_WA.md` §10 lo dice.

### `[x] FE-74` · «Cada blanco, por categoría»: fácil y difícil de la categoría · P1
_(Hecho. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/pages/torneo/Estadisticas.tsx`, `landing.test.tsx`
**Depende de:** `SH-21`, `FE-64` mergeado (toca el mismo archivo).
- Debajo del gráfico de la categoría elegida, el mismo par «El más fácil / El más difícil» que la general, recalculado al cambiar de categoría. Rótulo con la categoría: «El más fácil para Compuesto».
- La general pasa a usar `extremosDelRecorrido`.
- La explicación de `FE-64` («qué es un blanco fácil») ya está en la sección: no se duplica.
**DoD:** test de página: con dos categorías, cada una muestra sus extremos y cambian al tocar el chip; una categoría con un solo blanco tirado no muestra el par; la general sigue igual (`blanco-mas-facil`).

### `[x] FE-75` · «Ver los datos» con cara de accionable · P1
_(Hecho. El ícono de tabla (`IconoTabla`) se sumó a `@bal/ui`. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/components/VerLosDatos.tsx` (nuevo), `pages/Scorecard.tsx`, `pages/torneo/Estadisticas.tsx`, tests
**Referencia:** skill `frontend-design` · [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) · reglas 8 y 9
- Un componente para los tres usos (tarjeta, «Cada blanco», «Cada blanco, por categoría»). Sigue siendo un `<details>` nativo (teclado y lector sin JavaScript), pero el `summary` se ve como **botón secundario**: borde, radio del sistema, ícono de tabla a la izquierda y chevron que gira al abrir; 44 px de alto (regla 9); foco visible; hover.
- El texto cambia con el estado: «Ver los datos en tabla» / «Ocultar la tabla» (con CSS `group-open`, sin estado de React).
- Se distingue de `MasInfo`: «Más info» es texto que se lee (enlace subrayado); «Ver los datos» es una acción (botón). Sin colores de estaca ni de modalidad.
**DoD:** test del componente: plegado por defecto, abre con teclado, la tabla está en el DOM; los tres usos lo usan (`grep` sin `>Ver los datos</summary>`); captura a 360 px en claro y oscuro; `web-design-guidelines`; presupuesto de la landing (120 KB) verde.

### Hilo B — Tarjeta: el promedio de la categoría blanco a blanco

### `[x] SH-22` · Dominio: el promedio de la categoría en cada blanco · **TDD**
_(Hecho. **Desvío:** en vez de extraer la cuenta, `promedioDeCategoriaPorBlanco` llama a `estadisticasDelTorneo` con los de la categoría: una sola fórmula por construcción. La evolución no se arma en el servidor sino en la landing (`resumenDeTarjeta`), así que el emparejamiento por número de blanco es `conPromedioDeCategoria`, que usa la página. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/shared/src/estadisticasDelTorneo.ts`, `resumenDeTarjeta.ts` (o donde se arma `evolucion`), sus tests
**Referencia:** decisión 7 · [`DOMAIN_WA.md`](DOMAIN_WA.md) §10
- Extraer de `estadisticasDelTorneo` el cálculo de «`%` de una categoría por blanco» a una función exportada, que usan las dos pantallas. Nada de una segunda fórmula.
- La evolución de la tarjeta suma `pctCategoria: number | null` a cada punto, emparejado **por número de blanco** (la evolución va en orden de tiro).
**DoD:** tests vistos fallar primero: el número es igual al de `porCategoriaYBlanco` para esa categoría; un arquero con 0 no entra (`SH-19`); un blanco que nadie de la categoría tiró → `null`; con un orden de tiro que arranca en el blanco 7, cada punto lleva el promedio de **su** blanco.

### `[x] BE-42` · La tarjeta trae el promedio de la categoría por blanco · P1
_(Hecho. **Desvío:** la respuesta suma `categoriaPorBlanco: [{ index, pct }]` en vez de un campo en cada punto de `evolucion` (la evolución la arma la landing). Las dos lecturas son las de `estadisticasPublicas`, en el mismo `Promise.all`. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/api/src/services/tarjetaService.ts`, `repositories/scoreRepo.ts`, tests
**Depende de:** `SH-22`.
- Los puntajes de la categoría salen de **una** consulta de los puntajes del torneo (proyección `participantId`, `targetIndex`, `total`) en el mismo `Promise.all` que ya trae a los de su categoría: se cruzan en memoria. Ninguna ida a Mongo en serie (cada una cuesta ~190 ms en producción).
- Lista blanca de la respuesta: suma `pctCategoria` en cada punto de `evolucion`. Nada más.
**DoD:** test de servicio con un fixture de dos categorías: los promedios por blanco son los de la categoría del arquero y no mezclan la otra; un arquero de la categoría con 0 no entra; la respuesta no trae puntajes de otros arqueros; `FUNCTIONAL.md` §5.3.

### `[x] FE-76` · Línea del promedio de la categoría en «Cómo le fue blanco a blanco» · P1
_(Hecho. **Desvío:** la descripción dice «Comparado con Promedio de Recurvo: quedó por arriba en 8 de 12 blancos». A 360 px la tabla con las columnas nuevas no entra: scrollea dentro de su contenedor, no la página. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/ui/src/GraficoDelRecorrido.tsx`, sus tests, `packages/landing/src/pages/Scorecard.tsx`, `landing.test.tsx`
**Depende de:** `BE-42`, `FE-64` mergeado, `FE-75` (la tabla de datos).
- `PuntoDelRecorrido` suma `pctReferencia?: number | null` y el gráfico un `rotuloDeReferencia` («Promedio de Compuesto»). Si algún punto lo trae, se dibuja la segunda línea sobre el mismo eje 0-100 % (nunca otra escala), cortada donde vale `null`. Trazo según la decisión 8.
- Leyenda con las dos líneas. `title` de cada blanco: «Blanco 4 · 3D · 72 % · promedio de Compuesto 65 %».
- Descripción accesible con la lectura que pide el autor: «Quedó por arriba del promedio de su categoría en 8 de 12 blancos».
- «Ver los datos» de la tarjeta suma las columnas «Categoría» y «Diferencia» (▲ / ▼ en puntos de porcentaje, con texto, no sólo flecha).
- Las estadísticas del torneo, que usan el mismo gráfico sin referencia, no cambian.
**DoD:** tests del gráfico: sin `pctReferencia` es idéntico a hoy; con él hay dos trazos y la leyenda los nombra; un `null` corta la línea; la descripción cuenta bien arriba/abajo; test de página de la tarjeta con la columna «Diferencia»; captura a 360 px en claro y oscuro con 20 blancos; presupuesto de la landing verde.

### Hilo C — Letras de la patrulla

### `[x] SH-23` · Dominio: la letra de cada arquero y el nombre del turno · **TDD**
_(Hecho. **Desvío:** la letra es el lugar, no un orden consecutivo: una patrulla de tres puede ser `A`, `C`, `D`. Vive en `letras.ts` (nuevo); el rótulo es «Turno AB» / «Turno CD», con mayúscula porque encabeza. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/shared/src/domain.ts` o `patrolling.ts`, sus tests, `docs/DOMAIN_WA.md` §5, `CLAUDE.md` (terminología)
**Referencia:** decisiones 1 y 2
- `letraDelArquero(unit, position)` → `'A' | 'B' | 'C' | 'D'` y `ROTULO_DE_TURNO` (`A → «turno AB»`, `B → «turno CD»`). Tipos cerrados, sin strings sueltos.
- `DOMAIN_WA.md` §5 explica qué determina la letra (turno de tiro y lado) y la tabla de terminología de `CLAUDE.md` suma «Letra» y registra que en pantalla la unidad se llama «turno».
**DoD:** tests vistos fallar primero: las cuatro combinaciones; una patrulla de 4 armada por `buildPatrols` da `A B C D`; en ninguna patrulla se repite un lugar, tampoco después de una baja (`incorporarArqueros`).

### `[x] FE-77` · WAFL: letra en cada blanco · P1
_(Hecho. La letra sale de `lugarEnLaPatrulla` (`@bal/shared`), que acepta los textos de IndexedDB y no inventa una letra con un dato raro. El cuadro es `LetraDelArquero` en `components/ui.tsx`, compartido con WAFA. Los E2E que elegían la fila por «Unidad A/B» pasan a «Turno AB/CD». Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/app/src/wafl/TargetPage.tsx`, `ArrowRow` (o donde se dibuja la fila), `CircuitPage.tsx` si lista arqueros, tests
**Depende de:** `SH-23`.
- La fila de cada arquero muestra su letra en un distintivo fijo delante del nombre, y «turno AB / CD» reemplaza a «unidad A / B». **Se lee de IndexedDB** (regla 6): `unit` y `position` ya están en el bundle; sin subir `DB_VERSION`.
- La letra no usa colores de estaca (regla 8); la estaca sigue con su chip. El teclado de scoring no se toca (56 px, regla 9).
**DoD:** test de UI con una patrulla de 4 y una de 3; `grep` sin «Unidad A»/«unidad B» en textos de WAFL; captura a 360 px con nombres largos sin empujar el teclado.

### `[x] FE-78` · WAFA: letras en patrullas y credencial · P1
_(Hecho. **Desvíos:** la credencial no lista arqueros y el detalle sólo muestra el avance: la letra va en la tarjeta de patrulla de la distribución, que es también lo que se imprime. «Mover muestra la letra que va a tener» no se hizo: la letra cambia sola al mover. **Encontrado:** el editor partía los turnos siempre de a dos y no respetaba los del armado → `FE-81`. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/app/src/wafa/distribucion/TarjetaDePatrulla.tsx`, `Credencial.tsx`, `detalle/TarjetaDePatrulla.tsx`, `pages/Patrols.tsx`, `pages/Corregir.tsx` si muestra arqueros por patrulla, tests
**Depende de:** `SH-23`.
- Cada arquero con su letra; los arqueros ordenados `A`→`D`; «turno AB / CD» en lugar de «unidad A / B». La credencial impresa la lleva legible en blanco y negro.
- Mover a un arquero de patrulla (`FE-48`) muestra la letra que va a tener en la nueva.
**DoD:** tests de UI de la distribución y la credencial; captura de la credencial impresa (vista de impresión) y a 360 px; objetivos de 44 px; presupuesto de WAFA verde.

### `[x] FE-79` · Landing: letras en las patrullas del torneo · P2
_(Hecho. **Desvío:** la landing no mostraba «izquierda/derecha» (el `position` de `Tournaments.tsx:280` es el puesto del ranking) y el detalle público no mandaba `position`: se sumó a la lista blanca del detalle en proceso y publicado, con test de API. La próxima fecha sigue sin unidad ni lado (`BE-29`, con test que lo exige): ahí no hay letras. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/pages/Tournaments.tsx`, `landing.test.tsx`
**Depende de:** `SH-23`.
- La lista pública de patrullas muestra la letra de cada arquero en lugar de «izquierda/derecha». El detalle público ya pasa `unit` y `position` (`tournamentQueryService.ts:177`): sin cambio de backend; si faltara alguno, se suma a la lista blanca con su test.
**DoD:** test de página con una patrulla de 4 y una de 3; celular sin scroll de costado.

### `[x] FE-81` · WAFA: el editor respeta los turnos del armado · P1
_(Agregada durante `FE-78`, aprobada por el autor el 2026-12-01.)_
**Archivos:** `packages/shared/src/letras.ts` (`cuantosEnElPrimerTurno`), `packages/app/src/wafa/patrullas.ts`, `distribucion/TarjetaDePatrulla.tsx`, tests
**Por qué:** el armado automático puede dejar el primer turno con un solo arquero (patrulla de tres: un recurvo y dos compuestos, o un senior y un escuela). El editor de WAFA partía siempre de a dos: mostraba al recurvo y a un compuesto en el mismo turno, avisaba un `H2` que no existía, al guardar cambiaba los turnos, y con las letras el papel de WAFA decía `A B C` y el teléfono del líder `A C D`.
- El borrador guarda cuántos tiran en el primer turno según el servidor (`enTurnoAB`) y lo olvida al reacomodar esa patrulla.
- Sin ese dato manda `cuantosEnElPrimerTurno` (`@bal/shared`, regla 2): dos de la misma categoría adelante tiran juntos; si no, el primero tira solo; con cuatro, siempre dos.
**DoD:** tests vistos fallar primero: la patrulla de tres del armado se abre con sus turnos, sin violaciones, y se guarda igual; al sacarle a alguien el primer turno se recalcula; dos categorías en una patrulla de dos van en turnos distintos sin aviso; un turno mezclado de verdad (patrulla de cuatro) se sigue avisando.

### Hilo D — Editar la información de un torneo iniciado

### `[x] SH-24` · Dominio: qué es descriptivo en cada estado · **TDD**
_(Hecho en #170. **Desvío:** no hizo falta `camposDescriptivosDeBlanco`: el formulario decide con `camposEditables` y el estado. El error lleva `cambios: [{ index, cambio }]` con `modalidad`, `flechas`, `agregado` o `quitado`. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/shared/src/edicion.ts`, sus tests, `docs/FUNCTIONAL.md` §6.7 y §8
**Referencia:** decisiones 4 y 5
- `EDITABLES`: completado suma `description` y `targets`; publicado pasa a `name`, `description` y `targets`. En proceso no cambia.
- Nueva `exigirRecorridoDescriptivo(antes, despues)`: con el torneo completado o publicado, un pedido de `targets` sólo puede cambiar descripción, cara, distancia y animal. Misma cantidad, mismos números, misma modalidad y flechas; si no → error con `code` (`TARGET_STRUCTURE_LOCKED`) que lista los blancos y qué cambió.
- `camposDescriptivosDeBlanco` exportado: lo usan el servicio y el formulario de WAFA.
**DoD:** tests vistos fallar primero: publicado acepta nombre y descripción y rechaza fecha y pago; completado sigue aceptando puntajes; cambiar la cara de un blanco de un publicado se acepta y cambiar sus flechas, su modalidad o agregar un blanco se rechaza con todos los blancos en el error; `FUNCTIONAL.md` actualizado.

### `[x] BE-43` · El servicio acepta la edición descriptiva · P1
_(Hecho en #170. La estructura se verifica antes de validar los animales contra el catálogo. Ninguna lectura pública guarda una copia del nombre del torneo: la ficha y el ranking lo leen al vuelo. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/api/src/services/tournamentEditService.ts`, tests
**Depende de:** `SH-24`.
- Con el torneo completado o publicado, `targets` pasa por `exigirRecorridoDescriptivo` y por `armarBlancos` (el animal sigue validándose contra el catálogo y el nombre lo escribe el servidor, `BE-41`).
- `mismoBlanco` deja de comparar la descripción (decisión 5): en proceso, un blanco con puntajes acepta descripción, cara, distancia y animal.
- **Ningún cambio descriptivo recalcula nada**: ni puntajes, ni podios, ni el ranking publicado. Verificar que ninguna lectura pública guarda una copia del nombre del torneo (la ficha lo lee al vuelo, `arquerosPublicosService.ts:163`); si alguna lo hiciera, se actualiza en la misma transacción.
- Cada edición queda en la auditoría, como el resto.
**DoD:** tests de servicio: renombrar un publicado y verlo en el detalle público y la ficha; cambiar el animal de un blanco de un publicado; cambiar sus flechas → `TARGET_STRUCTURE_LOCKED` y la base sin cambios; la descripción de un blanco con puntajes en proceso se edita; el ranking de la temporada idéntico antes y después; `/security-review`.

### `[x] FE-80` · WAFA: editar lo descriptivo en cualquier estado · P1
_(Hecho en #170. **Desvíos:** el editor de «datos de los blancos» también se ofrece **en proceso** (el servidor ya lo permitía desde la Fase 13 y no había pantalla); ahí la forma del recorrido queda fija aunque el servidor deje tocar blancos sin puntajes. Los campos deshabilitados de WAFA ahora se ven apagados. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/app/src/wafa/detalle/EdicionDelTorneo.tsx`, `EdicionDelRecorrido.tsx`, `RecorridoDelTorneo.tsx`, tests
**Depende de:** `BE-43`, `FE-69`.
- El formulario sigue leyendo `camposEditables`: en completado y publicado aparecen nombre y descripción, y en el recorrido sólo los campos descriptivos de cada blanco; modalidad y flechas a la vista pero deshabilitadas con el motivo («El torneo ya se jugó»). Reusa los selectores de `FE-69` (incluido «aplicar a todos»).
- Aviso en un torneo en proceso: «Los cambios del recorrido llegan a las patrullas que entren de nuevo; las que ya están en el monte siguen con lo que bajaron». Es la verdad (WAFL lee de IndexedDB) y no vale un refresco forzado a mitad de recorrido (regla 7).
**DoD:** tests de UI: publicado muestra nombre y descripción editables y fecha no; cambiar el animal de un blanco de un publicado y guardar; el error `TARGET_STRUCTURE_LOCKED` del servidor se muestra con los blancos; objetivos de 44 px.

### Hilo E — Cierre

### `[x] TEST-9` · E2E de la fase
_(Hecho en Chromium, con tres escenarios que cubren los cinco puntos. La edición del publicado compara el ranking de la temporada antes y después, y la landing se mira desde un navegador nuevo, porque las lecturas públicas se cachean 60 s. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `e2e/fase-14.spec.ts`
1. «Estadísticas»: cambiar de categoría cambia el más fácil y el más difícil.
2. «Ver los datos» se abre con teclado y muestra la tabla, en la tarjeta y en «Estadísticas».
3. Tarjeta: el gráfico tiene la línea del promedio de su categoría y la tabla la columna «Diferencia».
4. WAFL: una patrulla de 4 muestra `A`, `B`, `C`, `D` y «turno AB / CD» en un blanco; la landing y la credencial de WAFA dicen lo mismo.
5. WAFA: renombrar un torneo publicado y cambiar el animal de un blanco; la landing lo muestra y el ranking no cambia. Cambiar las flechas no se ofrece.

---

# Fase 15 — Arena: dos arqueros cara a cara en un torneo · P1

> Pedido del autor, 2026-12-01. Un módulo nuevo de la landing, **Arena**, para que un arquero compare su torneo con el de un compañero, como las páginas que comparan dos celulares: dos selectores («Arquero A» y «Arquero B») y un botón «Comparar»; todo lo que ya dice la tarjeta de cada uno, en dos columnas, marcando quién quedó arriba en cada fila; pulido para el celular. Se entra desde la página del torneo. **Las decisiones 1-4 las confirmó el autor el 2026-12-01; 5-11 son de diseño y se pueden revisar antes de la tarea que las usa.**

### Qué ya existe (relevado el 2026-12-01)

| Pedido | Estado hoy |
|---|---|
| Los datos de cada arquero | La tarjeta pública (`GET /api/public/tournaments/:id/participants/:pid`, `tarjetaService.ts`) trae, por lista blanca: puntaje y máximo, `normalizedPct`, Máx, 2°, `X`, `M`, la comparación con el promedio de su categoría (`categoria`), el `%` de la categoría en cada blanco (`categoriaPorBlanco`), qué se tiró en cada blanco (`targets`) y las flechas (`rows`). La landing deriva el resto con `resumenDeTarjeta` (`@bal/shared`): resumen general, evolución en orden de tiro y resumen por modalidad. **Sólo existe para torneos publicados** (`resultadosVisibles`). |
| Blanco más fácil y más difícil del arquero | No se muestra en la tarjeta. `extremosDelRecorrido` (`SH-21`, `estadisticasDelTorneo.ts:263`) ya resuelve fácil, difícil y empates sobre cualquier lista de `%` por blanco: sirve tal cual con los blancos de un arquero. |
| Gráficos | `GraficoDelRecorrido` (`@bal/ui`) dibuja **un** arquero: barras por modalidad, acumulado y, desde `FE-76`, una línea de referencia. No dibuja dos arqueros. |
| Los selectores | El detalle público del torneo publicado ya lista a cada participante con `id`, nombre y categoría (`Tournaments.tsx:295` enlaza a su tarjeta). No hace falta otra lectura para armar las listas. |
| Acceso | La página del torneo tiene tres pestañas (`Puntajes`, `Información`, `Estadísticas`, `Tournaments.tsx:360`); la tarjeta vuelve al torneo con un enlace arriba. Ninguna ofrece comparar. |
| Backend | **No hace falta**: una comparación son tres lecturas que ya existen (detalle y dos tarjetas), en paralelo. El cupo público es 120 pedidos por minuto (`RATE_LIMIT_PUBLIC`). Cada tarjeta sigue saliendo por su lista blanca: Arena no expone nada que hoy no sea público. |

### Decisiones

| # | Pregunta | Decisión |
|---|---|---|
| 1 | ¿Qué dos arqueros se pueden comparar? | **Dos distintos, del mismo torneo y de la misma categoría** (confirmado 2026-12-01): tiran desde la misma estaca y el mismo recorrido, así que el puntaje se compara sin vueltas. El selector B lista sólo a los de la categoría de A; si A cambia de categoría, B se vacía. |
| 2 | ¿En qué torneos? | **Sólo publicados** (confirmado 2026-12-01). Es la regla de la tarjeta: nada de números provisorios ni una ruta pública nueva. En un torneo sin publicar no se ofrece el acceso. |
| 3 | ¿Desde dónde se entra? | **Tres accesos** (confirmado 2026-12-01): un botón «Arena» en la página del torneo; «Comparar con…» en la tarjeta de un arquero, que abre Arena con él como A; y un **link compartible** que lleva a los dos arqueros y abre ya comparado. |
| 4 | ¿Hay un veredicto? | **Un marcador, no un ganador** (confirmado 2026-12-01): arriba de todo, «Pérez quedó arriba en 6 de 9 comparaciones» y cuántos blancos ganó cada uno. El puntaje ya dice quién quedó adelante en el torneo. |
| 5 | ¿Hace falta backend? | **No.** La landing pide el detalle y las dos tarjetas en paralelo y compara con funciones de `@bal/shared` (regla 2). Los números que entran a la cuenta ya los derivó el servidor (regla 1): Arena no deriva ningún valor de flecha. Si la página resultara lenta en producción (cada tarjeta son ~5 lecturas a ~190 ms), se evalúa una ruta `arena` que junte las dos en un solo `Promise.all`: es una tarea aparte, con su medición. |
| 6 | ¿Qué es «quedar arriba» en cada fila? | **Más es mejor** en puntaje, `%`, Máx, 2°, `X`, diferencia con el promedio de la categoría, `%` de cada modalidad y `%` de cada blanco. **Menos es mejor** en `M`. En el más fácil y el más difícil se compara su `%`: el más difícil con `%` más alto es «al que menos se le complicó». Igual valor → **empate**, nadie marcado. Una fila que no aplica (sin `X` en el recorrido, modalidad que no hubo) no se muestra ni cuenta en el marcador. La tabla vive en `@bal/shared`, no en el componente. |
| 7 | ¿Cómo se marca quién quedó arriba? | **Nunca sólo con color**: el valor ganador va en negrita, con un `▲` y un fondo neutro del sistema; el empate dice «=». Cada fila tiene texto para el lector de pantalla («Mejor: Pérez»). A los dos arqueros los identifica **el lado**, no un color: A siempre a la izquierda, B a la derecha. Ningún color de estaca (regla 8) ni de modalidad identifica a un arquero; los de modalidad siguen significando modalidad en los gráficos. |
| 8 | ¿«Arquero A» choca con la letra de la patrulla? | Sí: desde `SH-23`, `A`-`D` es el lugar en la patrulla. Por eso **«Arquero A» y «Arquero B» quedan sólo como rótulos de los selectores** (lo pidió el autor) y el resto de la pantalla usa los apellidos. El distintivo de cada columna no reusa `LetraDelArquero`. En código, el lado es `LadoDeArena = 'a' \| 'b'`, nunca `letra`, `unit` ni `position`. |
| 9 | ¿Cómo se emparejan los blancos? | **Por número de blanco**, no por orden de tiro: dos compañeros de categoría pueden haber arrancado en blancos distintos. Un blanco que alguno de los dos no tiró se muestra con «—» y no cuenta para nadie. |
| 10 | ¿Qué pasa con los casos raros? | Una categoría con un solo arquero: el selector B dice «Nadie más en Compuesto» y «Comparar» no se habilita. Un arquero con 0 puntos (`cuentaParaEstadisticas`, `SH-19`) se compara igual; su fila «frente a la categoría» dice «—». Si una de las dos tarjetas falla, la pantalla dice cuál y ofrece reintentar; no muestra media comparación. |
| 11 | ¿Qué guarda la URL? | `/torneos/:id/arena?a=<participantId>&b=<participantId>`. «Comparar» escribe la URL (el «atrás» del navegador vuelve a la comparación anterior); cambiar un selector no compara solo. Un parámetro que no es un id, no es del torneo o rompe la decisión 1 se descarta con un aviso, sin error de página. |

### Hilo A — Dominio

### `[x] SH-25` · Dominio: qué compara Arena y quién quedó arriba · **TDD**
_(Hecho. Vive en `arena.ts`. «Por modalidad» se ordena por `MODALITIES`, como `resumenDeTarjeta`, no por el recorrido. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/shared/src/arena.ts` (nuevo), `arena.test.ts`, `index.ts`, `docs/DOMAIN_WA.md` §10
**Referencia:** decisiones 1, 4, 6 y 10
- `puedenEnfrentarse(a, b)` → `{ ok: true } | { ok: false, code: 'MISMO_ARQUERO' | 'CATEGORIAS_DISTINTAS' }`. Errores tipados, sin strings sueltos.
- `compararEnArena(a, b)`: recibe de cada lado lo que ya sale de la tarjeta y de `resumenDeTarjeta` (resumen general, `categoria`, extremos, por modalidad) y devuelve las secciones con sus filas `{ clave, a, b, mejor: LadoDeArena | 'empate' }`, más el marcador `{ a, b, empates }`. La dirección de cada fila (decisión 6) es una tabla cerrada, no un `if` por fila.
- Los extremos de cada arquero salen de `extremosDelRecorrido` sobre sus propios blancos: ninguna fórmula nueva.
**DoD:** tests vistos fallar primero: más es mejor y `M` al revés; empate exacto; sin `X` la fila no existe ni cuenta; una modalidad que sólo uno tiró no se compara; arquero con 0 → fila de categoría sin ganador; el marcador suma lo de las filas; `puedenEnfrentarse` rechaza mismo id y categorías distintas; `DOMAIN_WA.md` §10 lo dice.

### `[x] SH-26` · Dominio: blanco a blanco · **TDD**
_(Hecho. Vive en `arena.ts`. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/shared/src/arena.ts`, `arena.test.ts`
**Referencia:** decisión 9
- `blancoABlanco(filasA, filasB)` → por número de blanco `{ index, modality, pctA, pctB, diferencia, mejor }`, en el orden del recorrido, y el conteo `{ ganadosA, ganadosB, empates }`.
- Un blanco sin tirar por alguno → `pct` en `null`, `mejor: null`, no cuenta.
**DoD:** tests vistos fallar primero: emparejado por número aunque los dos hayan arrancado en blancos distintos; diferencia en puntos de `%`; empate; blanco sin tirar fuera del conteo; los conteos suman los blancos tirados por los dos.

### Hilo B — Landing

### `[x] FE-82` · Ruta y selectores de Arena · P1
_(Hecho. **Desvíos:** mientras cargan las dos tarjetas se usa el esqueleto `detalle` de `Cargando`, no uno de dos columnas. El tipo de la tarjeta pública pasó a `lib/tarjetaPublica.ts`, compartido con la tarjeta. **Encontrado en el E2E:** con el `<label>` envolviendo al `<select>`, el nombre accesible sumaba el texto de las opciones; ahora el label va al lado. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/pages/Arena.tsx` (nuevo), `App.tsx`, `arena.test.tsx` (nuevo)
**Depende de:** `SH-25`.
- Ruta `/torneos/:id/arena`, **cargada con `lazy`**, como la pestaña de estadísticas: la portada no paga el peso de Arena (presupuesto de la landing, 120 KB).
- Lee el detalle del torneo. Sin publicar → «Arena se abre cuando el torneo está publicado» y un enlace al torneo (decisión 2).
- Dos `<select>` nativos con su `<label>`: «Arquero A» (todos, agrupados por categoría con `optgroup`, en el orden de `CATEGORY_INFO`) y «Arquero B» (los de la categoría de A menos A). Botón «Comparar», deshabilitado hasta que `puedenEnfrentarse` dé `ok`. Todo de 44 px (regla 9). En el celular, apilados a lo ancho; desde `sm`, en una fila.
- Estado en la URL según la decisión 11, con `useSearchParams`; un parámetro descartado se avisa con un texto, no con un error.
- Las dos tarjetas se piden en paralelo (`Promise.all` de dos `useRecurso` o un hook `useArena`); mientras cargan, el esqueleto `Cargando` (`FE-65`) con la forma de dos columnas.
**DoD:** tests de página: sin publicar no ofrece comparar; B se filtra por la categoría de A y se vacía al cambiar A de categoría; categoría con un solo arquero; «Comparar» escribe `?a=&b=`; abrir con la URL ya compara; un `b` de otra categoría se descarta con aviso; un id inválido no rompe; una tarjeta que falla muestra cuál y reintentar. Presupuesto de la landing verde.

### `[x] FE-83` · La comparación en dos columnas · P1
_(Hecho. **Desvío de la decisión 7:** en lugar de un `▲` junto al valor, una flecha sobre el eje apunta al que quedó arriba, y su valor va en negrita sobre `--nock-soft`. Ver `docs/DESIGN_SYSTEM.md` §6.10 y `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/pages/arena/Comparacion.tsx` (nuevo), `components/FilaDeArena.tsx` (nuevo), tests, `docs/DESIGN_SYSTEM.md` (patrón nuevo)
**Depende de:** `FE-82`, `SH-25`.
**Referencia:** skill `frontend-design` · decisiones 4, 7 y 8 · reglas 8 y 9
- **Cabecera de los dos**, pegada arriba al hacer scroll (`position: sticky`, con el `safe-area`): apellido y nombre de cada uno, partido en dos renglones si no entra (nunca cortado con «…» si es lo único que los distingue), su chip de categoría una sola vez al medio. Debajo, el **marcador** de la decisión 4.
- **Una fila por dato**, con la misma grilla en todas las secciones: el rótulo arriba, a todo el ancho y centrado; abajo, el valor de A a la izquierda y el de B a la derecha (`grid-cols-2`), números con `tabular-nums`. Así el rótulo nunca le roba ancho a los números: a 360 px cada valor tiene ~150 px.
- Secciones, en este orden: **Resumen** (puntaje, `%`, Máx, 2°, `X`, `M`), **Frente a su categoría** (la diferencia con el promedio, con el texto de `FE-62`), **El más fácil y el más difícil** (número de blanco, qué se tiró y su `%`), **Por modalidad** (si hubo más de una).
- Marca de quién quedó arriba según la decisión 7. Las explicaciones de `FE-64` (qué es el `%`, el promedio de la categoría, Máx y 2°) se reusan plegadas, una vez, no por columna.
- `DESIGN_SYSTEM.md` suma el patrón «comparación en dos columnas» (grilla, marca de ganador, empate, lado como identidad) para que no se reinvente.
**DoD:** test de componente con dos arqueros: cada fila marca al que corresponde, empate sin marca, sin `X` no hay fila; el marcador coincide con `compararEnArena`; el lector de pantalla lee «Mejor: …» en cada fila; **captura a 360 px y a 320 px** en claro y oscuro con dos apellidos largos, sin scroll de costado (`scrollWidth` ≤ ancho); escritorio con un ancho máximo legible; `web-design-guidelines`.

### `[x] FE-84` · Gráfico enfrentado blanco a blanco · P1
_(Hecho. La diferencia de la tabla dice «13.63 a favor de Pérez», con palabras. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/pages/arena/BlancoABlanco.tsx` (nuevo), tests
**Depende de:** `SH-26`, `FE-83`, `FE-75` (la tabla de datos).
- Un **gráfico enfrentado** (barras desde un eje central): una fila por blanco con su número al medio, la barra de A creciendo hacia la izquierda y la de B hacia la derecha, en la misma escala 0-100 %. Sigue la grilla de dos columnas de `FE-83`, así que se lee igual en el celular que en escritorio, y 20 blancos son 20 filas, no 20 barras apretadas.
- Las barras llevan el color de **su modalidad** (lo que ya significa en el resto de la landing); el lado dice de quién es. El blanco ganado se marca con la decisión 7 y el sin tirar con «—».
- Arriba, el conteo de `SH-26`: «Pérez ganó 8 blancos, Gómez 3, 1 empate». Descripción accesible con ese texto.
- «Ver los datos» (`VerLosDatos`, `FE-75`): tabla con blanco, qué se tiró, `%` de cada uno y diferencia (▲ / ▼ con texto, no sólo flecha). La tabla scrollea dentro de su contenedor, no la página.
**DoD:** tests: emparejado por número con inicios distintos; blanco sin tirar; conteo correcto; la tabla trae una fila por blanco; captura a 360 px con 20 blancos en claro y oscuro; presupuesto de la landing verde.

### `[x] FE-85` · Accesos a Arena y link compartible · P1
_(Hecho. El botón del torneo aparece con al menos dos arqueros en los resultados. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/pages/Tournaments.tsx`, `pages/Scorecard.tsx`, `pages/Arena.tsx`, tests
**Depende de:** `FE-82`.
- **Torneo:** un botón secundario «Arena · comparar dos arqueros» en la cabecera de la página, sólo con el torneo publicado (decisión 2). Fuera de las pestañas: Arena es otra página, no una vista del torneo.
- **Tarjeta:** «Comparar con…» junto al nombre, que abre `/torneos/:id/arena?a=<este>` con B por elegir.
- **Compartir:** en Arena, con los dos elegidos, «Compartir esta comparación» usa `navigator.share` si existe y, si no, copia el link al portapapeles con un aviso «Link copiado». `useTituloDePagina` pone «Pérez vs. Gómez · <torneo>» para que el link se lea bien al pegarlo.
- Los tres de 44 px, con foco visible.
**DoD:** tests: el botón del torneo sólo con resultados publicados; «Comparar con…» lleva `a`; compartir llama a `share` o al portapapeles según lo que haya; el título de la pestaña; captura a 360 px de la cabecera del torneo sin empujar las pestañas.

### `[x] FE-86` · «La carrera»: el acumulado de los dos · P2
_(Hecho. La cuenta es `laCarrera` (`@bal/shared`, TDD). Con muchos blancos, el eje rotula uno de cada cinco. Se sumó una tabla en «Ver los datos». Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/pages/arena/LaCarrera.tsx` (nuevo), tests
**Depende de:** `FE-84`.
- Dos líneas del `%` acumulado sobre el mismo eje 0-100 %, **por blancos tirados** (1.º, 2.º, …), no por número de blanco: es la cuenta de cómo iba cada uno a esa altura de su recorrido, aunque hayan arrancado en blancos distintos. Sale de la `evolucion` de `resumenDeTarjeta` de cada uno.
- Una línea continua y una punteada, cada una nombrada en la leyenda con su apellido y una muestra del trazo, ninguna con colores de estaca ni de modalidad (decisión 7). El último punto de cada una coincide con su `%` general.
- Descripción accesible: «Pérez fue adelante en 14 de 20 blancos».
**DoD:** tests: el último punto es el `%` general; la descripción cuenta bien; captura a 360 px en claro y oscuro.

### `[x] FE-87` · Flechas lado a lado · P2
_(Hecho. `CajaDeFlecha` pasó a `components/CajaDeFlecha.tsx`, compartida con la tarjeta, y `VerLosDatos` acepta otro texto. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `packages/landing/src/pages/arena/FlechasLadoALado.tsx` (nuevo), tests
**Depende de:** `FE-83`.
- Plegado por defecto: por cada blanco, las flechas de A y de B en las dos columnas, con el total de cada uno y la marca del que ganó ese blanco. Reusa el dibujo de las flechas de la tarjeta (`Blanco` de `Scorecard.tsx`, extraído a un componente compartido si hace falta).
- Con seis flechas de aire libre por lado no puede romper la columna: las flechas se parten en renglones.
**DoD:** test con un blanco de 3 y uno de 6 flechas; captura a 360 px sin scroll de costado.

### Hilo C — Cierre

### `[x] TEST-10` · E2E de la fase y documentación
_(Hecho en Chromium a 360 y 320 px, en claro y oscuro. Falta correrlo en iPhone SE y Pixel 5. Ver `docs/BITACORA.md`, entrada del 2026-12-01.)_
**Archivos:** `e2e/fase-15.spec.ts`, `docs/FUNCTIONAL.md` (§5.6 nueva: Arena)
1. Desde la página de un torneo publicado, «Arena» → elegir A, B se filtra por su categoría → «Comparar» → la URL lleva `a` y `b`.
2. Recargar esa URL abre la misma comparación.
3. Cada fila del resumen marca a quien corresponde; el marcador coincide con la tarjeta de cada uno.
4. Desde la tarjeta de un arquero, «Comparar con…» abre Arena con él como A.
5. A 360 px (iPhone SE y Pixel 5): sin scroll de costado, la cabecera de los dos queda arriba al bajar.
6. Un torneo sin publicar no ofrece Arena.
- `FUNCTIONAL.md` §5.6 describe la pantalla, los accesos y las decisiones 1, 2, 6 y 9.

---

# Fase 16 — Hándicap v1 · P1

> Pedido del autor, 2026-12-22. Una página nueva de la landing, `/handicap`, con el hándicap de cada arquero, una explicación para cualquier edad y otra con todas las cuentas. **Módulo removible:** se prende con `HANDICAP_SISTEMAS` y se borra sin migrar datos. Las decisiones, las reglas y el detalle de cada tarea están en [`handicap/PLAN_HANDICAP_V1.md`](handicap/PLAN_HANDICAP_V1.md); el porqué, en [`handicap/INVESTIGACION_HANDICAP_V1.md`](handicap/INVESTIGACION_HANDICAP_V1.md).

- `[x] INF-8` · Rama y registro
- `[x] SH-27` · Dominio: el cálculo · **TDD** ⭐
- `[x] BE-44` · Ruta pública e interruptor
- `[x] FE-90` · La página, la explicación y los accesos ⭐
- `[x] FE-91` · Las tablas
- `[x] TEST-11` · Módulo removible, E2E y documentación
- `[x] SH-28` · Para tener puesto, haber tirado las modalidades que dan la mitad de los puntos · **TDD**
- `[x] BE-45` · Ruta del hándicap de un arquero
- `[x] FE-92` · Qué le falta a cada uno, y «Qué hace falta» en detalle
- `[x] FE-93` · El hándicap en la ficha del arquero
- `[x] FE-94` · El documento con todas las cuentas (PDF) y su botón
- `[x] FE-95` · El acceso desde la portada en el celular

---

## Sueltas

### `[x] FE-55` · Actualizar la app: progreso a la vista y confirmación al volver · P1
**Archivos:** `packages/app/src/components/AvisoDeVersion.tsx`, `registroDeVersion.tsx`, `progresoDeActualizacion.ts` (nuevo), `version.test.tsx`
**Referencia:** [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) §8 · regla 7
**Por qué:** al tocar «Actualizar» la barra desaparece y la recarga llega en menos de un segundo (o no llega). El usuario inexperto no sabe si se actualizó.
- La barra sigue siendo barra (`role="status"`, `z-10`, nunca un modal). Tras «Actualizar» los botones se reemplazan por un `role="progressbar"` de 0 a 100 % con el número a la vista, en ~2,5 s. Texto: «Instalando la versión nueva… Tus puntajes quedan guardados».
- **`updateServiceWorker(true)` se llama al llegar a 100 %, no antes.** El service worker nuevo ya está instalado en `waiting` cuando aparece el aviso: la barra cubre la activación y nunca queda cortada por la recarga.
- Antes de recargar se deja una marca en `sessionStorage`; al arrancar se lee, se borra y la barra dice «App actualizada» unos segundos. Es la respuesta real a «¿se actualizó?».
- Si a los 8 s de pedirlo no recargó: «No se pudo terminar» y «Reintentar» (`location.reload()`).
- `prefers-reduced-motion`: sin transición, el número avanza igual. El lector anuncia el inicio y el final, no cada %. El relleno usa el acento, nunca un color de estaca (regla 8).
**DoD:** tests con reloj falso: no actualiza antes de 100 % y después lo hace una sola vez con `true`; el progreso nunca baja ni pasa de 100; «Reintentar» a los 8 s; la marca muestra «App actualizada» y se borra; `sessionStorage` que tira no rompe nada; los tests actuales del aviso siguen verdes; presupuesto de WAFA (141) verde.

### `[x] FE-72` · Paleta del club · P1
**Archivos:** `packages/ui/styles/tokens.css`, `packages/ui/src/{contraste.test.ts,paleta.test.ts,marca.test.tsx,Logo.tsx,AnillosDeFondo.tsx,tema.ts}`, `packages/ui/assets/liga.svg` y sus copias `packages/app/public/icon.svg` y `packages/landing/public/favicon.svg`, `packages/{app,landing}/index.html`, `packages/{app,landing}/public/theme-init.js`, `packages/app/vite.config.ts`, `scripts/imagenes.mjs`, `docs/DESIGN_SYSTEM.md`
**Referencia:** [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) §1 y §2.1 · regla 8
**Pedido:** que la app use los colores del Círculo Bahiense de Arquería, medidos en su logo: verde `#029946`, celeste `#07a3e4`, lima `#c4da7d`, negro `#2b2a29`.
- Los tokens cambian de valor y no de nombre (`--nock` sigue siendo la acción primaria). Verde brillante con tinta oscura (AAA); el celeste sólo en la banda `monte` (token nuevo `--monte-ring`) y en el logo; el lima es `--ok`.
- El rojo y el amarillo del escudo no se usan (regla 8). El celeste va corrido de 198° a 191°: el exacto queda a 21° del azul de estaca y el mínimo es 25°.
- La marca de la Liga conserva su geometría y cambia de colores; el fondo (`bg`) de la barra del navegador y del manifest sigue a los tokens.
**DoD:** `contraste.test.ts` con los valores de producción nuevos, el par `nock`/`monte` y el bloque «la paleta del club y la regla 8» (tonos a 25° o más de las estacas; `ok` y `nock-text` a 25° o más entre sí; verde y celeste cerca de los del club), visto fallar antes de tocar `tokens.css`; `DESIGN_SYSTEM.md` con los valores y contrastes reales; presupuesto de la pantalla de elegir rol sin crecer. _(Hecho. Los PNG de íconos, regenerados. E2E completo verde.)_

### `[x] FE-73` · El rojo y el escudo del club · P1
**Archivos:** `packages/ui/styles/tokens.css`, `packages/ui/src/{Logo.tsx,marca.test.tsx,rojo-del-club.test.ts,escudo-cba.test.ts}`, `packages/ui/assets/liga.svg` y sus copias e íconos, `packages/landing/src/components/portada/Hero.tsx`, `packages/app/src/{App.tsx,wafl/LoginPage.tsx,wafa/pages/Login.tsx}`
**Referencia:** [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) §2.1.0 y §2.2 · regla 8
**Pedido:** que la app lleve los tres colores de la camiseta (verde, blanco y rojo) y el escudo del club.
- **Excepción acotada a la regla 8, confirmada por el autor (2026-12-01):** el rojo `#e41d23` va sólo en el centro del logo de la Liga y en el ribete al pie de la banda `monte` (hero y puerta). Reemplaza, en el logo, al celeste y al centro verde de `FE-72`.
- La foto del hero muestra un blanco con los colores reglamentarios, pesa menos de 150 KB y sale de `scripts/imagenes.mjs`.
- El escudo va en el hero, la puerta y los dos logins, sobre placa blanca y junto al nombre del club. No en el encabezado de la landing (decisión anterior, con test).
**DoD:** `rojo-del-club.test.ts` y `escudo-cba.test.ts` recorren el código y fallan si el rojo o el escudo aparecen en otro lugar, vistos fallar; pantalla de elegir rol ≤ 90 KB; el escudo se ve sin señal. _(Implementado. El autor confirmó la excepción a la regla 8 el 2026-12-01. Ver `docs/BITACORA.md`.)_

### `[x] FE-88` · Los filtros de las listas se recuerdan al volver · P1
**Archivos:** `packages/ui/src/filtroRecordado.ts` (nuevo), `packages/landing/src/pages/{Archers,Ranking}.tsx`, `landing/src/components/portada/RankingDeLaPortada.tsx`, `landing/src/pages/torneo/Estadisticas.tsx`, `packages/app/src/wafa/padron/usePadron.ts`, `wafa/pages/{Home,Ranking}.tsx`, `wafa/ranking/useRanking.ts`
**Pedido:** en una lista (por ejemplo «Arqueros») se elige una categoría, se abre un arquero y al volver el filtro estaba borrado. Tiene que mantenerse, en la landing y en la app, y en cualquier otro lugar donde pase lo mismo.
- `useFiltroRecordado` en `@bal/ui`: el valor vive en `sessionStorage` (por pestaña) y se valida al leerlo; uno inválido o sin almacenamiento vuelve al inicial.
- Landing: búsqueda y categoría de «Arqueros», vista del ranking, categoría del ranking de la portada y categoría de «Cada blanco, por categoría» (por torneo). La temporada del ranking ya estaba en la URL.
- WAFA: los cinco filtros del padrón, «Ver archivados» del inicio, y temporada y vista del ranking. Una temporada recordada que sigue existiendo no se pisa con la más reciente.
- Fuera, a propósito: el buscador de `SelectorDeArqueros` (un selector, no una lista), el arquero elegido en «Corregir», la modalidad del gráfico de la ficha y WAFL.
**DoD:** un test por pantalla que remonta la lista y exige el filtro, visto fallar sin el cambio; tests del hook (valor inválido, almacenamiento que tira, claves independientes); paso E2E en `fase-11.spec.ts` (categoría, ficha, «← Arqueros»). _(Hecho.)_

### `[x] FE-89` · El Atrás del celular no desloguea · P0
**Archivos:** `packages/app/src/components/sesionActiva.ts` (nuevo), `packages/app/src/App.tsx`, `packages/app/src/wafl/WaflApp.tsx`, `packages/app/src/wafa/WafaApp.tsx`, `packages/app/src/components/useSalidaBloqueada.ts`
**Referencia:** [`BITACORA.md`](BITACORA.md), «Salir de la app sólo a propósito» (2026-08-17) · [`FUNCTIONAL.md`](FUNCTIONAL.md) §7
**Pedido:** en el celular, volver atrás con el botón del sistema desloguea.
- **Causa:** `useSalidaBloqueada` empuja una entrada centinela con `pushState`, pero Chrome marca como salteables las entradas agregadas sin un gesto del usuario: el Atrás del sistema puede caer en la puerta `/app/`. Eso desmonta la app, y WAFL guardaba la sesión del líder sólo en un `useState`: volvía el login. WAFA no pierde la sesión (cookie), pero dejaba al admin en la puerta; además su bloqueo nunca se activaba: comparaba la ruta contra `/`, y montada bajo `/wafa/*` la ruta es `/wafa`.
- **Arreglo:** salir deja de ser un problema. La puerta, con una sesión abierta en la página, manda de vuelta a esa app (`sesionActiva.ts`, en memoria del módulo), y WAFL conserva la sesión aunque se desmonte. «Cerrar sesión» borra las dos cosas. Recargar o cerrar la app se comporta como antes.
**DoD:** test de WAFA montada bajo `/wafa/*` que bloquea Atrás en la raíz y no en una pantalla interna; tests de la puerta con y sin sesión, de WAFL que sobrevive a desmontarse y olvida al cerrar sesión, y de WAFA que marca y desmarca, vistos fallar; E2E `atras-del-sistema.spec.ts` (líder y admin), que falla sin la redirección. _(Hecho. No se reprodujo en un Android real.)_

---

## Orden recomendado de ejecución

**Camino crítico** — lo que sostiene todo lo demás:

```
INF-1 → INF-2 → SH-1 → SH-2 → SH-3 → BE-1 → BE-2 → BE-5 → BE-8 → BE-9 → BE-10
   → FE-1 → FE-2 → FE-4 → FE-5 → FE-6 → BE-11 → FE-8 → TEST-1
```

**En paralelo, sin bloquear el camino crítico:**
- `SH-4`, `SH-5`, `SH-6`, `SH-7` — apenas termine `SH-2`.
- `BE-3`, `BE-4`, `BE-6`, `BE-7` — apenas termine `BE-2`.
- `FE-3`, `FE-9`..`FE-16` (WAFA) — apenas termine `FE-1`.
- `BE-12`, `BE-13`, `FE-17`..`FE-20` (landing) — después de `BE-11`.
- `INF-3`, `INF-5` — en cualquier momento después de `INF-2`.
- Fase 8 (`SH-8`..`TEST-3`) — independiente del resto, sobre un sistema ya en producción. Orden interno: `SH-8` → `SH-9` → `SH-10` → `BE-18` → `BE-19` → `BE-20` → `BE-22` → `BE-21` → `FE-27`/`FE-29`/`FE-30` → `FE-28` → `TEST-3`.
- Fase 9 (`SH-11`..`TEST-4`) — decisiones confirmadas el 2026-11-10. Tres hilos independientes entre sí:
  - Edición y corrección: `SH-11` → `BE-24` → `FE-32`/`FE-33` → `BE-25` → `FE-34`. `BE-25` es la tarea delicada de la fase (escribe puntajes por fuera del sync): se le da el tiempo de un ⭐.
  - Archivo: `BE-26` → `FE-35` (necesita `SH-11` para `puedeArchivar`).
  - Pre-inscripción y próximas fechas: `BE-27` → `BE-28` → `FE-36`/`FE-38`.
  - Sueltas: `FE-37` en cualquier momento. `FE-39` (fix, no depende de ninguna decisión) **antes que `FE-32`**, porque `FE-32` reusa los pasos del wizard. `TEST-4` al final.

- Fase 10 (`FE-41`..`TEST-5`) — decisiones confirmadas el 2026-11-16. **Antes del próximo torneo:** `FE-45` (teclado) y `FE-44` (finalizar), los dos de WAFL. Después, hilos independientes:
  - Landing: `FE-41` → `FE-42` → `BE-29` → `FE-43`. `BE-29` actualiza `FUNCTIONAL.md` §5.3 y §8 (decisión 1).
  - Patrullas: `FE-46` (suelta) · `BE-30` → `FE-47` · `SH-12` → `BE-31` → `FE-48`.
  - `TEST-5` al final.

- Fase 11 (`SH-13`..`BE-36`) — decisiones 1-4 confirmadas el 2026-11-29; 5-10 se confirman antes de la tarea que las usa. **Los datos van primero:** sin el backfill, las columnas nuevas muestran ceros.
  - Datos: `SH-13` → `SH-14` → `BE-32` (⭐: toca la transacción del puntaje; correr el backfill con backup y fuera de un día de torneo) → `BE-33`.
  - Tarjeta: `SH-15` (en paralelo con `SH-14`) → `FE-49` → `FE-50` → `FE-51`.
  - Arqueros: `SH-16` → `BE-34` → `BE-35` → `FE-52` → `FE-53`.
  - `FE-54` cuando esté `SH-14`. `TEST-6` al final. `BE-36` después de un torneo jugado con todo esto en producción.

- Fase 12 (`SH-17`..`TEST-7`) — decisiones confirmadas el 2026-11-30. Sin migraciones ni cambios de esquema: se puede deployar cualquier día que no sea de torneo.
  - Pestañas: `FE-56` → `FE-57` → `FE-58` y `FE-61` (las dos sueltas una vez que existe la pestaña). No dependen del backend: se pueden mergear antes que las estadísticas.
  - Estadísticas: `SH-17` → `BE-37` → `FE-60`. `FE-59` en paralelo con `SH-17`.
  - Tarjeta: `SH-18` → `BE-38` → `FE-62` (necesita `FE-59`).
  - `TEST-7` al final.

- Fase 13 (`SH-19`..`TEST-8`) — decisiones confirmadas el 2026-11-30. Cinco hilos independientes entre sí:
  - Ceros: `SH-19` → `BE-39`. Sin migración; cambia números ya publicados de «Estadísticas» y de la tarjeta (avisar al club).
  - Anillos y ayuda: `FE-63` → `FE-64` (necesita `MasInfo` de `FE-66` y el texto del 0 de `SH-19`).
  - Landing: `FE-65`, `FE-66` y `FE-67`, sueltas. `FE-65` primero: es lo que más se nota.
  - Blancos: `SH-20` → `BE-40` → `BE-41` → `FE-68` → `FE-69`; `FE-70` cuando esté `BE-41`. `BE-40` crea una colección y un índice: deploy fuera de un día de torneo.
  - `FE-71` en cualquier momento.
  - `TEST-8` al final.

- Fase 14 (`SH-21`..`TEST-9`) — decisiones 1-4 confirmadas el 2026-12-01. **Antes de arrancar los hilos A y B, mergear `FE-64`**: toca `Estadisticas.tsx` y `Scorecard.tsx`. Sin migraciones: se puede deployar cualquier día que no sea de torneo.
  - Estadísticas: `SH-21` → `FE-74`. `FE-75` suelta, antes que `FE-76`.
  - Tarjeta: `SH-22` → `BE-42` → `FE-76`.
  - Letras: `SH-23` → `FE-77`, `FE-78` y `FE-79` (independientes entre sí). `FE-77` primero: es lo que se usa en el monte.
  - Edición: `SH-24` → `BE-43` → `FE-80`. `BE-43` cambia qué acepta el servidor en un publicado: `/security-review` antes del merge.
  - `TEST-9` al final.

- Fase 15 (`SH-25`..`TEST-10`) — decisiones 1-4 confirmadas el 2026-12-01. **Sólo landing y `@bal/shared`**: sin backend, sin migraciones; se puede deployar cualquier día.
  - Dominio: `SH-25` → `SH-26`.
  - Pantalla: `FE-82` → `FE-83` → `FE-84`. `FE-85` apenas esté `FE-82` (el link compartible necesita la ruta). `FE-86` y `FE-87` (P2) al final, independientes entre sí.
  - `TEST-10` al final, con `FUNCTIONAL.md` §5.6.

**Cuatro tareas mandan sobre el resto:** `SH-3` (patrullas), `BE-10` (sync), `FE-2` (offline) y `FE-6` (teclado). Son las que definen si la app funciona el día del torneo. Se les da el tiempo que pidan y se cubren con tests antes de construir nada encima.

---

## Definición de terminado — aplica a toda tarea

- [ ] Los tests especificados en el DoD de la tarea, verdes.
- [ ] `pnpm lint`, `pnpm typecheck` y `pnpm test` verdes.
- [ ] Sin `any` sin justificar. Sin `console.log` olvidados.
- [ ] Sin SQL/Mongo fuera de `repositories/`. Sin reglas de negocio fuera de `shared`.
- [ ] `/security-review` si la tarea toca auth, datos o entrada del usuario.
- [ ] Tarea marcada `[x]` acá **y** anotada en [`BITACORA.md`](BITACORA.md).
