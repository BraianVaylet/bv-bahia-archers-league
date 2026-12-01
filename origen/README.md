# Imágenes de origen

Los archivos grandes de los que se parte (`wallpaper.png`, tal como llegó). De acá salen los assets
que se publican, con `node scripts/imagenes.mjs`.

Están afuera de `packages/ui/assets/` a propósito: esa carpeta se empaqueta
y se publica con `@bal/shared`, y un PNG de 2,8 MB no tiene por qué viajar con
la biblioteca. Acá quedan como referencia, para poder volver a generar las
salidas si cambia un tamaño o un formato.

| Archivo | Qué genera |
|---|---|
| `portada.webp` | `packages/ui/assets/portada.webp` (desde `FE-73`: la foto anterior, con la cara del blanco reemplazada por una reglamentaria) |
| `wallpaper.png` | Ya nada: fue la portada hasta el 2026-11-09 (`portada1.webp`) |

El logo del CBA vive en `packages/logos/` y genera `assets/cba.webp`. Es de un
club, no del proyecto: se reescala y nada más.
