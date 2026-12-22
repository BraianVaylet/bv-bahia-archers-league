import {
  calcularHandicapV1,
  type FechaDeHandicap,
  PARAMETROS_V1,
  type RespuestaDeHandicapV1,
} from '@bal/shared/handicap';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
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

function respuesta(n: number, torneo?: string): RespuestaDeHandicapV1 {
  const { arqueros, torneos } = calcularHandicapV1(fechas(n));
  return {
    parametros: PARAMETROS_V1,
    arqueros,
    torneos: torneos.map(({ id, nombre, fecha }) => ({ id, nombre, fecha })),
    torneo: (torneo ? torneos.find((t) => t.id === torneo) : torneos[0]) ?? null,
  };
}

let cuantas: number;
let falla: boolean;
const pedidos: string[] = [];
const alScrollear = vi.fn();

beforeEach(() => {
  cuantas = 5;
  falla = false;
  pedidos.length = 0;
  alScrollear.mockClear();
  document.documentElement.dataset.handicap = 'v1';
  Element.prototype.scrollIntoView = alScrollear;
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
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

  it('si la API falla, la explicación se ve igual', async () => {
    falla = true;
    abrir('/handicap');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByTestId('ejemplo-Sofi')).toBeInTheDocument();
    expect(screen.getByTestId('como-se-calcula')).toBeInTheDocument();
  });
});
