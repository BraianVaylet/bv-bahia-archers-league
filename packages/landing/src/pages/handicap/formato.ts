/** Cómo se escriben los números del hándicap. */

/** Hasta dos decimales, con coma: `39,75`. */
export const conDecimales = (n: number): string =>
  n.toLocaleString('es-AR', { maximumFractionDigits: 2 });
