/**
 * Resultados finales, firmas y cierre del circuito.
 *
 * **Las firmas no habilitan el guardado, habilitan el cierre.** Los puntajes ya
 * están guardados desde la primera flecha. Ver `docs/FUNCTIONAL.md` §7.5.
 */

import { validateTargetScore } from '@bal/shared';
import { Cargando, ROTULO_DE_ANILLO, useTituloDePagina } from '@bal/ui';
import { useCallback, useEffect, useState } from 'react';
import { Button, clasesDeTarjeta, cn, Encabezado, Pantalla, Screen } from '../components/ui.js';
import type { StoredBundle, StoredScore, StoredSignature } from '../offline/db.js';
import { readScores, readSignatures } from '../offline/db.js';
import { writeSignature } from '../offline/outbox.js';
import { nudge } from '../offline/syncWorker.js';
import { SignaturePad } from './SignaturePad.js';
import { SyncBadge } from './SyncBadge.js';
import { useFinalizar } from './useFinalizar.js';

export interface ResultsPageProps {
  readonly bundle: StoredBundle;
  readonly onVolver: () => void;
  readonly onCerrado: () => void;
}

export function ResultsPage({ bundle, onVolver, onCerrado }: ResultsPageProps) {
  useTituloDePagina('Resultados');
  const [scores, setScores] = useState<StoredScore[]>([]);
  const [firmas, setFirmas] = useState<StoredSignature[]>([]);
  const [firmando, setFirmando] = useState<string>();
  /**
   * Si la primera lectura de IndexedDB ya terminó.
   *
   * **No es un spinner de guardado.** Los puntajes ya están guardados desde la
   * primera flecha; esto es la lectura para *mostrarlos*, y hasta que termine
   * los totales valen 0 porque no hay de dónde sacarlos.
   */
  const [leido, setLeido] = useState(false);
  const [aviso, setAviso] = useState<string>();

  const recargar = useCallback(async () => {
    const [s, f] = await Promise.all([readScores(), readSignatures()]);
    setScores(s);
    setFirmas(f);
    setLeido(true);
  }, []);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  /**
   * **Una firma que el servidor rechazó no es una firma.**
   *
   * Contar toda firma guardada dejaba pasar las que quedaron en `conflict`: el
   * botón desaparecía, el líder cerraba el circuito, y en el servidor no había
   * nada. Hay que poder volver a firmar.
   */
  const firmados = new Set(
    firmas.filter((f) => f.syncState !== 'conflict').map((f) => f.participantId),
  );

  /**
   * 1er y 2do anillo (`FE-54`): se derivan **de las flechas guardadas**, con la modalidad de cada
   * blanco del bundle. No se agregan campos a IndexedDB ni se toca el outbox: un puntaje anotado
   * antes de la Fase 11 se cuenta igual que uno nuevo.
   */
  const modalidadDe = new Map(bundle.tournament.targets.map((t) => [t.index, t.modality]));
  const anillos = (s: StoredScore) => {
    const modalidad = modalidadDe.get(s.targetIndex);
    const r = modalidad ? validateTargetScore(modalidad, s.arrows.length, s.arrows) : undefined;
    return r?.ok ? r.value : { firstRingCount: 0, secondRingCount: 0 };
  };

  const resumen = bundle.participants.map((p) => {
    const propios = scores.filter((s) => s.participantId === p.id);
    return {
      ...p,
      total: propios.reduce((n, s) => n + s.total, 0),
      primero: propios.reduce((n, s) => n + anillos(s).firstRingCount, 0),
      segundo: propios.reduce((n, s) => n + anillos(s).secondRingCount, 0),
      emes: propios.reduce((n, s) => n + s.mCount, 0),
      firmado: firmados.has(p.id),
      porBlanco: propios.sort((a, b) => a.targetIndex - b.targetIndex),
    };
  });

  const faltanFirmas = resumen.filter((r) => !r.firmado);

  const firmar = async (participantId: string, png: string) => {
    await writeSignature(participantId, png);
    setFirmando(undefined);
    await recargar();
    nudge();
  };

  /*
    Un solo toque (`FE-44`): si falta enviar algo, el botón pasa a «Sincronizando N cambios…» y el
    torneo se finaliza solo cuando termina. Sin señal, el motivo —que dice que los puntajes ya están
    guardados en el celular, para que nadie crea que perdió el trabajo— y «Reintentar».
  */
  const {
    estado: finalizacion,
    finalizar,
    reintentar,
  } = useFinalizar({
    participantes: bundle.participants,
    onCerrado: () => {
      setAviso(undefined);
      onCerrado();
    },
    onFirmaRechazada: (texto) => {
      setAviso(texto);
      void recargar();
    },
  });

  const avisoVisible = finalizacion.fase === 'trabado' ? finalizacion.motivo : aviso;

  if (firmando) {
    const quien = resumen.find((r) => r.id === firmando);
    if (quien) {
      return (
        <Screen>
          <div className="pt-4">
            <SignaturePad
              nombre={`${quien.lastName}, ${quien.firstName}`}
              total={quien.total}
              onFirmar={(png) => void firmar(quien.id, png)}
              onCancelar={() => setFirmando(undefined)}
            />
          </div>
        </Screen>
      );
    }
  }

  return (
    <Pantalla>
      <Encabezado onVolver={onVolver} textoVolver="Blancos">
        <SyncBadge />
      </Encabezado>

      <Screen>
        <h1 className="pt-2 font-display text-display font-bold">Resultados</h1>

        {avisoVisible && (
          <p role="alert" className="text-[var(--warn)] text-sm">
            {avisoVisible}
          </p>
        )}

        {/*
          **Nada de la lista se muestra hasta haber leído.**

          Los botones de firmar salen del bundle, que está en memoria desde que
          se entra; los totales salen de IndexedDB. Pintar la lista antes de la
          lectura mostraba a todos en 0 **con el botón ya vivo**, y un toque ahí
          abría el pad de firma con un 0 adentro. Se firma lo que se está
          viendo: esa ventana no puede existir.

          No es un spinner de guardado —los puntajes están guardados desde la
          primera flecha— sino la espera de una lectura local, que es de
          milisegundos salvo justo cuando no lo es.
        */}
        {!leido && <Cargando texto="Leyendo los puntajes guardados…" />}

        <div className="flex flex-col gap-3">
          {leido &&
            resumen.map((r) => (
              <article
                key={r.id}
                className={cn(clasesDeTarjeta(), 'flex flex-col gap-2')}
                data-testid={`resultado-${r.lastName}`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">
                    {r.lastName}, {r.firstName}
                  </span>
                  <span className="font-display text-3xl font-bold tabular-nums">{r.total}</span>
                </div>

                <dl className="flex gap-4 text-sm text-[var(--ink-muted)]">
                  <div className="flex gap-1">
                    <dt>{ROTULO_DE_ANILLO.primero.corto}</dt>
                    <dd className="tabular-nums">{r.primero}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt>{ROTULO_DE_ANILLO.segundo.corto}</dt>
                    <dd className="tabular-nums">{r.segundo}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt>M</dt>
                    <dd className="tabular-nums">{r.emes}</dd>
                  </div>
                </dl>

                <ol className="flex gap-1.5 flex-wrap">
                  {r.porBlanco.map((s) => (
                    <li
                      key={s.targetIndex}
                      className="min-w-[44px] px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--surface-2)] text-center"
                    >
                      <span className="block text-xs text-[var(--ink-muted)]">{s.targetIndex}</span>
                      <span className="block tabular-nums font-medium">{s.total}</span>
                    </li>
                  ))}
                </ol>

                {r.firmado ? (
                  <p className={cn('text-sm text-[var(--ok)]')}>Firmado</p>
                ) : (
                  <Button ancho onClick={() => setFirmando(r.id)}>
                    Firmar
                  </Button>
                )}
              </article>
            ))}
        </div>
      </Screen>

      <div className="shrink-0 px-4 py-4 bg-[var(--bg)] border-t">
        {finalizacion.fase === 'quieto' && (
          <Button ancho disabled={faltanFirmas.length > 0} onClick={finalizar}>
            Finalizar torneo
          </Button>
        )}

        {/* No es un spinner de guardado: lo guardado ya está en el celular. Es el envío, que
            el cierre necesita (§5.5), y el botón dice cuánto falta. */}
        {finalizacion.fase === 'enviando' && (
          <Button ancho disabled>
            Sincronizando {finalizacion.pendientes}{' '}
            {finalizacion.pendientes === 1 ? 'cambio' : 'cambios'}…
          </Button>
        )}

        {finalizacion.fase === 'trabado' && (
          <Button ancho onClick={reintentar}>
            Reintentar ahora
          </Button>
        )}

        {finalizacion.fase !== 'quieto' && (
          <p className="pt-2 text-sm text-[var(--ink-muted)] text-center">
            Primero se envían los puntajes y las firmas.{' '}
            {finalizacion.fase === 'trabado'
              ? 'El torneo se finaliza solo apenas haya señal.'
              : 'El torneo se finaliza solo al terminar.'}
          </p>
        )}

        {finalizacion.fase === 'quieto' && faltanFirmas.length > 0 && (
          <p className="pt-2 text-sm text-[var(--ink-muted)] text-center">
            Faltan las firmas de {faltanFirmas.map((r) => r.lastName).join(', ')}.
          </p>
        )}
      </div>
    </Pantalla>
  );
}
