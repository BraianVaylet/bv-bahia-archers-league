/**
 * Aviso de que hay una versión nueva.
 *
 * **Es la mitad que le faltaba a la regla 7.** `registerType: 'prompt'` estaba
 * bien puesto en `vite.config.ts` desde siempre, pero nadie escuchaba: el
 * service worker nuevo se descargaba, quedaba en `waiting` esperando un mensaje
 * `SKIP_WAITING` que ningún código mandaba, y el usuario se quedaba con la
 * versión que tenía. En una PWA instalada, que casi no se cierra, eso es *para
 * siempre*.
 *
 * **Una barra, nunca un modal.** Recargar a mitad de un recorrido es
 * exactamente lo que la regla 7 prohíbe, así que esto no puede tapar la
 * pantalla ni robar el foco: informa y espera. Actualizar es siempre una
 * decisión del usuario, y no actualizar es una respuesta válida.
 *
 * **Después de «Actualizar», la barra no se va** (`FE-55`): muestra el progreso,
 * avisa que reinicia y, al volver, confirma que la versión nueva ya está. Antes
 * desaparecía y el usuario no sabía si había pasado algo.
 */

import { Button, cn } from './ui.js';

/**
 * - `oculto`: no hay versión nueva, o el usuario dijo «Ahora no».
 * - `oferta`: hay versión nueva; «Ahora no» y «Actualizar».
 * - `instalando`: la barra se llena.
 * - `listo`: 100 %, ya se pidió la recarga.
 * - `fallo`: pasó la espera y la recarga no llegó.
 * - `actualizado`: volvió de la recarga con otra versión.
 */
export type FaseDeVersion = 'oculto' | 'oferta' | 'instalando' | 'listo' | 'fallo' | 'actualizado';

export interface AvisoDeVersionProps {
  readonly fase: FaseDeVersion;
  /** 0..100. Sólo se usa en `instalando` y `listo`. */
  readonly progreso: number;
  readonly onActualizar: () => void;
  readonly onDespues: () => void;
  readonly onReintentar: () => void;
}

export function AvisoDeVersion({
  fase,
  progreso,
  onActualizar,
  onDespues,
  onReintentar,
}: AvisoDeVersionProps) {
  if (fase === 'oculto') return null;

  return (
    /*
      **`z-10`, no más.** El pad de firma es un `fixed inset-0` en `z-20`: con
      un z mayor, esta barra se le pondría encima justo cuando el arquero está
      firmando, que es el peor momento posible para ofrecerle nada.

      Queda por encima del contenido y puede llegar a tapar una barra de
      acción. Se acepta porque aparece sólo cuando hay versión nueva y se va
      con un toque — y porque la alternativa, empujar el contenido, obliga a
      cambiar el alto en las doce pantallas.
    */
    <div
      role="status"
      data-testid="aviso-version"
      className="fixed inset-x-0 bottom-0 z-10 border-t bg-[var(--surface-2)]
        px-4 py-3 flex flex-col gap-2 print:hidden"
    >
      {fase === 'oferta' && <Oferta onActualizar={onActualizar} onDespues={onDespues} />}
      {(fase === 'instalando' || fase === 'listo') && (
        <Instalando progreso={progreso} listo={fase === 'listo'} />
      )}
      {fase === 'fallo' && (
        <>
          <p className="text-sm">
            <strong>No se pudo terminar</strong> la actualización. Tus puntajes siguen guardados.
          </p>
          <Button ancho onClick={onReintentar}>
            Reintentar
          </Button>
        </>
      )}
      {fase === 'actualizado' && (
        <p className="text-sm">
          <strong>App actualizada.</strong> Ya tenés la versión nueva.
        </p>
      )}
    </div>
  );
}

function Oferta({
  onActualizar,
  onDespues,
}: Pick<AvisoDeVersionProps, 'onActualizar' | 'onDespues'>) {
  return (
    <>
      <p className="text-sm">
        Hay una <strong>versión nueva</strong> de la app. Se instala en unos segundos.
      </p>

      {/*
        «Ahora no» va primero en el DOM y con el mismo peso visual: en medio de
        un torneo la respuesta correcta casi siempre es esa, y la que se toca
        sin mirar tiene que ser la que no interrumpe.
      */}
      <div className="flex gap-2">
        <Button variante="secundario" ancho onClick={onDespues}>
          Ahora no
        </Button>
        <Button ancho onClick={onActualizar}>
          Actualizar
        </Button>
      </div>
    </>
  );
}

/**
 * La barra de progreso. Sin botones: una vez pedida, la actualización no se cancela.
 *
 * El texto de arriba cambia una sola vez (de «Instalando» a «Reiniciando») y es lo que oye el
 * lector de pantalla. El porcentaje va `aria-hidden`: cambia diez veces por segundo dentro de una
 * región `status` y se anunciaría cada vez. El valor lo lleva el `progressbar`.
 */
function Instalando({ progreso, listo }: { readonly progreso: number; readonly listo: boolean }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm">
          {listo ? (
            <>
              <strong>Listo.</strong> Reiniciando…
            </>
          ) : (
            <>
              <strong>Instalando</strong> la versión nueva…
            </>
          )}
        </p>
        <span aria-hidden="true" className="text-sm font-semibold tabular-nums">
          {progreso} %
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Instalación de la versión nueva"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progreso}
        className="h-2 overflow-hidden rounded-full border border-[var(--line-strong)] bg-[var(--surface)]"
      >
        {/*
          `scaleX` y no `width`: no recalcula el layout en cada paso. La transición dura lo mismo
          que un paso de progreso, así la barra se desliza en vez de saltar; con movimiento
          reducido salta, y el número avanza igual. Relleno en `--nock`, el acento de la acción
          primaria: nunca un color de estaca (regla 8).
        */}
        <div
          data-testid="relleno-de-progreso"
          className={cn(
            'h-full origin-left bg-[var(--nock)]',
            'motion-safe:transition-transform motion-safe:duration-100 motion-safe:ease-linear',
          )}
          style={{ transform: `scaleX(${progreso / 100})` }}
        />
      </div>

      <p className="text-xs text-[var(--ink-muted)]">Tus puntajes quedan guardados.</p>
    </>
  );
}
