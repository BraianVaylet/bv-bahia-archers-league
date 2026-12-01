import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScorecardPage } from './pages/Scorecard.js';

/**
 * Tarjeta de puntajes de un arquero: flecha por flecha, blanco por blanco.
 *
 * Se simula el fetch a nivel de red, como en `landing.test.tsx`: así el test
 * también cubre que la pantalla pegue a la ruta correcta.
 */

const RUTA = '/api/public/tournaments/t1/participants/p1';

let respuestas: Record<string, { status?: number; json: unknown }>;

beforeEach(() => {
  respuestas = {};
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const r = respuestas[url];
      if (!r) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { message: 'No se encontró lo que buscabas.' } }), {
            status: 404,
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify(r.json), { status: r.status ?? 200 }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const tarjeta = (o: Record<string, unknown> = {}) => ({
  scorecard: {
    tournament: { id: 't1', name: '3ª fecha', date: '2026-08-08' },
    archer: { firstName: 'Juan', lastName: 'Pérez', category: 'raso', stake: 'azul' },
    total: 51,
    maxTotal: 52,
    normalizedPct: 98.08,
    xCount: 1,
    mCount: 0,
    // 3D `11 11`: dos de 1er anillo. 18 m `X 10 9`: dos de 1er anillo y uno de 2do.
    firstRingCount: 4,
    secondRingCount: 1,
    // Su patrulla arrancó en el 2: el gráfico va 2, 1.
    startTargetIndex: 2,
    rows: [
      {
        index: 1,
        modality: '3d',
        arrows: [
          { token: '11', value: 11 },
          { token: '11', value: 11 },
        ],
        total: 22,
        maxTotal: 22,
      },
      {
        index: 2,
        modality: 'sala',
        arrows: [
          { token: 'X', value: 10 },
          { token: '10', value: 10 },
          { token: '9', value: 9 },
        ],
        total: 29,
        maxTotal: 30,
      },
    ],
    ...o,
  },
});

function renderTarjeta() {
  render(
    <MemoryRouter initialEntries={['/torneos/t1/participantes/p1']}>
      <Routes>
        <Route path="/torneos/:id/participantes/:participantId" element={<ScorecardPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Una tarjeta de una sola modalidad: dos blancos de campo. */
const deCampo = () =>
  tarjeta({
    xCount: 0,
    firstRingCount: 2,
    secondRingCount: 2,
    total: 22,
    maxTotal: 36,
    rows: [1, 2].map((index) => ({
      index,
      modality: 'campo',
      arrows: [
        { token: '6', value: 6 },
        { token: '5', value: 5 },
      ],
      total: 11,
      maxTotal: 18,
    })),
  });

const etiquetas = (el: HTMLElement) => [...el.querySelectorAll('dt')].map((dt) => dt.textContent);
const valorDe = (el: HTMLElement, etiqueta: string) =>
  within(el).getByText(etiqueta, { selector: 'dt' }).nextElementSibling?.textContent;

describe('ScorecardPage', () => {
  /** `FE-51`: los anillos reemplazan a «X» y «10» (decisión 1 de la Fase 11). */
  it('el resumen muestra Máx, 2°, X y M, y no los dieces', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    const resumen = await screen.findByTestId('resumen');
    expect(etiquetas(resumen)).toEqual(['Puntaje', 'Porcentaje', 'Máx', '2°', 'X', 'M']);
    expect(valorDe(resumen, 'Máx')).toBe('4');
    expect(valorDe(resumen, '2°')).toBe('1');
  });

  it('sin blancos de 18 m ni aire libre, el resumen no muestra la X', async () => {
    respuestas[RUTA] = { json: deCampo() };
    renderTarjeta();

    expect(etiquetas(await screen.findByTestId('resumen'))).not.toContain('X');
  });

  it('multitarget: el recorrido entero y cada modalidad, con sus anillos', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    const seccion = await screen.findByTestId('por-modalidad');
    const filas = within(seccion).getAllByRole('row').slice(1);
    // El recorrido primero; después las modalidades en el orden de siempre, no el del recorrido.
    expect(filas.map((f) => f.querySelector('td')?.textContent)).toEqual([
      'Recorrido',
      '18 m',
      '3D',
    ]);
    // 18 m `X 10 9`: 29 de 30, dos de 1er anillo, uno de 2do, una X.
    expect(filas[1]).toHaveTextContent(/29.*96\.67%.*2.*1.*1.*0/);
    // En 3D no existe la X: no es un cero.
    expect(within(filas[2] as HTMLElement).getByLabelText('No aplica')).toBeInTheDocument();
  });

  it('una sola modalidad no repite el resumen en una tabla', async () => {
    respuestas[RUTA] = { json: deCampo() };
    renderTarjeta();

    await screen.findByTestId('resumen');
    expect(screen.queryByTestId('por-modalidad')).not.toBeInTheDocument();
  });

  /** Decisión 7: blanco vs %, en el orden en que se tiró, arriba de las flechas. */
  it('muestra el gráfico del recorrido en orden de tiro, antes de «Flechas por blanco»', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    const grafico = await screen.findByTestId('grafico-recorrido');
    const barras = within(grafico).getAllByTestId('barra-de-blanco');
    expect(barras.map((b) => b.getAttribute('data-blanco'))).toEqual(['2', '1']);

    const titulo = screen.getByRole('heading', { name: 'Flechas por blanco' });
    expect(grafico.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Los mismos datos, en una tabla: para quien no lee gráficos.
    expect(screen.getByTestId('tabla-del-recorrido')).toHaveTextContent('96.67%');
  });

  /**
   * `FE-76`, Fase 14: el promedio de su categoría, blanco a blanco, como segunda línea del gráfico
   * y como columnas de la tabla. Se empareja por número de blanco aunque se haya tirado desde el 2.
   */
  it('el gráfico suma el promedio de su categoría, y la tabla la diferencia en cada blanco', async () => {
    respuestas[RUTA] = {
      json: tarjeta({
        categoriaPorBlanco: [
          { index: 1, pct: null },
          { index: 2, pct: 90 },
        ],
      }),
    };
    renderTarjeta();

    const grafico = await screen.findByTestId('grafico-recorrido');
    expect(within(grafico).getByText('Promedio de Raso')).toBeInTheDocument();
    expect(within(grafico).getAllByTestId('marca-de-referencia')).toHaveLength(1);

    const tabla = screen.getByTestId('tabla-del-recorrido');
    expect(within(tabla).getByRole('columnheader', { name: 'Raso' })).toBeInTheDocument();
    expect(within(tabla).getByRole('columnheader', { name: 'Diferencia' })).toBeInTheDocument();
    // Orden de tiro: el 2 primero. 96,67 contra 90: 6,67 puntos arriba. El 1 no tiene promedio.
    const [fila2, fila1] = within(tabla).getAllByRole('row').slice(1);
    expect(fila2).toHaveTextContent('90%');
    expect(fila2).toHaveTextContent('▲ 6.67 arriba');
    expect(fila1).toHaveTextContent('—');
  });

  it('una respuesta sin el promedio por blanco no dibuja la línea ni las columnas', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    const grafico = await screen.findByTestId('grafico-recorrido');
    expect(within(grafico).queryAllByTestId('marca-de-referencia')).toHaveLength(0);
    expect(within(screen.getByTestId('tabla-del-recorrido')).queryByText('Diferencia')).toBeNull();
  });

  it('pide la tarjeta del participante de ese torneo', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    await screen.findByRole('heading', { level: 1 });
    expect(fetch).toHaveBeenCalledWith(RUTA, expect.anything());
  });

  it('dice de quién es, de qué torneo y cuánto sacó en total', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Pérez, Juan');
    expect(screen.getByTestId('resumen')).toHaveTextContent('51');
    expect(screen.getByTestId('resumen')).toHaveTextContent('52');
    expect(screen.getByRole('link', { name: /3ª fecha/ })).toHaveAttribute('href', '/torneos/t1');
  });

  it('muestra un blanco por fila, en orden, con su número y su modalidad', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    const blancos = await screen.findAllByTestId(/^blanco-/);

    expect(blancos.map((b) => b.getAttribute('data-testid'))).toEqual(['blanco-1', 'blanco-2']);
    expect(blancos[0]).toHaveTextContent('Blanco 1');
    expect(blancos[0]).toHaveTextContent('3D');
    expect(blancos[1]).toHaveTextContent('Blanco 2');
  });

  /** Pedido del autor, 2026-12-01: qué se tiró en cada blanco, para asociarlo con el recuerdo. */
  it('cada blanco dice qué se tiró: el animal, o la cara, la distancia y la descripción', async () => {
    respuestas[RUTA] = {
      json: tarjeta({
        targets: [
          {
            index: 1,
            modality: '3d',
            description: null,
            cara: null,
            tipoDeDistancia: null,
            animal: { nombre: 'Ciervo' },
          },
          {
            index: 2,
            modality: 'sala',
            description: 'Bajo el sauce',
            cara: null,
            tipoDeDistancia: null,
            animal: null,
          },
        ],
      }),
    };
    renderTarjeta();

    expect(await screen.findByTestId('blanco-1')).toHaveTextContent('Ciervo');
    expect(screen.getByTestId('blanco-2')).toHaveTextContent('Bajo el sauce');
  });

  it('una respuesta vieja sin los blancos descritos se ve como antes', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    expect((await screen.findByTestId('blanco-1')).querySelector('[data-que-se-tiro]')).toBeNull();
  });

  it('muestra cada flecha y su valor, y el total del blanco', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    const sala = await screen.findByTestId('blanco-2');
    const flechas = within(sala).getAllByRole('listitem');

    // Dicho con palabras: el nombre accesible no depende de ver la caja.
    expect(flechas.map((f) => f.getAttribute('aria-label'))).toEqual([
      'X, 10 puntos',
      '10, 10 puntos',
      '9, 9 puntos',
    ]);
    expect(sala).toHaveTextContent('29');
    expect(sala).toHaveTextContent('30');
  });

  // Una `X` vale 10 y una `M` vale 0: ese es justo el dato que no se ve sólo
  // con el token. Si el token ya es el número, repetirlo es ruido.
  it('aclara el valor sólo cuando el token no lo dice', async () => {
    respuestas[RUTA] = {
      json: tarjeta({
        rows: [
          {
            index: 1,
            modality: 'sala',
            arrows: [
              { token: 'X', value: 10 },
              { token: '9', value: 9 },
              { token: 'M', value: 0 },
            ],
            total: 19,
            maxTotal: 30,
          },
        ],
      }),
    };
    renderTarjeta();

    const flechas = within(await screen.findByTestId('blanco-1')).getAllByRole('listitem');

    expect(flechas[0]).toHaveTextContent('X10');
    expect(flechas[1]).toHaveTextContent(/^9$/);
    expect(flechas[2]).toHaveTextContent('M0');
  });

  it('un blanco sin puntaje lo dice, no lo muestra como un cero', async () => {
    respuestas[RUTA] = {
      json: tarjeta({
        rows: [{ index: 1, modality: '3d', arrows: null, total: 0, maxTotal: 22 }],
      }),
    };
    renderTarjeta();

    const blanco = await screen.findByTestId('blanco-1');

    expect(blanco).toHaveTextContent('Sin puntaje');
    expect(within(blanco).queryAllByRole('listitem')).toHaveLength(0);
  });

  it('si no se encuentra, lo avisa y ofrece volver al torneo', async () => {
    renderTarjeta();

    expect(await screen.findByRole('alert')).toHaveTextContent('No se encontró lo que buscabas.');
    expect(screen.getByRole('link', { name: /torneo/i })).toHaveAttribute('href', '/torneos/t1');
  });
});

/**
 * `FE-62`, Fase 12: el promedio de su categoría y si quedó arriba o abajo (decisión 9).
 * El sentido lo dicen el ícono y el texto; el color sólo acompaña.
 */
describe('ScorecardPage · promedio de la categoría', () => {
  const conCategoria = (categoria: unknown) => {
    respuestas[RUTA] = { json: tarjeta({ categoria }) };
    renderTarjeta();
  };

  it('arriba del promedio: el % de la categoría y cuántos puntos arriba', async () => {
    conCategoria({ promedio: 60.79, diferencia: 37.29, sentido: 'arriba', arqueros: 3 });

    const resumen = await screen.findByTestId('resumen');
    expect(etiquetas(resumen)).toContain('Promedio de Raso');
    const dato = within(resumen).getByText('Promedio de Raso', {
      selector: 'dt',
    }).nextElementSibling;
    expect(dato).toHaveTextContent('60.79%');
    expect(dato).toHaveTextContent('▲ 37 puntos arriba');
  });

  it('abajo del promedio, y «punto» en singular', async () => {
    conCategoria({ promedio: 60, diferencia: -1.2, sentido: 'abajo', arqueros: 4 });

    expect(await screen.findByTestId('promedio-de-categoria')).toHaveTextContent('▼ 1 punto abajo');
  });

  it('en el promedio, sin flecha', async () => {
    conCategoria({ promedio: 60, diferencia: 0.3, sentido: 'igual', arqueros: 4 });

    const dato = await screen.findByTestId('promedio-de-categoria');
    expect(dato).toHaveTextContent('En el promedio');
    expect(dato.textContent).not.toMatch(/[▲▼]/);
  });

  it('único en su categoría: sin con quién compararse, sin indicador', async () => {
    conCategoria({ promedio: 98.08, diferencia: 0, sentido: 'unico', arqueros: 1 });

    const dato = await screen.findByTestId('promedio-de-categoria');
    expect(dato).toHaveTextContent('Único en su categoría');
    expect(dato.textContent).not.toMatch(/[▲▼]|98.08%/);
  });

  /**
   * `BE-39` / `SH-19`: con 0 puntos no participó. Se muestra el promedio de los demás, sin
   * indicador. El texto definitivo lo escribe `FE-64`; acá sólo no puede decir «▼ 0 puntos».
   */
  it('sin puntaje: el promedio de los demás y sin indicador', async () => {
    conCategoria({ promedio: 60.79, diferencia: 0, sentido: 'sin-puntaje', arqueros: 3 });

    const dato = await screen.findByTestId('promedio-de-categoria');
    expect(dato).toHaveTextContent('60.79%');
    expect(dato).toHaveTextContent('Sin puntaje: no entra en el promedio');
    expect(dato.textContent).not.toMatch(/[▲▼]/);
  });

  it('sin puntaje y nadie más que sume: sin promedio que mostrar', async () => {
    conCategoria({ promedio: 0, diferencia: 0, sentido: 'sin-puntaje', arqueros: 0 });

    const dato = await screen.findByTestId('promedio-de-categoria');
    expect(dato.textContent).not.toMatch(/0%/);
    expect(dato).toHaveTextContent('—');
  });

  /**
   * `FE-64`: qué es el promedio y qué quiere decir «▲ 8 puntos arriba» (puntos de porcentaje, no
   * de flecha). Y el porcentaje de la tarjeta, con el ejemplo.
   */
  it('explica el porcentaje y el promedio de la categoría, plegados', async () => {
    conCategoria({ promedio: 60.79, diferencia: 37.29, sentido: 'arriba', arqueros: 3 });

    const explicacion = await screen.findByTestId('explicacion-del-resumen');
    expect(explicacion.querySelectorAll('details:not([open])').length).toBeGreaterThanOrEqual(2);
    expect(explicacion).toHaveTextContent(/de cada 100 puntos/i);
    expect(explicacion).toHaveTextContent(/puntos de porcentaje/);
    expect(explicacion).toHaveTextContent(/no entran/);
  });

  /**
   * Pedido del autor, 2026-12-01: «¿Qué cuentan Máx y 2°?» va arriba, debajo de las otras dos
   * explicaciones, y las tres con el mismo diseño de tarjeta gris.
   */
  it('las tres explicaciones van juntas bajo el resumen, Máx y 2° la última, con el mismo diseño', async () => {
    conCategoria({ promedio: 60.79, diferencia: 37.29, sentido: 'arriba', arqueros: 3 });

    const explicacion = await screen.findByTestId('explicacion-del-resumen');
    const plegables = [...explicacion.querySelectorAll('details')];
    expect(plegables.map((d) => d.querySelector('summary')?.textContent)).toEqual([
      '¿Qué es el porcentaje?',
      '¿Qué es el promedio de la categoría?',
      '¿Qué cuentan Máx y 2°?',
    ]);
    for (const d of plegables) expect(d.className).toContain('bg-[var(--surface-2)]');

    // Ya no está al pie, después de «Flechas por blanco».
    expect(screen.getAllByTestId('leyenda-anillos')).toHaveLength(1);
  });

  it('una respuesta vieja sin el dato no lo muestra', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    await screen.findByTestId('resumen');
    expect(screen.queryByTestId('promedio-de-categoria')).toBeNull();
  });

  it('el gráfico pinta cada barra con su modalidad y la leyenda las nombra', async () => {
    respuestas[RUTA] = { json: tarjeta() };
    renderTarjeta();

    const grafico = await screen.findByTestId('grafico-recorrido');
    const barras = within(grafico).getAllByTestId('barra-de-blanco');
    expect(barras.every((b) => b.getAttribute('data-chip') === 'modalidad')).toBe(true);
    expect(within(grafico).getByTestId('leyenda-del-recorrido')).toHaveTextContent('3D');
  });
});
