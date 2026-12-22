# Investigación — Hándicap v1 para la Liga Bahiense de Arquería

**Fecha:** 2026-12-22 · **Estado:** investigación terminada. **Motor elegido para la v1: promedio simple (opción C).** No hay código escrito; los valores de §9 siguen abiertos. Sigue en el [plan de acción](PLAN_HANDICAP_V1.md), que ajusta tres detalles de §7 y §8.

Analiza la primera alternativa ([explicación simple](Handicap_Liga_Bahiense_explicado_simple.pdf) y [fundamentos matemáticos](Handicap_Liga_Bahiense_fundamentos_matematicos.pdf)), la compara con otras y propone qué construir.

---

## 1. Conclusión

**Conviene modificar la propuesta de los PDF: conservar la idea y reemplazar el motor de cálculo por uno mucho más simple.**

- La idea es buena: un hándicap por modalidad, que se pondera según el recorrido de cada torneo y se suma como bonificación al puntaje. Encaja con una liga multitarget y con los datos que la app ya guarda.
- El motor es más complejo de lo que rinde. En simulación, un promedio de las últimas 6 fechas predice igual: se equivoca en 8,8 puntos sobre 240, contra 9,0 del modelo completo.
- Tal como está escrito, tiene tres problemas que hay que corregir sí o sí: los arqueros cargados con 0 puntos, las categorías con pocos arqueros y el requisito de 30 % de confianza por modalidad (§4).
- Hay un problema que **ningún** cálculo de los probados resuelve: escuela e iniciación mejoran más rápido de lo que el hándicap los sigue. Necesitan premio aparte.
- Hoy hay **un solo torneo publicado**. No alcanza para calibrar nada: conviene arrancar mostrando el hándicap sin premio.

---

## 2. Con qué datos contamos

Datos públicos de la web al 2026-12-22, sin nombres:

| | |
|---|---|
| Torneos publicados | 1 |
| Participantes | 22, todos con una sola fecha |
| Recorrido | 12 blancos: 6 de campo y 6 de 3D. Máximo 240 |
| Sala y aire libre | Todavía no se tiraron |
| Arqueros por categoría | escuela 6, compuesto 4, raso 4, longbow 3, recurvo 3, principiantes 2 |
| Con 0 puntos | 2, con los 12 blancos cargados en `M` |

Porcentaje medio del máximo, sin contar los dos ceros:

| Categoría | Campo | 3D |
|---|---:|---:|
| Compuesto | 73,6 | 75,6 |
| Raso | 55,6 | 68,8 |
| Longbow | 39,4 | 48,1 |
| Escuela | 36,6 | 54,8 |
| Principiantes | 37,0 | 44,3 |
| Recurvo (2 arqueros) | 24,1 | 46,6 |

La app ya guarda lo que hace falta: cada participante tiene sus puntos por modalidad (`byModality`), y su categoría y estaca quedan congeladas al armarse el torneo. No hace falta leer flecha por flecha ni cambiar cómo se cargan los puntajes.

Falta un dato: **no se guarda la distancia de cada blanco**. Eso descarta por ahora los sistemas basados en física, como el de Archery GB.

---

## 3. Cómo lo resuelven otros deportes

| Sistema | Cómo calcula | Qué sirve para la liga |
|---|---|---|
| **Archery GB** (tiro al blanco) | Modelo físico de dispersión. Necesita distancia y tamaño de cara. Promedia los mejores resultados | No es aplicable sin distancias. No pude confirmar si cubre campo y 3D |
| **NFAA** (campo, EE. UU.) | 80 % de lo que falta para el máximo, con los 3 mejores de los últimos 7 | Fórmula corta y ventana de fechas recientes |
| **Red River Archers** (liga 3D) | 85 % de lo que falta para 100, promedio de los 2 últimos | Una liga chica de 3D funciona con una regla de una línea |
| **Golf** (WHS) | Mejores 8 de 20, topes de suba, ajuste por las condiciones del día | El ajuste del día único para todos (con un mínimo de 8 resultados) y el tope contra trampas |
| **Bowling** (USBC) | Porcentaje de la diferencia con un puntaje base | El porcentaje define a quién favorece |

Los dos más parecidos a la liga, NFAA y Red River, **se calculan con papel y lápiz** y **no dan el 100 %** de la diferencia, para que mejorar siga valiendo la pena. Golf y bowling tampoco suelen dar el 100 %.

---

## 4. Análisis de los PDF

Rehíce sus cuentas y coinciden: dificultades, niveles y las bonificaciones de ejemplo (71 y 204). La matemática está bien hecha. Los supuestos de dispersión por flecha (22 en campo y 24 en 3D) también resultaron buenos: en el torneo real medí 22,3 y 20,9.

### 4.1 Qué conservar

- Un hándicap **por modalidad**, y un general ponderado por los puntos que aporta cada una al recorrido.
- La fórmula de la bonificación: `0,9 × (máximo − esperado)`, redondeada hacia abajo.
- Partir de la media de la categoría y acercarse al nivel propio con cada fecha.
- El hándicap usado en un torneo sale solo de fechas anteriores.
- Que la clasificación oficial no cambie: el hándicap es una tabla aparte.

### 4.2 Qué corregir sí o sí

**1. Un ausente cargado con `M` recibe un hándicap enorme.** El PDF excluye los blancos no tirados, pero no los que se cargaron como fallo. Con los datos reales, el recurvo que figura con 0 quedaría con una bonificación de 211. Si en la próxima fecha tira 120, termina con **331 sobre 240**. Además arrastra hacia abajo la media de su categoría. La app ya tiene la regla para esto (`cuentaParaEstadisticas`: participó y sumó más de 0); hay que usarla.

**2. La media de categoría falla con pocos arqueros.** Con menos de 3 en la categoría, el PDF usa la media de la estaca. Para recurvo, con 2 arqueros activos, eso da 57 en campo y 66 en 3D, porque en la estaca roja pesan los compuestos. Su nivel real fue 24 y 47. En escuela y principiantes el respaldo no agrega nada: cada una es la única categoría de su estaca.

**3. El 30 % de confianza por modalidad bloquea los premios.** El requisito se aplica a cada modalidad del torneo. En el recorrido de ejemplo del PDF, cada fecha con un solo blanco de sala suma 6,8 % de confianza: **nadie** tendría premio hasta tirar sala en 5 o 6 torneos, por un blanco que vale el 7 % del puntaje.

### 4.3 Qué simplificar

**4. La dificultad blanco por blanco no cambia el resultado.** El servidor no deja cerrar el circuito si falta algún puntaje, así que todos tiran todos los blancos. Solo importa la dificultad promedio de la fecha. El propio PDF lo reconoce en una nota.

**5. Los hándicaps viejos se mueven.** El modelo recalcula todo el historial con cada torneo. Un arquero puede ver cambiar su hándicap de una fecha pasada sin haber tirado, y eso es difícil de explicar.

**6. La «confianza %» no se entiende sola.** «Calculado con 4 fechas» dice lo mismo y cualquiera lo comprueba.

### 4.4 Qué explicar distinto

**7. «Gana el que más superó su nivel» no es exacto.** Con 0,9, el arquero de mayor nivel conserva una ventaja del 10 % de su puntaje esperado. Ejemplo sobre 240:

| | Esperado | Hizo | Superó por | Bonificación | Neto |
|---|---:|---:|---:|---:|---:|
| Longbow | 108 | 122 | **+14** | 118 | 240 |
| Compuesto | 185 | 192 | +7 | 49 | **241** |

Gana el compuesto aunque el longbow superó su nivel por el doble. No es un error, y §5 muestra por qué conviene, pero hay que decirlo así: *«gana el que más superó su nivel, con una pequeña ventaja para el que más puntos hace»*.

**8. Tirar mal a propósito rinde más de lo que dice el PDF.** Habla de 2 puntos, contando solo campo. Bajar 15 puntos porcentuales en un torneo entero da, sobre 452:

| Fechas previas | Puntos extra en el torneo siguiente |
|---:|---:|
| 2 | 16,9 |
| 3 | 13,2 |
| 8 | 6,3 |

---

## 5. Simulación

Simulé 400 ligas de 8 fechas, con 75 % de asistencia, 23 arqueros y el recorrido real. Los puntajes salen de un modelo físico de dispersión de flechas, no de las fórmulas del PDF, para no favorecerlo ni perjudicarlo.

### 5.1 ¿Qué cálculo predice mejor?

Error al predecir el puntaje de un arquero, sobre 240, descontando el efecto del día común a todos:

| Cálculo | Error |
|---|---:|
| **Promedio de las últimas 6 fechas (propuesto)** | **8,8** |
| Modelo del PDF | 9,0 |
| Promedio de las últimas 3 | 9,5 |
| Mejores resultados (estilo golf) | 9,9 |
| Solo la media de la categoría | 15,5 |

La diferencia entre los dos primeros es despreciable: en la práctica empatan. Según la cantidad de fechas previas:

| Fechas previas | 1 | 2 | 3 | 4 | 5 | 6 o más |
|---|---:|---:|---:|---:|---:|---:|
| PDF | 14,8 | 11,2 | 9,5 | 8,6 | 7,9 | 7,3 |
| Propuesto | 13,8 | 10,9 | 9,3 | 8,4 | 7,7 | 7,4 |

El error cae rápido hasta la tercera fecha. Por eso propongo pedir 3 para el premio.

### 5.2 ¿Qué porcentaje de bonificación es más justo?

Porcentaje de victorias por nivel. Lo ideal es que se parezca a la fila de inscriptos:

| | Alto (compuesto) | Medio (raso, recurvo) | Bajo (longbow, escuela, principiantes) |
|---|---:|---:|---:|
| **Inscriptos** | **22** | **31** | **48** |
| 1,00 | 8 | 29 | 63 |
| 0,90 | 16 | 31 | 53 |
| 0,85 | 23 | 32 | 45 |
| 0,80 | 29 | 32 | 39 |

Dar el 100 % favorece a los de menor nivel, porque sus puntajes varían más y tienen más días excepcionales.

**Solo entre seniors, 0,9 queda casi en el punto justo:**

| | Alto | Medio | Bajo |
|---|---:|---:|---:|
| Inscriptos seniors | 33 | 47 | 20 |
| Victorias con 0,90 | 30 | 46 | 24 |

### 5.3 Escuela y principiantes

Si mejoran unos 3,5 puntos porcentuales por fecha, ganan cerca del **87 %** de las veces siendo el 35 % de los inscriptos. Pasa con el PDF y con el cálculo propuesto, y cambiar el porcentaje casi no ayuda: el hándicap siempre mira hacia atrás.

Probé olvidar más rápido las fechas viejas y usar solo las últimas 3. Ninguna de las dos lo corrige. **Lo único que funcionó fue separar el premio.**

### 5.4 Límites

- Es una simulación, calibrada con **un** torneo. El recurvo se simuló con un nivel medio, más alto que el de los dos arqueros actuales.
- Supuse cuánto varía cada arquero de un día a otro. Con variaciones menores y mayores, el PDF y el promedio siguieron empatados, pero el porcentaje ideal se mueve: 0,9 le dio al nivel alto entre 13 y 21 % de las victorias.
- No incluye sala ni aire libre, porque no hay datos.
- El reglamento de golf no define el porcentaje por nosotros: con pocos jugadores admite subirlo, y con muchos de hándicap alto, bajarlo.

---

## 6. Las opciones

| | A. PDF tal cual | B. PDF corregido | **C. Promedio simple** |
|---|---|---|---|
| Precisión simulada (error) | 9,0 | 9,0 | **8,8** |
| Se verifica a mano | No | No | **Sí** |
| Los hándicaps viejos cambian | Sí | Sí | **No** |
| Resuelve los ceros y el requisito del 30 % | No | Sí | **Sí** |
| Lee de la base | Todas las flechas | Todas las flechas | **Un total por modalidad** |
| Datos nuevos que guardar | Varios | Varios | **Ninguno** |

- **A, mantener:** no lo recomiendo. Los ceros solos ya alcanzan para dar un ganador absurdo.
- **B, corregir lo mínimo:** funciona, pero mantiene toda la complejidad sin ganar precisión.
- **C, idea del PDF con motor simple:** la recomendada, y la **elegida para el Hándicap v1** el 2026-12-22.

### Candidatos para convivir más adelante

- **v2, por categoría:** todos los de una categoría reciben la misma bonificación. Sirve desde la primera fecha y se explica en un minuto. No empareja arqueros de distinto nivel dentro de la misma categoría (error 15,5).
- **v3, físico (estilo Archery GB):** permitiría comparar con otras ligas. Requiere cargar la distancia de cada blanco.

---

## 7. Propuesta: Hándicap v1

### 7.1 Las reglas

1. **Nivel por modalidad.** Es el promedio de los porcentajes del arquero en sus últimas 6 fechas, más una «fecha extra» con la media de su categoría:

   `nivel = (media de su categoría + suma de sus últimas fechas) / (1 + cantidad de fechas)`

2. **Hándicap** = `100 − nivel`.
3. **Puntaje esperado** = nivel de cada modalidad × puntos máximos de esa modalidad en el torneo.
4. **Bonificación** = `0,9 × (máximo del torneo − esperado)`, redondeada hacia abajo.
5. **Neto** = puntaje + bonificación.
6. **Ajuste del día.** Si en una modalidad todos rindieron por debajo de lo esperado, el recorrido fue difícil y los porcentajes de esa fecha se corrigen antes de entrar al promedio. Es un único número por modalidad, igual para todos, y no toca fechas anteriores. Se aplica con 8 o más arqueros con historia; se calcula como `suma de diferencias / (arqueros + 3)`.
7. **No cuentan** los ausentes ni quienes sumaron 0.
8. **Provisorio** hasta tener 3 fechas: se muestra, pero no compite por el premio.
9. **Tope contra trampas:** con 3 o más fechas, el hándicap no sube más de 3 puntos por torneo. En la simulación no empeoró la precisión (8,9).
10. **Dos tablas:** seniors por un lado, escuela y principiantes por otro.

Si un arquero nunca tiró una modalidad, se usa la media de su categoría en esa modalidad, sin bloquearle el premio. Si nadie de la categoría la tiró, falta definir el valor inicial; lo más simple es usar su nivel en las otras modalidades.

### 7.2 Ejemplo completo

Longbow con 3 fechas previas, en un torneo de 108 puntos de campo y 132 de 3D:

| | Campo | 3D |
|---|---:|---:|
| Media de la categoría | 39 | 48 |
| Sus 3 fechas | 38 · 42 · 40 | 50 · 47 · 53 |
| **Nivel** | (39+38+42+40) / 4 = **39,75** | (48+50+47+53) / 4 = **49,5** |
| Hándicap | 60,25 | 50,5 |
| Esperado | 42,9 | 65,3 |

Esperado total: 108,3. Bonificación: 0,9 × (240 − 108,3) = **118**. Si tira 122, su neto es **240**.

En pantalla: **«Esperado 108 · Hiciste 122 · +14»**. Es lo que más le va a interesar al arquero, gane o no.

### 7.3 Cómo arrancar

1. **Fechas 1 a 3:** se publica la tabla con el cartel «en prueba», sin premio.
2. **Con 3 o 4 fechas:** se compara lo esperado con lo que pasó, y se decide si sigue y con qué porcentaje.
3. **Fin de temporada:** la liga decide si se queda, cambia o se saca.

---

## 8. Cómo entra en la web

### 8.1 La clave para poder sacarlo

**El módulo solo lee y no guarda nada.** El hándicap se calcula con los torneos ya publicados, en orden de fecha. Como cada torneo usa solo los anteriores, el resultado siempre es el mismo y no hace falta guardarlo.

Entonces no se agregan campos a los datos existentes, no se toca la publicación de torneos, y sacarlo no deja restos en la base.

### 8.2 Dónde va cada cosa

| Parte | Lugar |
|---|---|
| Reglas del cálculo, puras y con TDD | `packages/shared/src/handicap/v1/`, exportado aparte como `@bal/shared/handicap` |
| Lo común a todos los sistemas | `packages/shared/src/handicap/contrato.ts` |
| Servicio | `packages/api/src/services/handicap/` |
| Consulta de lectura | `packages/api/src/repositories/handicapRepo.ts` |
| Rutas | `GET /api/public/handicap` (sistemas activos) y `GET /api/public/handicap/v1/...` |
| Pantalla | `packages/landing/src/handicap/`, cargada solo al entrar |

**Código existente que se toca:** una variable en `env.ts`, el montaje en `app.ts`, una ruta en `App.tsx` y un enlace desde Ranking. WAFL no se toca: nada de esto pasa en el monte.

### 8.3 Convivencia de versiones

Cada sistema cumple el mismo contrato: recibe los torneos anteriores y el recorrido actual, y devuelve por arquero lo esperado, la bonificación, el neto y si es provisorio. Con eso, v1 y v2 se muestran lado a lado con la misma pantalla y sobre los mismos torneos, que es la comparación que la liga necesita para elegir.

Una variable, `HANDICAP_SISTEMAS=v1`, define cuáles están activos. Vacía, el hándicap desaparece sin tocar código.

### 8.4 Cómo se saca

1. **Apagarlo:** vaciar `HANDICAP_SISTEMAS`.
2. **Borrarlo:** eliminar esas carpetas y los cuatro puntos de enganche. No hay migración.

Conviene sumar un control en CI, como el que ya verifica las capas, que falle si algo fuera de esos cuatro puntos importa el módulo.

### 8.5 Costos y riesgos

- **Velocidad:** son dos consultas con caché de 60 segundos. En producción cada consulta tarda unos 190 ms.
- **Correcciones:** si se corrige un torneo viejo, cambian los hándicaps posteriores. El ranking ya se comporta así.
- **Si la liga pide** excluir una participación puntual (por ejemplo, una lesión) o congelar un acta, ahí sí haría falta una colección propia. No la incluiría en la v1.

---

## 9. Qué tiene que decidir la liga

| Decisión | Propuesta |
|---|---|
| Porcentaje de la bonificación | 0,9, a revisar con datos reales |
| Fechas previas para competir por el premio | 3 |
| Escuela y principiantes | Tabla aparte |
| Tope de suba del hándicap | 3 puntos por torneo |
| Al cambiar de temporada | El nivel sigue; la tabla de premios empieza de cero |
| Arquero que tira con dos arcos | Un hándicap por arco, como ya hace la app |
| Las primeras fechas | En prueba, sin premio |

Aparte del hándicap, conviene revisar por qué hay dos arqueros con todos los blancos en `M`. Si no fueron, deberían figurar como ausentes.

---

## 10. Fuentes

- NFAA: [Handicap](https://nfaausa.com/about/constitution/nfaa-handicap&term=) y [reglamento 2026-27](https://nfaausa.com/files/2026-27-nfaa-constitution-amp-by-laws-270126192212.pdf)
- [World Handicap System, reglas 2024](https://www.golfrsa.com/wp-content/uploads/2024/01/WHS_Rules_of_Handicapping_2024.pdf): regla 5.6 (condiciones del día) y apéndice C (porcentajes)
- [Jack Atkinson, The Archery Handicap System](https://jackatkinson.net/post/archery_handicap/)
- [Archery Geekery, Handicap System Maths](https://archerygeekery.co.uk/2024/12/02/handicap-system-maths/)
- [South Wansdyke Archers, guía de hándicaps](https://southwansdykearchers.co.uk/wp-content/uploads/2024/01/SWAC-Target-Archery-Rounds_Handicaps-and-Classifications-v3.pdf)
- [Red River Archers, liga por equipos](https://www.redriverarchers.org/Team-League)
- [USBC, Handicap Facts](https://images.bowl.com/bowl/media/legacy/internap/bowl/rules/pdfs/Handicap%20Facts.pdf)
- [Maynooth University, estudio estadístico del hándicap en bowling](https://mural.maynoothuniversity.ie/id/eprint/11369/1/DON_Statistical_2012.pdf)
