# Hándicap v1 — las reglas

La norma del hándicap v1. El porqué de cada número está en [`INVESTIGACION_HANDICAP_V1.md`](INVESTIGACION_HANDICAP_V1.md); el código, en `packages/shared/src/handicap/v1/`.

**No da premios ni cambia el ranking.** Se calcula al leer, con los torneos publicados y no archivados de todas las temporadas. No guarda nada.

## Los números

| Parámetro | Valor | Qué es |
|---|---:|---|
| `ventana` | 6 | Cuántas de las últimas fechas entran en el nivel |
| `minimoDeFechas` | 3 | Fechas previas para tener puesto |
| `minimoDelRecorrido` | 50 | Qué parte de los puntos del día, en %, tiene que ser de modalidades que ya tiró para tener puesto |
| `porcentajeDeAyuda` | 90 | Qué parte de lo que falta para el máximo se da como ayuda |
| `topeDeSuba` | 3 | Cuánto puede subir el hándicap de una modalidad por torneo |
| `minimoParaAjuste` | 8 | Arqueros con historia para ajustar por la dificultad del día |
| `contraccionDelAjuste` | 3 | Cuánto se achica el ajuste cuando hay pocos |

## La cuenta

Cada fecha usa **solo las anteriores**: agregar una no mueve las tablas viejas. Dos torneos del mismo día se ordenan por id.

1. **Quién cuenta.** Un activo que sumó puntos (`cuentaParaEstadisticas`). Los ausentes y los que terminaron con 0 no figuran ni entran en ninguna media.
2. **Una historia por arquero y categoría.** Quien cambia de categoría empieza de nuevo.
3. **Nivel** en una modalidad: `(media de la categoría + suma de sus últimos porcentajes ajustados) / (1 + cuántos son)`. La media de la categoría es el promedio de los promedios de sus arqueros. Quien debuta parte de esa media.
4. **Modalidad que nadie de la categoría tiró:** el promedio de sus niveles en las otras. Si no hay ninguno, no hay puntaje esperado.
5. **Tope.** Con 3 fechas o más, contando la última, el nivel de una modalidad no baja más de 3 puntos por torneo publicado. No se aplica sobre un nivel estimado con la regla 4.
6. **Hándicap** = `100 − nivel`. El general pondera cada modalidad por los puntos que tuvo en la última fecha.
7. **Esperado** = suma de `nivel × máximo de la modalidad / 100`, redondeado al entero.
8. **Ayuda** = `⌊90 × (máximo − esperado) / 100⌋`, con el esperado ya redondeado. **Total** = lo que hizo + ayuda.
9. **Ajuste del día,** por modalidad y después de armar la tabla: con 8 o más arqueros que ya la habían tirado, `suma de (porcentaje − nivel) / (cantidad + 3)`. Se resta a los porcentajes de esa fecha, que quedan entre 0 y 100.
10. **Para tener puesto** hacen falta las dos: 3 fechas previas en la categoría, y que las modalidades que ya tiró sumen al menos el 50 % de los puntos de ese torneo. A quien no llega se lo lista al final, sin puesto y con lo que le falta. No cambia la ayuda de nadie. Se pide la mitad, y no todas las modalidades, para que un blanco suelto de una modalidad poco común no deje a nadie afuera.
11. **Dos tablas:** la general (categorías senior) y la de Escuela e Iniciación. Cada una numera desde 1.
12. **Puesto** por total, compartido si empatan.

## Ejemplo

Longbow con 3 fechas, en un torneo de 108 puntos de campo y 132 de 3D. La media de su categoría es 39 en campo y 48 en 3D; hizo 38, 42 y 40 en campo, y 50, 47 y 53 en 3D.

- Nivel de campo: (39 + 38 + 42 + 40) / 4 = 39,75. Nivel de 3D: (48 + 50 + 47 + 53) / 4 = 49,5.
- Esperado: 39,75 % de 108 + 49,5 % de 132 = 108,27 → **108**.
- Ayuda: 90 % de (240 − 108) = 118,8 → **118**.
- Si hace 122: diferencia **+14**, total **240**.

## El documento para los arqueros

`packages/landing/public/handicap-v1.pdf` explica todas las cuentas, con fórmulas y ejemplos. Se abre desde `/handicap`. Lo hace un script, y **los ejemplos los calcula el motor**:

```bash
pnpm --filter @bal/shared build && node scripts/handicap-pdf.mjs
```

Hay que volver a correrlo si cambia un parámetro o una regla. Si cambia un parámetro y no se corre, falla `handicap.test.tsx`: el PDF lleva anotados los que usó. Un cambio de regla no lo detecta nadie: hay que corregir el texto del script a mano.

## Cómo sacarlo

**Apagarlo:** vaciar `HANDICAP_SISTEMAS` y reiniciar el servicio. Desaparecen la página, los enlaces, la sección de la ficha, el documento y las rutas de la API. Un link guardado lleva a la portada.

**Borrarlo del código:**

1. Borrar `packages/shared/src/handicap/`, `packages/api/src/services/handicap/`, `packages/api/src/routes/handicap.ts`, `packages/landing/src/pages/handicap/` y `packages/landing/src/pages/Handicap.tsx`.
2. Borrar los tests: `packages/shared/tests/handicap-v1.test.ts`, `packages/api/tests/handicap.test.ts`, `packages/api/tests/handicap-removible.test.ts`, `packages/landing/src/handicap.test.tsx`, `e2e/fase-16.spec.ts` y el bloque «hándicap» de `packages/api/tests/estaticos.test.ts`.
3. Borrar las líneas que lo enganchan en `packages/shared/package.json`, `packages/api/src/{env,app}.ts`, `packages/api/src/middleware/estaticos.ts`, `packages/landing/src/{App.tsx,components/ui.tsx,components/portada/Hero.tsx,pages/Ranking.tsx,pages/Archer.tsx}`, `packages/landing/vite.config.ts`, `e2e/servidor.ts` y `.env.example`.

4. Borrar el documento: `packages/landing/public/handicap-v1.pdf` y `scripts/handicap-pdf.mjs`.

**No hay datos que migrar.** `handicap-removible.test.ts` vigila que ningún otro archivo del código lo nombre.
