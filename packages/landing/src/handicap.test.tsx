import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  calcularHandicapV1,
  type FechaDeHandicap,
  type HandicapDeArquero,
  PARAMETROS_V1,
  type RespuestaDeHandicapV1,
} from '@bal/shared/handicap';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.js';
import { ComoSeCalcula } from './pages/handicap/ComoSeCalcula.js';
import { ExplicacionSimple } from './pages/handicap/ExplicacionSimple.js';

/**
 * Página «Hándicap» (`FE-90`, `FE-91`, Fase 16). Módulo removible: sin la marca que escribe la API
 * en el `<html>`, el sitio no lo nombra.
 */

const RUTA = '/api/public/handicap/v1';

const persona = (id: string, category: 'raso' | 'escuela', campo: number) => ({
  participantId: `p-${id}`,
  archerId: id,
  firstName: 'Nombre',
  lastName: `Apellido ${id}`,
  category,
  status: 'activo' as const,
  total: campo,
  byModality: { sala: 0, aire_libre: 0, campo, '3d': 0 },
});

/** `n` fechas de campo a 240 puntos. En la última, «a» tira mejor de lo que venía. */
function fechas(n: number): FechaDeHandicap[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `t${i + 1}`,
    nombre: `Fecha ${i + 1}`,
    fecha: `2026-0${i + 1}-01T12:00:00.000Z`,
    maximos: { campo: 240 },
    participantes: [
      persona('a', 'raso', i === 4 ? 134 : 120),
      persona('b', 'raso', 180),
      persona('e', 'escuela', 60),
      ...(i >= 3 ? [persona('nuevo', 'raso', 90)] : []),
    ],
  }));
}

/**
 * Cuatro fechas de campo y una de 3D a la que sólo fue «b». En la sexta hay de las dos, y más de
 * 3D: «a» llega con sus fechas, pero sin haber tirado la mitad de lo que se tira.
 */
function conModalidadNueva(): FechaDeHandicap[] {
  const en3d = (id: string, campo: number, tresD: number) => ({
    ...persona(id, 'raso', campo),
    total: campo + tresD,
    byModality: { sala: 0, aire_libre: 0, campo, '3d': tresD },
  });
  const base = { nombre: 'Fecha', fecha: '2026-06-01T12:00:00.000Z' };
  return [
    ...fechas(4),
    {
      ...base,
      id: 't5',
      fecha: '2026-05-01T12:00:00.000Z',
      maximos: { '3d': 240 },
      participantes: [en3d('b', 0, 170)],
    },
    {
      ...base,
      id: 't6',
      maximos: { campo: 108, '3d': 132 },
      participantes: [en3d('a', 50, 60), en3d('b', 80, 90)],
    },
  ];
}

function respuesta(n: number, torneo?: string): RespuestaDeHandicapV1 {
  const { arqueros, torneos } = calcularHandicapV1(
    modalidadNueva ? conModalidadNueva() : fechas(n),
  );
  return {
    parametros: PARAMETROS_V1,
    arqueros,
    torneos: torneos.map(({ id, nombre, fecha }) => ({ id, nombre, fecha })),
    torneo: (torneo ? torneos.find((t) => t.id === torneo) : torneos[0]) ?? null,
  };
}

/** Una ficha mínima: acá sólo importa la sección del hándicap. */
const FICHA = {
  archer: {
    id: 'x',
    firstName: 'Nombre',
    lastName: 'Apellido',
    category: 'raso',
    ficha: {
      torneos: 1,
      temporadas: 1,
      podios: { oro: 0, plata: 0, bronce: 0 },
      mejorPct: null,
      mejorPuntaje: null,
      totales: { firstRingCount: 0, secondRingCount: 0, xCount: 0, mCount: 0 },
      porModalidad: [],
      evolucion: [],
      evolucionPorModalidad: {},
    },
    torneos: [],
    seasons: [],
  },
};

let enLaFicha: readonly HandicapDeArquero[];
let cuantas: number;
let falla: boolean;
let modalidadNueva: boolean;
const pedidos: string[] = [];
const alScrollear = vi.fn();

beforeEach(() => {
  cuantas = 5;
  enLaFicha = [];
  falla = false;
  modalidadNueva = false;
  pedidos.length = 0;
  alScrollear.mockClear();
  document.documentElement.dataset.handicap = 'v1';
  Element.prototype.scrollIntoView = alScrollear;
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === '/api/public/archers/x') {
        return Promise.resolve(new Response(JSON.stringify(FICHA), { status: 200 }));
      }
      if (url.startsWith(`${RUTA}/arqueros/`)) {
        pedidos.push(url);
        return Promise.resolve(
          falla
            ? new Response(JSON.stringify({ error: { message: 'Falló.' } }), { status: 500 })
            : new Response(JSON.stringify({ parametros: PARAMETROS_V1, handicaps: enLaFicha })),
        );
      }
      if (!url.startsWith(RUTA)) return new Promise(() => {});
      pedidos.push(url);
      const torneo = new URL(url, 'http://x').searchParams.get('torneo') ?? undefined;
      const r = respuesta(cuantas, torneo);
      const ok = !falla && (torneo === undefined || r.torneo !== null);
      return Promise.resolve(
        ok
          ? new Response(JSON.stringify(r), { status: 200 })
          : new Response(
              JSON.stringify({ error: { code: 'NOT_FOUND', message: 'No se encontró.' } }),
              { status: 404 },
            ),
      );
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.handicap;
});

function abrir(ruta: string) {
  window.history.pushState({}, '', ruta);
  render(<App />);
}

const enlaces = (nombre: RegExp) => screen.queryAllByRole('link', { name: nombre });

describe('el interruptor', () => {
  it('apagado: el sitio no nombra el hándicap', () => {
    delete document.documentElement.dataset.handicap;
    abrir('/ranking');
    expect(enlaces(/hándicap/i)).toHaveLength(0);
  });

  it('apagado: un link guardado lleva a la portada', async () => {
    delete document.documentElement.dataset.handicap;
    abrir('/handicap');
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });

  it('prendido: se llega desde el menú, el pie y el ranking', () => {
    abrir('/ranking');
    const enMenu = within(screen.getByRole('banner')).getByRole('link', { name: 'Hándicap' });
    const enPie = within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Hándicap' });
    const enRanking = within(screen.getByRole('main')).getByRole('link', { name: /hándicap/i });
    for (const e of [enMenu, enPie, enRanking]) expect(e).toHaveAttribute('href', '/handicap');
    // Seis secciones se pisan con «Ingresar» a menos de 920 px.
    expect(enMenu.className).toContain('max-[920px]:hidden');
    expect(enRanking.className).toContain('min-h-[44px]');
  });

  /**
   * En el celular no hay menú: sin esto, desde la portada sólo se llegaba por el pie. El corte es el
   * mismo que el del menú: a cualquier ancho se ve uno de los dos.
   */
  it('prendido: la portada lo ofrece donde el menú no lo muestra', () => {
    abrir('/');
    const enElHero = within(screen.getByTestId('hero')).getByRole('link', { name: /hándicap/i });
    expect(enElHero).toHaveAttribute('href', '/handicap');
    expect(enElHero.className).toContain('min-[920px]:hidden');
  });

  it('apagado: la portada no lo nombra', () => {
    delete document.documentElement.dataset.handicap;
    abrir('/');
    expect(enlaces(/hándicap/i)).toHaveLength(0);
  });
});

describe('la explicación simple', () => {
  const explicacion = () => {
    const { container } = render(<ExplicacionSimple parametros={PARAMETROS_V1} />);
    return container;
  };

  it('el ejemplo sale de la cuenta de verdad', () => {
    explicacion();
    const sofi = screen.getByTestId('ejemplo-Sofi');
    const tomi = screen.getByTestId('ejemplo-Tomi');
    expect(sofi).toHaveTextContent(/Esperábamos\s*100/);
    expect(sofi).toHaveTextContent(/Hizo\s*115/);
    expect(sofi).toHaveTextContent(/Ayuda\s*\+126/);
    expect(sofi).toHaveTextContent(/Total\s*241/);
    expect(tomi).toHaveTextContent(/Ayuda\s*\+54/);
    expect(tomi).toHaveTextContent(/Total\s*236/);
  });

  it('no usa palabras técnicas', () => {
    expect(explicacion().textContent).not.toMatch(
      /modalidad|promedi|porcentaje|nivel|bonificaci|%|media\b/i,
    );
  });

  it('ninguna frase pasa de 15 palabras', () => {
    const frases = [...explicacion().querySelectorAll('p')]
      .flatMap((p) => (p.textContent ?? '').split(/[.:?!]/))
      .map((f) => f.trim().split(/\s+/).filter(Boolean));
    expect(frases.length).toBeGreaterThan(8);
    expect(frases.filter((f) => f.length > 15).map((f) => f.join(' '))).toEqual([]);
  });

  it('«Más info» es un enlace a la sección, de 44 px', () => {
    explicacion();
    const masInfo = screen.getByRole('link', { name: 'Más info' });
    expect(masInfo).toHaveAttribute('href', '#como-se-calcula');
    expect(masInfo.className).toMatch(/min-h-\[(4[4-9]|5\d)px\]/);
  });

  it('los números salen de los parámetros', () => {
    render(<ExplicacionSimple parametros={{ ...PARAMETROS_V1, minimoDeFechas: 4 }} />);
    expect(screen.getByText(/Después de 4 fechas/)).toBeInTheDocument();
  });
});

describe('cómo se calcula', () => {
  it('los números salen de los parámetros, también los del ejemplo', () => {
    render(
      <ComoSeCalcula
        parametros={{ ...PARAMETROS_V1, porcentajeDeAyuda: 85, ventana: 7, topeDeSuba: 4 }}
      />,
    );
    const seccion = screen.getByTestId('como-se-calcula');
    expect(seccion).toHaveTextContent('¿Por qué 85 y no 100?');
    expect(seccion).toHaveTextContent('últimas 7 fechas');
    expect(seccion).toHaveTextContent('más de 4 puntos por torneo');
    // 85 % de 240 − 108 = 112,2.
    expect(seccion).toHaveTextContent('112');
    expect(seccion).not.toHaveTextContent('90');
  });

  it('el ejemplo largo da lo que dice la norma: 108, 118 y 240', () => {
    render(<ComoSeCalcula parametros={PARAMETROS_V1} />);
    const ejemplo = screen.getByTestId('ejemplo-completo');
    for (const n of ['39,75', '49,5', '108', '118', '122', '240']) {
      expect(ejemplo).toHaveTextContent(n);
    }
  });
});

describe('el documento con todas las cuentas', () => {
  const RUTA_DEL_PDF = '/handicap-v1.pdf';

  it('se abre desde arriba de la página y desde «Cómo se calcula», en otra pestaña', async () => {
    abrir('/handicap');
    await screen.findByRole('heading', { level: 1, name: /Hándicap/ });
    const links = screen.getAllByRole('link', { name: /Ver todas las cuentas \(PDF\)/ });
    expect(links).toHaveLength(2);
    for (const l of links) {
      expect(l).toHaveAttribute('href', RUTA_DEL_PDF);
      expect(l).toHaveAttribute('target', '_blank');
      expect(l).toHaveAccessibleName(/se abre en otra pestaña/);
      expect(l.className).toContain('min-h-[52px]');
    }
  });

  /** Si falla, los parámetros cambiaron: `node scripts/handicap-pdf.mjs`. */
  it('está hecho con los parámetros vigentes', () => {
    const pdf = readFileSync(join(process.cwd(), 'public', RUTA_DEL_PDF)).toString('latin1');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    const anotados = /%parametros (\{.*\})\s*$/.exec(pdf)?.[1] ?? 'null';
    expect(JSON.parse(anotados)).toEqual(PARAMETROS_V1);
  });
});

describe('qué hace falta', () => {
  const seccion = (p = PARAMETROS_V1) => {
    render(<ComoSeCalcula parametros={p} />);
    return screen.getByTestId('que-hace-falta');
  };

  it('dice las dos condiciones, con los números de los parámetros', () => {
    const s = seccion({ ...PARAMETROS_V1, minimoDeFechas: 4, minimoDelRecorrido: 60 });
    expect(s).toHaveAttribute('id', 'que-hace-falta');
    expect(s).toHaveTextContent('4 fechas');
    expect(s).toHaveTextContent('60 %');
  });

  it('el ejemplo sale de la cuenta: con 3D alcanza, con campo no', () => {
    const s = seccion();
    expect(s).toHaveTextContent('132 de 240 puntos, el 55 %. Tenés puesto.');
    expect(s).toHaveTextContent('108 de 240 puntos, el 45 %. Todavía no.');
  });
});

describe('/handicap', () => {
  it('tiene su título y la sección de «Más info» con su id', async () => {
    abrir('/handicap');
    expect(await screen.findByRole('heading', { level: 1, name: /Hándicap/ })).toBeInTheDocument();
    expect(document.title).toMatch(/^Hándicap/);
    expect(screen.getByTestId('como-se-calcula')).toHaveAttribute('id', 'como-se-calcula');
    expect(alScrollear).not.toHaveBeenCalled();
  });

  it('con el hash puesto baja a la sección cuando ya cargó, y le da el foco', async () => {
    abrir('/handicap#como-se-calcula');
    await waitFor(() => expect(alScrollear).toHaveBeenCalledTimes(1));
    expect(document.activeElement).toBe(screen.getByTestId('como-se-calcula'));
    expect(screen.queryByText(/Cargando los hándicaps/)).not.toBeInTheDocument();
  });

  it('también baja a «Qué hace falta»', async () => {
    abrir('/handicap#que-hace-falta');
    await waitFor(() => expect(alScrollear).toHaveBeenCalledTimes(1));
    expect(document.activeElement).toBe(screen.getByTestId('que-hace-falta'));
  });

  it('si la API falla, la explicación se ve igual', async () => {
    falla = true;
    abrir('/handicap');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByTestId('ejemplo-Sofi')).toBeInTheDocument();
    expect(screen.getByTestId('como-se-calcula')).toBeInTheDocument();
  });
});

describe('el hándicap de cada arquero', () => {
  const abierto = async () => {
    abrir('/handicap');
    return screen.findByRole('region', { name: 'Hándicap de cada arquero' });
  };

  it('del más bajo al más alto, con la tabla de Escuela e Iniciación aparte', async () => {
    const seccion = await abierto();
    const general = within(seccion).getByRole('list', { name: 'Tabla general' });
    const formativas = within(seccion).getByRole('list', { name: 'Escuela e Iniciación' });

    expect(
      within(general)
        .getAllByTestId(/^handicap-/)
        .map((f) => f.dataset.testid),
    ).toEqual(['handicap-b', 'handicap-a', 'handicap-nuevo']);
    expect(within(formativas).getAllByTestId(/^handicap-/)).toHaveLength(1);
  });

  it('sin decimales, y al provisorio le dice cuántas fechas lleva', async () => {
    const seccion = await abierto();
    const nuevo = within(seccion).getByTestId('handicap-nuevo');
    expect(nuevo).toHaveTextContent('2 de 3 fechas');
    expect(within(seccion).getByTestId('handicap-a')).not.toHaveTextContent('de 3 fechas');
    const resumen = nuevo.querySelector('summary');
    expect(resumen?.textContent).toMatch(/\d+$/);
    expect(resumen?.textContent).not.toMatch(/,\d/);
  });

  it('al abrir la fila: su ficha y los números de su cuenta', async () => {
    const seccion = await abierto();
    const a = within(seccion).getByTestId('handicap-a');
    expect(within(a).getByRole('link', { name: /ficha/i, hidden: true })).toHaveAttribute(
      'href',
      '/arqueros/a',
    );
    expect(a).toHaveTextContent('Campo');
    expect(a).toHaveTextContent('Media de su categoría');
    expect(a).toHaveTextContent('Sus últimas fechas');
    expect(a).toHaveTextContent('Su nivel');
  });
});

describe('la modalidad que todavía no tiró', () => {
  it('no muestra los números de su categoría como si fueran suyos, y lleva a más info', async () => {
    modalidadNueva = true;
    abrir('/handicap');
    const fila = await screen.findByTestId('handicap-nuevo');
    const tresD = within(fila).getByTestId('modalidad-3d');
    expect(tresD).toHaveTextContent('Todavía no tiró 3D');
    expect(tresD).toHaveTextContent('la media de su categoría');
    expect(tresD).not.toHaveTextContent('Su hándicap');
    expect(within(fila).getByTestId('modalidad-campo')).toHaveTextContent('Su hándicap');

    const masInfo = within(fila).getByRole('link', { name: /Qué le falta/, hidden: true });
    expect(masInfo).toHaveAttribute('href', '#que-hace-falta');
    expect(masInfo.className).toContain('min-h-[44px]');
  });

  it('quien ya tiró todas no tiene aviso', async () => {
    modalidadNueva = true;
    abrir('/handicap');
    const fila = await screen.findByTestId('handicap-b');
    expect(fila).not.toHaveTextContent('Todavía no tiró 3D');
  });

  it('en la fecha: dice qué le falta a cada uno, y lleva a más info', async () => {
    modalidadNueva = true;
    abrir('/handicap');
    const seccion = await screen.findByRole('region', { name: 'Resultado de cada fecha' });
    const sinPuesto = within(seccion).getByRole('table', { name: 'Todavía no entran en la tabla' });
    expect(within(sinPuesto).getByTestId('resultado-p-a')).toHaveTextContent('Todavía no tiró 3D');
    expect(within(seccion).getByTestId('puesto-p-b')).toHaveTextContent('1');
    expect(
      within(seccion).getByRole('link', { name: /Qué hace falta para tener puesto/ }),
    ).toHaveAttribute('href', '#que-hace-falta');
  });

  it('si lo que falta son fechas, dice cuántas', async () => {
    abrir('/handicap');
    const fila = await screen.findByTestId('resultado-p-nuevo');
    expect(fila).toHaveTextContent('Le faltan 2 fechas');
    expect(fila).not.toHaveTextContent('Todavía no tiró');
  });
});

describe('en la ficha del arquero', () => {
  const deLaLiga = (id: string) =>
    calcularHandicapV1(conModalidadNueva()).arqueros.filter((a) => a.archerId === id);
  const seccion = () => screen.findByRole('region', { name: 'Hándicap' });

  it('apagado: ni lo muestra ni lo pide', async () => {
    delete document.documentElement.dataset.handicap;
    abrir('/arqueros/x');
    await screen.findByTestId('datos-de-carrera');
    expect(screen.queryByRole('region', { name: 'Hándicap' })).not.toBeInTheDocument();
    expect(pedidos).toEqual([]);
  });

  it('el general y el de cada modalidad', async () => {
    enLaFicha = deLaLiga('b');
    abrir('/arqueros/x');
    const s = await seccion();
    const [b] = enLaFicha;
    const general = await within(s).findByTestId('ficha-general');
    expect(general).toHaveTextContent(`General${Math.round(b?.handicap ?? 0)}`);
    for (const m of b?.modalidades ?? []) {
      expect(within(s).getByTestId(`ficha-${m.modality}`)).toHaveTextContent(
        String(Math.round(m.handicap)),
      );
    }
    expect(s).toHaveTextContent('Más bajo es mejor');
    expect(pedidos).toEqual([`${RUTA}/arqueros/x`]);
  });

  it('la que no tiró no lleva número propio, y explica qué falta', async () => {
    enLaFicha = deLaLiga('nuevo');
    abrir('/arqueros/x');
    const s = await seccion();
    const tresD = await within(s).findByTestId('ficha-3d');
    expect(tresD).toHaveTextContent('Todavía no tiró 3D');
    expect(tresD).toHaveTextContent('Por ahora usamos la media de su categoría');
    // Nadie de su categoría tiró sala: se dice igual, sin inventar un número.
    expect(within(s).getByTestId('ficha-sala')).toHaveTextContent('Todavía no tiró 18 m');
    expect(s).toHaveTextContent('Le faltan 2 fechas');
    const masInfo = within(s).getByRole('link', { name: 'Qué le falta' });
    expect(masInfo).toHaveAttribute('href', '/handicap#que-hace-falta');
    expect(masInfo.className).toContain('min-h-[44px]');
  });

  it('con dos categorías, primero la actual', async () => {
    const [b] = deLaLiga('b');
    if (!b) throw new Error('falta b');
    enLaFicha = [{ ...b, category: 'longbow' }, b];
    abrir('/arqueros/x');
    const s = await seccion();
    await within(s).findAllByTestId('ficha-general');
    expect(
      within(s)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Raso', 'Longbow']);
  });

  it('si no tiene hándicap, no hay sección; si falla, la ficha sigue', async () => {
    abrir('/arqueros/x');
    await waitFor(() => expect(pedidos).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Hándicap' })).not.toBeInTheDocument(),
    );
    cleanup();

    falla = true;
    abrir('/arqueros/x');
    expect(await screen.findByText('No pudimos cargar el hándicap.')).toBeInTheDocument();
    expect(screen.getByTestId('datos-de-carrera')).toBeInTheDocument();
  });
});

describe('el resultado de cada fecha', () => {
  const abierto = async (ruta = '/handicap') => {
    abrir(ruta);
    return screen.findByRole('region', { name: 'Resultado de cada fecha' });
  };

  it('sin torneos publicados lo dice, y no hay selector', async () => {
    cuantas = 0;
    abrir('/handicap');
    expect(await screen.findByText('Todavía no hay fechas publicadas.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Fecha' })).not.toBeInTheDocument();
  });

  it('con una sola fecha explica qué se va a ver, y no una tabla vacía', async () => {
    cuantas = 1;
    const seccion = await abierto();
    expect(seccion).toHaveTextContent(
      'Esta fue la primera fecha. Desde la próxima vas a ver acá cómo le fue a cada uno con su hándicap.',
    );
    expect(within(seccion).queryByRole('table')).not.toBeInTheDocument();
    // Los hándicaps, provisorios, ya se ven.
    expect(screen.getByTestId('handicap-a')).toHaveTextContent('1 de 3 fechas');
  });

  it('cada tabla numera desde 1, y el provisorio no tiene puesto', async () => {
    const seccion = await abierto();
    const general = within(seccion).getByRole('table', { name: 'Tabla general' });
    const formativas = within(seccion).getByRole('table', { name: 'Escuela e Iniciación' });
    const puesto = (id: string) => within(seccion).getByTestId(`puesto-${id}`).textContent;

    expect(within(general).getAllByRole('row').length).toBeGreaterThan(1);
    expect(puesto('p-b')).toBe('1');
    expect(puesto('p-a')).toBe('2');
    expect(puesto('p-e')).toBe('1');
    expect(within(formativas).getByText(/Apellido e/)).toBeInTheDocument();

    const provisorios = within(seccion).getByRole('table', {
      name: 'Todavía no entran en la tabla',
    });
    expect(within(provisorios).getByText(/Apellido nuevo/)).toBeInTheDocument();
    expect(within(provisorios).queryByTestId('puesto-p-nuevo')).not.toBeInTheDocument();
  });

  it('la diferencia lleva signo, y hizo + ayuda = total en cada fila', async () => {
    const seccion = await abierto();
    const numero = (fila: HTMLElement, nombre: string) =>
      Number(
        fila
          .querySelector(`[data-etiqueta="${nombre}"]`)
          ?.textContent?.replace('−', '-')
          .replace('+', ''),
      );
    const filas = within(seccion).getAllByTestId(/^resultado-/);
    expect(filas).toHaveLength(4);
    for (const f of filas) {
      expect(numero(f, 'Hizo') + numero(f, 'Ayuda')).toBe(numero(f, 'Total'));
      expect(numero(f, 'Hizo') - numero(f, 'Esperábamos')).toBe(numero(f, 'Diferencia'));
    }
    const a = within(seccion).getByTestId('resultado-p-a');
    expect(a.querySelector('[data-etiqueta="Diferencia"]')?.textContent).toMatch(/^\+\d+$/);
  });

  it('elegir otra fecha cambia la dirección y pide esa', async () => {
    const seccion = await abierto();
    fireEvent.change(within(seccion).getByRole('combobox', { name: 'Fecha' }), {
      target: { value: 't2' },
    });
    await waitFor(() => expect(pedidos).toContain(`${RUTA}?torneo=t2`));
    expect(window.location.search).toBe('?torneo=t2');
    // En la segunda fecha nadie tiene tres previas.
    expect(await within(seccion).findByText(/Todavía nadie llegó a 3 fechas/)).toBeInTheDocument();
  });

  it('una fecha que no existe avisa, y el resto de la página sigue', async () => {
    const seccion = await abierto('/handicap?torneo=zz');
    expect(await within(seccion).findByRole('alert')).toHaveTextContent(
      'No encontramos esa fecha. Elegí otra de la lista.',
    );
    expect(within(seccion).getByRole('combobox', { name: 'Fecha' })).toBeInTheDocument();
    expect(screen.getByTestId('handicap-a')).toBeInTheDocument();
  });
});
