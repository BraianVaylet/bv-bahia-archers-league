/**
 * Cómo funciona el hándicap, para cualquier edad (`FE-90`).
 *
 * **Reglas de escritura, con su test:** frases de hasta 15 palabras y ningún término técnico
 * (modalidad, promedio, porcentaje, nivel). Los términos se explican en `ComoSeCalcula`.
 */

import { type ParametrosV1, puntosDeAyuda } from '@bal/shared/handicap';
import { botonClases } from '@bal/ui';
import { clasesDeTarjeta, cn } from '../../components/ui.js';
import { VerElDocumento } from './VerElDocumento.js';

const MAXIMO_DEL_EJEMPLO = 240;
const EJEMPLO = [
  { nombre: 'Sofi', esperado: 100, hizo: 115 },
  { nombre: 'Tomi', esperado: 180, hizo: 182 },
] as const;

/** Son pasos de verdad: el orden dice algo, por eso van numerados. */
const PASOS = [
  {
    titulo: 'Miramos cómo venís tirando.',
    texto: 'Con tus últimas fechas calculamos cuántos puntos esperamos que hagas.',
  },
  {
    titulo: 'Te damos puntos de ayuda.',
    texto: 'Si recién empezás, recibís muchos. Si ya hacés muchos puntos, recibís pocos.',
  },
  {
    titulo: 'Sumamos todo.',
    texto: 'Los puntos que hiciste más los de ayuda. El total más alto queda primero.',
  },
] as const;

function Numero({ etiqueta, valor }: { readonly etiqueta: string; readonly valor: string }) {
  return (
    <div>
      <dt className="text-sm text-[var(--ink-muted)]">{etiqueta}</dt>
      <dd className="font-mono font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

/**
 * Lo que hizo y la ayuda, uno al lado del otro y **en la misma escala** para los dos arqueros: se
 * ve que una barra corta más una ayuda larga puede pasar a la otra. Es un refuerzo de los números
 * de abajo, por eso no se anuncia.
 */
function BarraDePuntos({
  hizo,
  ayuda,
  escala,
}: {
  readonly hizo: number;
  readonly ayuda: number;
  readonly escala: number;
}) {
  const ancho = (n: number) => ({ width: `${(100 * n) / escala}%` });
  return (
    <div
      aria-hidden="true"
      className="flex h-9 overflow-hidden rounded-[var(--radius-sm)] bg-[var(--surface-2)] font-mono text-sm font-semibold"
    >
      <span
        style={ancho(hizo)}
        className="flex items-center bg-[var(--ink)] pl-2.5 text-[var(--bg)]"
      >
        {hizo}
      </span>
      <span
        style={ancho(ayuda)}
        className="flex items-center bg-[var(--nock)] pl-2.5 text-[var(--nock-ink)]"
      >
        +{ayuda}
      </span>
    </div>
  );
}

function Ejemplo({ parametros }: { readonly parametros: ParametrosV1 }) {
  const arqueros = EJEMPLO.map((a) => {
    const ayuda = puntosDeAyuda(MAXIMO_DEL_EJEMPLO, a.esperado, parametros);
    return { ...a, ayuda, total: a.hizo + ayuda };
  });
  const escala = Math.max(...arqueros.map((a) => a.total));

  return (
    <section aria-labelledby="handicap-ejemplo" className="flex flex-col gap-3">
      <h2 id="handicap-ejemplo" className="text-h2">
        Un ejemplo
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {arqueros.map((a) => (
          <li
            key={a.nombre}
            data-testid={`ejemplo-${a.nombre}`}
            className={cn(clasesDeTarjeta({ densidad: 'amplia' }), 'flex flex-col gap-3')}
          >
            <h3 className="text-h3">{a.nombre}</h3>
            <BarraDePuntos hizo={a.hizo} ayuda={a.ayuda} escala={escala} />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 min-[400px]:grid-cols-4 sm:grid-cols-2 lg:grid-cols-4">
              <Numero etiqueta="Esperábamos" valor={`${a.esperado}`} />
              <Numero etiqueta="Hizo" valor={`${a.hizo}`} />
              <Numero etiqueta="Ayuda" valor={`+${a.ayuda}`} />
              <Numero etiqueta="Total" valor={`${a.total}`} />
            </dl>
          </li>
        ))}
      </ul>
      <p className="max-w-[640px]">
        Tomi hizo más puntos. Pero Sofi tiró mucho mejor que otras veces, y con la ayuda queda
        primera.
      </p>
    </section>
  );
}

export function ExplicacionSimple({ parametros }: { readonly parametros: ParametrosV1 }) {
  return (
    <>
      <section aria-labelledby="handicap-asi-funciona" className="flex flex-col gap-3">
        <h2 id="handicap-asi-funciona" className="text-h2">
          Así funciona
        </h2>
        <ol className="grid gap-4 min-[760px]:grid-cols-3 min-[760px]:gap-6">
          {PASOS.map((paso, i) => (
            <li key={paso.titulo} className="flex gap-3">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--nock-soft)] font-display text-lg font-bold"
              >
                {i + 1}
              </span>
              <div>
                <h3 className="pt-1 text-lg font-semibold">{paso.titulo}</h3>
                <p>{paso.texto}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <Ejemplo parametros={parametros} />

      <section aria-labelledby="handicap-que-hago" className="flex flex-col items-start gap-3">
        <h2 id="handicap-que-hago" className="text-h2">
          ¿Qué tengo que hacer yo?
        </h2>
        <p className="max-w-[640px]">
          Nada: vení a tirar y se calcula solo. Después de {parametros.minimoDeFechas} fechas, podés
          entrar en la tabla. También hace falta haber tirado antes ese tipo de blancos. Escuela e
          Iniciación tienen su propia tabla.
        </p>
        {/* Un enlace y no un botón: lleva a otra parte de la página y se puede compartir. */}
        <div className="flex flex-wrap gap-3">
          <a
            href="#como-se-calcula"
            className={cn(botonClases({ variante: 'primario' }), 'min-h-[52px]')}
          >
            Más info
          </a>
          <VerElDocumento />
        </div>
        <p className="text-sm text-[var(--ink-muted)]">
          Está en prueba: todavía no da premios y no cambia el ranking.
        </p>
      </section>
    </>
  );
}
