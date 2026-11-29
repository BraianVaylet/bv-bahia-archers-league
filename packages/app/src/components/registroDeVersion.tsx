/**
 * El enganche entre el service worker y el aviso de versión.
 *
 * Vive separado de `AvisoDeVersion` porque importa `virtual:pwa-register/react`,
 * un módulo que **sólo existe dentro de Vite**: lo genera `vite-plugin-pwa` al
 * construir. En los tests se resuelve contra un doble, declarado en
 * `vitest.config.ts`.
 *
 * Ese alias no es una comodidad: es lo que permite probar que el cableado
 * **existe**. Un aviso perfecto que nadie conecta al service worker es
 * exactamente el defecto que esta tanda vino a corregir.
 *
 * Desde `FE-55` es también la máquina de estados de la actualización:
 * `reposo → instalando → listo → (recarga) → actualizado`, con `fallo` si la
 * recarga no llega.
 */

import { useRegisterSW } from 'virtual:pwa-register/react';
import { useEffect, useRef, useState } from 'react';
import { AvisoDeVersion, type FaseDeVersion } from './AvisoDeVersion.js';
import {
  DURACION_DE_CONFIRMACION_MS,
  ESPERA_DE_RECARGA_MS,
  guardarMarcaDeActualizacion,
  huellaDeVersion,
  PASO_DE_PROGRESO_MS,
  progresoSimulado,
  tomarMarcaDeActualizacion,
} from './progresoDeActualizacion.js';

/** `reposo` es «lo que diga el service worker»: oferta si hay versión nueva, nada si no. */
type Fase = 'reposo' | Exclude<FaseDeVersion, 'oculto' | 'oferta'>;

export function RegistroDeVersion() {
  const {
    needRefresh: [hayVersionNueva, setHayVersionNueva],
    updateServiceWorker,
  } = useRegisterSW();

  /**
   * «Ahora no» no vuelve a preguntar mientras la app siga abierta.
   *
   * `needRefresh` se mantiene en `true` mientras el service worker siga
   * esperando, así que sin esto la barra reaparecería en cada re-render y
   * volvería a tapar la acción de abajo. Preguntar una vez es informar;
   * preguntar cada vez es insistir.
   */
  const [pospuesto, setPospuesto] = useState(false);
  const [fase, setFase] = useState<Fase>('reposo');
  const [progreso, setProgreso] = useState(0);

  // En una ref: la recarga se pide desde un temporizador y no tiene que reiniciarlo si la función
  // cambia de identidad entre renders.
  const actualizar = useRef(updateServiceWorker);
  actualizar.current = updateServiceWorker;

  /**
   * Al arrancar: ¿venimos de tocar «Actualizar»? Sólo se confirma si **cambió la versión**; si la
   * huella es la misma, la recarga no trajo nada nuevo y decir «actualizada» sería mentir.
   *
   * En un efecto y no en el estado inicial porque la marca se consume al leerla: el modo estricto
   * corre el efecto dos veces, y la segunda —ya sin marca— no toca nada.
   */
  useEffect(() => {
    const anterior = tomarMarcaDeActualizacion();
    if (anterior !== null && anterior !== huellaDeVersion()) setFase('actualizado');
  }, []);

  useEffect(() => {
    if (fase === 'instalando') {
      let transcurrido = 0;
      const id = setInterval(() => {
        transcurrido += PASO_DE_PROGRESO_MS;
        const actual = progresoSimulado(transcurrido);
        setProgreso(actual);
        if (actual < 100) return;

        clearInterval(id);
        setFase('listo');
        guardarMarcaDeActualizacion(huellaDeVersion());
        // `true` recarga la página en cuanto el service worker nuevo toma el
        // control. Es lo que el usuario pidió al tocar «Actualizar».
        void actualizar.current(true);
      }, PASO_DE_PROGRESO_MS);
      return () => clearInterval(id);
    }

    if (fase === 'listo') {
      const t = setTimeout(() => setFase('fallo'), ESPERA_DE_RECARGA_MS);
      return () => clearTimeout(t);
    }

    if (fase === 'actualizado') {
      const t = setTimeout(() => setFase('reposo'), DURACION_DE_CONFIRMACION_MS);
      return () => clearTimeout(t);
    }

    return undefined;
  }, [fase]);

  const faseVisible: FaseDeVersion =
    fase !== 'reposo' ? fase : hayVersionNueva && !pospuesto ? 'oferta' : 'oculto';

  return (
    <AvisoDeVersion
      fase={faseVisible}
      progreso={progreso}
      onActualizar={() => {
        setProgreso(0);
        setFase('instalando');
      }}
      onDespues={() => {
        setPospuesto(true);
        setHayVersionNueva(false);
      }}
      // La marca ya quedó guardada al llegar a 100 %: si esta recarga sí trae la versión nueva,
      // al volver se confirma igual.
      onReintentar={() => window.location.reload()}
    />
  );
}
