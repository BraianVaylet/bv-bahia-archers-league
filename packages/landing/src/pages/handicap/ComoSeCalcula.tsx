/**
 * «Cómo se calcula» (`FE-90`): el destino de «Más info», con todas las cuentas para quien quiera
 * seguirlas. Cada término se explica la primera vez que aparece.
 *
 * **Ningún número escrito a mano:** salen de `parametros`, los que usó el servidor. La norma está
 * en `docs/handicap/HANDICAP_V1.md`.
 */

import { type ParametrosV1, puntosDeAyuda } from '@bal/shared/handicap';
import type { ReactNode } from 'react';
import { clasesDeTarjeta, cn } from '../../components/ui.js';
import { ID_DE_QUE_HACE_FALTA } from './condiciones.js';
import { conDecimales } from './formato.js';
import { VerElDocumento } from './VerElDocumento.js';

export const ID_DE_COMO_SE_CALCULA = 'como-se-calcula';

/** El ejemplo de la norma: un longbow con tres fechas. */
const EJEMPLO = {
  modalidades: [
    { nombre: 'Campo', maximo: 108, media: 39, fechas: [38, 42, 40], nivel: 39.75 },
    { nombre: '3D', maximo: 132, media: 48, fechas: [50, 47, 53], nivel: 49.5 },
  ],
  maximo: 240,
  esperado: 108,
  hizo: 122,
} as const;

function Paso({ titulo, children }: { readonly titulo: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-h3">{titulo}</h3>
      {children}
    </div>
  );
}

function EjemploCompleto({ parametros }: { readonly parametros: ParametrosV1 }) {
  const { maximo, esperado, hizo, modalidades } = EJEMPLO;
  const ayuda = puntosDeAyuda(maximo, esperado, parametros);

  return (
    <div
      data-testid="ejemplo-completo"
      className={cn(clasesDeTarjeta({ densidad: 'amplia' }), 'flex flex-col gap-3')}
    >
      <h3 className="text-h3">Un ejemplo con todas las cuentas</h3>
      <p>
        Un arquero de longbow ya tiró {modalidades[0].fechas.length} fechas. Hoy hay {maximo} puntos
        en juego: {modalidades.map((m) => `${m.maximo} de ${m.nombre}`).join(' y ')}.
      </p>
      <ol className="flex list-decimal flex-col gap-2 pl-5">
        {modalidades.map((m) => (
          <li key={m.nombre}>
            <strong>Nivel de {m.nombre}:</strong> la media de su categoría es {m.media}&nbsp;% y en
            sus fechas hizo {m.fechas.map((f) => `${f}\u00a0%`).join(', ')}. (
            {[m.media, ...m.fechas].join(' + ')}) ÷ {m.fechas.length + 1} ={' '}
            <strong>{conDecimales(m.nivel)}&nbsp;%</strong>.
          </li>
        ))}
        <li>
          <strong>Esperamos:</strong>{' '}
          {modalidades.map((m) => `${conDecimales(m.nivel)}\u00a0% de ${m.maximo}`).join(' + ')} ={' '}
          <strong>{esperado}</strong>.
        </li>
        <li>
          <strong>Ayuda:</strong> {parametros.porcentajeDeAyuda}&nbsp;% de ({maximo} − {esperado}) ={' '}
          <strong>{ayuda}</strong>.
        </li>
        <li>
          <strong>Total:</strong> hizo {hizo}. {hizo} + {ayuda} = <strong>{hizo + ayuda}</strong>.
        </li>
      </ol>
    </div>
  );
}

/** Las condiciones, en detalle: adonde llevan los avisos de lo que falta (`FE-92`). */
function QueHaceFalta({ parametros: p }: { readonly parametros: ParametrosV1 }) {
  const { maximo, modalidades } = EJEMPLO;
  return (
    <section
      id={ID_DE_QUE_HACE_FALTA}
      data-testid="que-hace-falta"
      aria-labelledby="handicap-que-hace-falta"
      tabIndex={-1}
      className="flex flex-col gap-3 focus:outline-none"
    >
      <h3 id="handicap-que-hace-falta" className="text-h3">
        Qué hace falta
      </h3>
      <p>
        <strong>Para tener hándicap en una modalidad:</strong> tirar una fecha que tenga blancos de
        esa modalidad. Con una alcanza, y se calcula solo cuando se publica el torneo. Hasta
        entonces usamos la media de tu categoría.
      </p>
      <div className="flex flex-col gap-2">
        <p>
          <strong>Para tener puesto en una fecha:</strong> las dos cosas.
        </p>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>Haber tirado {p.minimoDeFechas} fechas antes, con la misma categoría.</li>
          <li>
            Que las modalidades que ya tiraste sumen al menos el {p.minimoDelRecorrido}&nbsp;% de
            los puntos de ese día.
          </li>
        </ul>
      </div>
      <p>
        Por ejemplo, un torneo de {maximo} puntos:{' '}
        {modalidades.map((m) => `${m.maximo} de ${m.nombre}`).join(' y ')}.
      </p>
      <ul className="flex list-disc flex-col gap-2 pl-5">
        {[...modalidades].reverse().map((m) => {
          const parte = (100 * m.maximo) / maximo;
          return (
            <li key={m.nombre}>
              Si antes sólo tiraste {m.nombre}: {m.maximo} de {maximo} puntos, el{' '}
              {conDecimales(parte)}&nbsp;%.{' '}
              <strong>{parte >= p.minimoDelRecorrido ? 'Tenés puesto.' : 'Todavía no.'}</strong>
            </li>
          );
        })}
      </ul>
      <p>Aunque no tengas puesto, ves tus números igual. Y esa fecha ya cuenta para la próxima.</p>
    </section>
  );
}

function Pregunta({ titulo, children }: { readonly titulo: string; readonly children: ReactNode }) {
  return (
    <div>
      <dt className="font-semibold">{titulo}</dt>
      <dd className="text-[var(--ink-muted)]">{children}</dd>
    </div>
  );
}

export function ComoSeCalcula({ parametros: p }: { readonly parametros: ParametrosV1 }) {
  return (
    <section
      id={ID_DE_COMO_SE_CALCULA}
      data-testid="como-se-calcula"
      aria-labelledby="handicap-como-se-calcula"
      tabIndex={-1}
      className="flex max-w-[680px] flex-col gap-6 border-t pt-8 focus:outline-none"
    >
      <div className="flex flex-col gap-2">
        <h2 id="handicap-como-se-calcula" className="text-h2">
          Cómo se calcula
        </h2>
        <p className="text-[var(--ink-muted)]">
          Las cuentas, paso a paso. El documento tiene todas las fórmulas, más ejemplos y cómo se
          probó.
        </p>
        <div>
          <VerElDocumento />
        </div>
      </div>

      <Paso titulo="De dónde salen los datos">
        <p>
          De los torneos publicados de la liga, de todas las temporadas. No cuentan quienes faltaron
          ni quienes terminaron con 0. Cada torneo usa sólo los anteriores: uno nuevo no cambia las
          tablas viejas.
        </p>
      </Paso>

      <Paso titulo="1. Tu nivel">
        <p>
          El nivel es el porcentaje de los puntos posibles que solés hacer. Tenés uno por modalidad:
          18&nbsp;m, aire libre, campo y 3D.
        </p>
        <p>
          Es el promedio de tus últimas {p.ventana} fechas y una «fecha extra»: la media de tu
          categoría. Con pocas fechas pesa más tu categoría. Con más fechas, pesa más lo tuyo.
        </p>
      </Paso>

      <Paso titulo="2. El ajuste del día">
        <p>
          Si a casi todos les fue peor de lo esperado, el recorrido fue difícil. Esa fecha se
          corrige para que no te baje el nivel. Si fue fácil, se corrige al revés.
        </p>
        <p>
          La corrección es igual para todos. Hacen falta al menos {p.minimoParaAjuste} arqueros que
          ya hayan tirado esa modalidad.
        </p>
      </Paso>

      <Paso titulo="3. Tu hándicap">
        <p>
          Es lo que le falta a tu nivel para llegar a 100. Con nivel 40, tu hándicap es 60.{' '}
          <strong>Más bajo es mejor.</strong>
        </p>
        <p>
          El hándicap de la lista junta todas tus modalidades. Pesan más las que tuvieron más puntos
          en la última fecha.
        </p>
      </Paso>

      <Paso titulo="4. Lo que esperamos que hagas">
        <p>
          Aplicamos tu nivel de cada modalidad a los puntos que hay en juego ese día, y sumamos. El
          resultado va sin decimales.
        </p>
      </Paso>

      <Paso titulo="5. Los puntos de ayuda">
        <p>
          Miramos cuánto falta desde lo que esperamos hasta el máximo del torneo. La ayuda es{' '}
          {p.porcentajeDeAyuda} de cada 100 de esos puntos, sin decimales.
        </p>
      </Paso>

      <EjemploCompleto parametros={p} />

      <QueHaceFalta parametros={p} />

      <Paso titulo={`¿Por qué ${p.porcentajeDeAyuda} y no 100?`}>
        <p>
          Con 100 ganarían casi siempre quienes hacen menos puntos, porque sus puntajes cambian más
          de una fecha a otra. Con {p.porcentajeDeAyuda}, quien hace más puntos conserva una pequeña
          ventaja.
        </p>
      </Paso>

      <Paso titulo="Para que sea justo">
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            <strong>Tope:</strong> desde la fecha {p.minimoDeFechas}, el hándicap de una modalidad
            no sube más de {p.topeDeSuba} puntos por torneo. Tirar mal a propósito no conviene.
          </li>
          <li>
            <strong>Tabla aparte:</strong> Escuela e Iniciación compiten entre sí, porque mejoran
            muy rápido.
          </li>
        </ul>
      </Paso>

      <div className="flex flex-col gap-3">
        <h3 className="text-h3">Preguntas</h3>
        <dl className="flex flex-col gap-4">
          <Pregunta titulo="¿Cambia el ranking?">
            No. El ranking de la liga sigue igual y no usa el hándicap.
          </Pregunta>
          <Pregunta titulo="¿Y si falto a una fecha?">
            Tu hándicap casi no cambia: no suma ni resta nada tuyo.
          </Pregunta>
          <Pregunta titulo="¿Y si tiro con dos arcos?">
            Tenés un hándicap por cada categoría en la que compitas.
          </Pregunta>
          <Pregunta titulo="¿Y si nunca tiré una modalidad?">
            Usamos la media de tu categoría hasta que la tires. Si ese día casi todo es de esa
            modalidad, ves tus números, pero no tenés puesto.
          </Pregunta>
          <Pregunta titulo="¿Por qué subió mi hándicap?">
            Porque tus últimas fechas fueron más bajas que las que salieron de la cuenta.
          </Pregunta>
        </dl>
      </div>

      <div className="flex flex-col items-start gap-1">
        <p className="text-sm text-[var(--ink-muted)]">
          Es una primera versión. Las reglas pueden cambiar con lo que veamos en las próximas
          fechas.
        </p>
        <a
          href="#contenido"
          className="inline-flex min-h-[44px] items-center font-medium text-[var(--nock-text)] underline underline-offset-2"
        >
          Volver arriba
        </a>
      </div>
    </section>
  );
}
