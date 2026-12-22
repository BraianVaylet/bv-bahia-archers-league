/**
 * El pie del sitio público (`REF7-4`, `docs/post/ref-7/DISENO.md` §4.17).
 *
 * **Es estático y va al final del documento.** Hasta `REF7-4` quedaba fijo abajo de la pantalla
 * y se comía ~80px de alto útil (`L-2`). Una landing es un documento: el pie se ve al terminar de
 * leer. Y **es sólo de la landing**: la PWA no tiene pie (decisión 5 de `INFORME.md`), así que la
 * variante compacta desapareció.
 *
 * Tres columnas: quién es la liga, sus páginas, y el acceso a la PWA. Debajo, la línea legal.
 *
 * **El acceso es uno solo, «Ingresar a la app», y no uno por rol** (`FUNCTIONAL.md` §5.1: una
 * sola puerta). La referencia de `DISENO.md` traía «Líderes de patrulla · Administración»; el
 * autor eligió mantener la puerta única (2026-11-09): quién sos lo pregunta la app, y nombrar
 * los roles acá era tener dos lugares donde mantenerlos. `e2e/ingreso.spec.ts` lo cuida.
 *
 * **Los dos logos llevan su nombre.** Un logo es una imagen: si la red no lo trajo o si se lee con
 * un lector de pantalla, lo único que queda es el texto.
 *
 * **No se imprime.** El pie es navegación y crédito; una planilla de puntajes no lo necesita.
 *
 * **No trae margen propio.** Tenía `mt-8` y los consumidores lo cancelaban con `mt-0`: un valor que
 * todo el mundo anula no es un default, es una trampa. El espacio, si hace falta, lo pone quien lo
 * usa.
 */

import cba from '../assets/cba.webp';
import { cn } from './cn.js';
import { type ComponenteDeEnlace, EnlaceNativo } from './enlace.js';
import { IconoEnlaceExterno } from './iconos/navegacion.js';
import { Logo } from './Logo.js';

/** El código del proyecto, que es público (`FE-37`). Un solo lugar: el pie y sus tests lo leen. */
export const REPOSITORIO = 'https://github.com/BraianVaylet/bv-bahia-archers-league';

export interface FooterProps {
  readonly className?: string;
  /** Con qué se dibujan los enlaces a las páginas de la landing. Ver `enlace.tsx`. */
  readonly enlace?: ComponenteDeEnlace;
  /**
   * A dónde va «Acceso». La PWA es otro build: se entra con un `<a>` común, que recarga. Quien lo
   * monta lo calcula con `enlaceEntreApps`, porque en desarrollo vive en otro puerto.
   */
  readonly hrefApp?: string;
  /** El nombre de la temporada activa. Si no se sabe, la línea legal no lo inventa. */
  readonly temporada?: string | null;
  /** Páginas que van después de las fijas: las que cada sitio prende o apaga. */
  readonly paginasExtra?: readonly { readonly texto: string; readonly href: string }[];
}

const PAGINAS = [
  { texto: 'Ranking', href: '/ranking' },
  { texto: 'Torneos', href: '/torneos' },
  { texto: 'Arqueros', href: '/arqueros' },
  { texto: 'Sumate al padrón', href: '/alta' },
] as const;

const ENLACE =
  'inline-flex items-center min-h-[44px] text-[var(--ink)] hover:text-[var(--nock-text)]';
const ROTULO = 'mb-2 font-mono text-eyebrow uppercase text-[var(--ink-muted)]';

export function Footer({
  className,
  enlace: Enlace = EnlaceNativo,
  hrefApp = '/app/',
  temporada,
  paginasExtra = [],
}: FooterProps) {
  return (
    <footer className={cn('border-t bg-[var(--surface)] print:hidden', className)}>
      <div className="mx-auto w-full max-w-[1200px] px-4 pt-12 pb-8 grid grid-cols-2 gap-8 min-[720px]:grid-cols-[2fr_1fr_1fr]">
        <div className="col-span-2 min-[720px]:col-span-1 flex flex-col gap-3">
          <span data-escudos className="flex items-center gap-3">
            {/*
              **El del CBA sobre una placa blanca, fija en los dos temas.**

              Es un PNG con fondo transparente y tinta oscura: sobre el fondo claro se ve, sobre el
              oscuro desaparece. Es el único asset del proyecto que depende del fondo y no se puede
              recolorear sin reinterpretar un logo que es de un club, no del proyecto.

              La placa es blanca literal, no un token: si siguiera al tema volvería a desaparecer.
            */}
            <span className="shrink-0 rounded-[var(--radius-sm)] bg-white p-1 flex items-center">
              {/* El `alt` no es decorativo: el nombre del club no está escrito al lado. */}
              {/* Al final de la página: no compite con la carga de lo que se ve arriba. */}
              <img
                src={cba}
                alt="Círculo Bahiense de Arquería"
                width={36}
                height={36}
                loading="lazy"
                decoding="async"
              />
            </span>
            <Logo size={44} className="shrink-0" />
          </span>

          <p className="max-w-[44ch] text-sm text-[var(--ink-muted)]">
            La Liga Bahiense de Arquería es organizada por el CBA (Círculo Bahiense de Arquería de
            Bahía Blanca). Torneos multitarget en nuestro predio.
          </p>
        </div>

        <nav aria-label="La liga">
          <h2 className={ROTULO}>La liga</h2>
          <ul>
            {[...PAGINAS, ...paginasExtra].map((p) => (
              <li key={p.href}>
                <Enlace href={p.href} className={ENLACE}>
                  {p.texto}
                </Enlace>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Acceso">
          <h2 className={ROTULO}>Acceso</h2>
          <ul>
            <li>
              <a href={hrefApp} className={ENLACE}>
                Ingresar a la app
              </a>
            </li>
          </ul>
        </nav>
      </div>

      <div className="mx-auto w-full max-w-[1200px] px-4 py-2 border-t flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13px] text-[var(--ink-muted)]">
        {/*
          Quién organiza y, en la misma letra chica, que la liga decide quién compite: anotarse en
          el padrón o pre-inscribirse a una fecha no garantiza un lugar (pedido del autor,
          2026-11-11). Sutil a propósito: es una condición, no un aviso.
        */}
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          <span>Círculo Bahiense de Arquería · Bahía Blanca</span>
          <span>La Liga se reserva el derecho de admisión.</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-4">
          {temporada ? <span className="font-mono">{temporada}</span> : null}
          {/*
            Sale del sitio: otra pestaña, sin `window.opener` ni referer para GitHub. Que abre otra
            pestaña se anuncia en texto oculto: con lector de pantalla no se ve abrirse.
            La línea legal pasa de `py-4` a `py-2`: el enlace ya trae sus 44px de alto.
          */}
          <a
            href={REPOSITORIO}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[44px] hover:text-[var(--nock-text)]"
          >
            Código fuente en GitHub
            <IconoEnlaceExterno size={16} />
            <span className="sr-only">(se abre en otra pestaña)</span>
          </a>
        </span>
      </div>
    </footer>
  );
}
