# Configuración y despliegue — BV Bahía Archers League

Todo lo necesario para levantar el proyecto de cero, en local y en producción, sin información externa.

---

## 1. Requisitos

- **Node** ≥ 20 LTS (el CI y la imagen usan 22; las pruebas de mutación piden ≥ 22)
- **pnpm** ≥ 9 (`corepack enable && corepack prepare pnpm@9 --activate`)
- **MongoDB**: cuenta en [MongoDB Atlas](https://cloud.mongodb.com) (el tier M0 es gratuito y suficiente para empezar), o una instancia local **en modo replica set**
- **Docker** (solo para probar la imagen de producción localmente)

> **Por qué replica set incluso en local.** Las transacciones multi-documento de MongoDB requieren un replica set. Una instancia standalone hace que crear un torneo y publicar dejen de ser atómicos, y que los tests de transacciones no puedan correr. Ver §4.2 para el setup local.

---

## 2. Variables de entorno

`.env` en la raíz. **Nunca se commitea.** El repositorio incluye `.env.example` con la misma estructura y valores de ejemplo.

### Backend (`@bal/api`)

| Variable | Requerida | Default | Descripción |
|---|---|---|---|
| `NODE_ENV` | no | `development` | `production` en el deploy. Con `development`, la landing y la PWA muestran la barra «estás en modo desarrollo» y el acento pasa de verde a fucsia (la API lo escribe en el `<html>`; ver `BITACORA.md`, 2026-11-11 y 2026-11-13, y `DESIGN_SYSTEM.md` §2.1.1). La imagen de Docker trae `production`: el ambiente de desarrollo de Railway tiene que setearlo |
| `PORT` | no | `8787` | Puerto del servidor. **En Railway no se setea**: lo inyecta la plataforma |
| `MONGODB_URI` | **sí** | — | Connection string de Atlas. Incluye usuario, password y `?retryWrites=true&w=majority` |
| `MONGODB_DB` | no | `bal` | Nombre de la base |
| `SESSION_SECRET` | **sí** | — | ≥ 32 caracteres. `openssl rand -hex 32` |
| `PIN_ENC_KEY` | **sí** | — | Clave AES-256 en hex (64 caracteres = 32 bytes). `openssl rand -hex 32`. Ver [`SECURITY.md`](SECURITY.md) §9 |
| `ADMIN_USERNAME` | no | `admin` | Usuario del administrador inicial |
| `ADMIN_INITIAL_PASSWORD` | **sí en prod** | `CBA2026` (solo dev) | Password del seed. **El arranque falla en producción si no está.** Cambiarla y reiniciar **resetea el password del admin** — ver §7.1 |
| `SESSION_COOKIE_NAME` | no | `bal_session` | Nombre de la cookie de sesión |
| `CSRF_COOKIE_NAME` | no | `bal_csrf` | Nombre de la cookie CSRF |
| `COOKIE_SECURE` | no | `false` dev / `true` prod | Flag `Secure` de las cookies |
| `SESSION_TTL_HOURS_ADMIN` | no | `12` | Vigencia de la sesión de admin |
| `SESSION_TTL_HOURS_PATROL` | no | `24` | Máximo de la sesión de patrulla |
| `RATE_LIMIT_LOGIN` | no | `60` | Intentos de login **fallidos** por ventana e IP (admin y patrulla comparten cupo). Los ingresos correctos no cuentan. Generoso a propósito: el wifi del club es una sola IP para todas las patrullas |
| `RATE_LIMIT_LOGIN_WINDOW_MIN` | no | `15` | Ventana de login y de recuperación, en minutos |
| `RATE_LIMIT_REGISTER` | no | `20` | Altas públicas de arqueros por hora e IP. El alta escribe y cada una es una fila que el admin tiene que revisar. Generoso a propósito: el día de la inscripción varios se anotan desde el wifi del club |
| `RATE_LIMIT_RECOVER` | no | `5` | Intentos **fallidos** de recuperar el password por ventana e IP. Más corto: es la única ruta sin sesión que cambia una credencial y no tiene bloqueo por cuenta |
| `TRUSTED_IP_HEADER` | no | `x-real-ip` prod / ninguno dev | Header donde el proxy de adelante deja la IP real del cliente. Railway documenta `X-Real-IP`. Si el servicio queda detrás de otra cosa (p. ej. Cloudflare) poné su header (`cf-connecting-ip`). Ver `SECURITY.md` §3.3 |
| `RATE_LIMIT_SYNC` | no | `300` | Requests de sync por minuto **y por sesión** (cada uno trae hasta 50 ops). El tope por IP es 20 veces este valor. **Generoso a propósito** |
| `RATE_LIMIT_PUBLIC` | no | `120` | Requests públicos por minuto e IP |
| `LEAGUE_BEST_N` | no | `2` | Cuántos mejores porcentajes entran en el promedio de «mejor de N». También el mínimo de torneos para figurar en el ranking. Ver `DOMAIN_WA.md` §9 |
| `HANDICAP_SISTEMAS` | no | *(vacía)* | Sistemas de hándicap que se muestran en la web, separados por comas. Hoy existe sólo `v1`. Vacía, el módulo está apagado: no hay ruta, enlace ni página. Un nombre desconocido no deja arrancar. Ver `handicap/HANDICAP_V1.md` |
| `LOG_LEVEL` | no | `info` | `debug` · `info` · `warn` · `error`. Filtra el logger estructurado (`lib/logger.ts`): una línea JSON por evento, con `t`, `nivel` y `evento` |

### Frontend (build-time, prefijo `VITE_`)

| Variable | Ámbito | Default | Descripción |
|---|---|---|---|
| `VITE_API_BASE` | app, landing | `/api` | Base de la API. Relativa en el monolito; URL absoluta si algún día se separan los repos |
| `__APP_VERSION__` | app | de `package.json` | Inyectada por Vite. Se muestra en la UI para diagnóstico en el campo |

### Generar los secretos

```bash
openssl rand -hex 32
```

Se necesitan **dos** valores distintos: uno para `SESSION_SECRET` y otro para `PIN_ENC_KEY`. No reutilizar el mismo.

> **Advertencia sobre `PIN_ENC_KEY`.** Si esta clave se pierde o se cambia, los PINs cifrados existentes dejan de poder mostrarse. Los logins siguen funcionando (usan `pinHash`), pero el admin tendrá que regenerar cada PIN. Guardala junto con el resto de los secretos del proyecto.

---

## 3. Setup de MongoDB Atlas

1. **Crear cuenta y cluster** en [cloud.mongodb.com](https://cloud.mongodb.com). Elegir **M0 (Free)** para empezar. Región: **la misma que la del servicio de Railway**, no "la más cercana" (`us-east` suele ser la mejor combinación). No es un detalle: ver §7, *Región*.
2. **Database Access** → *Add New Database User*. Autenticación por password. Rol: **`readWrite` sobre la base `bal` únicamente** — nunca `atlasAdmin`.
3. **Network Access** → *Add IP Address*.
   - Para desarrollo: agregar tu IP.
   - Para Railway: Railway no publica un rango fijo de IPs de salida. Opciones, en orden de preferencia:
     - **a) Recomendada:** habilitar *Private Endpoint* / peering si el tier lo permite.
     - **b)** Usar `0.0.0.0/0` **junto con** un usuario de permisos mínimos y un password fuerte (≥ 32 caracteres aleatorios). El acceso queda protegido por credenciales y TLS. Es la opción viable en M0.
   - Documentar cuál se eligió y por qué.
4. **Connect** → *Drivers* → copiar el connection string:
   ```
   mongodb+srv://<usuario>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
   ```
5. **Backups**: en M0 no hay backup automático. Ver §9.

> Atlas es replica set desde el tier M0, así que las transacciones funcionan sin configuración adicional.

---

## 4. Setup local

### 4.1 Instalación

```bash
pnpm install
cp .env.example .env
```

Editar `.env` con el `MONGODB_URI` y los secretos generados.

### 4.2 MongoDB local como replica set (alternativa a Atlas en desarrollo)

**Con Docker (recomendado):**

```bash
docker run -d --name bal-mongo -p 27017:27017 mongo:7 --replSet rs0
```

```bash
docker exec bal-mongo mongosh --eval "rs.initiate()"
```

Connection string: `mongodb://localhost:27017/bal?replicaSet=rs0&directConnection=true`

**Convertir una instalación existente en Windows.** Si MongoDB ya está instalado como servicio, corre **standalone** y las transacciones fallan. Convertirlo a replica set de un nodo **conserva los datos** y es reversible. En una PowerShell **como administrador**:

```powershell
Add-Content "C:\Program Files\MongoDB\Server\8.3\bin\mongod.cfg" "`nreplication:`n  replSetName: rs0"
```

```powershell
Restart-Service MongoDB
```

Y una sola vez, desde una consola normal:

```powershell
mongosh --eval "rs.initiate()"
```

Para volver atrás: quitar esas dos líneas del `.cfg` y reiniciar el servicio.

**Cómo saber si ya es replica set.** `mongosh --eval "db.hello().setName"` devuelve `rs0` si lo es, y vacío si sigue standalone. Sin replica set, crear un torneo falla con `Transaction numbers are only allowed on a replica set member or mongos`.

**Sin instalar nada:** también sirve levantar una segunda instancia en otro puerto, sin tocar la del sistema ni necesitar administrador:

```powershell
mongod --dbpath "$env:LOCALAPPDATA\bal-mongo" --port 27018 --replSet rs0
```

Con `MONGODB_URI=mongodb://localhost:27018/?replicaSet=rs0&directConnection=true`.

### 4.3 Inicializar la base

```bash
pnpm --filter @bal/api db:indexes
```

```bash
pnpm --filter @bal/api db:seed
```

`db:indexes` crea todos los índices de [`TECHNICAL.md`](TECHNICAL.md) §2 de forma idempotente. `db:seed` crea el usuario administrador y una temporada de ejemplo.

### 4.4 Levantar

```bash
pnpm dev
```

- API en `http://localhost:8787`
- App (WAFA + WAFL) en `http://localhost:5173`
- Landing en `http://localhost:5174`

Ambos frontends proxean `/api` al backend en desarrollo (configurado en sus `vite.config.ts`).

### 4.5 Otros comandos útiles

```bash
pnpm --filter @bal/api db:reset
```
Borra todas las colecciones y vuelve a sembrar. **Solo desarrollo** — falla si `NODE_ENV=production`.

```bash
pnpm --filter @bal/api db:reconcile
```
Recalcula todos los rollups de `participants` desde `scores`. Red de seguridad ante cualquier desalineación.

```bash
pnpm --filter @bal/api db:migrate
```
Corre las migraciones de datos (hoy: la categoría `razo` → `raso` y el backfill del 1er y 2do anillo, que recalcula la liga si hace falta) e informa cuántos documentos tocó. **No hace falta correrla antes del deploy**: el servidor la corre sola al arrancar y es idempotente. Sirve para verificarla a mano.

```bash
pnpm --filter @bal/api db:podios-anillos
```
**Sólo lectura.** Lista los arqueros de torneos publicados que cambian de puesto con el desempate por anillos (Fase 11, `SH-14`): torneo, categoría, puesto viejo y nuevo. Se corre contra producción **antes** de deployar esa fase, para avisarle al club.

---

## 5. Build de producción

```bash
pnpm build
```

Orden: `@bal/shared` → `@bal/api` + `@bal/app` + `@bal/landing`. Los builds de los frontends se copian a `packages/api/public/{app,landing}` y el backend los sirve.

```bash
pnpm start
```

---

## 6. Docker

Multi-stage, imagen final slim y sin herramientas de build:

```dockerfile
# 1) deps    — pnpm install --frozen-lockfile
# 2) build   — pnpm build (shared → api + app + landing)
# 3) runner  — node:26-bookworm-slim (fijada por digest)
#              · copia dist de api + public/{app,landing} + node_modules de producción
#              · USER node   (no root)
#              · EXPOSE ${PORT}
#              · HEALTHCHECK  →  /api/health
```

Como MongoDB es externo, **no hace falta ningún volumen persistente** y no hay binarios nativos que compilar. La imagen es notablemente más simple que la de un proyecto con SQLite.

```bash
docker build -t bal .
```

```bash
docker run -p 8787:8787 -e MONGODB_URI="mongodb+srv://..." -e SESSION_SECRET="..." -e PIN_ENC_KEY="..." -e ADMIN_INITIAL_PASSWORD="..." -e NODE_ENV=production -e COOKIE_SECURE=true bal
```

---

## 7. Deploy en Railway

1. **Crear proyecto** → *New Project* → *Deploy from GitHub repo*. Railway detecta `railway.json` y construye con el `Dockerfile`.

2. **Variables** (Settings → Variables):
   ```
   NODE_ENV=production
   MONGODB_URI=mongodb+srv://usuario:password@cluster.mongodb.net/?retryWrites=true&w=majority
   MONGODB_DB=bal
   SESSION_SECRET=<openssl rand -hex 32>
   PIN_ENC_KEY=<openssl rand -hex 32>
   ADMIN_INITIAL_PASSWORD=<password fuerte, ≥ 12 caracteres>
   COOKIE_SECURE=true
   ```
   **No setear `PORT`**: Railway lo inyecta y la API escucha en `process.env.PORT`.

3. **Dominio**: Settings → Networking → *Generate Domain*. HTTPS lo gestiona Railway.

4. **Healthcheck**: ya configurado en `railway.json` apuntando a `/api/health`.

5. **Región: Railway y Atlas en la misma.** Settings → Region del servicio, y la región del cluster de Atlas.

   Cada puntaje que se sincroniza son **6 viajes a la base, en serie**, y cada lote tiene 8 más de costo fijo (`REF6-5`). El tiempo de un lote es entonces aproximadamente `comandos × (RTT + ~2 ms)`, y la región decide el RTT. Medido con `pnpm --filter @bal/api bench:sync` (latencia inyectada a la base):

   | RTT Railway ↔ Atlas | Lote de 50 ops |
   |---|---|
   | 2 ms (misma región) | ~1,2 s *(calculado: 309 comandos × ~3,8 ms, medido a 20 ops)* |
   | 30 ms (regiones distintas del mismo continente) | 9,9 s |
   | 120 ms (otro continente) | 37,8 s |

   Y a partir de ~60 ms un lote de 50 ya supera el **plazo de 20 s** del cliente (`OFFLINE_SYNC.md` §5.4): el POST se corta, se reintenta, y el outbox se vacía a los tropezones. Por eso esto es un requisito de despliegue y no una preferencia.

   **Cómo verificarlo:** `curl https://<dominio>/api/health` y mirar `dbMs`: es lo que tarda el `ping` a la base. **Menos de ~5 ms**: misma región. **Más de ~20 ms**: están en regiones distintas, y hay que mover uno de los dos. Repetí el `curl`: la primera consulta tras un arranque en frío incluye abrir la conexión.

5. **Primer arranque**: los índices se crean automáticamente y el usuario administrador se siembra con `ADMIN_INITIAL_PASSWORD`. **Entrar de inmediato y cambiar el password** — la app lo va a exigir.

### 7.1 Si el administrador se olvida el password

**No hace falta redesplegar.** Se recupera desde la misma pantalla de ingreso:

1. En el login de WAFA, tocar **«Olvidé mi password»**.
2. Ingresar el **código de recuperación** — es el valor de `ADMIN_INITIAL_PASSWORD` en Railway. Lo tiene quien administra el despliegue.
3. Elegir el password nuevo, de 12 caracteres o más.
4. Entrar con él. **No se exige cambiarlo de nuevo**: lo eligió el admin, no es uno de paso.

Detalles que conviene saber:

- **Se cierran todas las sesiones abiertas del admin**, incluida la de quien haya entrado con el password viejo.
- **Se levanta el bloqueo** por intentos fallidos, que suele ser lo que pasó antes de buscar cómo recuperar.
- Queda registrado en el audit log, y **los intentos fallidos también**.
- El código **no cambia** al recuperar: sigue siendo el valor de la variable. Para rotarlo se cambia en Railway, y toma efecto en el próximo arranque.

> **El código tiene que ser aleatorio.** Está expuesto a internet: se genera con `openssl rand -base64 18` y se trata como una credencial de administrador. Ver [`SECURITY.md`](SECURITY.md) §3.1.

## 8. CI

`.github/workflows/ci.yml`. En cada pull request:

| Job | Pasos | Bloquea el merge |
|---|---|---|
| `quality` | `pnpm install --frozen-lockfile` → capas del backend → **docs al día** → `biome check` → `typecheck` → `test` | **Sí** |
| `e2e` | Playwright (Chromium) contra el stack real con Mongo efímero | **Sí** |
| `audit` | `pnpm audit --audit-level=high` | **Sí** ante crítico o alto |
| `budget` | Verifica los presupuestos de tamaño de bundle de `TECHNICAL.md` §5 | **Sí** |
| `imagen` | `docker build` de la imagen de producción, verifica que **no corre como root** y que sin configuración falla ruidosamente | **Sí** |

Los tests de integración usan `mongodb-memory-server` en modo replica set. Los E2E levantan un Mongo en Docker dentro del runner.

**Cadena de suministro** (`REF6-14` / `S-10`):

- El token del workflow es de **sólo lectura** (`permissions: contents: read`); ningún job escribe.
- Las actions van **fijadas por SHA** de commit, con la versión de comentario (`# v4.4.0`).
- La imagen base del `Dockerfile` va **fijada por digest** (`node:26-bookworm-slim@sha256:…`), el del índice multi-arquitectura.
- `.github/dependabot.yml` propone semanalmente los SHA, el digest y las dependencias de pnpm, en PR que pasan por este mismo CI. **Fijar sin esto congelaría los parches de seguridad.** Las menores y los parches de npm llegan agrupados; una mayor, sola.

`pnpm lint` corre con `--error-on-warnings`: un warning de Biome rompe el job `quality`.

**Pruebas de mutación** (`REF6-14` / `T-7`): `.github/workflows/mutacion.yml`, **de noche** (05:00 UTC) y a demanda (`workflow_dispatch`). No corre en cada PR ni bloquea ningún merge: avisa. Dos jobs, `@bal/shared` (el dominio) y `syncService`, cada uno con el piso (`break`) de su `stryker.config.json`; si el puntaje baja de ahí, el job falla. El reporte HTML queda 14 días como artefacto. En local: `pnpm --filter @bal/shared mutacion` o `pnpm --filter @bal/api mutacion`; con `--mutate src/archivo.ts` se acota a un archivo.

---

## 9. Backups

M0 no incluye backup automático. La liga corre 12 torneos al año y el dataset es chico, así que un backup manual programado alcanza y sobra.

**Manual:**
```bash
mongodump --uri="$MONGODB_URI" --db=bal --archive=bal-$(date +%F).gz --gzip
```

**Restaurar:**
```bash
mongorestore --uri="$MONGODB_URI" --archive=bal-2026-08-10.gz --gzip --drop
```

**Recomendación operativa:** correr `mongodump` **después de publicar cada torneo**. Es el momento en que hay datos nuevos que no se pueden reconstruir. Guardar el archivo fuera de Atlas y fuera de Railway.

**El `=` de `--uri=`, `--db=`, `--archive=` no es sólo estilo.** Con `mongodb-database-tools` 100.19.1 en Windows, pasar el valor separado por un espacio (`--uri "mongodb://…"`) falla con *"provide only one MongoDB connection string"* — un error que no menciona el espacio y hace pensar que la URI está mal. Es un problema de cómo esta versión separa flags de posicionales, no de la URI. Los dos comandos de arriba, tal como están escritos, ya evitan el problema.

**Restauración verificada el 2026-10-26** (`INF-6`): `mongodump` → se borró la base → `mongorestore --drop`, contra un `mongod` efímero con datos reales (una temporada, un arquero). Los documentos volvieron idénticos, mismo `_id` incluido. Procedimiento confirmado de punta a punta, no sólo escrito.

Al pasar a M10 o superior, Atlas provee backups continuos con point-in-time recovery y esto queda obsoleto.

---

## 10. Checklist de puesta en producción

- [ ] Cluster de Atlas creado, con usuario de permisos mínimos (`readWrite` solo sobre `bal`).
- [ ] Network Access configurado y la decisión documentada.
- [ ] `SESSION_SECRET` y `PIN_ENC_KEY` generados con `openssl rand -hex 32`, **distintos entre sí**, guardados fuera del repositorio.
- [ ] `ADMIN_INITIAL_PASSWORD` fuerte, seteado en Railway, **nunca** `CBA2026`.
- [ ] `COOKIE_SECURE=true`.
- [ ] `PORT` **no** seteado en Railway.
- [ ] Dominio generado y respondiendo por HTTPS.
- [ ] `/api/health` responde 200 con `db: "ok"`.
- [ ] `/api/health` dice `dbMs` **menor a ~5 ms**: Railway y Atlas están en la misma región (§7, *Región*).
- [ ] Cabeceras de seguridad presentes (verificar con `curl -i`).
- [ ] Password de admin cambiado en el primer login.
- [ ] Checklist completo de [`SECURITY.md`](SECURITY.md) §13 verde.
- [ ] Backup de prueba tomado y **restauración verificada** (un backup sin restore probado no es un backup).
- [ ] PWA instalable verificada en un Android y en un iPhone reales.
- [ ] **Prueba de campo:** un recorrido completo en modo avión, de punta a punta, en un dispositivo real. Esto no es opcional.
