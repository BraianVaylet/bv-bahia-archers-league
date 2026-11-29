import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actualizaciones,
  configurarRegistroSW,
  reiniciarRegistroSW,
} from '../test/pwaRegisterFalso.js';
import { AvisoDeVersion, type AvisoDeVersionProps } from './AvisoDeVersion.js';
import {
  DURACION_DE_INSTALACION_MS,
  ESPERA_DE_RECARGA_MS,
  guardarMarcaDeActualizacion,
} from './progresoDeActualizacion.js';
import { RegistroDeVersion } from './registroDeVersion.js';

/**
 * Aviso de versión nueva (`REF4-3`, con el progreso de `FE-55`).
 *
 * **La mitad que le faltaba a la regla 7.** `registerType: 'prompt'` estaba
 * puesto, el service worker quedaba en `waiting` esperando un `SKIP_WAITING`
 * que nadie mandaba, y el usuario no tenía forma de actualizar.
 *
 * Se prueban las dos mitades por separado: **qué se muestra** (`AvisoDeVersion`,
 * sin service worker de por medio) y **que esté conectado** (`RegistroDeVersion`,
 * contra el doble del módulo virtual). La segunda es la que importa: un aviso
 * perfecto que nadie enchufa es exactamente el defecto original.
 */

beforeEach(() => {
  reiniciarRegistroSW();
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  document.head.innerHTML = '';
  vi.useRealTimers();
});

/** Avanza el reloj dentro de `act`, para que los `setState` de los temporizadores se apliquen. */
function esperar(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** El build de producción carga un script con hash; es lo que distingue una versión de otra. */
function simularBuild(src: string) {
  const script = document.createElement('script');
  script.type = 'module';
  script.src = src;
  document.head.replaceChildren(script);
}

describe('AvisoDeVersion', () => {
  const props: Omit<AvisoDeVersionProps, 'fase'> = {
    progreso: 0,
    onActualizar: () => {},
    onDespues: () => {},
    onReintentar: () => {},
  };

  it('no se ve si no hay versión nueva', () => {
    render(<AvisoDeVersion fase="oculto" {...props} />);
    expect(screen.queryByTestId('aviso-version')).toBeNull();
  });

  it('con versión nueva ofrece actualizar y posponer', () => {
    render(<AvisoDeVersion fase="oferta" {...props} />);

    expect(screen.getByTestId('aviso-version')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Ahora no' })).toBeDefined();
  });

  /**
   * **No puede robar el foco ni tapar la pantalla.** Recargar a mitad de un
   * recorrido es lo que la regla 7 prohíbe; un `role="dialog"` modal haría
   * justamente eso. Vale también mientras instala.
   */
  it('es un aviso, no un modal, en todas sus fases', () => {
    for (const fase of ['oferta', 'instalando', 'listo', 'fallo', 'actualizado'] as const) {
      const { unmount } = render(<AvisoDeVersion fase={fase} {...props} />);

      expect(screen.getByTestId('aviso-version').getAttribute('role')).toBe('status');
      expect(screen.queryByRole('dialog')).toBeNull();
      unmount();
    }
  });

  /**
   * El pad de firma es un `fixed inset-0` en `z-20`. Con un z mayor, la barra
   * se le pondría encima justo cuando el arquero está firmando.
   */
  it('queda por debajo del pad de firma', () => {
    render(<AvisoDeVersion fase="oferta" {...props} />);
    expect(screen.getByTestId('aviso-version').className).toContain('z-10');
  });

  it('instalando: barra de progreso con el número a la vista y sin botones', () => {
    render(<AvisoDeVersion fase="instalando" {...props} progreso={42} />);

    const barra = screen.getByRole('progressbar');
    expect(barra.getAttribute('aria-valuenow')).toBe('42');
    expect(barra.getAttribute('aria-valuemin')).toBe('0');
    expect(barra.getAttribute('aria-valuemax')).toBe('100');
    expect(screen.getByTestId('aviso-version').textContent).toContain('42 %');
    expect(screen.getByTestId('aviso-version').textContent).toContain('Instalando');
    expect(screen.queryByRole('button')).toBeNull();
  });

  /**
   * El aviso es una región `status`: todo texto que cambia adentro se lee en voz alta. El
   * porcentaje cambia diez veces por segundo; anunciarlo sería un tartamudeo. Lo lleva la barra.
   */
  it('el porcentaje en texto no se anuncia: ya lo dice la barra', () => {
    render(<AvisoDeVersion fase="instalando" {...props} progreso={42} />);
    expect(screen.getByText('42 %').getAttribute('aria-hidden')).toBe('true');
  });

  it('el usuario sabe que no pierde nada', () => {
    render(<AvisoDeVersion fase="instalando" {...props} progreso={10} />);
    expect(screen.getByTestId('aviso-version').textContent).toContain('quedan guardados');
  });

  it('listo: la barra llena y avisa que reinicia', () => {
    render(<AvisoDeVersion fase="listo" {...props} progreso={100} />);

    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
    expect(screen.getByTestId('aviso-version').textContent).toContain('Reiniciando');
  });

  /** Con movimiento reducido el número avanza igual; lo que se apaga es el deslizamiento. */
  it('el relleno sólo se desliza con movimiento permitido', () => {
    render(<AvisoDeVersion fase="instalando" {...props} progreso={30} />);
    const relleno = screen.getByTestId('relleno-de-progreso');

    expect(relleno.className).toContain('motion-safe:transition');
    expect(relleno.className).not.toMatch(/(^|\s)transition/);
  });

  /** Regla 8: el relleno es el acento de la acción primaria, nunca un color de estaca. */
  it('el relleno usa el acento, no un color de estaca', () => {
    render(<AvisoDeVersion fase="instalando" {...props} progreso={30} />);
    const relleno = screen.getByTestId('relleno-de-progreso');

    expect(relleno.className).toContain('--nock');
    expect(relleno.className).not.toMatch(/roja|azul|amarilla|naranja|stake/);
  });

  it('fallo: lo dice y ofrece reintentar', () => {
    const onReintentar = vi.fn();
    render(<AvisoDeVersion fase="fallo" {...props} onReintentar={onReintentar} />);

    expect(screen.getByTestId('aviso-version').textContent).toContain('No se pudo terminar');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onReintentar).toHaveBeenCalledOnce();
  });

  it('actualizado: confirma que la versión nueva ya está', () => {
    render(<AvisoDeVersion fase="actualizado" {...props} />);
    expect(screen.getByTestId('aviso-version').textContent).toContain('App actualizada');
  });
});

describe('RegistroDeVersion', () => {
  it('sin versión nueva no muestra nada', () => {
    configurarRegistroSW({ hayVersionNueva: false });
    render(<RegistroDeVersion />);

    expect(screen.queryByTestId('aviso-version')).toBeNull();
  });

  /** **Esto es lo que estaba roto**: el service worker avisaba y nadie escuchaba. */
  it('cuando el service worker avisa, aparece el aviso', () => {
    configurarRegistroSW({ hayVersionNueva: true });
    render(<RegistroDeVersion />);

    expect(screen.getByTestId('aviso-version')).toBeDefined();
  });

  /**
   * **No actualizar es una respuesta válida**, y tiene que ser de verdad: nada
   * de actualizar «igual pero más tarde».
   */
  it('«Ahora no» esconde el aviso y NO actualiza', () => {
    configurarRegistroSW({ hayVersionNueva: true });
    render(<RegistroDeVersion />);

    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }));

    expect(screen.queryByTestId('aviso-version')).toBeNull();
    expect(actualizaciones).toEqual([]);
  });

  describe('«Actualizar»', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      configurarRegistroSW({ hayVersionNueva: true });
    });

    it('muestra el progreso en vez de desaparecer', () => {
      render(<RegistroDeVersion />);
      fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));

      expect(screen.getByRole('progressbar')).toBeDefined();
      esperar(DURACION_DE_INSTALACION_MS / 2);

      const mitad = Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'));
      expect(mitad).toBeGreaterThan(0);
      expect(mitad).toBeLessThan(100);
    });

    /**
     * **La recarga va al final.** Si se pidiera al tocar, el service worker nuevo tomaría el
     * control en menos de un segundo y la barra quedaría cortada a la mitad.
     */
    it('no le pide nada al service worker hasta llegar a 100 %', () => {
      render(<RegistroDeVersion />);
      fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));

      esperar(DURACION_DE_INSTALACION_MS - 200);
      expect(actualizaciones).toEqual([]);
    });

    it('al llegar a 100 % le pide que tome el control y recargue, una sola vez', () => {
      render(<RegistroDeVersion />);
      fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));

      esperar(DURACION_DE_INSTALACION_MS + 500);

      // `true` es lo que recarga la página al activarse el service worker nuevo.
      expect(actualizaciones).toEqual([true]);
      expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
      expect(screen.getByTestId('aviso-version').textContent).toContain('Reiniciando');
    });

    it('deja la marca de la versión vieja antes de recargar', () => {
      simularBuild('/assets/index-viejo.js');
      render(<RegistroDeVersion />);
      fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));

      esperar(DURACION_DE_INSTALACION_MS);
      expect(sessionStorage.length).toBe(1);
    });

    it('si la recarga no llega, lo dice y ofrece reintentar', () => {
      render(<RegistroDeVersion />);
      fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));

      esperar(DURACION_DE_INSTALACION_MS);
      expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();

      esperar(ESPERA_DE_RECARGA_MS);
      expect(screen.getByRole('button', { name: 'Reintentar' })).toBeDefined();
    });

    it('si se desmonta a mitad, no queda nada corriendo', () => {
      const { unmount } = render(<RegistroDeVersion />);
      fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
      esperar(500);

      unmount();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  /** Lo que contesta la pregunta del usuario: «¿se actualizó o no?». */
  describe('al volver de la recarga', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('con otra versión cargada, confirma «App actualizada» y después se va', () => {
      guardarMarcaDeActualizacion('/assets/index-viejo.js');
      simularBuild('/assets/index-nuevo.js');
      render(<RegistroDeVersion />);

      expect(screen.getByTestId('aviso-version').textContent).toContain('App actualizada');

      esperar(10_000);
      expect(screen.queryByTestId('aviso-version')).toBeNull();
    });

    it('la confirmación se muestra una sola vez', () => {
      guardarMarcaDeActualizacion('/assets/index-viejo.js');
      simularBuild('/assets/index-nuevo.js');
      render(<RegistroDeVersion />);
      cleanup();

      render(<RegistroDeVersion />);
      expect(screen.queryByTestId('aviso-version')).toBeNull();
    });

    /** **No mentir.** Si sigue la misma versión, no se actualizó: se vuelve a ofrecer. */
    it('con la misma versión no dice que se actualizó', () => {
      guardarMarcaDeActualizacion('/assets/index-viejo.js');
      simularBuild('/assets/index-viejo.js');
      configurarRegistroSW({ hayVersionNueva: true });
      render(<RegistroDeVersion />);

      expect(screen.getByTestId('aviso-version').textContent).not.toContain('App actualizada');
      expect(screen.getByRole('button', { name: 'Actualizar' })).toBeDefined();
    });
  });
});

/**
 * **Que el aviso exista no prueba que la app lo muestre.**
 *
 * Es literalmente el defecto que esta tanda corrige, un escalón más arriba:
 * `registerType: 'prompt'` estaba bien puesto y nadie lo consumía. Un
 * `AvisoDeVersion` impecable que `App` no monta sería el mismo error con otra
 * ropa.
 */
describe('App', () => {
  it('monta el aviso de versión', async () => {
    configurarRegistroSW({ hayVersionNueva: true });

    // Import diferido: `App` arrastra el árbol entero y sólo hace falta acá.
    const { App } = await import('../App.js');
    render(<App />);

    expect(await screen.findByTestId('aviso-version')).toBeDefined();
  });
});
