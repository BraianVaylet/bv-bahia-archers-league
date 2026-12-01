# Estrategia de testing — BV Bahía Archers League

TDD estricto en el dominio. Este documento define **qué se testea, con qué, y qué casos son obligatorios**. Un caso listado acá que no exista en la suite es un bug de proceso.

---

## 1. TDD — el ciclo

Para toda tarea de `@bal/shared` y todo servicio crítico del backend, **el test se escribe primero**:

```
1. ROJO     Escribir el test. Correrlo. Debe fallar por la razón correcta
            (la función no existe, o devuelve otra cosa) — no por un typo.
2. VERDE    Escribir el mínimo código que lo hace pasar.
3. REFACTOR Limpiar con la red de seguridad puesta.
```

Usar la skill **`tdd`** al arrancar cada una de esas tareas.

**Un test que nunca se vio fallar no prueba nada.** Si se escribe el código primero y el test pasa a la primera, hay que romper el código a propósito y confirmar que el test lo detecta.

---

## 2. La pirámide

```
              ╱╲          E2E — Playwright
             ╱  ╲         1 flujo completo, CON TRAMO OFFLINE
            ╱────╲
           ╱      ╲       Integración — Vitest + mongodb-memory-server
          ╱        ╲      API real contra Mongo real (replica set)
         ╱──────────╲
        ╱            ╲    Componentes — Vitest + RTL + fake-indexeddb
       ╱              ╲   Scoring, firma, cola offline
      ╱────────────────╲
     ╱                  ╲ Unitarios — Vitest
    ╱                    ╲@bal/shared: puro, rápido, exhaustivo
   ╱──────────────────────╲
```

| Capa | Herramienta | Cobertura objetivo | Velocidad |
|---|---|---|---|
| `@bal/shared` | Vitest | **~100% de ramas** | < 2 s toda la suite |
| `@bal/api` | Vitest + `mongodb-memory-server` (replica set) | Alta en servicios; **100% en autorización** | < 60 s |
| `@bal/app` | Vitest + RTL + `fake-indexeddb` | Alta en flujos críticos | < 30 s |
| E2E | Playwright | 1 flujo completo + escenarios offline | < 3 min |

---

## 3. `@bal/shared` — el dominio

La suite más importante y la más barata de correr. Sin I/O, sin mocks, sin setup.

### 3.1 `scoring.test.ts`

Por cada modalidad (`sala`, `aire_libre`, `campo`, `3d`):

- Valor canónico de cada token del set.
- `X` vale 10 y suma a `xCount` e `innerCount`.
- En campo, `6` suma a `innerCount`; `X6` no existe y se rechaza.
- `11` vale 11 y suma a `innerCount` (3D).
- `M` vale 0 y suma a `mCount`.
- `maxTargetScore` correcto para la cantidad de flechas default y para las personalizadas.
- Cantidad de flechas incorrecta → `ARROW_COUNT` con `expected` y `got`.
- **Token de otra modalidad → `INVALID_TOKEN`.** Casos obligatorios:
  - `"11"` en `sala` → rechazado
  - `"X"` en `3d` → rechazado
  - `"7"` en `campo` → rechazado (el máximo es 6)
  - `"9"` en `3d` → rechazado (el set es `11 10 8 5 M`)
- `sortArrowsDescending` ordena de mayor a menor y pone el inner primero a igual valor.
- El orden de las flechas de entrada **no altera** el total ni los contadores.

### 3.2 `patrolling.test.ts` — **el más crítico del proyecto**

Los ejemplos del reglamento del club son **normativos** y se testean literalmente.

**Válidos — `validatePatrols` no devuelve violaciones:**

| Caso | Composición |
|---|---|
| Dos pares homogéneos de la misma categoría | `A:[raso, raso]` · `B:[raso, raso]` |
| Dos pares homogéneos de categorías distintas | `A:[raso, raso]` · `B:[escuela, escuela]` |
| Compuesto + escuela | `A:[compuesto, compuesto]` · `B:[escuela, escuela]` |
| Unidad solitaria | `A:[compuesto, compuesto]` · `B:[cazador]` |
| Unidad solitaria de escuela | `A:[compuesto, compuesto]` · `B:[escuela]` |

**Inválidos — devuelve la violación esperada:**

| Caso | Composición | Regla |
|---|---|---|
| Pares mezclados | `A:[raso, tradicional]` · `B:[raso, cazador]` | `H2` |
| Pares mezclados | `A:[longbow, compuesto]` · `B:[raso, compuesto]` | `H2` |
| Patrulla 100% escuela | `A:[escuela, escuela]` · `B:[escuela, escuela]` | `H3` |
| Patrulla 100% escuela, 2 arqueros | `A:[escuela, escuela]` | `H3` |
| Patrulla 100% escuela, 3 arqueros | `A:[escuela, escuela]` · `B:[escuela]` | `H3` |
| Patrulla de 5 | 5 arqueros | `H1` |
| Patrulla de 1 | 1 arquero | `H1` |

**Del algoritmo `buildPatrols`:**

- **Determinismo**: el mismo input, en distinto orden de entrada, produce **exactamente** el mismo resultado. (Test con el array barajado.)
- Todas las patrullas generadas cumplen `H1..H4`.
- La estaca de cada arquero corresponde a su categoría según el `stakeMap`.
- Con 20 arqueros y 14 blancos, los blancos de inicio están repartidos y no se repiten innecesariamente.
- Cuando no alcanzan los seniors para acompañar a los no senior (`escuela` o `principiantes`): `requiresManualReview === true`, warning `CATEGORIA_SIN_SENIOR`, y **ninguna patrulla queda 100% no senior**.
- Caso extremo: **todos** los participantes son de escuela → no se genera ninguna patrulla válida; se devuelve el warning, no se rompe.
- Caso extremo: 2 participantes → una sola patrulla.
- Caso extremo: número impar en cada categoría → las unidades solitarias se combinan correctamente.
- `S1`: dados 6 raso y 2 compuesto, los raso quedan agrupados, no dispersos.

### 3.3 `ranking.test.ts`

- Orden por puntaje descendente.
- Desempate por inner, luego por cantidad de 10, luego por menos `M`.
- **Empate total → puesto compartido**: dos primeros, el siguiente es 3º (no 2º).
- Ranking por categoría filtra correctamente.
- Categoría con un solo participante → ese participante es 1º.

### 3.4 `league.test.ts`

- Reparto 5-4-3-2-1 por posición; del 6º en adelante, 0.
- **Puesto compartido**: dos primeros reciben 5 cada uno; el siguiente es 3º y recibe 3.
- `normalizedPct = total / maxPossibleScore × 100`, con redondeo consistente.
- El mejor `normalizedPct` de la temporada se conserva; un torneo peor no lo pisa.
- **Mínimo 2 torneos**: con 1 torneo el arquero no figura en el ranking; con 2, sí.
- Desempate de temporada: puntos → más primeros → más segundos → mejor `%`.
- La categoría `escuela` se rankea igual que las demás.

### 3.5 `stats.test.ts`

- Totales de `X`, `10`, `M` por participante y por torneo.
- Promedios por flecha y por blanco.
- Mejor y peor blanco.
- Desglose por modalidad: la suma de las modalidades es igual al total.
- Evolución blanco a blanco con el orden correcto.

---

## 4. `@bal/api` — integración

Contra MongoDB real (`mongodb-memory-server` en **modo replica set**, necesario para probar transacciones). Sin mockear la base: los bugs de esta capa viven en la interacción con Mongo.

### 4.1 Autenticación
- Login de admin correcto → cookie de sesión; en base hay `sha256(token)`, no el token.
- Login con password incorrecto → 401, sin revelar si el usuario existe.
- **Timing**: usuario inexistente tarda lo mismo que uno existente (comparación estadística sobre N intentos).
- 5 intentos fallidos → bloqueo; el 6º devuelve 429 aun con el password correcto.
- `mustChangePassword` bloquea toda otra ruta hasta cambiarlo.
- Login de patrulla con el torneo en `sin_iniciar` → rechazado.
- Login de patrulla con el torneo en `completado` → rechazado.
- Regenerar el PIN invalida las sesiones activas de esa patrulla.
- Logout invalida la sesión en base.

### 4.2 Autorización — **cobertura 100%**
- Sesión de patrulla en `/api/admin/*` → 403.
- Sin sesión en ruta protegida → 401.
- **La patrulla 3 envía una op de un participante de la patrulla 5 → `rejected` con `FORBIDDEN` + entrada en `auditLog`.**
- **Batch mixto** (ops propias + ajenas) → aplica solo las propias, rechaza las ajenas, y el batch responde 200.
- Recurso de otro torneo → 404 (no 403).

### 4.3 CSRF y validación
- Mutación sin `x-csrf-token` → 403.
- Mutación con token incorrecto → 403.
- Payload con propiedad extra → 400 por `.strict()`.
- `{ "username": { "$ne": null } }` → 400, **sin llegar a la base**.
- Clave con `$` o `.` en un objeto anidado → rechazada.
- `ObjectId` malformado → 400, sin excepción del driver.
- Body > 64 KB → 413 (también chunked, sin `Content-Length`); el sync admite hasta 1 MB.

### 4.4 Crear torneo
- Crea torneo + participantes + patrullas + credenciales en **una transacción**.
- `maxPossibleScore` correcto para un recorrido mixto. Caso obligatorio: 6×3D(2) + 6×campo(3) + 1×aire libre(6) + 1×sala(3) = **330**.
- Snapshot: cambiar la categoría del arquero después **no** altera el participante del torneo.
- Estacas asignadas según el `stakeMap`.
- PIN generado de 6 dígitos, hasheado con argon2id y cifrado con AES-GCM; descifrar devuelve el PIN original.
- **Si el armado de patrullas falla, no queda ningún documento huérfano** (rollback verificado).

### 4.5 Sync — el núcleo
- Op válida → `applied`, score persistido, rollups actualizados.
- **El servidor ignora el `total` del cliente**: enviar `total: 999` en el payload y verificar que se guarda el calculado.
- Token inválido para la modalidad del blanco → `rejected` con `INVALID_TOKEN`.
- Cantidad de flechas incorrecta → `ARROW_COUNT`.
- **Idempotencia**: enviar el mismo batch dos veces → la segunda vez todo es `duplicate`, cero duplicados en base.
- **LWW**: op con `clientUpdatedAt` anterior al valor vigente → `superseded`, el valor no cambia.
- **LWW con timestamps iguales** → desempate determinista por `opId` mayor.
- Batch de 200 ops → procesado completo, sin rate limit.
- **Un `close` rechazado en el batch no impide que se apliquen los scores del mismo batch.**
- Rollups: tras N ops, `participants.total` coincide con la suma de `scores`.
- `normalizedPct` recalculado correctamente.

### 4.6 Firmas y cierre
- Firma persistida con `scorecardHash`.
- Score sobre un arquero que ya firmó → `rejected` con `SIGNATURE_LOCKED`.
- Score o firma con la patrulla cerrada → `rejected` con `PATROL_CLOSED`.
- Modificar un score después de firmar **por fuera de `/sync`** → cerrar y publicar devuelven `SIGNATURE_MISMATCH`.
- Cerrar sin todas las firmas → `SIGNATURES_MISSING`.
- Cerrar sin todos los blancos cargados → rechazado.
- Cerrar la última patrulla → el torneo pasa a `completado` automáticamente.
- Desbloqueo de firma por el admin → registra `unlockedBy`, `unlockReason` y `auditLog`.
- Firma que no es un PNG real → rechazada.

### 4.7 Estados y publicación
- Toda transición inválida → `INVALID_STATE_TRANSITION`. Matriz completa de estados origen × destino.
- Editar un blanco con puntajes cargados → `TARGET_LOCKED`.
- Editar un blanco sin puntajes en un torneo `en_proceso` → permitido, `maxPossibleScore` recalculado.
- Publicar → `standings` materializado con los puntos correctos.
- Publicar dos veces → la segunda es idempotente o rechazada; **nunca** duplica puntos.
- **Despublicar revierte exactamente**: `standings` vuelve al estado previo.
- Eliminar un arquero que participó → `ARCHER_IN_USE`.

### 4.8 Público
- Un torneo no publicado **no** expone puntajes.
- El ranking excluye a los arqueros con menos de `bestN` torneos (`LEAGUE_BEST_N`, default 2).
- Headers de caché presentes.

### 4.9 Alta pública de arqueros (`BE-20`)
- Alta válida → 200, el arquero queda `registrationStatus: 'pendiente'`.
- No aparece en `archerRepo.list` (el que alimenta el wizard de torneo) hasta que se aprueba.
- DNI repetido **en la misma categoría** → 409 `ARCHER_DNI_DUPLICATE`, **sin mencionar el nombre** con el que ese DNI ya está cargado. El mismo DNI en otra categoría se permite.
- Un cuerpo con `registrationStatus: 'aprobado'` o cualquier propiedad extra se rechaza por el `.strict()` — quien se autoregistra no puede autoaprobarse.
- Un cuerpo sin `sex` o sin `dni` se rechaza: a diferencia del alta del admin, acá son obligatorios desde el vamos.
- Comparte `RATE_LIMIT_PUBLIC` con el resto de `/api/public/*`.

---

## 5. `@bal/app` — componentes

Con `fake-indexeddb` para que IndexedDB funcione en el entorno de test.

### 5.1 `ScoreKeypad`
- Ofrece los tokens de la modalidad del blanco: 3D → `11 10 8 5 M`; sala → `X 10 … 1 M`.
- Al tocar un token, la flecha se agrega y el total se actualiza.
- Las flechas se muestran ordenadas de mayor a menor.
- Se puede corregir una flecha ya cargada.
- No deja cargar más flechas que las del blanco.
- Targets táctiles ≥ 56 px (verificado sobre los estilos computados).

### 5.2 Página de blanco
- Muestra modalidad, flechas, unidades, posiciones y estacas.
- **Continuar** deshabilitado hasta que todos los arqueros tienen puntaje; indica quién falta.
- Cada carga escribe en IndexedDB **y** encola una op, en la misma transacción.

### 5.3 Offline — **cobertura obligatoria**
- Escribir un score con `navigator.onLine === false` → persiste en IndexedDB y encola la op, sin error.
- Recargar el componente → los datos se leen de IndexedDB, idénticos.
- El outbox sobrevive a un remontaje completo.
- Al volver `online`, el `syncWorker` dispara el flush.
- Reintentos con backoff ante error de red.
- **Un 401 no descarta las ops**: quedan en el outbox.
- Token inválido → rechazado en el cliente, **no se encola**.
- **Cerrar el circuito con ops pendientes → bloqueado por la UI.**
- `SyncBadge` refleja cada estado: sincronizado, pendientes, sin conexión, error.

### 5.4 Firma
- El canvas captura el trazo y genera un PNG.
- El botón Finalizar se habilita solo con **todas** las firmas.
- Se puede rehacer una firma antes de cerrar.

### 5.5 WAFA
- Wizard de creación: los defaults de flechas cambian al elegir la modalidad de cada blanco.
- El máximo posible se actualiza en vivo al editar el recorrido.
- El validador de patrullas muestra las violaciones en la edición manual, **sin bloquear el guardado**.

---

## 6. E2E — Playwright

Un flujo completo contra el stack real. **El tramo offline no es opcional.**

```
tests/e2e/flujo-completo.spec.ts

 1. Admin entra con el password inicial → se le obliga a cambiarlo
 2. Crea una temporada
 3. Carga 20 arqueros de distintas categorías (incluyendo escuela)
 4. Crea un torneo de 14 blancos: 1-6 3D(2), 7-12 campo(3), 13 aire libre(6), 14 sala(3)
 5. Verifica que maxPossibleScore = 330
 6. Verifica que ninguna patrulla es 100% escuela
 7. Anota las credenciales de la patrulla 1
 8. Inicia el torneo
 9. En un contexto nuevo, el líder de la patrulla 1 entra con usuario y PIN
10. ▶ context.setOffline(true)
11. Carga los 14 blancos completos de sus arqueros, sin conexión
12. Verifica que el indicador muestra "Sin señal" (o "N por enviar") con el contador
13. Recarga la página estando offline → los datos siguen ahí
14. ▶ context.setOffline(false)
15. Espera a que el indicador muestre "Al día"
16. Verifica en la API que todos los scores llegaron y los totales coinciden
17. Firma cada arquero de la patrulla
18. Cierra el circuito
19. Repite 9-18 para las demás patrullas (versión acelerada)
20. El torneo pasa a "completado" solo
21. El admin verifica los podios y publica
22. En la landing, sin sesión, verifica el ranking y el detalle del torneo
23. Verifica que el resultado se aplicó a la liga —«mejor de N», sin puntos por posición desde `SH-9`—
```

### En qué navegadores corre

| Proyecto | Motor | Qué corre |
|---|---|---|
| `chromium` | Chrome de escritorio | **Toda** la suite |
| `Pixel 7` | Chromium, con el viewport, el user agent y el táctil de un Android | `offline-recarga`, `objetivos-tactiles` y `flujo-corto` |
| `iPhone 14` | **WebKit** | Los mismos tres |

La app se usa en celulares, y **Safari en iPhone** es donde IndexedDB, el service worker, `storage.persist()` y la política de desalojo de datos se comportan distinto (`REF6-9` / `T-2`). Los proyectos móviles no repiten la suite: corren lo que más importa en un teléfono —recargar sin señal, los objetivos táctiles y un recorrido corto—. WebKit de Playwright **no reemplaza al dispositivo real** (`FE-21`), pero encuentra la mayoría de las diferencias antes. Dos diferencias que ya encontró, y que el E2E tiene en cuenta:

- **Cookies `Secure` sobre `http://localhost`.** Chromium las guarda; WebKit no. El servidor E2E corre con `NODE_ENV=production` y por eso se desactiva `COOKIE_SECURE` ahí (`e2e/servidor.ts`): sin eso la cookie de CSRF no llega, todo POST responde «La solicitud no pudo validarse» y el proyecto `iPhone 14` no puede ni entrar. Que en producción la cookie vaya `Secure` por defecto lo fija `env.test.ts`, no el E2E.
- **`setOffline(true)` rompe toda navegación en WebKit** («WebKit encountered an internal error»), aunque el service worker tenga el shell. En `offline-recarga` WebKit sólo corta las llamadas a la API: se sigue probando que lo cargado sobrevive a cerrar la pestaña y se sincroniza al volver, pero **no que el shell se abra sin red en Safari**. Eso lo prueba un iPhone real.

Las specs que corren en los tres navegadores se mantienen independientes del orden: eligen el torneo por **id** y no por nombre, porque cada navegador crea el suyo en la misma base.

### Escenarios E2E adicionales

| Test | Verifica |
|---|---|
| `offline-recarga.spec.ts` | Cerrar y reabrir el navegador a mitad del recorrido no pierde nada |
| `dos-dispositivos.spec.ts` | LWW entre dos contextos con la misma credencial |
| `sesion-vencida.spec.ts` | Un 401 durante la sincronización conserva el outbox |
| `blanco-bloqueado.spec.ts` | El admin no puede editar un blanco ya tirado |
| `pwa-instalable.spec.ts` | Manifest válido, service worker registrado, `registerType: 'prompt'` |
| `tarjeta-de-puntajes.spec.ts` | Del podio de un torneo publicado se entra a un arquero y se ven sus flechas (orden, valor de `X`/`M`, totales), y a 360 px no hay scroll horizontal |

### Fase 8 — alta pública y ranking por sexo (`TEST-3`)

```
e2e/alta-publica.spec.ts

Caso 1 — el flujo completo nuevo:
 1. Alta pública desde la landing (`/alta`), sin sesión → queda `pendiente`
 2. No aparece en el padrón que alimenta el wizard de torneo
 3. El admin la ve en «Ver pendientes de aprobar» (WAFA) y la aprueba, por interfaz
 4. Ya aprobada, aparece en el padrón
 5. El admin arma un torneo que la incluye
 6. Recorrido, firmas y cierre por WAFL, por interfaz —el mecanismo ya lo prueba TEST-1, acá alcanza con que cierre—
 7. El admin publica
 8. En la landing: aparece en Raso/General y en Raso/Femenino, NO en Raso/Masculino
 9. Ningún «puntos de liga» en pantalla

Caso 2 — el camino corto:
 1. Alta pública
 2. El admin la rechaza desde la cola de aprobación
 3. No aparece en /admin/archers ni en /admin/archers?status=pendiente —lo mismo que consulta el wizard—
```

### Fase 9 — edición por estado, corrección, archivo y próximas fechas (`TEST-4`)

```
e2e/fase-9.spec.ts

Caso 1 — próximas fechas:
 1. Torneo sin iniciar, con fecha futura y link de pre-inscripción (por API)
 2. La landing lo muestra en «Próximas fechas», con «Pre-inscribirme» al link
 3. WAFA: «Editar recorrido» desde la ficha, agregar un blanco → aviso de rearmado → guardar
 4. WAFA: eliminar (dos toques)
 5. Un visitante nuevo ya no lo ve en «Próximas fechas»

Caso 2 — corrección, publicación y archivo:
 1. Torneo completo por API: puntajes, firmas de los dos arqueros y cierre
 2. WAFA: «Corregir puntajes» → arquero → blanco 1 → teclado (10, 10) → motivo → guardar
 3. Se publica, aunque el arquero ya había firmado
 4. La tarjeta pública muestra las flechas corregidas
 5. Corregir con el torneo publicado → 409
 6. WAFA: archivar desde la pantalla de resultados, con motivo
 7. Sale del ranking de la temporada, del listado público y su detalle da error
 8. Desarchivar → vuelve al ranking y su detalle se ve
```

Dos cosas que este E2E encontró y quedaron corregidas, con su test de unidad:
- **Corregir a un arquero que ya firmó trababa la publicación** (`SIGNATURE_MISMATCH`). Ver `BE-25` en la bitácora del 2026-11-11.
- **A 320 px, el selector de temporada del ranking de la landing scrolleaba de costado** con una temporada de nombre largo: un `select` nativo toma el ancho de su opción más larga.

Y una que **no es un bug**: el navegador que ya pidió `/api/public/tournaments/upcoming` sigue mostrando un torneo recién eliminado hasta que vence su `Cache-Control` (`publicCache`). El caso 1 lo verifica con un visitante nuevo.

### Fase 10 — ajustes de la prueba 1 (`TEST-5`)

```
e2e/fase-10.spec.ts

Caso 1 — landing, torneo en curso sin recargar (FE-41):
 1. Torneo sin iniciar con fecha de hoy (por API); la portada abierta no lo muestra en el hero
 2. Se larga por API
 3. Sin recargar: se dispara `visibilitychange` hasta 80 s (la caché de torneos es 15 + 30 s)
    y el hero pasa a mostrarlo «En curso»

Caso 2 — WAFL, toques rápidos y finalizar en un toque (FE-45, FE-44):
 1. Torneo iniciado (por API), el líder entra
 2. En cada blanco, todas las flechas de los dos arqueros seguidas, sin esperar entre toques
 3. Firman los dos
 4. «Finalizar torneo» **una vez**, sin esperar al outbox → «Torneo finalizado»
 5. La patrulla queda `cerrada` en el servidor

Caso 3 — WAFA, patrullas a mano y arquero nuevo (FE-46, FE-47, BE-31):
 1. Torneo sin iniciar con cuatro arqueros (una patrulla de cuatro)
 2. WAFA: «Mover» → «A una nueva», otro «A la 2», «Guardar patrullas»
 3. Entra un arquero más (PATCH por API)
 4. Las dos patrullas conservan su PIN y sus miembros; el nuevo quedó en alguna

Caso 4 — landing, página de una próxima fecha (BE-29, FE-43):
 1. Torneo sin iniciar con fecha futura
 2. /torneos/:id: «Inscripción abierta», el aviso de patrullas, los inscriptos y «Arranca en el blanco»
 3. La respuesta de la API no trae usuario, PIN, DNI ni archerId
```

El caso 2 **no** usa `esperarOutboxVacio` a propósito: esperar a que se vacíe el outbox antes de tocar «Finalizar» es exactamente el doble toque que encontró la prueba 1.

---

## 7. Cómo correr

```bash
pnpm test
```

```bash
pnpm --filter @bal/shared test
```

```bash
pnpm --filter @bal/api test
```

```bash
pnpm --filter @bal/app test
```

```bash
pnpm test:e2e
```

```bash
pnpm --filter @bal/shared test -- --coverage
```

Modo watch durante el desarrollo: agregar `--watch` a cualquiera de los anteriores.

---

## 8. Umbrales y CI

| Paquete | Líneas | Ramas | Bloquea |
|---|---|---|---|
| `@bal/shared` | 95% | **95%** | Sí |
| `@bal/api` — `services/` | 85% | 80% | Sí |
| `@bal/api` — `middleware/auth` y autorización de sync | **100%** | **100%** | Sí |
| `@bal/app` — `offline/` | 90% | 85% | Sí |
| `@bal/app` — resto | 70% | 60% | No |

**Dónde viven y quién los aplica (`REF6-9` / `T-1`).** Los umbrales están en el `vitest.config.ts` de cada paquete, por carpeta y no sobre el total —un 95 % global deja pasar un servicio entero sin probar si el resto está muy cubierto—, y el CI corre `pnpm test:coverage` en **todos** los paquetes. Hasta entonces el CI ejecutaba `vitest run` sin `--coverage`: los umbrales estaban escritos y no corría nada, y `middleware/auth` llevaba semanas en 88 % de ramas contra un 100 % exigido, y `offline/` en 76 % contra 85 %. Un test verde con la cobertura por debajo del umbral **falla igual** (se verificó sacando los tests y mirando que el comando salga con 1).

| Alcance | Umbral aplicado | Medido |
|---|---|---|
| `@bal/shared` | 95 / 95 / 95 / 95 | 99,6 líneas · 98,1 ramas |
| `@bal/api` — `src/services/**` | 85 líneas · 80 ramas | 97,2 · 85,5 |
| `@bal/api` — `src/middleware/auth.ts` | 100 en todo | 100 |
| `@bal/app` — `src/offline/**` | 90 líneas · 85 ramas | 99,3 · 89,2 |
| `@bal/app` — resto | **no bloquea**: se mide, no se exige | 89 · 82 |

«Autorización de sync» (`§8` pedía 100 % también ahí) vive dentro de `syncService.ts`, que comparte archivo con el resto de la sincronización: no se puede separar por carpeta, y queda cubierta por el umbral de `services/`. Y `--passWithNoTests` se sacó de `app` y `landing`: un cambio de glob que dejara de encontrar los tests daba verde con cero tests.

CI bloquea el merge ante: lint, typecheck, cualquier test rojo, umbral de cobertura no alcanzado, `pnpm audit` con crítico o alto, o presupuesto de bundle excedido.

---

## 9. Datos de prueba

`packages/api/tests/helpers.ts` provee lo que los tests de integración comparten (`REF6-15`; este documento describía una carpeta `tests/fixtures/` con constructores `buildArcher`, `buildTournament`… que **nunca existió**):

```ts
startDb() · stopDb() · clearDb(db)                // MongoDB en memoria, en modo replica set
testEnvRaw(overrides) · testEnv(overrides)        // variables de entorno válidas para tests
cliente(ip?)                                       // un cliente HTTP con su cookie de sesión y su CSRF
adminListo()                                       // un cliente ya logueado como admin
crearTemporada(admin) · crearArqueros(admin, [['raso', 4]])
recorridoDeReferencia()                            // 14 blancos: 6×3D, 6×campo, 1×aire libre, 1×sala
escenarioDeSync()                                  // torneo iniciado, una patrulla de 4 y el líder adentro
```

Los datos se arman **por la API**, igual que lo haría un cliente, y no insertando documentos a mano: así el test pasa por las mismas validaciones y transacciones que producción. Las excepciones, donde hace falta un estado que la API no deja armar (una marca vencida, un arquero que cambió de patrulla), se insertan directo y el test lo dice.

**Reglas:**
- Deterministas. Sin `Math.random`, sin `Date.now()` sin congelar.
- Cada test crea su propia base limpia (`clearDb` en `beforeEach`). Sin estado compartido entre tests.
- Los datos representan casos reales de la liga, no valores arbitrarios: eso hace que los tests fallen de formas informativas.

---

## 10. Qué no se testea

Explícito, para que nadie pierda tiempo:

- Getters y setters triviales.
- Que el framework funcione (Hono enruta, React renderiza).
- Que el driver de MongoDB persista.
- Estilos que no afecten la funcionalidad — **excepto** los tamaños de target táctil, que son un requisito funcional.
- Configuración estática sin lógica.


### Fase 11 — anillos, tarjeta por modalidad y «Arqueros» (`TEST-6`)

```
e2e/fase-11.spec.ts — un solo caso, en tres pasos, sobre un torneo publicado

Preparación (por API, como lo mandaría WAFL):
 Recorrido 3D (2) + 18 m (3) + campo (3), tres arqueros de raso.
 Dos empatan en total (66) y en 1er anillo (6); uno tiene un 2do anillo y dos X, el otro
 ninguno y tres X. El tercero, flojo.

Paso 1 — el torneo (FE-50, FE-49, SH-14):
 1. «Blancos 3» y «Puntaje máximo 70» destacados, y la mezcla de modalidades
 2. Columnas #, Arquero, Puntaje, 1er anillo, 2do anillo, X, M, % y la X con su aclaración
 3. El del 2do anillo va primero, aunque tenga menos X y vaya después por apellido
 4. La leyenda abre y explica cada modalidad, con la nota de la X

Paso 2 — la tarjeta (FE-51):
 1. «Por modalidad» con el recorrido y las tres modalidades
 2. El gráfico tiene un punto por blanco y arranca en el blanco de inicio de su patrulla
 3. Sin scroll horizontal a 360 px

Paso 3 — «Arqueros» (FE-52, FE-53, BE-34, BE-35):
 1. Desde el encabezado; el buscador encuentra al arquero en minúsculas
 2. Un arquero dado de alta que nunca compitió no aparece
 3. La ficha muestra el oro, la tabla por modalidad y el torneo
 4. Ni el listado ni la ficha traen DNI, sexo, pago, firma ni patrulla
```

### Fase 13 — landing más clara, ceros, anillos, blancos descritos y pagos (`TEST-8`)

```
e2e/fase-13.spec.ts — tres casos independientes

Caso 1 — la landing, sobre un torneo publicado (por API, como lo mandaría WAFL):
 Recorrido 3D (2, con un animal) + 18 m (3) + campo (3, «Triple spot · desconocida»);
 tres arqueros de raso: dos suman, uno anota todo M.
 1. Con la API de torneos demorada 1,5 s: el esqueleto con «Cargando los torneos…» y después
    los datos (FE-65)
 2. «Más info» de «Cómo se juega» se abre y se cierra con Enter (FE-66)
 3. El arquero en 0 sigue en «Puntajes»; encabezados «Máx» y «2°»; la leyenda abre con la
    tabla de campo y 3D (FE-63)
 4. El promedio de la categoría en la tarjeta es el de los dos que sumaron; las estadísticas
    cuentan 2 arqueros por modalidad; la nota de los sin puntaje y las explicaciones plegadas
    (SH-19, BE-39, FE-64)
 5. «Información»: el recorrido dice el animal, «Triple spot» y «Distancia desconocida» (FE-70)

Caso 2 — WAFA y WAFL (FE-68, BE-41, FE-69, FE-70):
 1. Alta de un animal desde «Animales»
 2. Un torneo con ese animal y un campo descrito: la ficha de WAFA los muestra
 3. El líder de patrulla los ve en su recorrido («2 flechas · Jabalí …»)

Caso 3 — pagos (FE-71):
 1. Un torneo gratuito no ofrece «Arqueros y pagos»; uno que cobra, sí
```
