/**
 * Marca de la Liga Bahiense de Arquería.
 *
 * Un blanco de tres anillos sobre una placa negra, con el arte de
 * `bv-easy-archery-battle` y **los colores del club**: el verde de la acción en el anillo
 * exterior, blanco en el medio y el rojo del club (`#e41d23`) en el centro.
 *
 * **Historia de los colores.** `REF2-2` sacó de la marca los colores de estaca (el logo
 * anterior usaba rojo, azul y amarillo como identidad). El 2026-11-30 vuelve el rojo, sólo en
 * el centro, por pedido del club: una excepción acotada a la regla 8 (falta la confirmación
 * del autor). Es casi el mismo tono que la estaca roja; lo que lo distingue es que es la
 * marca y no lleva dato. `rojo-del-club.test.ts` limita dónde puede aparecer.
 *
 * **Colores fijos en los dos temas.** Una marca que cambia de color no es una
 * marca. La placa oscura le da su propio fondo, así que no depende del que
 * tenga detrás — que es lo que hace que funcione igual en el header claro, en
 * el oscuro y en el ícono de la pantalla de inicio.
 *
 * Sin degradados ni filtros: tiene que verse a 24px en un header y a 200px en
 * una planilla impresa en blanco y negro.
 */

export interface LogoProps {
  readonly size?: number;
  readonly className?: string;
  /**
   * Por defecto es **decorativo**: el nombre de la liga está escrito al lado.
   * Un lector de pantalla que anuncie los dos dice dos veces lo mismo.
   */
  readonly titulo?: string;
}

export function Logo({ size = 32, className, titulo }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      {...(titulo ? { role: 'img', 'aria-label': titulo } : { 'aria-hidden': true })}
    >
      {titulo && <title>{titulo}</title>}
      <rect width="64" height="64" rx="14" fill="#000" />
      <circle cx="32" cy="32" r="21" fill="none" stroke="#00b85c" strokeWidth="6" />
      <circle cx="32" cy="32" r="12.5" fill="none" stroke="#f4faf6" strokeWidth="6" />
      <circle cx="32" cy="32" r="6" fill="#e41d23" />
    </svg>
  );
}
