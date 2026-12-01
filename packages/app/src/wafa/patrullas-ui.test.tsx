import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PatrolsPage } from './pages/Patrols.js';

/**
 * Pantalla de patrullas y credenciales (FE-13).
 *
 * La lógica se prueba en `patrullas.test.ts`; acá, que la pantalla la use y que
 * el validador avise sin bloquear.
 */

const TORNEO = {
  id: 't1',
  name: '3ª fecha',
  status: 'sin_iniciar',
  targets: [1, 2, 3, 4].map((index) => ({ index })),
};

const miembro = (id: string, lastName: string, category = 'raso', stake = 'azul') => ({
  id,
  firstName: 'Nombre',
  lastName,
  category,
  stake,
  unit: 'A',
  position: 'izquierda',
  signed: false,
});

const PATRULLAS = [
  {
    id: 'x1',
    number: 1,
    startTargetIndex: 1,
    username: 'patrulla1',
    status: 'pendiente',
    targetsCompleted: 0,
    pin: '481902',
    members: [miembro('a', 'Pérez'), { ...miembro('b', 'Gómez'), position: 'derecha' }],
  },
  {
    id: 'x2',
    number: 2,
    startTargetIndex: 3,
    username: 'patrulla2',
    status: 'pendiente',
    targetsCompleted: 0,
    pin: '117744',
    members: [
      miembro('c', 'Díaz', 'longbow'),
      { ...miembro('d', 'Ruiz', 'longbow'), position: 'derecha' },
    ],
  },
];

type Manejador = (body: unknown) => { status?: number; json: unknown };

let rutas: Record<string, Manejador>;
let llamadas: { method: string; url: string; body: unknown }[];

beforeEach(() => {
  llamadas = [];
  rutas = {
    'GET /api/admin/tournaments/t1': () => ({ json: { tournament: TORNEO } }),
    'GET /api/admin/tournaments/t1/patrols?pins=1': () => ({
      json: { patrols: PATRULLAS, violations: [] },
    }),
    'GET /api/auth/csrf': () => ({ json: { csrfToken: 't' } }),
  };

  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      llamadas.push({ method, url, body });

      const manejador = rutas[`${method} ${url}`];
      if (!manejador) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'no' } }), {
            status: 404,
          }),
        );
      }

      const { status = 200, json } = manejador(body);
      return Promise.resolve(new Response(JSON.stringify(json), { status }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let alInicio: () => void;

function renderPatrullas() {
  alInicio = vi.fn();
  render(
    <MemoryRouter initialEntries={['/wafa/torneos/t1/patrullas']}>
      <Routes>
        <Route path="/wafa/torneos/:id/patrullas" element={<PatrolsPage onVolver={alInicio} />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Una patrulla de cuatro (dos rasos y dos longbow) y otra de dos: subir a Díaz mezcla el turno AB. */
function conTurnoMezclable() {
  const p1 = PATRULLAS[0];
  const p2 = PATRULLAS[1];
  if (!p1 || !p2) throw new Error('faltan patrullas');
  rutas['GET /api/admin/tournaments/t1/patrols?pins=1'] = () => ({
    json: {
      patrols: [
        {
          ...p1,
          members: [
            ...p1.members,
            { ...miembro('c', 'Díaz', 'longbow'), unit: 'B' },
            { ...miembro('d', 'Ruiz', 'longbow'), unit: 'B', position: 'derecha' },
          ],
        },
        {
          ...p2,
          members: [miembro('e', 'Sosa'), { ...miembro('f', 'Vera'), position: 'derecha' }],
        },
      ],
      violations: [],
    },
  });
}

// ── Lectura ──────────────────────────────────────────────────────────────────

describe('composición', () => {
  it('muestra las patrullas con sus unidades, estacas y blanco de inicio', async () => {
    renderPatrullas();

    expect(await screen.findByTestId('patrulla-1')).toBeDefined();
    const p1 = screen.getByTestId('patrulla-1');

    expect(p1.textContent).toMatch(/Pérez/);
    expect(p1.textContent).toMatch(/Turno AB · tira primero/);
    expect(p1.textContent).toMatch(/Arranca en el blanco 1/);
    // El color de estaca nunca va solo: lleva el nombre escrito.
    expect(p1.textContent).toMatch(/Estaca Azul/);
  });

  it('muestra la credencial de cada patrulla', async () => {
    renderPatrullas();

    expect(await screen.findByTestId('pin-1')).toHaveTextContent('481902');
    expect(screen.getByTestId('pin-2')).toHaveTextContent('117744');
    expect(screen.getByText('patrulla1')).toBeDefined();
  });

  it('regenerar el PIN pega a su ruta y recarga', async () => {
    rutas['POST /api/admin/patrols/x1/pin/regenerate'] = () => ({
      json: { username: 'patrulla1', pin: '999999' },
    });
    renderPatrullas();

    fireEvent.click(
      (await screen.findAllByRole('button', { name: 'Regenerar' }))[0] as HTMLElement,
    );

    await waitFor(() => {
      expect(llamadas.some((l) => l.url.endsWith('/patrols/x1/pin/regenerate'))).toBe(true);
    });
  });
});

// ── Edición ──────────────────────────────────────────────────────────────────

describe('edición manual', () => {
  it('mueve un arquero a otra patrulla', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    fireEvent.click(screen.getByRole('button', { name: 'Mover a Pérez a otra patrulla' }));
    fireEvent.click(screen.getByRole('button', { name: /^A la 2/ }));

    expect(screen.getByTestId('patrulla-2').textContent).toMatch(/Pérez/);
    expect(screen.getByTestId('patrulla-1').textContent).not.toMatch(/Pérez/);
  });

  /*
    `FE-46`, devolución de la prueba 1: «que al mover un arquero a una nueva patrulla te diga
    cuántos hay». Antes los destinos eran «A la 2», «A la 3»: para saber si una tenía lugar había
    que bajar a mirarla.
  */
  describe('los destinos dicen cuántos arqueros tiene cada patrulla', () => {
    it('con la cantidad, y en singular si es uno', async () => {
      renderPatrullas();
      await screen.findByTestId('patrulla-1');

      fireEvent.click(screen.getByRole('button', { name: 'Mover a Pérez a otra patrulla' }));
      expect(screen.getByRole('button', { name: /^A la 2/ })).toHaveTextContent(
        'A la 2 · 2 arqueros',
      );

      // Díaz pasa a la 1: queda uno solo en la 2.
      fireEvent.click(screen.getByRole('button', { name: 'Mover a Pérez a otra patrulla' }));
      fireEvent.click(screen.getByRole('button', { name: 'Mover a Díaz a otra patrulla' }));
      fireEvent.click(screen.getByRole('button', { name: /^A la 1/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Mover a Pérez a otra patrulla' }));
      expect(screen.getByRole('button', { name: /^A la 2/ })).toHaveTextContent(
        'A la 2 · 1 arquero',
      );
    });

    it('una patrulla de cuatro dice «llena», pero se puede elegir igual', async () => {
      const llena = {
        ...(PATRULLAS[1] as (typeof PATRULLAS)[number]),
        id: 'x3',
        number: 3,
        username: 'patrulla3',
        members: ['e', 'f', 'g', 'h'].map((id, i) =>
          i % 2 === 0
            ? miembro(id, `Llena${id}`)
            : { ...miembro(id, `Llena${id}`), position: 'derecha' },
        ),
      };
      rutas['GET /api/admin/tournaments/t1/patrols?pins=1'] = () => ({
        json: { patrols: [...PATRULLAS, llena], violations: [] },
      });
      renderPatrullas();
      await screen.findByTestId('patrulla-3');

      fireEvent.click(screen.getByRole('button', { name: 'Mover a Pérez a otra patrulla' }));
      const destino = screen.getByRole('button', { name: /^A la 3/ }) as HTMLButtonElement;
      expect(destino).toHaveTextContent('A la 3 · llena');
      // `problemaDelBorrador` frena el guardado, como siempre: elegirla no se bloquea acá.
      expect(destino.disabled).toBe(false);
    });
  });

  it('cambia el blanco de inicio', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    fireEvent.change(screen.getByLabelText('Blanco de inicio de la patrulla 1'), {
      target: { value: '4' },
    });

    expect(screen.getByTestId('patrulla-1').textContent).toMatch(/Arranca en el blanco 4/);
  });

  // El admin conoce el terreno. La pantalla informa; la decisión es suya.
  it('AVISA en vivo sin bloquear el guardado', async () => {
    conTurnoMezclable();
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    // Díaz (longbow) sube al primer turno con Pérez (raso): turno mezclado de categoría.
    // Viola el reglamento, pero se puede correr.
    fireEvent.click(screen.getByRole('button', { name: 'Subir a Díaz' }));

    const avisos = screen.getByTestId('violaciones');
    expect(avisos.textContent).toMatch(/Podés guardarlas igual; queda registrado/);
    expect(avisos.textContent).toMatch(/categorías distintas/);

    // Y el botón sigue habilitado: avisar no es impedir.
    expect(
      (screen.getByRole('button', { name: 'Guardar patrullas' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  /**
   * Un arquero solo no tiene quién le controle el puntaje: no es una excepción
   * que el admin pueda tomar, es un torneo que no se puede correr. A diferencia
   * de las violaciones de reglamento, el tamaño **sí** frena el guardado.
   */
  it('NO deja guardar una patrulla con un solo arquero, y dice cuál', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    fireEvent.click(screen.getByRole('button', { name: 'Mover a Pérez a otra patrulla' }));
    fireEvent.click(screen.getByRole('button', { name: /^A la 2/ }));

    expect(screen.getByText(/La patrulla 1 tiene un solo arquero/)).toBeDefined();
    expect(
      (screen.getByRole('button', { name: 'Guardar patrullas' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  /**
   * Los arqueros se suman **al final**, así que un movimiento suelto deja al
   * recién llegado solo en la unidad `B` y la `A` no se ensucia. Para mezclar una
   * unidad hace falta que caiga junto a otro: primero se vacía un lugar.
   */
  it('detecta una unidad con categorías mezcladas', async () => {
    conTurnoMezclable();
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    fireEvent.click(screen.getByRole('button', { name: 'Subir a Díaz' }));

    expect(screen.getByTestId('violaciones').textContent).toMatch(/unidad A.*categorías distintas/);
  });

  /**
   * `FE-81`: dos de categorías distintas en una patrulla de dos o tres **no** es un turno
   * mezclado: cada uno tira en su turno, como los arma el armado automático.
   */
  it('dos categorías en una patrulla de dos tiran en turnos distintos, sin aviso', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    fireEvent.click(screen.getByRole('button', { name: 'Mover a Ruiz a otra patrulla' }));
    fireEvent.click(screen.getByRole('button', { name: /^A la 1/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mover a Pérez a otra patrulla' }));
    fireEvent.click(screen.getByRole('button', { name: /^A la 2/ }));

    expect(screen.queryByTestId('violaciones')).toBeNull();
    const p2 = screen.getByTestId('patrulla-2');
    expect(p2.textContent).toMatch(/Turno AB/);
    expect(p2.textContent).toMatch(/Turno CD/);
  });

  it('NO deja guardar una patrulla de más de 4: el servidor la rechazaría', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    for (const apellido of ['Díaz', 'Ruiz']) {
      fireEvent.click(screen.getByRole('button', { name: `Mover a ${apellido} a otra patrulla` }));
      fireEvent.click(screen.getByRole('button', { name: /^A la 1/ }));
    }

    // Cuatro entran; el quinto no existe, así que se prueba con el tope justo:
    // 4 es válido y el aviso de tope no aparece.
    expect(screen.queryByText(/El máximo es 4/)).toBeNull();

    /**
     * La 2 quedó vacía, y desde `REF2-5` **eso frena el guardado**: antes se
     * mandaba igual y la patrulla desaparecía en silencio, dejando una
     * numeración con huecos. Se elimina, que es lo que renumera al resto.
     */
    expect(screen.getByTestId('patrulla-vacia')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar la patrulla 2' }));

    expect(
      (screen.getByRole('button', { name: 'Guardar patrullas' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  /**
   * El bug que motivó `REF-1`: mover un 5º arquero a una patrulla llena lo
   * movía **y lo perdía**. `unidadesDe` recortaba en cuatro, así que el
   * arquero desaparecía de la pantalla y del cuerpo del `PUT` sin aviso.
   */
  describe('un quinto arquero', () => {
    beforeEach(() => {
      const cuatro = [
        miembro('a', 'Pérez'),
        { ...miembro('b', 'Gómez'), position: 'derecha' },
        miembro('c', 'Díaz'),
        { ...miembro('d', 'Ruiz'), position: 'derecha' },
      ];

      rutas['GET /api/admin/tournaments/t1/patrols?pins=1'] = () => ({
        json: {
          patrols: [
            { ...PATRULLAS[0], members: cuatro },
            { ...PATRULLAS[1], members: [miembro('e', 'Sosa')] },
          ],
          violations: [],
        },
      });
    });

    const moverSosaALaUno = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mover a Sosa a otra patrulla' }));
      fireEvent.click(screen.getByRole('button', { name: /^A la 1/ }));
    };

    it('queda A LA VISTA en la patrulla destino, no desaparece', async () => {
      renderPatrullas();
      await screen.findByTestId('patrulla-1');

      moverSosaALaUno();

      expect(screen.getByTestId('patrulla-1').textContent).toMatch(/Sosa/);
      expect(screen.getByTestId('patrulla-2').textContent).not.toMatch(/Sosa/);
    });

    it('bloquea el guardado y dice cuál es el tope', async () => {
      renderPatrullas();
      await screen.findByTestId('patrulla-1');

      moverSosaALaUno();

      expect(screen.getByText(/La patrulla 1 tiene 5 arqueros. El máximo es 4./)).toBeDefined();
      expect(
        (screen.getByRole('button', { name: 'Guardar patrullas' }) as HTMLButtonElement).disabled,
      ).toBe(true);
    });
  });

  it('guarda mandando las unidades derivadas del orden', async () => {
    rutas['PUT /api/admin/tournaments/t1/patrols'] = () => ({
      json: { patrols: PATRULLAS, violations: [] },
    });
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    fireEvent.click(screen.getByRole('button', { name: 'Guardar patrullas' }));

    await waitFor(() => {
      const put = llamadas.find((l) => l.method === 'PUT');
      expect(put?.body).toEqual({
        patrols: [
          // Con el id: es lo que identifica la patrulla desde REF3-1.
          {
            id: 'x1',
            number: 1,
            startTargetIndex: 1,
            units: [{ label: 'A', members: ['a', 'b'] }],
          },
          {
            id: 'x2',
            number: 2,
            startTargetIndex: 3,
            units: [{ label: 'A', members: ['c', 'd'] }],
          },
        ],
      });
    });

    expect(await screen.findByText('Patrullas guardadas.')).toBeDefined();
  });

  /**
   * Imprimir un borrador sin guardar produce una planilla que no coincide con
   * lo que el servidor tiene. En el monte, esa planilla es la única fuente de
   * verdad en papel: no puede decir algo distinto de lo que la app va a mandar.
   */
  describe('imprimir', () => {
    const botonImprimir = () =>
      screen.getByRole('button', { name: 'Imprimir' }) as HTMLButtonElement;

    it('está habilitado mientras no se haya tocado nada', async () => {
      renderPatrullas();
      await screen.findByTestId('patrulla-1');

      expect(botonImprimir().disabled).toBe(false);
    });

    it('se deshabilita en cuanto hay un cambio sin guardar', async () => {
      renderPatrullas();
      await screen.findByTestId('patrulla-1');

      fireEvent.click(screen.getByRole('button', { name: 'Mover a Díaz a otra patrulla' }));
      fireEvent.click(screen.getByRole('button', { name: /^A la 1/ }));

      expect(botonImprimir().disabled).toBe(true);
      expect(screen.getByText(/Guardá los cambios antes de imprimir/)).toBeDefined();
    });

    it('cambiar el blanco de inicio también cuenta como cambio', async () => {
      renderPatrullas();
      await screen.findByTestId('patrulla-1');

      fireEvent.change(screen.getByLabelText('Blanco de inicio de la patrulla 1'), {
        target: { value: '4' },
      });

      expect(botonImprimir().disabled).toBe(true);
    });

    it('vuelve a habilitarse después de guardar', async () => {
      rutas['PUT /api/admin/tournaments/t1/patrols'] = () => ({
        json: { patrols: PATRULLAS, violations: [] },
      });
      renderPatrullas();
      await screen.findByTestId('patrulla-1');

      // Las dos, no una: dejar la patrulla 2 con un solo arquero bloquearía el
      // guardado y el test verificaría lo que no quiere verificar. Y al quedar
      // vacía hay que eliminarla, que desde `REF2-5` es lo que renumera.
      for (const apellido of ['Díaz', 'Ruiz']) {
        fireEvent.click(
          screen.getByRole('button', { name: `Mover a ${apellido} a otra patrulla` }),
        );
        fireEvent.click(screen.getByRole('button', { name: /^A la 1/ }));
      }
      fireEvent.click(screen.getByRole('button', { name: 'Eliminar la patrulla 2' }));
      expect(botonImprimir().disabled).toBe(true);

      fireEvent.click(screen.getByRole('button', { name: 'Guardar patrullas' }));

      await waitFor(() => expect(botonImprimir().disabled).toBe(false));
    });
  });

  describe('después de guardar', () => {
    beforeEach(() => {
      rutas['PUT /api/admin/tournaments/t1/patrols'] = () => ({
        json: { patrols: PATRULLAS, violations: [] },
      });
    });

    const guardar = async () => {
      renderPatrullas();
      await screen.findByTestId('patrulla-1');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar patrullas' }));
      return screen.findByText('Patrullas guardadas.');
    };

    // Arriba de todo, en una pantalla con cinco patrullas, el aviso queda fuera
    // de cuadro: se confirma algo que el admin no llega a ver.
    it('el aviso aparece junto a los botones, no arriba de todo', async () => {
      const aviso = await guardar();
      expect(screen.getByTestId('barra-acciones').contains(aviso)).toBe(true);
    });

    it('ofrece volver al inicio', async () => {
      await guardar();

      fireEvent.click(screen.getByRole('button', { name: 'Volver al inicio' }));
      expect(alInicio).toHaveBeenCalled();
    });

    it('el botón de volver NO está antes de guardar', async () => {
      renderPatrullas();
      await screen.findByTestId('patrulla-1');

      expect(screen.queryByRole('button', { name: 'Volver al inicio' })).toBeNull();
    });
  });

  it('si el servidor rechaza, lo dice y no se pierde lo editado', async () => {
    rutas['PUT /api/admin/tournaments/t1/patrols'] = () => ({
      status: 400,
      json: { error: { code: 'VALIDATION_ERROR', message: 'Faltan arqueros en la distribución.' } },
    });
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    // Las dos de la patrulla 2 pasan a la 1 y la vacía se elimina: queda una
    // sola de cuatro, que es un borrador guardable. Mover uno solo dejaría una
    // de 1 y frenaría acá, y dejar la vacía también — desde `REF2-5`.
    for (const apellido of ['Díaz', 'Ruiz']) {
      fireEvent.click(screen.getByRole('button', { name: `Mover a ${apellido} a otra patrulla` }));
      fireEvent.click(screen.getByRole('button', { name: /^A la 1/ }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar la patrulla 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar patrullas' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Faltan arqueros');
    expect(screen.getByTestId('patrulla-1').textContent).toMatch(/Díaz/);
  });
});

// ── Congelado ────────────────────────────────────────────────────────────────

describe('torneo ya iniciado', () => {
  beforeEach(() => {
    rutas['GET /api/admin/tournaments/t1'] = () => ({
      json: { tournament: { ...TORNEO, status: 'en_proceso' } },
    });
  });

  it('no se puede editar y explica por qué', async () => {
    renderPatrullas();

    expect(await screen.findByText(/las patrullas quedaron congeladas/)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Mover a Pérez a otra patrulla' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar patrullas' })).toBeNull();
  });

  it('las credenciales se siguen viendo: el líder puede necesitarlas', async () => {
    renderPatrullas();
    expect(await screen.findByTestId('pin-1')).toHaveTextContent('481902');
  });
});

// ── REF2-5 · Orden dentro de la patrulla y patrullas vacías ──────────────────

describe('ordenar dentro de la patrulla', () => {
  /**
   * **El orden decide quién tira primero.** Los dos primeros son la unidad `A`
   * y la `A` tira antes, así que esto no es acomodar una lista.
   */
  it('subir a un arquero lo adelanta en la patrulla', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    // Ruiz es el segundo de la patrulla 2, detrás de Díaz.
    const orden = () =>
      [...screen.getByTestId('patrulla-2').querySelectorAll('[data-testid^=miembro-]')].map((e) =>
        e.getAttribute('data-testid'),
      );

    const antes = orden();
    fireEvent.click(screen.getByRole('button', { name: 'Subir a Ruiz' }));

    expect(orden()).not.toEqual(antes);
    expect(orden()[0]).toBe('miembro-Ruiz');
  });

  /**
   * En los extremos el botón está **apagado**, no ignorado. Un botón que
   * parece activo y no hace nada es peor que uno apagado — es la misma lección
   * del teclado de scoring en `REF-6`.
   */
  it('el primero no puede subir y el último no puede bajar', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    expect(
      (screen.getByRole('button', { name: 'Subir a Pérez' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Bajar a Ruiz' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

describe('patrullas vacías', () => {
  it('una patrulla vacía avisa y frena el guardado', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    for (const apellido of ['Díaz', 'Ruiz']) {
      fireEvent.click(screen.getByRole('button', { name: `Mover a ${apellido} a otra patrulla` }));
      fireEvent.click(screen.getByRole('button', { name: /^A la 1/ }));
    }

    expect(screen.getByTestId('patrulla-vacia')).toBeDefined();
    expect(
      (screen.getByRole('button', { name: 'Guardar patrullas' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  // Con gente adentro no hay botón: eliminarla sacaría arqueros del torneo.
  it('sólo se puede eliminar la que está vacía', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    expect(screen.queryByRole('button', { name: 'Eliminar la patrulla 1' })).toBeNull();
  });
});

// ── REF3-3 · Legible en un celular ───────────────────────────────────────────

describe('la ficha del arquero en la patrulla', () => {
  /**
   * **Tres renglones, no una fila.**
   *
   * Estaba todo en una: nombre y categoría a la izquierda, estaca y tres
   * botones a la derecha. En 360px de ancho el nombre se cortaba y los botones
   * quedaban pegados contra el borde.
   */
  it('muestra el nombre completo, no sólo el apellido', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    // En una planilla impresa, el apellido solo no alcanza para desempatar.
    expect(screen.getByTestId('miembro-Pérez').textContent).toMatch(/Pérez, /);
  });

  it('la categoría y la estaca van juntas, en su propio renglón', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    const ficha = screen.getByTestId('miembro-Pérez');
    expect(ficha.textContent).toMatch(/Estaca/);
    expect(ficha.textContent).toMatch(/Raso|Recurvo|Compuesto|Longbow|Tradicional|Escuela/);
  });

  /**
   * El lado sale del **orden dentro de la unidad**, no de un dato guardado: es
   * lo mismo que hace el servidor al recibir la distribución.
   */
  it('dice de qué lado se para cada uno', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    const primero = screen.getByTestId('miembro-Pérez');
    expect(primero.textContent).toMatch(/Izquierda/);
  });

  /**
   * **Las unidades se ven como tales.** La primera tira primero, y el líder necesita saber a quién
   * le toca antes de llamar a nadie. En pantalla se llaman «Turno AB» y «Turno CD» (`FE-78`).
   */
  it('cada unidad dice su turno, y la primera dice que tira primero', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    const patrulla = screen.getByTestId('patrulla-1');
    expect(patrulla.textContent).toMatch(/Turno AB/);
    expect(patrulla.textContent).toMatch(/tira primero/);
    expect(patrulla.textContent).not.toMatch(/Unidad/);
  });

  /** `FE-78`, Fase 14: la letra es el lugar del arquero (turno y lado), y sale del orden. */
  it('una patrulla de tres con el primer turno de uno muestra A, C y D, sin aviso (`FE-81`)', async () => {
    const p1 = PATRULLAS[0];
    const p2 = PATRULLAS[1];
    if (!p1 || !p2) throw new Error('faltan patrullas');
    rutas['GET /api/admin/tournaments/t1/patrols?pins=1'] = () => ({
      json: {
        patrols: [
          {
            ...p1,
            members: [
              miembro('r', 'Recurvo', 'recurvo', 'roja'),
              { ...miembro('c1', 'CompuestoUno', 'compuesto', 'roja'), unit: 'B' },
              {
                ...miembro('c2', 'CompuestoDos', 'compuesto', 'roja'),
                unit: 'B',
                position: 'derecha',
              },
            ],
          },
          p2,
        ],
        violations: [],
      },
    });
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    const letraDe = (apellido: string) =>
      screen.getByTestId(`miembro-${apellido}`).querySelector('[data-letra]')?.textContent;
    expect(['Recurvo', 'CompuestoUno', 'CompuestoDos'].map(letraDe)).toEqual(['A', 'C', 'D']);
    expect(screen.queryByTestId('violaciones')).toBeNull();
  });

  it('cada arquero lleva su letra', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    const letraDe = (apellido: string) =>
      screen.getByTestId(`miembro-${apellido}`).querySelector('[data-letra]')?.textContent;
    expect(letraDe('Pérez')).toBe('A');
    expect(letraDe('Gómez')).toBe('B');
  });
});

// ── Copiar el PIN ────────────────────────────────────────────────────────────

describe('el código de acceso de cada patrulla', () => {
  it('cada patrulla tiene su botón de copiar, con su número', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    expect(screen.getByRole('button', { name: 'Copiar el PIN de la patrulla 1' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Copiar el PIN de la patrulla 2' })).toBeDefined();
  });

  /**
   * **Copia el PIN de ESA patrulla.** Con varias en pantalla, un botón que
   * copie el de otra le da al líder un código que no abre nada — y el error
   * aparece recién en el monte.
   */
  it('copia el PIN de la patrulla que corresponde', async () => {
    const copiado: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (t: string) => {
          copiado.push(t);
        },
      },
      configurable: true,
    });

    renderPatrullas();
    await screen.findByTestId('patrulla-2');

    const pin = screen.getByTestId('pin-2').textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Copiar el PIN de la patrulla 2' }));

    await waitFor(() => expect(copiado).toEqual([pin]));
  });
});

// ── FE-47 · Nueva patrulla ───────────────────────────────────────────────────

/*
  Devolución de la prueba 1: «que permita moverlos a una patrulla existente o crear una nueva (si
  se borra alguna no hay forma de crear una nueva)».
*/
describe('crear una patrulla', () => {
  it('«Agregar patrulla» suma una vacía, que no se puede guardar así', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-2');

    fireEvent.click(screen.getByRole('button', { name: 'Agregar patrulla' }));

    expect(screen.getByTestId('patrulla-3')).toBeDefined();
    expect(
      (screen.getByRole('button', { name: 'Guardar patrullas' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText(/La patrulla 3 no tiene arqueros/)).toBeDefined();
    // Recién creada, todavía no tiene credencial: el servidor se la da al guardar.
    expect(within(screen.getByTestId('patrulla-3')).queryByText(/patrulla3/)).toBeNull();
  });

  it('al mover, «A una nueva» crea la patrulla con ese arquero, y se guarda sin id', async () => {
    rutas['PUT /api/admin/tournaments/t1/patrols'] = () => ({
      json: { patrols: PATRULLAS, violations: [] },
    });
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    fireEvent.click(screen.getByRole('button', { name: 'Mover a Pérez a otra patrulla' }));
    fireEvent.click(screen.getByRole('button', { name: /^A una nueva/ }));
    expect(screen.getByTestId('patrulla-3').textContent).toMatch(/Pérez/);

    // Con uno solo no se guarda (mínimo dos): se le suma Gómez, y la 1 queda vacía y se elimina.
    fireEvent.click(screen.getByRole('button', { name: 'Mover a Gómez a otra patrulla' }));
    fireEvent.click(screen.getByRole('button', { name: /^A la 3/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar la patrulla 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar patrullas' }));

    await waitFor(() => expect(llamadas.some((l) => l.method === 'PUT')).toBe(true));
    const cuerpo = llamadas.find((l) => l.method === 'PUT')?.body as {
      patrols: { id?: string; number: number; units: { members: string[] }[] }[];
    };
    // La 2 de antes pasó a ser la 1 (con su id); la nueva es la 2, sin id, con Pérez y Gómez.
    expect(cuerpo.patrols.map((p) => [p.number, p.id])).toEqual([
      [1, 'x2'],
      [2, undefined],
    ]);
    expect(cuerpo.patrols[1]).not.toHaveProperty('id');
    expect(cuerpo.patrols[1]?.units.flatMap((u) => u.members).sort()).toEqual(['a', 'b']);
  });

  /*
    Bug previo, encontrado en `FE-47`: la credencial de cada tarjeta se buscaba **por número**. Al
    eliminar una patrulla las demás se renumeran, y la tarjeta mostraba el PIN de otra.
  */
  it('después de renumerar, cada tarjeta muestra la credencial de su patrulla', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-1');

    // Se vacía la 1 en la 2 y se elimina: la 2 (PIN 117744) pasa a ser la 1.
    fireEvent.click(screen.getByRole('button', { name: 'Mover a Pérez a otra patrulla' }));
    fireEvent.click(screen.getByRole('button', { name: /^A la 2/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mover a Gómez a otra patrulla' }));
    fireEvent.click(screen.getByRole('button', { name: /^A la 2/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar la patrulla 1' }));

    const unica = screen.getByTestId('patrulla-1');
    expect(unica.textContent).toMatch(/117744/);
    expect(unica.textContent).not.toMatch(/481902/);
  });
});

// ── FE-48 · Rearmar patrullas ────────────────────────────────────────────────

/*
  Desde `BE-31`, editar participantes ya no rearma: rearmar todo desde cero es una acción explícita,
  con **PIN nuevos**. Pide dos toques, como borrar un torneo: sin `confirm()` ni modal.
*/
describe('rearmar las patrullas (FE-48)', () => {
  it('el primer toque avisa que cambian los PIN; el segundo rearma y muestra lo nuevo', async () => {
    const rearmadas = [{ ...(PATRULLAS[0] as (typeof PATRULLAS)[number]), pin: '999999' }];
    rutas['POST /api/admin/tournaments/t1/patrols/rebuild'] = () => ({
      json: { patrols: rearmadas, violations: [] },
    });
    renderPatrullas();
    await screen.findByTestId('patrulla-2');

    fireEvent.click(screen.getByRole('button', { name: 'Rearmar patrullas' }));
    expect(screen.getByText(/cambian los PIN/)).toBeDefined();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar: rearmar' }));

    await waitFor(() => expect(screen.queryByTestId('patrulla-2')).toBeNull());
    expect(llamadas.some((l) => l.url.endsWith('/patrols/rebuild'))).toBe(true);
    expect(screen.getByTestId('pin-1')).toHaveTextContent('999999');
  });

  it('se puede arrepentir: «Cancelar» no rearma', async () => {
    renderPatrullas();
    await screen.findByTestId('patrulla-2');

    fireEvent.click(screen.getByRole('button', { name: 'Rearmar patrullas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByText(/cambian los PIN/)).toBeNull();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });
});
