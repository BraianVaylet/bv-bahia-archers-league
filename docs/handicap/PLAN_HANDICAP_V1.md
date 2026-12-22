# Plan de acción — Hándicap v1

> **Para quien lo implemente:** seguir las tareas en orden con `superpowers:executing-plans` (o `superpowers:subagent-driven-development`). Cada paso es una casilla.

**Objetivo:** una página nueva, `/handicap`, que muestra el hándicap de cada arquero, lo explica de forma que lo entienda alguien de cualquier edad y, con un botón «Más info», lleva a la explicación completa de la cuenta.

**Arquitectura:** el cálculo vive puro en `@bal/shared/handicap`. La API lo ofrece en una sola ruta de lectura, sin guardar nada. La landing suma una página cargada bajo demanda. Una variable de entorno lo prende y lo apaga.

**Base:** [`INVESTIGACION_HANDICAP_V1.md`](INVESTIGACION_HANDICAP_V1.md) §7 (reglas) y §8 (módulo removible). Este plan ajusta tres cosas de esa investigación, marcadas con ⚑ abajo.

---

## 1. Decisiones

| # | Pregunta | Decisión |
|---|---|---|
| 1 | ¿Dónde aparece? | Página nueva `/handicap`. Se llega desde el menú, desde el pie y desde Ranking. |
| 2 | ¿Qué hace «Más info»? | Baja a la sección «Cómo se calcula», al final de la misma página. Tiene link propio, `/handicap#como-se-calcula`, para poder compartirla. |
| 3 | ¿Y en el celular? | El menú de arriba ya se esconde por debajo de 760 px. Ahí se entra por el pie y por Ranking. |
| 4 | ¿Entra en el menú? | Medido en el sitio real: con seis secciones, a 768 px se pisa con el nombre de la liga; a 900 px entra justo. «Hándicap» aparece en el menú **desde 920 px**. |
| 5 | ¿Cómo se prende? | `HANDICAP_SISTEMAS=v1`. Vacía, que es el valor inicial, no hay página, enlaces ni ruta. |
| 6 | ¿Cómo sabe la web si está prendido? | ⚑ El servidor escribe `data-handicap="v1"` en el `<html>`, como ya hace con `data-ambiente`. No suma ningún pedido a las otras páginas. |
| 7 | ¿Hace falta un repositorio nuevo? | ⚑ No. Alcanzan `listQueSuman()` y `listActiveParticipantsOf()`, que ya existen. |
| 8 | ¿Con qué número se calcula la ayuda? | ⚑ Con el puntaje esperado **ya redondeado**, el mismo que se ve en pantalla. Así cualquiera la verifica a mano. |
| 9 | ¿Qué torneos cuentan? | Los publicados y no archivados, de todas las temporadas, por fecha. |
| 10 | ¿Hay premio? | No. La página dice «En prueba» y no toca el ranking. |

Volví a simular las reglas exactas de este plan: el error queda en 8,8 puntos sobre 240, igual que en la investigación.

## 2. Reglas del cálculo

Los números viven en un solo archivo, `PARAMETROS_V1`: `ventana: 6`, `minimoDeFechas: 3`, `porcentajeDeAyuda: 90`, `topeDeSuba: 3`, `minimoParaAjuste: 8`, `contraccionDelAjuste: 3`.

1. **Quién cuenta:** `cuentaParaEstadisticas`. Ausentes y arqueros con 0 puntos quedan afuera de todo.
2. **Identidad:** arquero + categoría. Si cambia de categoría, empieza una historia nueva.
3. **Nivel** en una modalidad: `(media de la categoría + suma de sus últimos 6 porcentajes ajustados) / (1 + cuántos son)`. La media de la categoría es el promedio de los promedios de cada arquero.
4. **Sin datos** de la categoría en esa modalidad: el promedio de sus niveles en las otras. Si no hay ninguno, no hay esperado.
5. **Tope:** con 3 fechas o más, contando la última, el nivel de una modalidad no baja más de 3 puntos por torneo publicado. No se aplica sobre un nivel estimado con la regla 4.
6. **Esperado** = suma de `nivel × máximo de la modalidad / 100`, redondeado al entero.
7. **Ayuda** = `⌊90 × (máximo − esperado) / 100⌋`. **Total** = lo que hizo + ayuda.
8. **Ajuste del día,** por modalidad: con 8 o más arqueros que ya la habían tirado, `suma de (porcentaje − nivel) / (cantidad + 3)`. Se resta a los porcentajes de esa fecha, que quedan entre 0 y 100. No toca fechas anteriores.
9. **Provisorio:** menos de 3 fechas previas. Se muestra después de los demás y sin puesto.
10. **Dos tablas:** `general` (categorías senior) y `formativas` (Escuela e Iniciación).
11. **Puesto** por total, compartido si empatan (`asignarPosiciones`).

## 3. La página

En este orden: título → así funciona → ejemplo → **Más info** → hándicap de cada arquero → resultado de cada fecha → cómo se calcula.

### 3.1 La explicación simple (texto final)

Reglas de escritura: frases de hasta 15 palabras. No se usan «modalidad», «promedio», «porcentaje», «nivel», «bonificación» ni fórmulas.

> **Hándicap** · `En prueba`
>
> Puntos de ayuda para competir juntos, aunque tiremos con arcos distintos.
>
> **Así funciona**
>
> **1. Miramos cómo venís tirando.** Con tus últimas fechas calculamos cuántos puntos esperamos que hagas.
>
> **2. Te damos puntos de ayuda.** Si recién empezás, recibís muchos. Si ya hacés muchos puntos, recibís pocos.
>
> **3. Sumamos todo.** Los puntos que hiciste más los de ayuda. El total más alto queda primero.
>
> **Un ejemplo**
>
> | | Esperábamos | Hizo | Ayuda | Total |
> |---|---:|---:|---:|---:|
> | **Sofi** | 100 | 115 | +126 | **241** |
> | **Tomi** | 180 | 182 | +54 | **236** |
>
> Tomi hizo más puntos. Pero Sofi tiró mucho mejor que otras veces, y con la ayuda queda primera.
>
> **¿Qué tengo que hacer yo?** Nada: vení a tirar y se calcula solo. Después de 3 fechas, entrás en la tabla. Escuela e Iniciación tienen su propia tabla.
>
> **[ Más info ]**
>
> *Está en prueba: todavía no da premios y no cambia el ranking.*

En el celular el ejemplo son dos tarjetas, no una tabla. Los números salen de la función real, así que no pueden quedar desactualizados.

### 3.2 «Cómo se calcula» (la sección de «Más info»)

Lenguaje claro, ahora sí con las palabras técnicas, cada una explicada la primera vez. Títulos y contenido:

| Título | Qué dice |
|---|---|
| **De dónde salen los datos** | De los torneos publicados. No cuentan quienes faltaron ni quienes terminaron con 0. |
| **1. Tu nivel** | Uno por modalidad, en porcentaje. Promedia tus últimas 6 fechas más una «fecha extra» con la media de tu categoría. Con pocas fechas pesa más la categoría; con más fechas, lo tuyo. |
| **2. El ajuste del día** | Si a todos les fue peor de lo esperado, el recorrido fue difícil y esa fecha se corrige. Es igual para todos y necesita 8 arqueros con historia. |
| **3. Tu hándicap** | Es lo que falta para 100: con nivel 40, tu hándicap es 60. **Más bajo es mejor.** |
| **4. Lo que esperamos que hagas** | Tu nivel en cada modalidad por los puntos que hay en juego, sumado. |
| **5. Los puntos de ayuda** | 90 de cada 100 puntos que te faltan para el máximo, sin decimales. |
| **Un ejemplo con todas las cuentas** | El longbow de la investigación §7.2: niveles 39,75 y 49,5 → esperado 108 → ayuda 118 → hizo 122 → total 240. |
| **¿Por qué 90 y no 100?** | Con 100 ganarían casi siempre quienes menos puntos hacen, porque sus puntajes cambian más de una fecha a otra. Con 90, quien más puntos hace conserva una pequeña ventaja. |
| **Para que sea justo** | Provisorio hasta 3 fechas, tope de 3 puntos por torneo y tabla aparte para Escuela e Iniciación, porque mejoran muy rápido. |
| **Preguntas** | ¿Cambia el ranking? No. · ¿Y si falto? Tu hándicap casi no cambia. · ¿Si tiro con dos arcos? Uno por arco. · ¿Si nunca tiré una modalidad? Usamos la media de tu categoría. · ¿Por qué subió mi hándicap? Tus últimas fechas fueron más bajas. |

Cierra con «Volver arriba» y el aviso de que es una primera versión y puede cambiar.

## 4. Restricciones

- Código, textos y tests en español. TypeScript `strict`, sin `any`.
- Reglas solo en `@bal/shared`, sin I/O. Ninguna consulta nueva a Mongo. Zod `strictObject` en la entrada.
- **No se modifica** ningún dato existente ni `publishService`, `standings`, WAFA o WAFL.
- Ningún color de estaca; objetivos táctiles de 44 px; cero scroll de costado a 320 px.
- Landing inicial bajo 120 KB gz (hoy 101,6): la página va con `lazy`.
- Los números de la explicación salen de `parametros`, nunca escritos a mano.

## 5. Archivos

| Archivo | Qué hace |
|---|---|
| `packages/shared/src/handicap/contrato.ts` | Lo común a todos los sistemas: `SISTEMAS_DE_HANDICAP`, `FechaDeHandicap` |
| `packages/shared/src/handicap/v1/parametros.ts` · `motor.ts` | Los números y el cálculo de la v1 |
| `packages/shared/src/handicap/index.ts` | Entrada de `@bal/shared/handicap` |
| `packages/api/src/services/handicap/v1.ts` · `routes/handicap.ts` | Arma las fechas y responde |
| `packages/landing/src/pages/Handicap.tsx` · `pages/handicap/*` | La página y sus partes |

**Puntos de enganche, los únicos que mencionan el hándicap fuera del módulo:** `shared/package.json`, `api/src/{env,app}.ts`, `api/src/middleware/estaticos.ts`, `landing/src/{App.tsx,components/ui.tsx,pages/Ranking.tsx}` y `landing/vite.config.ts`.

## 6. Lo que más fácil puede salir mal

| Caso | Qué se espera | Tarea |
|---|---|---|
| Hay un solo torneo publicado, que es la situación de hoy | Se ven los hándicaps provisorios y un texto que dice que la próxima fecha tendrá resultados, no una tabla vacía | FE-91 |
| Un ausente cargado con todos los blancos en `M` | No recibe hándicap ni arrastra la media de su categoría | SH-27 |
| Se archiva o despublica un torneo viejo | Se recalcula sin él, y su link responde 404 | BE-44 |
| Alguien abre directo `/handicap#como-se-calcula` | La página baja a la sección aunque cargue después | FE-90 |
| Se apaga el módulo y alguien tiene el link guardado | Va a la portada, sin error | FE-90 |

---

## 7. Tareas

### `[x] INF-8` · Rama y registro

**Archivos:** `docs/ACTION_PLAN.md`, `docs/BITACORA.md`

- [x] Crear la rama `handicap/v1` desde `origin/main` actualizado. El `main` local está 38 commits atrás.
- [x] Sumar «Fase 16 — Hándicap v1» a `ACTION_PLAN.md`: una línea por tarea con enlace a este plan. Si algún ID ya está tomado, correrlo.
- [x] Entrada en `BITACORA.md`: motor elegido (promedio simple) y las tres diferencias ⚑.
- [x] Commit.

### `[ ] SH-27` · Dominio: el cálculo · **TDD** ⭐

**Archivos:** crear `packages/shared/src/handicap/**`, `packages/shared/tests/handicap-v1.test.ts`; modificar `packages/shared/package.json` (export `./handicap` → `dist/handicap/index`)

**Produce:**

```ts
// contrato.ts
export const SISTEMAS_DE_HANDICAP = ['v1'] as const;
export type SistemaDeHandicap = (typeof SISTEMAS_DE_HANDICAP)[number];

export interface ParticipanteDeHandicap {
  readonly participantId: string;
  readonly archerId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly status: 'activo' | 'ausente';
  readonly total: number;
  readonly byModality: Readonly<Record<Modality, number>>;
}
export interface FechaDeHandicap {
  readonly id: string;
  readonly nombre: string;
  readonly fecha: string; // ISO
  /** Sólo las modalidades del recorrido. */
  readonly maximos: Readonly<Partial<Record<Modality, number>>>;
  readonly participantes: readonly ParticipanteDeHandicap[];
}

// v1/motor.ts
export type TablaDeHandicap = 'general' | 'formativas';
export interface NivelPorModalidad {
  readonly modality: Modality;
  readonly mediaDeCategoria: number;
  /** Hasta 6, ya ajustados, del más viejo al más nuevo. */
  readonly porcentajes: readonly number[];
  readonly nivel: number;
  readonly conTope: boolean;
}
export interface HandicapDeArquero {
  readonly archerId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly tabla: TablaDeHandicap;
  readonly fechas: number;
  readonly provisorio: boolean;
  /** 100 − nivel, ponderado por el recorrido de la última fecha. Un decimal. */
  readonly handicap: number;
  readonly modalidades: readonly NivelPorModalidad[];
}
export interface FilaDeHandicap {
  readonly participantId: string;
  readonly archerId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly tabla: TablaDeHandicap;
  readonly hizo: number;
  readonly esperado: number | null;
  readonly diferencia: number | null;
  readonly ayuda: number | null;
  readonly total: number | null;
  readonly provisorio: boolean;
  readonly puesto: number | null;
  readonly empate: boolean;
}
export interface TorneoConHandicap {
  readonly id: string;
  readonly nombre: string;
  readonly fecha: string;
  readonly maximo: number;
  readonly ajustes: Readonly<Partial<Record<Modality, number>>>;
  readonly filas: readonly FilaDeHandicap[];
}
export function puntosDeAyuda(maximo: number, esperado: number, p?: ParametrosV1): number;
/** Ordena por fecha y después por id. No muta la entrada. Torneos: el más nuevo primero. */
export function calcularHandicapV1(
  fechas: readonly FechaDeHandicap[],
  p?: ParametrosV1,
): { readonly arqueros: readonly HandicapDeArquero[]; readonly torneos: readonly TorneoConHandicap[] };
```

- [ ] **Escribir los tests.** Valores exactos, sacados de una implementación de referencia aparte:

| Test | Entrada | Resultado |
|---|---|---|
| ayuda | `puntosDeAyuda(240, 108)` · `(240, 185)` · `(240, 100)` · `(240, 240)` | 118 · 49 · 126 · 0 |
| primera fecha | longbow A 40/50 y B 20/30, máximos campo 100 y 3D 100 | todas las filas con `esperado: null`; nivel de A 35 y 45, de B 25 y 35 |
| segunda fecha | A hace 46/56; debuta C (longbow) con 10/10 | A: esperado 80, diferencia +22, ayuda 108, total 210. C: esperado 70, ayuda 117, total 137 |
| niveles después | la misma | A 36,7778 y 45,6667 · C 17,1667 y 20,5 (`toBeCloseTo`, 4) |
| ventana | un raso: 10 y después seis veces 60 | nivel 60 |
| tope | un raso: 60, 60, 60, 20, 20 | nivel 60 → 57 → 54, `conTope: true` |
| ajuste con 8 | ocho rasos: 50 y después 39 | ajuste −8, nivel 48,5 |
| ajuste con 7 | siete rasos: igual | ajuste 0, nivel 44,5 |
| modalidad nueva | un raso 50/70; después campo 50 y sala 27 de 30 | esperado 68, ayuda 55, total 132; nivel de sala 90 |
| cero puntos | un recurvo con 0 junto a otro con 50 | el de 0 no figura y la media de recurvo es 50 |
| ausente | `status: 'ausente'` | no figura |
| cambio de categoría | 3 fechas como escuela y una como raso | dos historias; en raso, `fechas: 1` y provisorio |
| provisorio | 2 y 3 fechas previas | `puesto: null` · con puesto |
| empate | dos totales iguales | mismo puesto, `empate: true`, el siguiente salta |
| dos tablas | raso y escuela en el mismo torneo | cada una numera desde 1 |
| orden | la misma entrada mezclada; dos torneos el mismo día | resultado idéntico |
| el pasado no se mueve | agregar una fecha al final | las filas de los torneos anteriores quedan iguales |

- [ ] Correrlos y verlos fallar: `pnpm --filter @bal/shared test -- handicap`.
- [ ] Implementar recorriendo las fechas en orden y llevando por arquero sus porcentajes y su último nivel. Reusar `cuentaParaEstadisticas`, `asignarPosiciones`, `CATEGORY_INFO` y `MODALITIES`.
- [ ] Correrlos en verde, con cobertura del paquete ≥ 95 %: `pnpm --filter @bal/shared test:coverage`.
- [ ] Escribir las reglas de §2 en `docs/handicap/HANDICAP_V1.md`, que pasa a ser la norma.
- [ ] Commit.

### `[ ] BE-44` · Ruta pública e interruptor

**Archivos:** crear `packages/api/src/services/handicap/v1.ts`, `routes/handicap.ts`, `packages/api/tests/handicap.test.ts`; modificar `env.ts`, `app.ts`, `middleware/estaticos.ts`, `.env.example`, `docs/{CONFIG,TECHNICAL}.md`

**Consume:** `calcularHandicapV1`, `PARAMETROS_V1`, `SISTEMAS_DE_HANDICAP`.
**Produce:**
- `HANDICAP_SISTEMAS`: lista separada por comas, vacía por omisión. Un valor desconocido no deja arrancar (`EnvError`).
- `GET /api/public/handicap/v1?torneo=<id>` → `RespuestaDeHandicapV1 = { parametros, arqueros, torneos: { id, nombre, fecha }[], torneo: TorneoConHandicap | null }`. Sin `torneo`, el último. El tipo se define en `@bal/shared/handicap`.
- `montarEstaticos(app, rutas, ambiente, sistemasDeHandicap: readonly string[] = [])` escribe `data-handicap="v1"` solo en el `index.html` de la landing.

- [ ] **Tests, vistos fallar:** apagado responde 404 y no hay marca en el HTML · prendido, la landing tiene la marca y `/app/` no · solo cuentan torneos publicados y no archivados · al archivar uno se recalcula sin él y `?torneo=` de ese id da 404 · `?torneo=no-es-un-id` y un parámetro de más dan 400 · la respuesta no contiene `dni`, `sex`, `paid` ni `signature` · sin torneos responde listas vacías y `torneo: null` · `HANDICAP_SISTEMAS=v9` lanza `EnvError`.
- [ ] Implementar. El servicio usa `tournamentRepo.listQueSuman()` y `listActiveParticipantsOf()`; los máximos salen de `maxTargetScore` sobre `targets`. La ruta se monta en `app.ts` antes que `publico`, con `publicCache({ maxAge: 60 })`.
- [ ] Verde: `pnpm build:libs && pnpm --filter @bal/api test -- handicap env estaticos capas`.
- [ ] `/security-review` y commit.

### `[ ] FE-90` · La página, la explicación y los accesos ⭐

**Archivos:** crear `pages/Handicap.tsx`, `pages/handicap/{activo.ts,ExplicacionSimple.tsx,ComoSeCalcula.tsx}`, `src/handicap.test.tsx` en `packages/landing`; modificar `App.tsx`, `components/ui.tsx`, `pages/Ranking.tsx`, `vite.config.ts` y `packages/ui/src/Footer.tsx`
**Skills:** `frontend-design` antes, `web-design-guidelines` después.

**Produce:** `handicapActivo(): boolean` (lee `data-handicap`), `HandicapPage`, `ExplicacionSimple({ parametros })`, `ComoSeCalcula({ parametros })`; `Footer` recibe `paginasExtra?: readonly { texto: string; href: string }[]`, sin saber qué es el hándicap.

- [ ] **Tests, vistos fallar:**
  - Apagado: no hay enlaces en menú, pie ni Ranking, y `/handicap` lleva a la portada.
  - Prendido: los tres enlaces llevan a `/handicap`; el del menú tiene `min-[920px]`.
  - El ejemplo muestra 241 y 236, calculados con `puntosDeAyuda`.
  - `ExplicacionSimple` no contiene ninguna de las palabras vetadas en §3.1, y ninguna frase pasa de 15 palabras.
  - «Más info» es un enlace a `#como-se-calcula`, de 44 px, y la sección existe con ese `id`.
  - Al abrir con el hash puesto, la sección recibe el foco y `scrollIntoView` se llama una vez que cargó.
  - Con otros `parametros` (`porcentajeDeAyuda: 85`), los textos dicen 85.
  - Si la API falla, la explicación se ve igual y el error aparece solo donde van las tablas.
- [ ] Implementar con los textos de §3.1 y §3.2. La ruta existe solo si `handicapActivo()`, con `lazy`. La sección lleva `scroll-mt-20` por el encabezado fijo y `tabIndex={-1}`. En `pnpm dev`, un plugin `apply: 'serve'` pone la marca.
- [ ] Verde: `pnpm --filter @bal/landing test`, `pnpm --filter @bal/ui test`, `pnpm build && pnpm budget`.
- [ ] Capturas a 320, 360, 768, 920 y 1280 px, en claro y oscuro. Commit.
- [ ] **Prueba de lectura (la hace el autor):** que la lean alguien de Escuela y un adulto que no conozca el hándicap, y cuenten con sus palabras cómo funciona. Si no pueden, se corrige el texto.

### `[ ] FE-91` · Las tablas

**Archivos:** crear `pages/handicap/{HandicapDeCadaArquero,ResultadoDeLaFecha}.tsx`; modificar `pages/Handicap.tsx`, `src/handicap.test.tsx`
**Consume:** `RespuestaDeHandicapV1`.

- **Hándicap de cada arquero:** nombre (enlace a su ficha), categoría, hándicap sin decimales y «2 de 3 fechas» si es provisorio. Orden: del más bajo al más alto. Al abrir una fila, sus números reales: media de la categoría, sus últimas fechas y el resultado, por modalidad.
- **Resultado de cada fecha:** selector de torneo que escribe `?torneo=`, y por fila puesto, arquero, esperábamos, hizo, diferencia con signo, ayuda y total. Los provisorios van abajo, bajo «Todavía no entran en la tabla».
- Las dos secciones separan **Tabla general** y **Escuela e Iniciación**. En el celular, tarjetas (`Tabla` de `components/ui.tsx`).

- [ ] **Tests, vistos fallar:** con un solo torneo, «Esta fue la primera fecha. Desde la próxima vas a ver acá cómo le fue a cada uno con su hándicap.» · sin torneos, «Todavía no hay fechas publicadas.» · las dos tablas numeran por separado · un provisorio no tiene puesto · la diferencia dice «+14» o «−3», con texto y no solo color · elegir otra fecha cambia la URL y pide ese torneo · `?torneo=` inválido muestra un aviso y el resto de la página sigue · la suma `hizo + ayuda = total` se cumple en pantalla.
- [ ] Implementar, verde y capturas a 320 y 360 px con apellidos largos. Commit.

### `[ ] TEST-11` · Módulo removible, E2E y documentación

**Archivos:** crear `packages/api/tests/handicap-removible.test.ts`, `e2e/fase-16.spec.ts`; modificar `e2e/servidor.ts` (`HANDICAP_SISTEMAS: 'v1'`), `docs/FUNCTIONAL.md` (§5.7), `docs/handicap/HANDICAP_V1.md`

- [ ] **Test de encierro:** recorre `packages/*/src` y `packages/shared/package.json`, y falla si un archivo fuera del módulo y de los puntos de enganche de §5 menciona `handicap`. Probarlo con una infracción de mentira para verlo fallar.
- [ ] **E2E a 360 px:** Ranking → Hándicap → «Más info» deja «Cómo se calcula» a la vista → recargar con el hash llega al mismo lugar → con dos torneos publicados, esperado, ayuda y total coinciden con `calcularHandicapV1` → sin scroll de costado. Correr con `E2E_PORT=8799`.
- [ ] `HANDICAP_V1.md` suma «Cómo sacarlo»: vaciar la variable; borrar las carpetas del módulo, sus tests y los puntos de enganche. No hay datos que migrar.
- [ ] `npx biome check packages scripts e2e`, `pnpm typecheck`, `pnpm test`, `pnpm capas`, `node scripts/verificar-docs.mjs`, `aikido:scan`. Commit y un solo PR.

---

## 8. Salida

1. Mergear con `HANDICAP_SISTEMAS` vacía. Mergear a `main` despliega, pero nadie ve cambios.
2. Prender `v1` en el ambiente de desarrollo y mostrarlo a la liga. Acá va la prueba de lectura.
3. Con el visto bueno, prenderlo en producción.
4. Con 3 o 4 fechas publicadas, comparar lo esperado con lo que pasó y decidir si sigue, si cambia el 90 % y si hay premio.

**Fuera de la v1:** premios, tabla acumulada de la temporada, excluir una participación puntual y pantallas en WAFA.
