/**
 * Si la página de hándicap está prendida (Fase 16). Lo escribe la API en el `<html>`, a partir de
 * `HANDICAP_SISTEMAS`: la landing no pide nada para saber si muestra el enlace.
 *
 * Archivo aparte, sin dependencias: es lo único del módulo que baja con la portada.
 */
export function handicapActivo(): boolean {
  return (document.documentElement.dataset.handicap ?? '').split(' ').includes('v1');
}

export const RUTA_DE_HANDICAP = '/handicap';
