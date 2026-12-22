/** Cómo se escriben los números del hándicap. */

/** Hasta dos decimales, con coma: `39,75`. */
export const conDecimales = (n: number): string =>
  n.toLocaleString('es-AR', { maximumFractionDigits: 2 });

/** Un decimal: alcanza para leer un porcentaje. */
export const conUnDecimal = (n: number): string =>
  n.toLocaleString('es-AR', { maximumFractionDigits: 1 });

/** Con signo escrito, para que no dependa del color: `+14`, `−3`, `0`. */
export const conSigno = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** Las dos tablas, en el orden en que se muestran. */
export const TABLAS = [
  { clave: 'general', titulo: 'Tabla general' },
  { clave: 'formativas', titulo: 'Escuela e Iniciación' },
] as const;
