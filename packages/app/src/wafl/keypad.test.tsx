import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDb, readScore, type StoredBundle, saveBundle } from '../offline/db.js';
import { writeScore, writeSignature } from '../offline/outbox.js';
import { configureSync, resetSyncWorker } from '../offline/syncWorker.js';
import { disposicionPara, ScoreKeypad, TAMAÑO_TECLA_PX } from './ScoreKeypad.js';
import { TargetPage } from './TargetPage.js';

/**
 * Teclado de scoring y página de blanco (FE-6).
 *
 * Se usa con guantes, al sol, caminando. Los objetivos táctiles de 56px son un
 * requisito funcional, no un detalle estético. Ver docs/DESIGN_SYSTEM.md §5.
 */

const P1 = 'aaaaaaaaaaaaaaaaaaaaaaa1';
const P2 = 'aaaaaaaaaaaaaaaaaaaaaaa2';

const participantes = [
  {
    id: P1,
    firstName: 'Juan',
    lastName: 'Pérez',
    category: 'raso',
    stake: 'azul',
    unit: 'A',
    position: 'izquierda',
  },
  {
    id: P2,
    firstName: 'Ana',
    lastName: 'Gómez',
    category: 'raso',
    stake: 'azul',
    unit: 'A',
    position: 'derecha',
  },
];

const bundle: StoredBundle = {
  tournament: {
    id: 't1',
    name: 'Torneo',
    date: '2026-08-08',
    maxPossibleScore: 52,
    targets: [
      { index: 1, modality: '3d', arrows: 2, description: 'Jabalí' },
      { index: 2, modality: 'sala', arrows: 3, description: null },
    ],
  },
  patrol: { id: 'p1', number: 1, startTargetIndex: 1, status: 'en_curso', targetsCompleted: 0 },
  participants: participantes,
  fetchedAt: Date.now(),
  clockSkewMs: 0,
};

beforeEach(async () => {
  resetSyncWorker();
  /**
   * Esta suite es del teclado, no de la red.
   *
   * El transporte **nunca resuelve**: así el vaciado del outbox queda parado y
   * no escribe intentos ni programa reintentos mientras el test toca botones.
   * Con uno que rechaza, esas escrituras corren contra la cola del componente y
   * dos tests se vuelven intermitentes.
   */
  configureSync({ post: () => new Promise(() => {}) });
  await deleteDb();
  await saveBundle(bundle);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ── Teclado ──────────────────────────────────────────────────────────────────

describe('ScoreKeypad', () => {
  const render3d = (props: Partial<Parameters<typeof ScoreKeypad>[0]> = {}) =>
    render(<ScoreKeypad modality="3d" cargadas={0} total={2} onToken={() => {}} {...props} />);

  it('ofrece los tokens de la modalidad DEL BLANCO', () => {
    render3d();

    for (const token of ['11', '10', '8', '5', 'M']) {
      expect(screen.getByRole('button', { name: new RegExp(token) })).toBeDefined();
    }
    // La X es de sala y aire libre: acá no existe.
    expect(screen.queryByRole('button', { name: /Puntaje X$/ })).toBeNull();
  });

  it('un blanco de sala ofrece X y los doce tokens', () => {
    render(<ScoreKeypad modality="sala" cargadas={0} total={3} onToken={() => {}} />);

    expect(screen.getByRole('button', { name: 'Puntaje X' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Puntaje 11' })).toBeNull();
  });

  // Requisito funcional: es lo que hace falta para acertar con guante de tiro.
  // El 56 va literal a propósito: comparar contra la constante haría que bajarla
  // cambie los dos lados de la aserción y el test no protegería nada.
  it('TODAS las teclas miden al menos 56px', () => {
    render3d();

    const teclas = within(screen.getByTestId('score-keypad')).getAllByRole('button');
    expect(teclas.length).toBeGreaterThan(0);

    for (const tecla of teclas) {
      const estilo = (tecla as HTMLElement).style;
      expect(Number.parseInt(estilo.minWidth, 10)).toBeGreaterThanOrEqual(56);
      expect(Number.parseInt(estilo.minHeight, 10)).toBeGreaterThanOrEqual(56);
    }
  });

  it('la constante del design system no bajó de 56', () => {
    expect(TAMAÑO_TECLA_PX).toBeGreaterThanOrEqual(56);
  });

  it('avisa el token al tocarlo', () => {
    const onToken = vi.fn();
    render3d({ onToken });

    fireEvent.click(screen.getByRole('button', { name: 'Puntaje 11' }));
    expect(onToken).toHaveBeenCalledWith('11');
  });

  it('se deshabilita al completar las flechas del blanco', () => {
    const onToken = vi.fn();
    render3d({ cargadas: 2, onToken });

    // Las teclas quedan deshabilitadas de verdad, no sólo ignoradas: un botón
    // que parece activo y no hace nada es peor que uno apagado.
    const teclas = within(screen.getByTestId('score-keypad')).getAllByRole('button');
    for (const tecla of teclas) {
      expect((tecla as HTMLButtonElement).disabled).toBe(true);
    }

    fireEvent.click(screen.getByRole('button', { name: 'Puntaje 11' }));
    expect(onToken).not.toHaveBeenCalled();
    expect(screen.getByText(/Ya cargaste las 2 flechas/)).toBeDefined();
  });

  it('la M se anuncia como flecha sin puntaje, no como una letra suelta', () => {
    render3d();
    expect(screen.getByRole('button', { name: 'Miss, flecha sin puntaje' })).toBeDefined();
  });

  it('usa feedback háptico donde exista', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });

    render3d();
    fireEvent.click(screen.getByRole('button', { name: 'Puntaje 11' }));

    expect(vibrate).toHaveBeenCalled();
  });

  describe('disposición', () => {
    /**
     * **Grilla en las cuatro modalidades** (REF-6).
     *
     * La disposición en arcos mapeaba 1:1 con los anillos de la cara real, y
     * era una apuesta de usabilidad que `FE-6` dejó explícitamente sin validar.
     * Con la app en la mano, la decisión fue el orden de lectura —izquierda a
     * derecha, arriba abajo— igual en todas: cambiar de disposición entre un
     * blanco 3D y uno de sala obliga a volver a buscar dónde está cada tecla,
     * en el medio del recorrido y con guantes.
     */
    it('usa grilla en las cuatro modalidades', () => {
      expect(disposicionPara('3d')).toBe('grilla');
      expect(disposicionPara('campo')).toBe('grilla');
      expect(disposicionPara('sala')).toBe('grilla');
      expect(disposicionPara('aire_libre')).toBe('grilla');
    });

    // La disposición en arcos queda detrás de la prop: la decisión se tomó con
    // la app en la mano, no con arqueros tirando, y volver atrás no debería
    // costar un rediseño.
    it('los arcos siguen disponibles con la prop', () => {
      render3d({ disposicion: 'grilla' });
      expect(screen.getByTestId('score-keypad').dataset.disposicion).toBe('grilla');

      cleanup();
      render3d({ disposicion: 'arcos' });
      expect(screen.getByTestId('score-keypad').dataset.disposicion).toBe('arcos');
    });

    it('en grilla los tokens van en el orden del set, sin reordenar', () => {
      render3d({ disposicion: 'grilla' });

      const teclas = within(screen.getByTestId('score-keypad')).getAllByRole('button');
      expect(teclas.map((t) => t.textContent)).toEqual(['11', '10', '8', '5', 'M']);
    });

    it('en arcos siguen estando todos los tokens', () => {
      render3d({ disposicion: 'arcos' });
      const teclas = within(screen.getByTestId('score-keypad')).getAllByRole('button');
      expect(teclas).toHaveLength(5);
    });
  });
});

// ── Página de blanco ─────────────────────────────────────────────────────────

describe('TargetPage', () => {
  const renderPagina = (onContinuar = vi.fn()) => {
    const target = bundle.tournament.targets[0];
    if (!target) throw new Error('falta el blanco');

    render(
      <TargetPage
        target={target}
        participants={participantes}
        onContinuar={onContinuar}
        onVolver={() => {}}
      />,
    );
    return { onContinuar };
  };

  it('muestra la modalidad y las flechas del blanco', async () => {
    renderPagina();

    expect(await screen.findByText('Blanco 1')).toBeDefined();
    expect(document.querySelector('[data-chip="modalidad"]')).toHaveTextContent('3D');
    expect(screen.getByText(/2 flechas · Jabalí/)).toBeDefined();
  });

  it('guarda cada flecha al instante, sin botón de guardar', async () => {
    renderPagina();

    fireEvent.click(await screen.findByRole('button', { name: 'Puntaje 11' }));

    await waitFor(async () => {
      expect((await readScore(P1, 1))?.arrows).toEqual(['11']);
    });

    // No existe ningún "Guardar": el puntaje ya está en IndexedDB.
    expect(screen.queryByRole('button', { name: /guardar/i })).toBeNull();
  });

  it('la red NO está en el camino: guarda con onLine en false', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderPagina();

    fireEvent.click(await screen.findByRole('button', { name: 'Puntaje 11' }));
    fireEvent.click(screen.getByRole('button', { name: 'Puntaje 8' }));

    await waitFor(async () => {
      expect((await readScore(P1, 1))?.total).toBe(19);
    });
  });

  it('pasa solo al siguiente arquero al completar uno', async () => {
    renderPagina();

    fireEvent.click(await screen.findByRole('button', { name: 'Puntaje 11' }));
    fireEvent.click(screen.getByRole('button', { name: 'Puntaje 8' }));

    await waitFor(async () => {
      expect((await readScore(P1, 1))?.arrows).toHaveLength(2);
    });

    // Desde `FE-45` el cambio de arquero ocurre en el mismo toque (ver
    // `toques-rapidos.test.tsx`); acá se espera igual, para probar el paso sin
    // depender de eso.
    const tecla = () => screen.getByRole('button', { name: 'Puntaje 10' }) as HTMLButtonElement;
    await waitFor(() => {
      expect(tecla().disabled).toBe(false);
    });

    // Ahora las flechas van al segundo arquero.
    fireEvent.click(tecla());

    await waitFor(async () => {
      expect((await readScore(P2, 1))?.arrows).toEqual(['10']);
    });
  });

  it('Continuar está deshabilitado y dice QUIÉN falta', async () => {
    const { onContinuar } = renderPagina();

    const continuar = await screen.findByRole('button', { name: 'Continuar' });
    expect((continuar as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Falta cargar: Pérez, Gómez/)).toBeDefined();

    fireEvent.click(continuar);
    expect(onContinuar).not.toHaveBeenCalled();
  });

  it('Continuar se habilita cuando todos tienen puntaje', async () => {
    const { onContinuar } = renderPagina();

    // Primer arquero: al completarlo, la selección pasa sola al segundo.
    fireEvent.click(await screen.findByRole('button', { name: 'Puntaje 11' }));
    fireEvent.click(screen.getByRole('button', { name: 'Puntaje 8' }));
    /**
     * Se espera a que la selección haya pasado **en pantalla**, no a que la
     * escritura haya terminado en IndexedDB: son dos momentos distintos.
     * Clickeando en el medio, las flechas del segundo arquero le llegan al
     * primero —que ya está completo— y se pierden.
     */
    await waitFor(() => {
      expect(screen.getByRole('button', { pressed: true }).textContent).toMatch(/Gómez/);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Puntaje 10' }));
    fireEvent.click(screen.getByRole('button', { name: 'Puntaje 5' }));
    await waitFor(async () => {
      expect((await readScore(P2, 1))?.arrows).toHaveLength(2);
    });

    await waitFor(() => {
      expect(
        (screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement).disabled,
      ).toBe(false);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(onContinuar).toHaveBeenCalled();
  });

  it('se puede borrar la última flecha cargada', async () => {
    renderPagina();

    fireEvent.click(await screen.findByRole('button', { name: 'Puntaje 11' }));
    await waitFor(async () => {
      expect((await readScore(P1, 1))?.arrows).toEqual(['11']);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /^Borrar la última/ })[0] as HTMLElement);

    await waitFor(async () => {
      expect((await readScore(P1, 1))?.arrows).toEqual([]);
    });
  });

  it('muestra las flechas de mayor a menor, sin importar el orden de carga', async () => {
    renderPagina();

    fireEvent.click(await screen.findByRole('button', { name: 'Puntaje 8' }));
    fireEvent.click(screen.getByRole('button', { name: 'Puntaje 11' }));

    await waitFor(() => {
      const fila = screen.getByTestId('fila-Pérez');
      expect(fila.textContent).toMatch(/11.*8/s);
    });
  });

  it('el indicador de sincronización está siempre visible', async () => {
    renderPagina();
    expect(await screen.findByTestId('sync-badge')).toBeDefined();
  });
});

// ── REF-6 · Editable hasta firmar ────────────────────────────────────────────

/**
 * El puntaje se corrige hasta que el arquero firma, y **ni un toque después**.
 *
 * La firma guarda un `scorecardHash` del puntaje del momento. Si se edita
 * después, el servidor rechaza el cierre con `SIGNATURE_MISMATCH` — un error
 * que aparece al final del recorrido, lejos de su causa, cuando la patrulla ya
 * quiere irse. Es mejor no dejar tocarlo.
 */
/**
 * La piel de la pantalla del blanco (`REF7-10`, `DISENO.md` §4.13, §4.14 y §5.5). **Sólo piel y
 * layout**: lo que guarda, en qué orden y cuándo se bloquea lo fijan los tests de arriba, que no
 * cambiaron.
 */
describe('TargetPage · piel de REF7-10', () => {
  const blanco = () => {
    const target = bundle.tournament.targets[0];
    if (!target) throw new Error('falta el blanco');
    return target;
  };
  const renderPagina = (extra: Partial<Parameters<typeof TargetPage>[0]> = {}) =>
    render(
      <TargetPage
        target={blanco()}
        participants={participantes}
        onContinuar={vi.fn()}
        onVolver={() => {}}
        {...extra}
      />,
    );

  /** `F-2`: es lo primero que hay que leer al llegar al puesto. */
  it('el número del blanco va grande, y se anuncia como «Blanco 1»', async () => {
    renderPagina();
    const titulo = await screen.findByRole('heading', { level: 1 });
    const numero = document.querySelector('[data-numero-del-blanco]') as HTMLElement;

    expect(titulo).toHaveTextContent('Blanco 1');
    expect(numero).toHaveTextContent('1');
    expect(numero.className).toContain('text-score');
    // A la vista; el lector de pantalla ya oyó «Blanco 1» en el título.
    expect(numero).toHaveAttribute('aria-hidden', 'true');
  });

  /**
   * `FE-70`, Fase 13: el animal del 3D o la cara y la distancia del campo, en la misma línea. Sale
   * del bundle guardado en IndexedDB (regla 6); uno de antes, sin los datos, se ve como siempre.
   */
  it('la línea del blanco dice su animal, o su cara y su distancia', async () => {
    renderPagina({
      target: {
        index: 1,
        modality: '3d',
        arrows: 2,
        description: null,
        animal: { id: 'a1', nombre: 'Ciervo' },
      },
      totalDeBlancos: 6,
    });
    expect(await screen.findByText('2 flechas · Ciervo · 1 de 6')).toBeDefined();
    cleanup();

    renderPagina({
      target: {
        index: 7,
        modality: 'campo',
        arrows: 3,
        description: null,
        cara: 'triple',
        tipoDeDistancia: 'desconocida',
      },
    });
    expect(
      await screen.findByText('3 flechas · Triple spot · Distancia desconocida'),
    ).toBeDefined();
  });

  it('la línea del blanco dice cuál de cuántos es', async () => {
    renderPagina({ totalDeBlancos: 6 });
    expect(await screen.findByText(/2 flechas · Jabalí · 1 de 6/)).toBeDefined();
  });

  it('el encabezado dice la patrulla y el torneo', async () => {
    renderPagina({ patrulla: 3, torneo: 'Fecha de prueba' });
    await screen.findByText('Blanco 1');

    expect(screen.getByRole('banner')).toHaveTextContent(/Patrulla 3/);
    expect(screen.getByRole('banner')).toHaveTextContent(/Fecha de prueba/);
  });

  /** §4.14: «Continuar» va dentro del panel, debajo de la grilla, no flotando aparte. */
  it('«Continuar» va dentro del panel del teclado', async () => {
    renderPagina();
    const continuar = await screen.findByRole('button', { name: 'Continuar' });
    const panel = continuar.closest('[data-panel-teclado]') as HTMLElement;

    expect(panel).not.toBeNull();
    expect(within(panel).getByTestId('score-keypad')).toBeDefined();
    expect(panel.className).toContain('shadow-[var(--shadow-dock)]');
  });

  /** `F-3`: el total a la vista, y se anuncia solo. */
  it('cada unidad muestra su total, y se anuncia al cambiar', async () => {
    renderPagina();
    const fila = await screen.findByTestId(`fila-${participantes[0]?.lastName}`);
    const total = fila.querySelector('[aria-live="polite"]');

    expect(total).not.toBeNull();
    expect(total?.textContent).toBe('—');
  });

  /** 48px de alto; de ancho, 48 si entran (se angostan con seis flechas a 360px). */
  it('los casilleros miden 48px y el siguiente se marca', async () => {
    renderPagina();
    const fila = await screen.findByTestId(`fila-${participantes[0]?.lastName}`);
    const casilleros = [...fila.querySelectorAll('[data-casillero]')] as HTMLElement[];

    expect(casilleros.length).toBeGreaterThan(0);
    for (const c of casilleros) {
      expect(c.className).toContain('h-12');
      expect(c.className).toContain('max-w-12');
    }
    expect(casilleros[0]).toHaveAttribute('data-siguiente');
    expect(casilleros[1]).not.toHaveAttribute('data-siguiente');
  });

  it('la unidad activa se marca con el verde que se lee', async () => {
    renderPagina();
    const fila = await screen.findByTestId(`fila-${participantes[0]?.lastName}`);
    expect(fila.className).toContain('border-[var(--nock-text)]');
  });

  /** `FE-77`, Fase 14: la letra es el lugar del arquero; la unidad se llama «Turno AB / CD». */
  it('cada arquero muestra su letra y su turno', async () => {
    const tres = [
      { ...participantes[0], id: P1, lastName: 'Uno', unit: 'A', position: 'izquierda' },
      { ...participantes[0], id: P2, lastName: 'Dos', unit: 'B', position: 'izquierda' },
      {
        ...participantes[0],
        id: 'aaaaaaaaaaaaaaaaaaaaaaa3',
        lastName: 'Tres',
        unit: 'B',
        position: 'derecha',
      },
    ] as typeof participantes;
    renderPagina({ participants: tres });

    const letraDe = async (apellido: string) =>
      (await screen.findByTestId(`fila-${apellido}`)).querySelector('[data-letra]')?.textContent;
    expect(await letraDe('Uno')).toBe('A');
    expect(await letraDe('Dos')).toBe('C');
    expect(await letraDe('Tres')).toBe('D');

    expect(within(screen.getByTestId('fila-Uno')).getByText(/Turno AB/)).toBeDefined();
    expect(within(screen.getByTestId('fila-Tres')).getByText(/Turno CD/)).toBeDefined();
    expect(screen.queryByText(/Unidad [AB]/i)).toBeNull();
  });
});

describe('ScoreKeypad · piel de REF7-10', () => {
  /** Decisión 6: 64px de alto; el mínimo de §5 sigue siendo `TAMAÑO_TECLA_PX` (56). */
  it('las teclas miden 64px de alto', () => {
    render(<ScoreKeypad modality="sala" cargadas={0} total={3} onToken={vi.fn()} />);
    for (const tecla of within(screen.getByTestId('score-keypad')).getAllByRole('button')) {
      expect(tecla.className).toContain('h-16');
      expect(tecla.style.minHeight).toBe(`${TAMAÑO_TECLA_PX}px`);
    }
  });

  it('la M va punteada, siempre en el mismo lugar', () => {
    render(<ScoreKeypad modality="sala" cargadas={0} total={3} onToken={vi.fn()} />);
    const miss = screen.getByRole('button', { name: /Miss/ });
    expect(miss.className).toContain('border-dashed');
  });
});

describe('editar hasta la firma', () => {
  const PNG = 'data:image/png;base64,AAA';

  const renderBlanco = () => {
    const target = bundle.tournament.targets[0];
    if (!target) throw new Error('falta el blanco');
    render(
      <TargetPage
        target={target}
        participants={participantes}
        onContinuar={vi.fn()}
        onVolver={() => {}}
      />,
    );
  };

  it('un puntaje completo se puede corregir borrando la última', async () => {
    await writeScore(P1, 1, ['11', '11']);
    renderBlanco();

    fireEvent.click(await screen.findByRole('button', { name: /Borrar la última de Pérez/ }));

    await waitFor(async () => {
      expect((await readScore(P1, 1))?.arrows).toEqual(['11']);
    });
  });

  it('firmado, ya no se puede borrar', async () => {
    await writeScore(P1, 1, ['11', '11']);
    await writeSignature(P1, PNG);
    renderBlanco();

    await screen.findByText('Blanco 1');
    expect(screen.queryByRole('button', { name: /Borrar la última de Pérez/ })).toBeNull();
  });

  // Un control que desaparece sin explicación parece un bug de la app.
  it('firmado, la pantalla dice por qué quedó bloqueado', async () => {
    await writeScore(P1, 1, ['11', '11']);
    await writeSignature(P1, PNG);
    renderBlanco();

    expect(await screen.findByText(/Pérez ya firmó/)).toBeDefined();
  });

  it('la firma de uno NO bloquea al otro', async () => {
    await writeScore(P1, 1, ['11', '11']);
    await writeSignature(P1, PNG);
    await writeScore(P2, 1, ['11']);
    renderBlanco();

    expect(await screen.findByRole('button', { name: /Borrar la última de Gómez/ })).toBeDefined();
  });

  /**
   * El teclado se APAGA para un arquero que ya firmó.
   *
   * Antes seguía encendido y el guard del handler tragaba el toque en
   * silencio. El propio design system lo dice: un botón que parece activo y no
   * hace nada es peor que uno apagado. Y así el test verifica algo visible en
   * vez de depender de que la cola de escrituras haya drenado — que es cómo el
   * intento anterior pasaba con el guard sacado a mano.
   */
  it('firmado, el teclado queda deshabilitado', async () => {
    await writeScore(P1, 1, ['11']);
    await writeSignature(P1, PNG);
    renderBlanco();

    /**
     * Se espera el aviso de la firma, **no el título del blanco**.
     *
     * El título está desde la primera pintada, pero las firmas llegan de
     * IndexedDB en un efecto: esperar el título dejaba la aserción corriendo
     * carrera contra esa lectura, y el test fallaba una de cada varias veces.
     */
    await screen.findByText(/ya firmó/);

    const teclas = within(screen.getByTestId('score-keypad')).getAllByRole('button');
    expect(teclas.length).toBeGreaterThan(0);
    for (const tecla of teclas) {
      expect((tecla as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('y dice por qué está apagado', async () => {
    await writeScore(P1, 1, ['11']);
    await writeSignature(P1, PNG);
    renderBlanco();

    expect(await screen.findByText(/ya firmó/)).toBeDefined();
  });

  it('para el que NO firmó sigue encendido', async () => {
    await writeScore(P2, 1, ['11']);
    renderBlanco();

    await screen.findByText('Blanco 1');
    expect((screen.getByRole('button', { name: 'Puntaje 11' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});

// ── Pantalla encendida (REF6-12 / U-7) ───────────────────────────────────────

describe('TargetPage y la pantalla encendida', () => {
  const instalarWakeLock = () => {
    const sentinel = {
      released: false,
      release: vi.fn(async () => {
        sentinel.released = true;
      }),
      addEventListener: vi.fn(),
    };
    const request = vi.fn(async () => sentinel);
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    return { request, sentinel };
  };

  afterEach(() => {
    // @ts-expect-error — se quita lo instalado para que el resto de la suite parta sin la API.
    delete navigator.wakeLock;
  });

  const montar = () => {
    const target = bundle.tournament.targets[0];
    if (!target) throw new Error('falta el blanco');
    return render(
      <TargetPage
        target={target}
        participants={participantes}
        onContinuar={() => {}}
        onVolver={() => {}}
      />,
    );
  };

  it('la pide al entrar al blanco y la suelta al salir', async () => {
    const { request, sentinel } = instalarWakeLock();

    const { unmount } = montar();
    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));

    unmount();
    await waitFor(() => expect(sentinel.released).toBe(true));
  });

  it('sin la API se anota igual: la pantalla de un blanco funciona en cualquier navegador', async () => {
    montar();

    expect(await screen.findByText('Blanco 1')).toBeDefined();
  });
});
