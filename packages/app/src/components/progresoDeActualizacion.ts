/**
 * Las piezas puras de «Actualizar» con progreso (`FE-55`).
 *
 * **El progreso es simulado, la instalación no.** `needRefresh` se enciende recién cuando el
 * service worker nuevo terminó de instalarse y quedó en `waiting`: lo descargado ya está en el
 * dispositivo. Lo que falta —activarlo y recargar— dura menos de un segundo, demasiado poco para
 * que un usuario inexperto entienda que pasó algo. La barra le da ese tiempo.
 *
 * Sin React ni I/O salvo `sessionStorage` y `document`, envueltos para que nunca tiren.
 */

/** Lo que tarda la barra en llenarse. Menos de 2 s no se lee; más de 4 s ya es esperar. */
export const DURACION_DE_INSTALACION_MS = 2500;

/** Cada cuánto se recalcula el progreso. La transición CSS suaviza los saltos entre pasos. */
export const PASO_DE_PROGRESO_MS = 100;

/**
 * Cuánto se espera la recarga después de pedirla, antes de darla por fallida. La activación real
 * tarda menos de un segundo; ocho dan margen a un teléfono viejo sin dejar al usuario colgado.
 */
export const ESPERA_DE_RECARGA_MS = 8000;

/** Cuánto queda a la vista «App actualizada» después de la recarga. */
export const DURACION_DE_CONFIRMACION_MS = 5000;

const CLAVE_DE_MARCA = 'bal:version-antes-de-actualizar';

/**
 * Porcentaje entero (0..100) a mostrar `ms` milisegundos después de tocar «Actualizar».
 *
 * Curva *ease-out* cúbica: avanza rápido al principio —el toque tuvo efecto— y frena cerca del
 * final, que es como se siente un instalador de verdad. Llega a 100 exactamente en
 * `DURACION_DE_INSTALACION_MS`, ni antes ni después: al 100 se pide la recarga.
 */
export function progresoSimulado(ms: number): number {
  const t = Math.min(Math.max(ms / DURACION_DE_INSTALACION_MS, 0), 1);
  const avance = 1 - (1 - t) ** 3;
  // `floor`, no `round`: con `round`, el 99,6 % de los últimos 100 ms se vería como 100 antes de
  // tiempo. El 100 sale sólo con `t === 1`.
  return t === 1 ? 100 : Math.floor(avance * 100);
}

/**
 * Lo que distingue una versión de otra: el `src` del script de entrada, que Vite firma con un
 * hash del contenido (`/assets/index-a1b2c3.js`). Si después de recargar es el mismo, la app
 * **no** se actualizó, y no hay que decir que sí.
 */
export function huellaDeVersion(): string {
  // El atributo tal cual está en el HTML, no `script.src`: ése sale absoluto y cambiaría con el
  // origen aunque la versión fuera la misma.
  return document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? '';
}

/** Se guarda antes de recargar. `sessionStorage` sobrevive a la recarga de la misma pestaña. */
export function guardarMarcaDeActualizacion(huella: string): void {
  try {
    sessionStorage.setItem(CLAVE_DE_MARCA, huella);
  } catch {
    // Ventana privada o almacenamiento bloqueado: la actualización sigue, sólo se pierde el aviso
    // de después.
  }
}

/** Lee la marca y la borra: la confirmación se muestra una sola vez. */
export function tomarMarcaDeActualizacion(): string | null {
  try {
    const marca = sessionStorage.getItem(CLAVE_DE_MARCA);
    sessionStorage.removeItem(CLAVE_DE_MARCA);
    return marca;
  } catch {
    return null;
  }
}
