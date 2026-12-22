# Documentación funcional — BV Bahía Archers League

Qué hace el sistema, para quién, y bajo qué reglas. Este documento es la fuente de verdad del **comportamiento esperado**. Para las reglas de puntaje y patrullas ver [`DOMAIN_WA.md`](DOMAIN_WA.md); para el cómo técnico, [`TECHNICAL.md`](TECHNICAL.md).

---

## 1. El problema

La Liga Bahiense de Arquería (CBA, Bahía Blanca) corre **un torneo por mes** durante la temporada. Compiten socios del club e invitados de otros clubes, en 7 categorías.

Los torneos son **multitarget**: un recorrido por el predio con N blancos, donde cada blanco tiene su propia modalidad (18 m, aire libre, juego de campo, 3D) y su propio reglamento de flechas. Los arqueros se reparten en **patrullas** que arrancan en blancos distintos y recorren el circuito en paralelo.

Hoy los puntajes se anotan en planilla de papel y se cargan a mano después. Eso es lento, propenso a errores y hace que los resultados tarden días.

### La restricción que manda sobre todo lo demás

**La app se usa mientras se compite, en el monte, con guantes, al sol y sin señal confiable.** Si se traba, si tarda, o si pide conexión para guardar un puntaje, entorpece el torneo y deja de usarse. Todo lo demás — features, estética, reportes — está subordinado a esto.

Consecuencias funcionales directas:
- Anotar una flecha **nunca** espera a la red.
- La app funciona el recorrido completo sin conexión.
- Nada se pierde si se cierra el navegador, se apaga el celu o se va la batería a mitad de camino.
- El líder de patrulla ve en todo momento si sus datos están sincronizados.

---

## 2. Actores

| Actor | Quién es | Dónde opera | Autenticación |
|---|---|---|---|
| **Visitante** | Arquero, familiar, público | Landing | Ninguna |
| **Administrador** | Organizador del torneo | WAFA | Usuario + password |
| **Líder de patrulla** | Un arquero de la patrulla designado por el admin | WAFL | `patrullaN` + PIN 6 dígitos |
| **Arquero** | Participante del torneo | WAFL (solo para firmar) | Ninguna — firma en el dispositivo del líder |

El líder de patrulla es un **rol de la patrulla**, no una persona registrada: la credencial pertenece a la patrulla, no al individuo. Si el líder se queda sin batería, otro miembro puede entrar con la misma credencial en su celu y seguir.

---

## 3. Glosario

| Término | Definición |
|---|---|
| **Blanco** (target) | Cada puesto de tiro del recorrido. Tiene número, modalidad, cantidad de flechas y descripción opcional. |
| **Recorrido** (circuito) | La secuencia completa de blancos del torneo. |
| **Modalidad** | Sala, aire libre, juego de campo o 3D. Define flechas y valores válidos. Es **por blanco**, no por torneo. |
| **Patrulla** | Grupo de 2 a 4 arqueros que recorre el circuito junto. |
| **Unidad de tiro** (par) | 1 o 2 arqueros de la patrulla que tiran a la vez. Una patrulla tiene 1 o 2 unidades: `A` y `B`. |
| **Estaca** | Marca de distancia (roja / azul / amarilla). Se asigna por categoría. |
| **Blanco de inicio** | El blanco desde el cual arranca cada patrulla. Se reparten para que no se amontonen. |
| **Cerrar el circuito** | Acción final de la patrulla: con todas las firmas, sus puntajes quedan definitivos. |
| **Publicar** | Acción del admin que hace visibles los resultados en la landing y los aplica a la liga. |
| **Temporada** | Agrupación de torneos para el ranking de liga (ej. "Liga Bahiense 2026"). |
| **Puntaje normalizado** | `total / máximo posible del torneo × 100`. Permite comparar entre torneos. |

---

## 4. Las tres aplicaciones

```
                    ┌──────────────────────────────┐
                    │  LANDING  (pública, sin auth)│
                    │  resultados, rankings, fichas│
                    └───────────┬──────────────────┘
                                │ enlaces
                 ┌──────────────┴───────────────┐
                 ▼                              ▼
      ┌────────────────────┐        ┌────────────────────────┐
      │  WAFA  (admin)     │───────▶│  WAFL  (líder patrulla)│
      │  crea y publica    │ genera │  anota los puntajes    │
      │  online            │creds   │  OFFLINE-FIRST         │
      └────────────────────┘        └────────────────────────┘
```

---

## 5. Landing page (pública)

Sin autenticación. Optimizada para móvil y para carga rápida.

### 5.1 Sección Introducción
- Título, descripción de la liga.
- **Un solo acceso, «Ingresar»**, a la raíz de la PWA. Quién es el que entra —líder de patrulla o administrador— lo pregunta la app, que ya tiene esa pantalla. La landing no repite la división por rol: hacerlo obliga a mantener el nombre de cada uno en dos lugares, y se habían separado.
- Si hay un torneo en curso, un banner con su estado.

### 5.2 Sección Ranking
Ranking de la temporada activa, **separado por categoría**, con selector de temporada para ver años anteriores.

> **Actualizado el 2026-10-24.** El ranking «por posición» (puntos 5-4-3-2-1) se retiró. Queda un solo modo: **mejor de N** — el promedio de los `N` mejores porcentajes de la temporada, con `N` (`LEAGUE_BEST_N`) configurable por el club, nunca un «2» fijo en la pantalla. Ver `docs/DOMAIN_WA.md` §9 y `docs/BITACORA.md`, esa fecha.

Muestra, por arquero: el promedio de «mejor de N», el mejor puntaje suelto de la temporada (% y bruto, con el torneo donde ocurrió — es el récord personal, aunque ya no ordene nada), y cuántos torneos disputó.

Solo figuran arqueros con **≥ N torneos publicados** en la temporada. Se muestra un aviso explicando el requisito, y una lista aparte de "aún no clasifican" para que nadie crea que se perdió su resultado.

Al tocar un arquero se navega a su ficha (§5.4).

> **Pendiente (`BE-21`/`FE-28`, bloqueadas por nada ya — el dato de `sex` existe desde `BE-19`):** el ranking va a sumar pestañas **General / Femenino / Masculino**, cada una con su propia numeración — no es el general filtrado, es una pool aparte (ver `docs/DOMAIN_WA.md` §9, `sortStandingsByGender`). Un arquero sin `sex` cargado entra al general igual que cualquiera, y no entra a ninguna de las dos vistas por sexo.

### 5.3 Sección Listado de torneos
Torneos **publicados** y **en proceso**, ordenados por fecha descendente.

**Próximas fechas** (`2026-11-10`, decisión 7 de la Fase 9): arriba del listado, y en la portada, los torneos **sin iniciar** con fecha de hoy en adelante —hoy en Bahía Blanca—, el más cercano primero. De cada uno se muestra **sólo la convocatoria**: nombre, fecha, descripción, costo de inscripción, cantidad de blancos, modalidades y, si el admin lo cargó, el botón al formulario de pre-inscripción. ~~Quién está anotado y cómo se arman las patrullas no se publican: pueden cambiar hasta minutos antes de largar. Un torneo sin iniciar sigue sin tener ficha propia.~~ **Revertido el `2026-11-16`** (decisión 1 de la Fase 10, `BE-29`): ver abajo.

La tarjeta de cada próxima fecha suma **cuántos se anotaron** (`FE-42`). Y cada una tiene **ficha propia** (`BE-29`), con una lista blanca más corta que la de un torneo en curso: la convocatoria; el **nombre, apellido y categoría** de cada inscripto; las **patrullas** como están hasta ahora (número, blanco de inicio y miembros); y las tortas de modalidades y categorías. La página aclara que las patrullas pueden cambiar hasta el día del torneo. **Nunca** salen el DNI, quién pagó, el PIN, el usuario ni el estado de una patrulla, ni la estaca o la unidad de cada arquero. Una sin iniciar con fecha pasada sigue sin ficha (404).

Al entrar a un torneo:
- **Si es una próxima fecha:** lo de arriba. Sin puntajes ni avance: no se jugó.
- **Arriba, destacados:** cantidad de blancos y puntaje máximo posible, y la mezcla de modalidades si es multitarget («4 de campo · 2 de 3D…») — `FE-50`, 2026-11-29.
- **Si está publicado:** configuración del recorrido (cantidad de blancos, modalidad y flechas de cada uno), podios por categoría y general, mejores puntajes por categoría, puntaje de cada arquero por blanco, estadísticas agregadas. Columnas de cada podio: puntaje, **Máx** y **2°** (el 1er y el 2do anillo; nombres de `FE-63`), `X` (sólo si el torneo tiene blancos de 18 m o aire libre; con la aclaración si además tiene campo o 3D), `M` y `%`. Debajo, la leyenda plegada «¿Qué cuentan Máx y 2°?» (ver [`DOMAIN_WA.md`](DOMAIN_WA.md) §1).
- **Si está publicado, además:** cada arquero de los podios es un enlace a su **tarjeta de puntajes** (§5.3.1). Desde `FE-58` (2026-11-30) **toda la fila** la abre, no sólo el nombre; el enlace sigue siendo uno por fila (el nombre), que es el que se alcanza con el teclado.
- **Si está en proceso:** la distribución de patrullas (quién con quién, en qué estaca, desde qué blanco arranca) y el avance (cuántos blancos completó cada patrulla). **No se muestran puntajes** de un torneo sin publicar.

**Pestañas** (`FE-57`, 2026-11-30, Fase 12). Debajo del encabezado —nombre, estado, fecha, blancos, puntaje máximo, mezcla de modalidades, descripción y pre-inscripción—, la página se reparte en tres:
- **Puntajes:** los podios por categoría y la leyenda de los anillos. Sólo existe si hay resultados (publicado).
- **Información:** los avisos de torneo en curso o de próxima fecha, los inscriptos, las patrullas y el recorrido. Cada blanco con el ícono y el color de su modalidad, y cada arquero con el chip de su categoría (`FE-61`). Desde `FE-70` (2026-11-30), cada caja del recorrido suma, en texto, la cara y la distancia de un blanco de campo («Triple spot», «Distancia desconocida») o el animal de un 3D; sin datos, como antes.
- **Estadísticas:** las donas de modalidades y categorías y, **sólo si está publicado**, las estadísticas de puntaje (`FE-60`): el `%` promedio de todos en cada modalidad; una tabla de cada categoría en cada modalidad, con la mejor de cada modalidad marcada; el `%` promedio de cada blanco —barras pintadas por modalidad, por número de blanco— con el más fácil y el más difícil; y lo mismo por categoría, eligiendo la categoría con un chip. Todos los `%` promedian a cada arquero por igual, sobre los blancos que tiró (`DOMAIN_WA.md` §10).

Publicado abre en «Puntajes»; en curso o próxima fecha, en «Información». La pestaña queda en la URL (`?vista=puntajes|informacion|estadisticas`): un enlace compartido abre en la misma y «atrás» desde la tarjeta vuelve a ella.

Las estadísticas de puntaje salen de `GET /api/public/tournaments/:id/estadisticas` (`BE-37`), que la página pide recién al abrir la pestaña. Responde **sólo agregados** —ningún id, nombre ni puntaje individual— y, como todo lo que tiene puntajes, 404 si el torneo no está publicado o está archivado.

Desde `BE-39` (2026-11-30), **un arquero con 0 puntos no entra en las estadísticas**: se toma como que no participó. Vale para «Estadísticas», el promedio de la categoría en la tarjeta y la ficha de «Arqueros». En «Puntajes» sigue con su 0, y el podio y la liga no cambian. Ver [`DOMAIN_WA.md`](DOMAIN_WA.md) §10.

#### 5.3.1 Tarjeta de puntajes de un arquero — `2026-10-29`

Ruta `/torneos/:id/participantes/:participantId`. Se llega tocando el nombre de un arquero en los resultados de un torneo **publicado**.

Muestra, de ese arquero en ese torneo: quién es (categoría, estaca), el puntaje total sobre el máximo del recorrido, el porcentaje, los conteos de 1er anillo, 2do anillo, `X` (sólo si hubo blancos de 18 m o aire libre) y `M`, y **cada flecha de cada blanco**, en el orden del recorrido y de mayor a menor (notación de planilla).

Desde `FE-51` (2026-11-29), además: **por modalidad** —sólo si el torneo es multitarget— el recorrido entero y cada modalidad con puntaje, `%`, anillos, `X` y `M`; y el **gráfico del recorrido** arriba de «Flechas por blanco»: barras con el `%` de cada blanco y una línea con el `%` acumulado, en el orden en que los tiró, con sus datos en una tabla plegada. Al pie, la leyenda de los anillos.

Desde `FE-62` (2026-11-30): el resumen suma el **promedio de su categoría** en el torneo (él incluido) y cómo quedó: «▲ 8 puntos arriba», «▼ 3 puntos abajo», «En el promedio» o, si nadie más tiró en su categoría, «Único en su categoría». Desde `BE-39`, si el arquero hizo 0 puntos ve el promedio de los demás y «Sin puntaje: no entra en el promedio». Las barras del gráfico se pintan con el color de su modalidad, con una leyenda de ícono y nombre; la línea del acumulado es de tinta neutra punteada.

Desde `FE-76` (2026-12-01): el gráfico suma una **segunda línea con el promedio de su categoría en cada blanco** —el mismo número de «Cada blanco, por categoría» en «Estadísticas»—, continua y en tinta apagada, cortada en un blanco que nadie de la categoría tiró. La descripción para lector de pantalla dice en cuántos blancos quedó por arriba, y la tabla plegada suma las columnas de la categoría y la «Diferencia» («▲ 6.67 arriba»). La respuesta suma `categoriaPorBlanco`: sólo número de blanco y promedio, nunca el puntaje de otro arquero (`BE-42`). «Ver los datos» se ve como un botón (`FE-75`).

Desde 2026-12-01 (pedido del autor), **cada blanco dice qué se tiró**: el animal del 3D, o la cara y la distancia del campo, y la descripción libre (`queSeTiroEnElBlanco`), para que el arquero asocie el número con lo que recuerda. Va en «Flechas por blanco» de la tarjeta (la respuesta suma `targets`, los mismos datos del detalle público) y, en «Estadísticas», debajo de la modalidad en cada tabla y en el más fácil y el más difícil.

- Cada flecha lleva su token. Si el token no dice lo que vale —`X` vale 10, `M` vale 0— el valor va debajo; si ya lo dice (`9`), no se repite.
- Un blanco donde al arquero no se le cargó nada dice «Sin puntaje»: **no es un cero**. Un blanco tirado todo a `M` sí vale cero, y muestra sus flechas.
- Los valores y los totales los deriva el servidor desde los tokens y la modalidad **de cada blanco** (`armarTarjetaDePuntajes`, en `@bal/shared`). La landing no calcula nada.
- Un torneo sin publicar, un participante de otro torneo o uno ausente responden **404 sin distinguirse**: no hay forma de sondear qué existe. Es la misma regla de §5.3, que ningún puntaje sale antes de publicar.

### 5.4 Sección Arqueros y ficha del arquero — `2026-11-29`

**«Arqueros»** es una sección del encabezado y del pie (`FE-52`). Lista a **todos los que tienen al menos un torneo publicado y no archivado**: quien nunca compitió no aparece, y el padrón del club no sale para afuera. Cada uno con su categoría (la de su último torneo), cuántos torneos jugó y la fecha del último. Hay buscador sin tildes ni mayúsculas, y filtro por categoría.

**La ficha** (`/arqueros/:id`, `FE-53`) es **toda la carrera, no una temporada**. Es la misma página a la que lleva el ranking:
- Arriba: temporadas y torneos disputados, **podios** (1º, 2º o 3º en su categoría; un puesto compartido cuenta), el mejor `%` y el mejor puntaje bruto, cada uno con el torneo donde salió.
- **Hándicap** (`FE-93`, sólo si está prendido; §5.7): el general y el de cada modalidad. La que no tiró dice «Todavía no tiró campo», qué se usa mientras tanto y un enlace a qué le falta. Con más de una categoría, primero la actual. Si no carga, el resto de la ficha se ve igual.
- **Evolución**: el `%` de cada torneo y, con un selector si tiró más de una, el `%` de cada modalidad.
- **Por modalidad**: blancos tirados, `%` de toda la carrera, mejor `%` en un torneo, 1er anillo, 2do anillo, `X` (sólo 18 m y aire libre) y `M`.
- **Torneos**, del más nuevo al más viejo, con el puesto y un enlace a su tarjeta.
- **Por temporada**: lo que ordena el ranking (mejor de N, mejor `%`, anillos), como antes de la Fase 11.

Un arquero sin torneos publicados no tiene ficha (404).

### 5.5 Alta de arquero (autoregistro) — `2026-10-24`

Formulario público, sin sesión, accesible desde la Introducción (§5.1). Pide nombre, apellido, DNI, sexo (femenino/masculino) y categoría — incluida `principiantes`.

**No inscribe a nada.** El arquero queda `pendiente` de aprobación — no aparece en el padrón que el admin usa para armar un torneo (`BE-22` lo revisa y aprueba o rechaza, desde WAFA). La pantalla lo dice explícitamente al confirmar: «tu alta quedó pendiente de que el club la revise», nunca «ya estás anotado».

Un DNI que ya existe **en esa misma categoría** recibe **la misma respuesta que uno nuevo**: la pantalla confirma igual que «tu alta quedó pendiente», y no se crea nada. Un error le diría a cualquiera que ese DNI ya está en la liga, y el formulario no puede volverse una forma de averiguar si una persona concreta está inscripta. El intento queda en el registro de auditoría (`archer.register_duplicate`). El mismo DNI en otra categoría se permite: es así como una misma persona se anota en más de una.

Es la **primera ruta pública que escribe**, no sólo lee. Además de `RATE_LIMIT_PUBLIC`, tiene su propio tope por hora (`RATE_LIMIT_REGISTER`) y un campo trampa oculto contra bots. Ver `docs/SECURITY.md` §15.

---

### 5.5 Glosario público: cómo se leen los números — `2026-12-01`

Lo que la landing explica plegado al lado de cada número (`FE-64`, con `MasInfo`). Los textos de la página salen de `landing/src/components/Explicaciones.tsx`; si cambia uno, cambia acá.

| Número | Qué se le dice al arquero | Dónde |
|---|---|---|
| **Porcentaje** | Es el puntaje sobre el máximo que se podía hacer: un 62 % es que, de cada 100 puntos posibles en los blancos tirados, se hicieron 62. Se usa porque cada fecha tiene otra cantidad de blancos y flechas, y el bruto no compara. | «Estadísticas» (cada modalidad), tarjeta, ficha (por modalidad) |
| **Promedio de una modalidad o categoría** | Se saca el porcentaje de cada arquero en esos blancos y se promedian: cada arquero pesa igual, y el que no terminó no rinde de menos. Los que no sumaron puntos no entran. | «Estadísticas» (categoría por modalidad, por categoría y blanco) |
| **Blanco fácil o difícil** | Cada barra es el porcentaje promedio de los que lo tiraron: alta es fácil, baja es difícil, y se comparan blancos de distinta modalidad. | «Estadísticas» (cada blanco) |
| **Promedio de la categoría** | El promedio del porcentaje de su categoría en el torneo, él incluido; los que no sumaron puntos no entran. «▲ 8 puntos arriba» son 8 puntos de porcentaje, no de flecha. | Tarjeta |
| **Máx y 2°** | La leyenda de los anillos (§5.3). | Resultados y tarjeta |
| **Por qué falta alguien** | Los arqueros sin puntaje no entran en las estadísticas (`SH-19`). | «Estadísticas» |
| **Ranking** | Ver «¿Cómo se arma el ranking?» (`FE-66`). | Portada |

---

### 5.6 Arena: dos arqueros cara a cara — `2026-12-01`

Arena compara el torneo de dos arqueros, como las páginas que comparan dos celulares (Fase 15, `SH-25`..`TEST-10`). La ruta es `/torneos/:id/arena`.

**Quién y cuándo.** Solo en torneos **publicados**, porque antes no hay tarjeta pública. Los dos tienen que ser arqueros distintos de la **misma categoría**: tiran desde la misma estaca, así que el puntaje se compara sin vueltas. El selector «Arquero B» lista solo a los de la categoría de A. Si en la categoría no hay nadie más, lo dice y «Comparar» no se habilita.

**Accesos.** Se puede entrar de tres maneras:
- «Arena», en la fila de «Puntajes», «Info» y «Estadísticas» de la página del torneo. Es un enlace a otra página y no una pestaña más (2026-12-01).
- «Comparar con…» en la tarjeta de un arquero, que lo pone como A.
- El link: `?a=<participación>&b=<participación>` abre la comparación hecha. «Compartir esta comparación» usa la hoja de compartir del teléfono y, si no hay, copia el link.

Un parámetro que no sirve (otra categoría, un id que no es del torneo) se descarta con un aviso y no rompe la página.

**Qué se compara.** Todo sale de las dos tarjetas públicas (§5.3), sin backend nuevo:
- Resumen: puntaje, `%`, Máx, 2°, `X` (solo si hubo 18 m o aire libre) y `M`.
- Puntos sobre el promedio de su categoría.
- El blanco más fácil y el más difícil de cada uno.
- `%` por modalidad, si hubo más de una en común.
- Blanco a blanco, emparejados **por número** y no por orden de tiro.
- Las flechas de cada blanco lado a lado, plegadas, con el total de cada uno y quién ganó ese blanco.
- «La carrera»: dos líneas con el `%` acumulado de cada uno después de su 1.º, 2.º, … blanco, cada uno en su orden de tiro, y en cuántos blancos fue adelante cada uno.

En cada fila queda arriba el que tiene más, salvo en `M`, donde queda arriba el que tiene menos. En el más difícil gana el `%` más alto: al que menos se le complicó. Un empate no marca a nadie. Arriba de todo va un marcador: cuántas filas ganó cada uno. No hay un «ganador» general, porque el puntaje ya dice quién quedó adelante.

**Cómo se ve.** Dos columnas alrededor de un eje: A siempre a la izquierda y B a la derecha. Los identifica el lado, nunca un color. En el eje, una flecha apunta al que quedó arriba y su valor va en negrita. Cada fila tiene una frase para el lector de pantalla («Mejor: Pérez»). Los nombres y el marcador quedan fijos arriba al bajar. Se probó a 320 y 360 px sin scroll de costado.

### 5.7 Hándicap — `2026-12-22`

Puntos de ayuda para que compitan juntos arqueros de distinto nivel y arco (Fase 16). La ruta es `/handicap`. **Está en prueba: no da premios ni cambia el ranking.** Es un módulo removible: aparece solo si `HANDICAP_SISTEMAS` lo prende. Las reglas del cálculo y cómo sacarlo están en [`handicap/HANDICAP_V1.md`](handicap/HANDICAP_V1.md).

**Accesos.** El menú desde 920 px de ancho y, por debajo, un botón en la portada (`FE-95`). A cualquier ancho, el pie y un enlace en el ranking. Apagado, no hay enlaces y la ruta lleva a la portada.

**Qué muestra, en orden:**
- **Así funciona**, en tres pasos y con un ejemplo. Es para cualquier edad: frases de hasta 15 palabras y ningún término técnico.
- **«Más info»**, que baja a «Cómo se calcula» (`#como-se-calcula`): todas las cuentas, un ejemplo completo y preguntas. El link se puede compartir.
- **«Ver todas las cuentas (PDF)»**, que abre en otra pestaña el documento con las fórmulas, situaciones típicas y cómo se probó (`FE-94`).
- **«Qué hace falta»** (`#que-hace-falta`), dentro de «Cómo se calcula»: las condiciones para tener hándicap en una modalidad y para tener puesto. Ahí llevan todos los avisos de lo que falta (`FE-92`).
- **Hándicap de cada arquero**, del más bajo al más alto. Al abrir una fila se ven los números de los que sale. Con menos de 3 fechas dice cuántas lleva. La modalidad que nunca tiró no muestra números como propios: dice que todavía no la tiró y qué se usa mientras tanto.
- **Resultado de cada fecha** (`?torneo=<id>`; sin él, la última): lo que se esperaba, lo que hizo, la diferencia, la ayuda y el total. Para tener puesto hacen falta 3 fechas previas y haber tirado antes las modalidades que dan al menos la mitad de los puntos de ese torneo. Quien no llega va aparte, sin puesto y con lo que le falta: «Le faltan 2 fechas», «Todavía no tiró campo».

Escuela e Iniciación tienen su propia tabla en las dos secciones. Solo cuentan los torneos publicados y no archivados. Si la API falla, la explicación se ve igual.

## 6. WAFA — Web App for Admin

Requiere sesión de administrador. Funciona **online**; puede leer datos cacheados sin conexión pero no crear ni editar.

### 6.1 Login
Usuario y password. Si es el primer ingreso, la app **obliga a cambiar el password** antes de dejar hacer cualquier otra cosa.

### 6.2 Home
Listado de torneos agrupados por estado: en proceso, sin iniciar, completados, publicados. Accesos a crear torneo, gestionar arqueros y gestionar temporadas.

### 6.3 Crear torneo (wizard)

**Paso 1 — Datos generales:** nombre, fecha, descripción, temporada a la que pertenece.

**Paso 2 — Recorrido:** cantidad de blancos; para cada blanco, modalidad y cantidad de flechas (precargada con el default del reglamento, editable de 1 a 12) y descripción opcional. Se puede reordenar, agregar y eliminar blancos. Un panel muestra en vivo el **máximo posible del torneo**.

Desde `FE-69` (2026-11-30), cada blanco de campo suma **cara** (triple spot, 40, 60 u 80 cm) y **distancia** (conocida o desconocida), y cada 3D el **animal**, elegido entre los activos del catálogo (§6.5 bis); los tres opcionales, «Sin indicar» por defecto. Con dos o más blancos de una modalidad, un panel «Todos los blancos de campo» (o «3D») los aplica de una vez. Cambiar la modalidad de un blanco borra los datos de la otra. Si no hay animales cargados, se avisa dónde se cargan (sin enlace: salir del wizard perdería el borrador). La revisión y la ficha del torneo los muestran, y editar el recorrido conserva los que ya tenía, aunque el animal se haya archivado después.

**Paso 3 — Participantes:** se eligen del padrón de arqueros o se crean nuevos ahí mismo. Se ve el conteo por categoría, con un aviso si la composición va a hacer difícil respetar la regla de escuela.

**Paso 4 — Revisión:** resumen completo, editable. Al confirmar, el sistema:
1. Congela un snapshot de cada arquero.
2. Asigna estacas según categoría.
3. Arma las patrullas (ver [`DOMAIN_WA.md`](DOMAIN_WA.md) §5).
4. Asigna blanco de inicio a cada patrulla.
5. Genera las credenciales de cada patrulla.

El torneo queda en estado `sin_iniciar`.

### 6.4 Arqueros
Padrón del club. Alta con **nombre, apellido y categoría** — sexo y DNI, por ahora, sólo los pide el autoregistro público (§5.5); `FE-29` los sigue sin pedir acá. Se pueden editar, archivar y eliminar.

- **Eliminar** solo está permitido si el arquero no participó de ningún torneo.
- Si ya participó, se puede **archivar**: deja de aparecer al armar torneos nuevos pero conserva todo su histórico y su lugar en los rankings.
- Un arquero archivado se puede **restaurar**.

#### Cola de aprobación (`BE-22`, `2026-10-25`)

Un arquero autoregistrado (§5.5) llega `pendiente` y **no aparece** en el padrón que alimenta el wizard de torneo hasta que el admin lo revisa. WAFA lista aparte a los `pendiente`, con los datos que mandó, y ofrece dos acciones:

- **Aprobar**: pasa a `aprobado` y queda disponible de inmediato para sumarlo a un torneo, sin recargar nada.
- **Rechazar**: lo borra del padrón. Como un `pendiente` nunca pudo haber participado de un torneo, el rechazo siempre se puede hacer — no hay un caso de "rechazar a alguien que ya tiró".

Las dos acciones quedan en el audit log.

### 6.5 Temporadas
Alta de temporadas con nombre, fecha de inicio y fin. Una temporada activa por vez (puede haber varias, pero la landing destaca la activa).

### 6.5 bis Animales — `2026-11-30`
El catálogo de animales que se eligen en los blancos 3D (`FE-68`, sobre `BE-40`). Acceso desde el inicio de WAFA. Alta con un nombre, renombrar en el lugar, archivar y reactivar. **Un animal no se borra**: archivarlo lo saca del selector, y los torneos que ya lo usan conservan su copia del nombre (decisiones 5 y 6 de la Fase 13). El nombre no se puede repetir, sin importar mayúsculas ni tildes («Jabalí» y «jabali» son el mismo); el aviso es el del servidor y lo escrito queda para corregirlo. Archivar no pide confirmación: es reversible y no cambia ningún torneo.

### 6.6 Patrullas (de un torneo)
Vista de todas las patrullas: composición, turnos («Turno AB» / «Turno CD»), la letra de cada arquero (`A`-`D`, `FE-78`), estaca, blanco de inicio y credenciales.

- **Mientras el torneo está `sin_iniciar`:** el admin puede reacomodar arqueros entre patrullas y unidades, eliminar patrullas y **crear nuevas** (`BE-30`: una patrulla nueva sale con su usuario y un PIN propio; las que ya estaban conservan el suyo). Un validador en vivo muestra qué reglas se estarían violando (ver `DOMAIN_WA.md` §5). **Avisa pero no bloquea**: el admin puede tener motivos válidos, y la excepción queda registrada.
- **Credenciales:** usuario y PIN visibles, con botón para **regenerar** el PIN y opción de mostrar un **QR** para que el líder entre sin tipear.
- Una vez el torneo pasa a `en_proceso`, las patrullas quedan congeladas.

### 6.7 Torneo (detalle)

**«Arqueros y pagos» sólo en torneos que cobran** (`FE-71`, 2026-11-30, decisión 8 de la Fase 13): el acceso aparece si el torneo tiene `payment.required`. Entrando por URL a uno gratuito, la pantalla dice «Este torneo no cobra inscripción». El servidor tampoco marca pagos en un torneo que no cobra (`PAYMENT_NOT_REQUIRED`). Si el admin desactiva el cobro con pagos ya marcados, los pagos quedan guardados y vuelven a verse al reactivarlo, pero mientras tanto el torneo recauda cero, en su pantalla y en la recaudación de la temporada, aunque el monto siga guardado.

**Sin iniciar:** configuración completamente editable. Botón **Iniciar torneo**.

**En proceso:**
- Seguimiento en vivo: blancos completados por patrulla, puntajes cargados, patrullas pendientes de firma. La pantalla **se refresca sola cada 30 s** mientras la pestaña está visible (en pausa con la pestaña oculta; al volver refresca de inmediato). Un refresco que falla no muestra nada: lo que ya se ve sigue siendo lo mejor que hay.
- Se pueden editar nombre, fecha, descripción, link de pre-inscripción y pago (`2026-11-10`, decisión 1 de la Fase 9).
- Solo se pueden editar los blancos **en los que ninguna patrulla cargó puntajes**. Un blanco con al menos un puntaje queda bloqueado en modalidad y flechas; su descripción, cara, distancia y animal se siguen editando (`FE-69`, `BE-43`). Los cambios llegan a las patrullas que entran de nuevo: las que ya están en el monte siguen con lo que bajaron.
- Acción de **desbloquear firma** si un arquero se fue sin firmar (queda en el audit log con motivo).

**Completado** (todas las patrullas cerraron su circuito):
- Vista de resultados completa: podios por categoría.
- Se pueden editar nombre, fecha, descripción y lo descriptivo de cada blanco (descripción, cara, distancia y animal; `SH-24`, 2026-12-01), y **corregir las flechas** de un arquero cuando la app no coincide con la planilla de papel, que es la fuente de verdad (`2026-11-10`, decisiones 2 y 3 de la Fase 9; ver `BE-25`).
- Botón **Publicar**.

**Publicado:**
- Los resultados están visibles en la landing y aplicados a la liga.
- Se editan nombre, descripción y lo descriptivo de cada blanco (`SH-24`, decisión 4 de la Fase 14, 2026-12-01). Nada de eso cambia un número: ni puntajes, ni podios, ni el ranking. La fecha no se edita (ubica al torneo en su temporada y en el orden del ranking). Para corregir puntajes se despublica.
- Existe **Despublicar** como escape de emergencia ante un error grave; revierte el impacto en la liga y queda en el audit log.

---

## 7. WAFL — Web App for Leader

**La aplicación crítica.** Offline-first total: una vez que el líder entra con conexión, la app funciona el recorrido completo sin señal.

### 7.1 Login
`patrullaN` + PIN de 6 dígitos, o escaneo del QR que muestra el admin. Al autenticar, la app **descarga el recorrido completo** (blancos, miembros, unidades, estacas, orden de inicio) y lo guarda en el dispositivo. A partir de ahí ya no necesita red.

Si el torneo no está `en_proceso`, la credencial no funciona.

### 7.2 Home
El torneo en curso y la lista de blancos **ordenados desde el blanco de inicio de esa patrulla**. Si la patrulla arranca en el 10 de un recorrido de 14, ve: `10, 11, 12, 13, 14, 1, 2, …, 9`.

Cada blanco muestra número, modalidad, cantidad de flechas y estado (pendiente / completo). Se toca para cargar.

Arriba, siempre visible, el **indicador de sincronización**: `Al día` / `N por enviar` / `Sin señal · N guardados` / `No se pudo enviar · <motivo>` (textos cortos desde `ref-7`; ver [`OFFLINE_SYNC.md`](OFFLINE_SYNC.md) §9).

### 7.3 Página de blanco
Muestra modalidad, cantidad de flechas, descripción y —desde `FE-70`— el animal del 3D o la cara y la distancia del campo («2 flechas · Ciervo · 1 de 14»), y los arqueros de la patrulla con **su letra (`A`-`D`: turno y lado, `FE-77`), qué turno tira primero y en qué estaca**.

La carga de puntaje:
- Teclado de tokens grande, adaptado a la modalidad de **ese** blanco (un blanco 3D ofrece `11 10 8 5 M`; el de sala ofrece `X 10 9 … 1 M`).
- Las flechas se ordenan automáticamente de mayor a menor al mostrarse.
- Se puede corregir una flecha ya cargada.
- **Cada toque guarda al instante en el dispositivo.** No hay botón "guardar" y no hay espera de red.
- Cuando todos los arqueros tienen su puntaje cargado, se habilita **Continuar** y se pasa al siguiente blanco del recorrido.

Un blanco se puede volver a editar mientras el circuito no esté cerrado.

### 7.4 Resultados (seguimiento)
Accesible en cualquier momento durante el recorrido: puntaje acumulado de cada arquero, 1er anillo, 2do anillo y `M` (desde `FE-54`, 2026-11-29; antes «inner» y «10»), y su puntaje blanco por blanco. Sirve para ir controlando.

### 7.5 Cierre y firmas
Cuando **todos los blancos del recorrido tienen puntaje de todos los arqueros**, se habilita **Resultados finales**.

Ahí, para cada arquero: puntaje por blanco, total, 1er anillo, 2do anillo, `M`, y un botón **FIRMAR** que abre un canvas para firmar con el dedo en la pantalla.

Con **todas** las firmas presentes, se habilita **Finalizar**. Al confirmarse:
- El circuito de esa patrulla queda **cerrado**: los puntajes ya no se editan desde la WAFL.
- Los datos se sincronizan con el servidor.
- Cuando todas las patrullas cerraron, el torneo pasa automáticamente a `completado`.

> **Aclaración importante frente al brief original.** El brief dice que hacen falta las firmas "para poder guardar los datos". En esta implementación los puntajes se **guardan siempre**, desde la primera flecha: guardar recién al final significaría perder el recorrido entero si el celu se apaga. Las firmas no habilitan el guardado, habilitan el **cierre**: sin todas las firmas, la patrulla queda `pendiente_firma`, el puntaje no es definitivo y no entra al ranking hasta resolverse.

---

## 8. Máquina de estados del torneo

```
   ┌──────────────┐  iniciar   ┌──────────────┐  todas las patrullas   ┌──────────────┐  publicar  ┌───────────┐
   │ sin_iniciar  │───────────▶│  en_proceso  │  cerraron el circuito  │  completado  │───────────▶│ publicado │
   └──────────────┘            └──────────────┘───────────────────────▶└──────────────┘            └───────────┘
          ▲                            │                                                                 │
          └────────────────────────────┘                                                           despublicar
              volver atrás, sólo con                                                          (emergencia, auditado)
              CERO puntajes cargados
```

| Estado | Quién escribe | Visible en landing |
|---|---|---|
| `sin_iniciar` | Admin (todo, **incluidos los participantes**) | Si su fecha es de hoy en adelante: en «Próximas fechas» y con ficha propia —convocatoria, inscriptos (nombre, apellido, categoría) y patrullas—, sin datos privados (§5.3, `BE-29`) |
| `en_proceso` | Líderes (puntajes) · Admin (nombre, fecha, descripción, link de pre-inscripción, pago y blancos vírgenes) | Solo patrullas y avance, sin puntajes |
| `completado` | Admin (nombre, fecha, descripción, lo descriptivo de los blancos y **corrección de puntajes** contra la planilla de papel) | Solo patrullas y avance |
| `publicado` | Admin, sólo nombre, descripción y lo descriptivo de los blancos (para corregir puntajes: despublicar, corregir, publicar) | Todo: resultados, podios, rankings |

Transiciones inválidas rechazadas por el servidor con `409 INVALID_STATE_TRANSITION`.

**Qué campo se edita en qué estado** vive en un solo lugar, `camposEditables` de `@bal/shared` (`SH-11`, `2026-11-10`): lo leen el servicio que guarda y la pantalla que muestra el formulario, así no pueden decir cosas distintas. Un campo fuera de la tabla se rechaza con `FIELD_NOT_EDITABLE`. La regla de «un blanco con puntajes no se toca» es aparte, en el servicio: necesita mirar la base. Con el torneo completado o publicado, `exigirRecorridoDescriptivo` rechaza con `TARGET_STRUCTURE_LOCKED` cualquier cambio de estructura del recorrido (blancos agregados o quitados, modalidad o flechas), nombrando cada blanco.

### 8.3 Archivar un torneo publicado (`BE-26`, `2026-11-10`)

**No es un estado nuevo, es una marca sobre `publicado`.** Un torneo archivado sigue publicado, pero **no suma al ranking de la temporada** y **no se ve en la landing**: ni en el listado, ni su detalle, ni sus tarjetas de puntaje, ni en el historial de la ficha de un arquero (decisión 5 de la Fase 9). En WAFA sigue visible, marcado. Se revierte: desarchivar lo devuelve y el ranking queda como estaba. Archivar y desarchivar piden motivo y quedan en el audit log. Despublicar un archivado lo desarchiva en la misma operación: un `completado` archivado no tiene sentido. Qué suma al ranking lo decide una sola consulta (`listQueSuman`), la misma para publicar, despublicar, archivar, desarchivar y `db:reconcile`.

### 8.1 Volver a `sin_iniciar` (`REF2-3`)

Es la vuelta atrás de **un arranque por error**, y por eso su guarda es dura: sólo si el torneo no tiene **ni un solo puntaje**. Con un blanco anotado ya hay trabajo de una patrulla en el monte, y volver atrás lo dejaría colgando de un torneo que dice no haber empezado. Se responde `409 TOURNAMENT_HAS_SCORES`, con cuántos puntajes hay.

**Las patrullas y sus PIN se conservan.** Si arrancaste por error, volvés, corregís y arrancás de nuevo: la planilla impresa sigue sirviendo. Regenerar los PIN obligaría a reimprimir por un error de un toque.

**Las sesiones de patrulla vivas dejan de poder anotar.** Este estado es el único momento en que una sesión emitida con el torneo en curso sobrevive a que el torneo deje de estarlo, así que `/wafl/sync` verifica el estado del torneo y rechaza las ops —una por una, con 200, para que el outbox del cliente no reintente para siempre—. Lo destapó el `/security-review` de esa tanda; ver `BITACORA.md`.

### 8.2 Cambiar los participantes

Sólo con el torneo `sin_iniciar`. ~~Rearma las patrullas; los PIN cambian, porque las patrullas son nuevas.~~ **Desde `2026-11-17` no rearma** (decisión 5 de la Fase 10, `BE-31`): quien se baja sale de su patrulla y quien entra se incorpora a una existente —o a una nueva, si no hay lugar— sin mover a nadie más (`DOMAIN_WA.md` §5.x). Las patrullas, sus PIN impresos y lo que el admin ajustó a mano se conservan; lo que no cumpla `H1`-`H4` se avisa en el editor. Cambiar estacas o la cantidad de blancos sí rearma, porque cambia la estructura.

**Rearmar patrullas** (`POST /admin/tournaments/:id/patrols/rebuild`) es ahora una acción explícita: vuelve a correr el armado sobre los inscriptos, con **PIN nuevos**, y conserva los pagos.

Con el torneo en marcha se rechaza con `409`: las patrullas ya están en el monte con su planilla impresa, y rearmarlas desde el escritorio dejaría al líder mirando una lista que no coincide con la gente que tiene al lado.

---

## 9. User stories con criterios de aceptación

### US-01 · El admin crea el torneo del mes
> Como administrador, quiero crear un torneo definiendo su recorrido y sus participantes, para que las patrullas queden armadas antes de que empiece.

- **Dado** un recorrido de 14 blancos (1-6 en 3D a 2 flechas, 7-12 en campo a 3, el 13 aire libre a 6 y el 14 sala a 3) **y** 20 arqueros inscriptos, **cuando** confirmo la creación, **entonces** el torneo queda en `sin_iniciar` con las 14 configuraciones de blanco, los 20 participantes con su estaca asignada, las patrullas armadas y las credenciales generadas.
- **Y** el máximo posible del torneo se calcula como `6×(2×11) + 6×(3×6) + 1×(6×10) + 1×(3×10) = 132 + 108 + 60 + 30 = 330`.
- **Y** ninguna patrulla es 100% escuela; si no alcanzan los seniors, veo un aviso explícito.
- **Y** las patrullas arrancan en blancos repartidos a lo largo del circuito.

### US-02 · El líder anota sin señal
> Como líder de patrulla, quiero anotar todo el recorrido sin conexión, para que la falta de señal no frene el torneo.

- **Dado** que ingresé con conexión y la app descargó el recorrido, **cuando** pierdo la señal por completo, **entonces** puedo cargar el puntaje de los 14 blancos, ver los resultados parciales y navegar entre blancos, sin ningún error.
- **Y** cada toque de flecha se refleja en pantalla en menos de 50 ms.
- **Y** el indicador muestra `Sin señal` y la cantidad de cambios guardados.
- **Cuando** vuelve la señal, **entonces** todo se sincroniza solo y el indicador pasa a `Al día`, sin que yo haga nada.

### US-03 · No se pierde nada
> Como líder de patrulla, quiero que nada se pierda si se cierra la app, para no tener que recargar puntajes.

- **Dado** que cargué 8 blancos, **cuando** cierro el navegador, se apaga el celu o se recarga la página, **entonces** al volver a abrir la app veo los 8 blancos cargados exactamente igual.
- **Y** si un cambio no había llegado al servidor, sigue en la cola y se envía cuando haya señal.

### US-04 · Cargar el puntaje de un blanco
> Como líder, quiero cargar las flechas de cada arquero rápido y sin errores.

- **Dado** un blanco 3D de 2 flechas, **cuando** abro la carga, **entonces** el teclado ofrece solo `11 10 8 5 M`.
- **Y** al cargar `8` y luego `11`, se muestran como `11, 8` con total `19`.
- **Cuando** intento continuar sin haber cargado a todos los arqueros, **entonces** el botón está deshabilitado y se indica quién falta.
- **Y** puedo corregir una flecha ya cargada y el total se recalcula.

### US-05 · Firmar y cerrar
> Como arquero, quiero revisar y firmar mi puntaje, para validar que es correcto.

- **Dado** que todos los blancos están cargados, **cuando** abro Resultados finales, **entonces** veo mi puntaje por blanco, mi total y mis `X`, `10` y `M`.
- **Cuando** firmo en la pantalla, **entonces** mi firma queda guardada con fecha y hora.
- **Y** el botón Finalizar solo se habilita con **todas** las firmas de la patrulla.
- **Cuando** finalizo, **entonces** el circuito de mi patrulla queda cerrado y ya no se edita.

### US-06 · El admin sigue el torneo en vivo
> Como administrador, quiero ver el avance de todas las patrullas durante el torneo.

- **Dado** un torneo `en_proceso`, **cuando** entro al detalle, **entonces** veo cuántos blancos completó cada patrulla y los puntajes cargados hasta el momento.
- **Y** puedo editar un blanco solo si ninguna patrulla cargó puntaje en él.
- **Cuando** intento editar un blanco ya tirado, **entonces** la acción está bloqueada con una explicación.

### US-07 · Publicar resultados
> Como administrador, quiero publicar el torneo para que los resultados lleguen a los arqueros.

- **Dado** un torneo `completado`, **cuando** publico, **entonces** los podios por categoría, los puntajes y las estadísticas quedan visibles en la landing.
- **Y** los puntos de liga (5-4-3-2-1 por categoría) se suman al ranking de la temporada.
- **Y** el mejor puntaje normalizado de cada arquero se actualiza si mejoró su marca.
- **Y** la acción queda en el audit log con quién y cuándo.

### US-08 · Consultar el ranking
> Como visitante, quiero ver el ranking de la liga por categoría.

- **Dado** una temporada con ≥ 2 torneos publicados, **cuando** entro a Ranking, **entonces** veo cada categoría con sus arqueros ordenados por puntos de liga.
- **Y** puedo conmutar al ranking por mejor puntaje, que muestra %, bruto y torneo de origen.
- **Y** los arqueros con menos de 2 torneos aparecen aparte, marcados como "aún no clasifican".

### US-09 · Instalar la app y actualizarla
> Como usuario de WAFA o WAFL, quiero instalar la app en el celu y enterarme cuando hay una versión nueva.

- **Cuando** entro desde el navegador por primera vez, **entonces** la app me propone instalarla en el dispositivo.
- **Cuando** hay una versión nueva disponible, **entonces** veo un aviso con un botón para actualizar.
- **Y la app nunca se actualiza sola en medio de un torneo** — la actualización es siempre una decisión explícita del usuario.

---

## 10. Casos borde y su resolución

| Situación | Resolución |
|---|---|
| Un arquero se va antes de firmar | La patrulla queda `pendiente_firma`. El admin puede **desbloquear la firma** desde WAFA indicando el motivo; queda en el audit log. |
| El celu del líder muere a mitad del recorrido | Otro miembro entra con la misma credencial en su celu y descarga el estado del servidor. Se pierde solo lo que no se había sincronizado; con señal intermitente, casi nada. |
| El líder anota desde dos dispositivos a la vez | Gana la escritura con `clientUpdatedAt` más reciente por blanco y arquero. Se registra el conflicto. |
| Un arquero no se presenta | El admin lo quita del torneo mientras esté `sin_iniciar`. Si el torneo ya arrancó, se marca su participación como `ausente`: no puntúa ni entra al podio. |
| No hay suficientes seniors para acompañar a los escuela | El armado automático **no** genera una patrulla 100% escuela: marca `requiereRevisionManual` y avisa al admin, que resuelve a mano. |
| Empate en el podio | Se aplica el desempate de `DOMAIN_WA.md` §8. Si persiste, **puesto compartido**: ambos en la misma posición, ambos reciben los puntos de liga de esa posición, y la siguiente posición se saltea. |
| Solo 1 arquero en una categoría | Gana su categoría y recibe 5 puntos de liga. Es correcto: la categoría existe con esa cantidad de participantes. |
| Un torneo se publica con un error | El admin puede **despublicar**: se revierte el impacto en la liga, el torneo vuelve a `completado` y todo queda en el audit log. |
| Se corta el wifi del club entero durante el torneo | Todas las WAFL siguen funcionando offline. Al volver la señal sincronizan en orden. El torneo nunca se detiene. |
| Un blanco quedó mal configurado y ya lo tiraron | No se puede editar. La corrección se hace por despublicación o se acepta como está — la integridad del puntaje ya firmado prevalece. |
| Dos arqueros con el mismo nombre y apellido | El padrón lo permite; se distinguen por su identificador interno y la UI muestra la categoría junto al nombre. |

---

## 11. Requisitos no funcionales

| Requisito | Criterio verificable |
|---|---|
| **Disponibilidad durante el torneo** | WAFL completa el recorrido entero con `navigator.onLine === false`. Verificado en E2E. |
| **Respuesta al anotar** | < 50 ms percibidos entre el toque y el cambio en pantalla. Sin red en el camino crítico. |
| **Carga inicial** | WAFL utilizable en < 2.5 s en 3G simulado. |
| **Móvil primero** | Todas las pantallas usables en 360 px de ancho. Cero scroll horizontal. |
| **Usable con guantes y al sol** | Targets táctiles ≥ 56 px en el teclado de scoring, ≥ 44 px en el resto. Contraste AA mínimo. |
| **Tema claro y oscuro** | Ambos disponibles, con respeto de la preferencia del sistema y sin parpadeo al cargar. |
| **Instalable** | WAFA y WAFL proponen instalación al primer ingreso desde el navegador. |
| **Aviso de actualización** | Notificación no intrusiva; la actualización nunca es automática. |
| **Seguridad** | Ver [`SECURITY.md`](SECURITY.md). Checklist completo verde antes de cada release. |
| **Idioma** | Español rioplatense en toda la interfaz. |

---

## 12. Fuera de alcance (versión 1)

Se dejan explícitamente afuera, para que nadie los asuma incluidos:

- Inscripción online de arqueros (los carga el admin).
- Pagos o cuotas.
- Fotos o perfiles de arqueros con imagen.
- Notificaciones push.
- Eliminatorias, matchplay o rondas de desempate por tiro.
- Múltiples clubes con administración separada (multi-tenant).
- Exportación a formatos federativos (Ianseo, etc.).
- Idiomas además del español.
