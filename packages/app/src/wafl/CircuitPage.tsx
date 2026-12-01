/**
 * Home de WAFL: el recorrido.
 *
 * Los blancos aparecen **ordenados desde el de inicio de la patrulla**: si
 * arranca en el 10 de un recorrido de 14, ve `10, 11, …, 14, 1, …, 9`.
 * El backend ya los manda rotados; acá sólo se muestran.
 *
 * Ver `docs/FUNCTIONAL.md` §7.2.
 */

import { datosDelBlanco } from '@bal/shared';
import { AnilloDeRecorrido, Cargando, ChipModalidad, useTituloDePagina } from '@bal/ui';
import { useEffect, useState } from 'react';
import { CerrarSesion } from '../components/CerrarSesion.js';
import { Button, clasesDeTarjeta, cn, Encabezado, Pantalla, Screen } from '../components/ui.js';
import type { BundleTarget, StoredBundle, StoredScore } from '../offline/db.js';
import { readScores } from '../offline/db.js';
import { useSyncStatus } from '../offline/useSyncStatus.js';
import { SyncBadge } from './SyncBadge.js';

/*
 * Acá había un `ETIQUETA: Record<Modality, string>` con los cuatro nombres
 * escritos a mano — la cuarta copia de la misma tabla en el proyecto, después
 * de las tres de estados que unificó `REF2-1`. Los nombres salen de `SCORING`,
 * que es el catálogo del reglamento, y ahora los pone `ChipModalidad`.
 */

export interface CircuitPageProps {
  readonly bundle: StoredBundle;
  readonly onAbrirBlanco: (target: BundleTarget) => void;
  readonly onResultados: () => void;
  readonly onCerrarSesion?: () => void;
}

export function CircuitPage({
  bundle,
  onAbrirBlanco,
  onResultados,
  onCerrarSesion,
}: CircuitPageProps) {
  useTituloDePagina('Recorrido');
  const [scores, setScores] = useState<StoredScore[]>([]);
  const [cerrando, setCerrando] = useState(false);
  /** Si la primera lectura de IndexedDB terminó. Ver el `if (!leido)` de abajo. */
  const [leido, setLeido] = useState(false);
  const { pending } = useSyncStatus();

  useEffect(() => {
    void readScores().then((s) => {
      setScores(s);
      setLeido(true);
    });
  }, []);

  const total = bundle.participants.length;

  /**
   * **Sólo los puntajes de esta patrulla.**
   *
   * `readScores()` devuelve el almacén entero, y los números de blanco se
   * repiten entre torneos: un líder que ya usó la app en otro torneo y entró al
   * siguiente sin cerrar sesión arrastraba esos puntajes, y el recorrido
   * aparecía completo sin haber cargado nada. El guard de abajo no alcanzaba
   * —`total` es mayor que cero— porque la cuenta se llenaba con arqueros que no
   * son de acá.
   */
  const mios = new Set(bundle.participants.map((p) => p.id));
  const propios = scores.filter((s) => mios.has(s.participantId));

  /**
   * Un blanco está completo cuando TODOS los arqueros tienen su puntaje.
   *
   * Con `total === 0` la comparación sería verdadera para todos los blancos:
   * un bundle sin arqueros daba el recorrido entero por hecho y habilitaba las
   * firmas. Sin arqueros no hay nada completo.
   */
  const completos = new Set(
    total === 0
      ? []
      : bundle.tournament.targets
          .map((t) => t.index)
          .filter((index) => {
            const delBlanco = propios.filter(
              (s) => s.targetIndex === index && s.arrows.length === arrowsDe(bundle, index),
            );
            return delBlanco.length >= total;
          }),
  );

  // El `> 0` es por la misma razón: un torneo sin blancos daba `0 === 0`.
  const recorridoCompleto =
    bundle.tournament.targets.length > 0 && completos.size === bundle.tournament.targets.length;

  /**
   * **El avance no se pinta hasta haber leído.** Antes de la lectura no hay puntajes de dónde
   * sacarlo, y el recorrido aparecía en «0 de 14» y saltaba al número real. La lectura es local y
   * dura milisegundos: `Cargando` espera antes de mostrarse, así que en el caso normal no se ve.
   * No es un indicador de guardado: acá no se guarda nada.
   */
  if (!leido) {
    return (
      <Pantalla>
        <Encabezado titulo={`Patrulla ${bundle.patrol.number}`}>
          <SyncBadge />
        </Encabezado>
        <Screen>
          <Cargando texto="Leyendo el recorrido guardado…" />
        </Screen>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado
        titulo={`Patrulla ${bundle.patrol.number}`}
        {...(onCerrarSesion ? { onCerrarSesion: () => setCerrando(true) } : {})}
      >
        <SyncBadge />
      </Encabezado>

      <Screen>
        {/*
          El recorrido de un vistazo (`REF7-10`, `DISENO.md` §5.5 y §6.5): el anillo con los blancos
          cargados, girado para que el de inicio quede arriba. `startTargetIndex` es el número del
          blanco; el anillo cuenta posiciones en la lista.
        */}
        <div className="pt-4 flex items-center gap-4">
          <AnilloDeRecorrido
            total={bundle.tournament.targets.length}
            completados={bundle.tournament.targets.flatMap((t, i) =>
              completos.has(t.index) ? [i] : [],
            )}
            inicio={Math.max(
              bundle.tournament.targets.findIndex(
                (t) => t.index === bundle.patrol.startTargetIndex,
              ),
              0,
            )}
            tamaño={120}
            conEtiqueta
          />
          <div className="min-w-0">
            <h1 className="font-display text-h2">{bundle.tournament.name}</h1>
            <p className="text-sm text-[var(--ink-muted)]">
              {completos.size} de {bundle.tournament.targets.length} blancos · arrancás en el{' '}
              {bundle.patrol.startTargetIndex}
            </p>
          </div>
        </div>

        {bundle.tournament.targets.length === 0 && (
          <p className="text-[var(--ink-muted)]">Este torneo todavía no tiene blancos cargados.</p>
        )}

        <ul className="flex flex-col gap-2">
          {bundle.tournament.targets.map((target) => {
            const completo = completos.has(target.index);
            return (
              <li key={target.index}>
                <button
                  type="button"
                  onClick={() => onAbrirBlanco(target)}
                  className={cn(
                    clasesDeTarjeta({ densidad: 'ninguna', nivel: 'transparente' }),
                    'w-full min-h-[64px] px-4 py-3',
                    'flex items-center gap-3 text-left',
                    completo ? 'bg-[var(--surface-2)]' : 'bg-[var(--surface)]',
                  )}
                >
                  <span
                    data-testid="numero-blanco"
                    className="font-display text-2xl font-bold tabular-nums w-10 shrink-0"
                  >
                    {target.index}
                  </span>

                  <span className="flex flex-col grow gap-0.5 items-start">
                    {/*
                      La modalidad con su color y su ícono. Es lo que hay que
                      reconocer caminando: dice qué cara de blanco viene y qué
                      teclas va a ofrecer el teclado.

                      El nombre va escrito adentro del chip, así que el color
                      acelera algo que ya se puede leer. Al sol, un chip verde
                      y uno violeta pueden verse casi iguales.
                    */}
                    <ChipModalidad modality={target.modality} compacto />
                    <span className="text-sm text-[var(--ink-muted)]">
                      {[
                        `${target.arrows} ${target.arrows === 1 ? 'flecha' : 'flechas'}`,
                        target.description,
                        // `FE-70`: el animal del 3D, o la cara y la distancia del campo.
                        ...datosDelBlanco(target),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>

                  <span
                    className={cn(
                      'text-sm shrink-0',
                      completo ? 'text-[var(--ok)]' : 'text-[var(--ink-muted)]',
                    )}
                  >
                    {completo ? 'Completo' : 'Pendiente'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {/*
          **Al final del contenido, no en el header.**

          Es la única salida de la app y borra los datos locales: un botón junto
          al indicador de sincronización se toca sin querer con guantes. Acá hay
          que buscarlo.
        */}
        {onCerrarSesion && (
          <CerrarSesion
            onCerrar={onCerrarSesion}
            pendientes={pending}
            abierto={cerrando}
            onAbiertoChange={setCerrando}
            soloAlConfirmar
          />
        )}
      </Screen>

      <div className="shrink-0 px-4 py-4 bg-[var(--bg)] border-t">
        <Button ancho disabled={!recorridoCompleto} onClick={onResultados}>
          Resultados finales
        </Button>

        {!recorridoCompleto && (
          <p className="pt-2 text-sm text-[var(--ink-muted)] text-center">
            Vas a poder firmar cuando estén cargados todos los blancos.
          </p>
        )}
      </div>
    </Pantalla>
  );
}

function arrowsDe(bundle: StoredBundle, targetIndex: number): number {
  return bundle.tournament.targets.find((t) => t.index === targetIndex)?.arrows ?? 0;
}
