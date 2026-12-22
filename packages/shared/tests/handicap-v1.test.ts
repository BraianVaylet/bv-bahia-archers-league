import { describe, expect, it } from 'vitest';
import type { BowCategory, Modality } from '../src/domain.js';
import {
  calcularHandicapV1,
  type FechaDeHandicap,
  type HandicapDeArquero,
  maximosPorModalidad,
  PARAMETROS_V1,
  type ParticipanteDeHandicap,
  puntosDeAyuda,
} from '../src/handicap/index.js';

/**
 * Hándicap v1 (`SH-27`, Fase 16): el promedio de las últimas fechas.
 *
 * Las reglas están en `docs/handicap/HANDICAP_V1.md`. Los valores esperados salen de una
 * implementación de referencia aparte, escrita para la simulación de la investigación.
 */

type Puntos = Partial<Record<Modality, number>>;

function arquero(
  id: string,
  category: BowCategory,
  puntos: Puntos,
  o: Partial<ParticipanteDeHandicap> = {},
): ParticipanteDeHandicap {
  const byModality = { sala: 0, aire_libre: 0, campo: 0, '3d': 0, ...puntos };
  return {
    participantId: `p-${id}`,
    archerId: id,
    firstName: 'Nombre',
    lastName: id.toUpperCase(),
    category,
    status: 'activo',
    total: Object.values(byModality).reduce((n, v) => n + v, 0),
    byModality,
    ...o,
  };
}

/** Fechas numeradas, una por mes. `CIEN` hace que los puntos sean porcentajes. */
const CIEN = { campo: 100 } as const;
const MIXTO = { campo: 100, '3d': 100 } as const;

function fecha(
  n: number,
  maximos: FechaDeHandicap['maximos'],
  participantes: ParticipanteDeHandicap[],
): FechaDeHandicap {
  const mes = String(n).padStart(2, '0');
  return {
    id: `t${mes}`,
    nombre: `Fecha ${n}`,
    fecha: `2026-${mes}-01T00:00:00.000Z`,
    maximos,
    participantes,
  };
}

/** Un solo raso que hace estos porcentajes de campo, uno por fecha. */
const soloRaso = (...pcts: number[]) =>
  calcularHandicapV1(pcts.map((v, i) => fecha(i + 1, CIEN, [arquero('a', 'raso', { campo: v })])));

const buscar = (arqueros: readonly HandicapDeArquero[], id: string, category?: BowCategory) => {
  const a = arqueros.find((x) => x.archerId === id && (!category || x.category === category));
  if (!a) throw new Error(`No está ${id}`);
  return a;
};

const nivel = (a: HandicapDeArquero, m: Modality) => {
  const encontrado = a.modalidades.find((x) => x.modality === m);
  if (!encontrado) throw new Error(`Sin nivel de ${m}`);
  return encontrado;
};

const filaDe = (r: ReturnType<typeof calcularHandicapV1>, torneo: string, id: string) => {
  const f = r.torneos.find((t) => t.id === torneo)?.filas.find((x) => x.archerId === id);
  if (!f) throw new Error(`Sin fila de ${id} en ${torneo}`);
  return f;
};

describe('puntosDeAyuda', () => {
  it.each([
    [240, 108, 118],
    [240, 185, 49],
    [240, 100, 126],
    [240, 180, 54],
    [240, 240, 0],
  ])('máximo %i y esperado %i dan %i', (maximo, esperado, ayuda) => {
    expect(puntosDeAyuda(maximo, esperado)).toBe(ayuda);
  });

  it('usa el porcentaje de los parámetros', () => {
    expect(puntosDeAyuda(240, 140, { ...PARAMETROS_V1, porcentajeDeAyuda: 85 })).toBe(85);
  });
});

describe('el nivel', () => {
  const primera = fecha(1, MIXTO, [
    arquero('a', 'longbow', { campo: 40, '3d': 50 }),
    arquero('b', 'longbow', { campo: 20, '3d': 30 }),
  ]);
  const segunda = fecha(2, MIXTO, [
    arquero('a', 'longbow', { campo: 46, '3d': 56 }),
    arquero('c', 'longbow', { campo: 10, '3d': 10 }),
  ]);

  it('en la primera fecha no se espera nada de nadie, y después hay nivel', () => {
    const r = calcularHandicapV1([primera]);

    for (const f of r.torneos[0]?.filas ?? []) {
      expect(f).toMatchObject({
        esperado: null,
        diferencia: null,
        ayuda: null,
        total: null,
        puesto: null,
      });
    }
    const a = buscar(r.arqueros, 'a');
    expect(nivel(a, 'campo')).toMatchObject({
      nivel: 35,
      handicap: 65,
      mediaDeCategoria: 30,
      porcentajes: [40],
      conTope: false,
    });
    expect(nivel(a, '3d').nivel).toBe(45);
    expect(nivel(buscar(r.arqueros, 'b'), 'campo').nivel).toBe(25);
    expect(nivel(buscar(r.arqueros, 'b'), '3d').nivel).toBe(35);
  });

  it('en la segunda, cada uno contra lo suyo; el que debuta, contra su categoría', () => {
    const r = calcularHandicapV1([primera, segunda]);

    expect(filaDe(r, 't02', 'a')).toMatchObject({
      hizo: 102,
      esperado: 80,
      diferencia: 22,
      ayuda: 108,
      total: 210,
    });
    expect(filaDe(r, 't02', 'c')).toMatchObject({
      hizo: 20,
      esperado: 70,
      diferencia: -50,
      ayuda: 117,
      total: 137,
    });
    expect(nivel(buscar(r.arqueros, 'a'), 'campo').nivel).toBeCloseTo(36.7778, 4);
    expect(nivel(buscar(r.arqueros, 'a'), '3d').nivel).toBeCloseTo(45.6667, 4);
    expect(nivel(buscar(r.arqueros, 'c'), 'campo').nivel).toBeCloseTo(17.1667, 4);
    expect(nivel(buscar(r.arqueros, 'c'), '3d').nivel).toBeCloseTo(20.5, 4);
  });

  it('un medio punto justo redondea para arriba, aunque la coma flotante diga 17,4999…', () => {
    const r = calcularHandicapV1([
      fecha(1, { campo: 36 }, [arquero('a', 'raso', { campo: 7 })]),
      fecha(2, { campo: 90 }, [arquero('a', 'raso', { campo: 20 })]),
    ]);
    expect(filaDe(r, 't02', 'a').esperado).toBe(18);
  });

  it('el que falta a la última fecha sigue figurando', () => {
    const b = buscar(calcularHandicapV1([primera, segunda]).arqueros, 'b');
    expect(b.fechas).toBe(1);
    expect(nivel(b, 'campo').nivel).toBeCloseTo(22.1667, 4);
  });

  it('sólo miran las últimas 6 fechas', () => {
    const a = buscar(soloRaso(10, 60, 60, 60, 60, 60, 60).arqueros, 'a');
    expect(nivel(a, 'campo').nivel).toBeCloseTo(60, 8);
    expect(nivel(a, 'campo').porcentajes).toEqual([60, 60, 60, 60, 60, 60]);
    expect(a.fechas).toBe(7);
  });

  it('el hándicap general pondera por el recorrido de la última fecha, con un decimal', () => {
    const r = calcularHandicapV1([
      fecha(1, { campo: 100, '3d': 200 }, [arquero('a', 'raso', { campo: 50, '3d': 140 })]),
    ]);
    // 100 − (50 % de 100 + 70 % de 200) / 300
    expect(buscar(r.arqueros, 'a').handicap).toBe(36.7);
  });

  it('una modalidad que nadie tiró se estima con las otras', () => {
    const r = calcularHandicapV1([
      fecha(1, MIXTO, [arquero('a', 'raso', { campo: 50, '3d': 70 })]),
      fecha(2, { campo: 100, sala: 30 }, [arquero('a', 'raso', { campo: 50, sala: 27 })]),
    ]);
    expect(filaDe(r, 't02', 'a')).toMatchObject({ esperado: 68, ayuda: 55, total: 132 });
    // La estimación no topa al nivel que sale de haberla tirado.
    expect(nivel(buscar(r.arqueros, 'a'), 'sala')).toMatchObject({ nivel: 90, conTope: false });
  });
});

describe('el tope contra tirar mal a propósito', () => {
  it('con 3 fechas, el nivel no baja más de 3 puntos por torneo', () => {
    const niveles = [3, 4, 5].map((n) => {
      const pcts = [60, 60, 60, 20, 20].slice(0, n);
      return nivel(buscar(soloRaso(...pcts).arqueros, 'a'), 'campo');
    });
    expect(niveles.map((n) => n.nivel)).toEqual([60, 57, 54]);
    expect(niveles.map((n) => n.conTope)).toEqual([false, true, true]);
    expect(niveles[1]?.handicap).toBe(43);
  });

  it('con 2 fechas todavía no hay tope', () => {
    const n = nivel(buscar(soloRaso(60, 20).arqueros, 'a'), 'campo');
    expect(n).toMatchObject({ nivel: 40, conTope: false });
  });

  it('subir de nivel no tiene tope', () => {
    const n = nivel(buscar(soloRaso(30, 30, 30, 90).arqueros, 'a'), 'campo');
    expect(n.nivel).toBe(45);
  });
});

describe('el ajuste del día', () => {
  const grupo = (cuantos: number, campo: number) =>
    [...'abcdefgh'].slice(0, cuantos).map((id) => arquero(id, 'raso', { campo }));
  const dosFechas = (cuantos: number) =>
    calcularHandicapV1([fecha(1, CIEN, grupo(cuantos, 50)), fecha(2, CIEN, grupo(cuantos, 39))]);

  it('con 8 arqueros con historia, corrige la fecha difícil', () => {
    const r = dosFechas(8);
    expect(r.torneos.find((t) => t.id === 't02')?.ajustes).toEqual({ campo: -8 });
    expect(nivel(buscar(r.arqueros, 'a'), 'campo').nivel).toBeCloseTo(48.5, 8);
  });

  it('con 7 no se ajusta', () => {
    const r = dosFechas(7);
    expect(r.torneos.find((t) => t.id === 't02')?.ajustes).toEqual({ campo: 0 });
    expect(nivel(buscar(r.arqueros, 'a'), 'campo').nivel).toBeCloseTo(44.5, 8);
  });

  it('los que debutan no cuentan para llegar a 8', () => {
    const r = calcularHandicapV1([
      fecha(1, CIEN, grupo(7, 50)),
      fecha(2, CIEN, [...grupo(7, 39), arquero('nuevo', 'raso', { campo: 39 })]),
    ]);
    expect(r.torneos.find((t) => t.id === 't02')?.ajustes).toEqual({ campo: 0 });
  });

  it('un porcentaje ajustado queda entre 0 y 100', () => {
    const r = calcularHandicapV1([
      fecha(1, CIEN, grupo(8, 50)),
      fecha(2, CIEN, [...grupo(7, 10), arquero('h', 'raso', { campo: 100 })]),
    ]);
    expect(nivel(buscar(r.arqueros, 'h'), 'campo').porcentajes).toEqual([50, 100]);
  });
});

describe('quién cuenta', () => {
  it('el que terminó con 0 no figura ni arrastra a su categoría', () => {
    const r = calcularHandicapV1([
      fecha(1, CIEN, [
        arquero('a', 'recurvo', { campo: 50 }),
        arquero('cero', 'recurvo', { campo: 0 }),
      ]),
    ]);
    expect(r.arqueros.map((a) => a.archerId)).toEqual(['a']);
    expect(r.torneos[0]?.filas.map((f) => f.archerId)).toEqual(['a']);
    expect(nivel(buscar(r.arqueros, 'a'), 'campo').mediaDeCategoria).toBe(50);
  });

  it('un ausente no figura', () => {
    const r = calcularHandicapV1([
      fecha(1, CIEN, [arquero('a', 'raso', { campo: 50 }, { status: 'ausente' })]),
    ]);
    expect(r.arqueros).toEqual([]);
    expect(r.torneos[0]?.filas).toEqual([]);
  });

  it('cambiar de categoría empieza una historia nueva', () => {
    const r = calcularHandicapV1([
      ...[1, 2, 3].map((n) => fecha(n, CIEN, [arquero('a', 'escuela', { campo: 40 })])),
      fecha(4, CIEN, [arquero('a', 'raso', { campo: 30 })]),
    ]);
    expect(buscar(r.arqueros, 'a', 'escuela')).toMatchObject({ fechas: 3, provisorio: false });
    expect(buscar(r.arqueros, 'a', 'raso')).toMatchObject({ fechas: 1, provisorio: true });
  });

  it('sin torneos no hay nada', () => {
    expect(calcularHandicapV1([])).toEqual({ arqueros: [], torneos: [] });
  });
});

describe('la tabla de una fecha', () => {
  /** Tres fechas iguales, así en la cuarta ya no es provisorio nadie de los que vinieron. */
  const previas = (...quienes: [string, BowCategory][]) =>
    [1, 2, 3].map((n) =>
      fecha(
        n,
        CIEN,
        quienes.map(([id, cat]) => arquero(id, cat, { campo: 50 })),
      ),
    );

  it('con 2 fechas previas es provisorio y sin puesto; con 3, compite', () => {
    const r = soloRaso(50, 50, 50, 50);
    expect(filaDe(r, 't03', 'a')).toMatchObject({ provisorio: true, puesto: null });
    expect(filaDe(r, 't04', 'a')).toMatchObject({ provisorio: false, puesto: 1 });
  });

  it('los empatados comparten puesto y el siguiente salta', () => {
    const r = calcularHandicapV1([
      ...previas(['a', 'raso'], ['b', 'raso'], ['c', 'raso']),
      fecha(4, CIEN, [
        arquero('c', 'raso', { campo: 40 }),
        arquero('b', 'raso', { campo: 60 }),
        arquero('a', 'raso', { campo: 60 }),
      ]),
    ]);
    expect(r.torneos[0]?.filas.map((f) => [f.archerId, f.puesto, f.empate])).toEqual([
      ['a', 1, true],
      ['b', 1, true],
      ['c', 3, false],
    ]);
  });

  it('Escuela e Iniciación van en su propia tabla y numeran desde 1', () => {
    const r = calcularHandicapV1([
      ...previas(['a', 'raso'], ['e', 'escuela'], ['i', 'principiantes']),
      fecha(4, CIEN, [
        arquero('a', 'raso', { campo: 40 }),
        arquero('e', 'escuela', { campo: 60 }),
        arquero('i', 'principiantes', { campo: 70 }),
      ]),
    ]);
    expect(filaDe(r, 't04', 'a')).toMatchObject({ tabla: 'general', puesto: 1 });
    expect(filaDe(r, 't04', 'i')).toMatchObject({ tabla: 'formativas', puesto: 1 });
    expect(filaDe(r, 't04', 'e')).toMatchObject({ tabla: 'formativas', puesto: 2 });
    expect(buscar(r.arqueros, 'e').tabla).toBe('formativas');
  });

  it('los provisorios van al final aunque tengan mejor total', () => {
    const r = calcularHandicapV1([
      ...previas(['a', 'raso']),
      fecha(4, CIEN, [
        arquero('nuevo', 'raso', { campo: 90 }),
        arquero('a', 'raso', { campo: 50 }),
      ]),
    ]);
    expect(r.torneos[0]?.filas.map((f) => [f.archerId, f.puesto])).toEqual([
      ['a', 1],
      ['nuevo', null],
    ]);
  });
});

describe('haber tirado lo que se tira hoy', () => {
  /** Tres fechas de `antes` y una cuarta con otro recorrido. */
  const conRecorrido = (
    antes: FechaDeHandicap['maximos'],
    hoy: FechaDeHandicap['maximos'],
    puntos: Puntos,
  ) =>
    calcularHandicapV1([
      ...[1, 2, 3].map((n) => fecha(n, antes, [arquero('a', 'raso', puntos)])),
      fecha(4, hoy, [arquero('a', 'raso', { campo: 40, '3d': 40, sala: 20 })]),
    ]);

  it('con 3 fechas de otra modalidad no tiene puesto, y dice cuál le falta', () => {
    const f = filaDe(conRecorrido({ sala: 100 }, CIEN, { sala: 80 }), 't04', 'a');
    expect(f).toMatchObject({
      puesto: null,
      provisorio: true,
      falta: { fechas: 0, modalidades: ['campo'] },
    });
    // La ayuda no cambia: es la que tendría igual.
    expect(f.total).toBe(f.hizo + (f.ayuda ?? 0));
  });

  it('alcanza con haber tirado la mitad justa de los puntos', () => {
    const f = filaDe(conRecorrido(CIEN, MIXTO, { campo: 50 }), 't04', 'a');
    expect(f).toMatchObject({ puesto: 1, provisorio: false, falta: null });
  });

  it('un punto menos que la mitad no alcanza', () => {
    const f = filaDe(conRecorrido(CIEN, { campo: 99, '3d': 101 }, { campo: 50 }), 't04', 'a');
    expect(f).toMatchObject({ puesto: null, falta: { fechas: 0, modalidades: ['3d'] } });
  });

  it('un blanco de sala que nunca tiró no le saca el puesto', () => {
    const r = conRecorrido(MIXTO, { ...MIXTO, sala: 30 }, { campo: 50, '3d': 50 });
    expect(filaDe(r, 't04', 'a')).toMatchObject({ puesto: 1, falta: null });
  });

  it('al que debuta le faltan las fechas y todas las modalidades del día', () => {
    const r = calcularHandicapV1([
      fecha(1, MIXTO, [arquero('b', 'raso', { campo: 50, '3d': 50 })]),
      fecha(2, MIXTO, [arquero('a', 'raso', { campo: 50, '3d': 50 })]),
    ]);
    expect(filaDe(r, 't02', 'a').falta).toEqual({ fechas: 3, modalidades: ['campo', '3d'] });
  });

  it('con pocas fechas pero la modalidad tirada, sólo le faltan fechas', () => {
    expect(filaDe(soloRaso(50, 50), 't02', 'a').falta).toEqual({ fechas: 2, modalidades: [] });
  });

  it('lo que tiró con otro arco no cuenta', () => {
    const r = calcularHandicapV1([
      fecha(1, CIEN, [arquero('a', 'compuesto', { campo: 80 })]),
      ...[2, 3, 4].map((n) => fecha(n, { sala: 100 }, [arquero('a', 'raso', { sala: 70 })])),
      fecha(5, CIEN, [arquero('a', 'raso', { campo: 50 })]),
    ]);
    expect(filaDe(r, 't05', 'a').falta).toEqual({ fechas: 0, modalidades: ['campo'] });
  });

  it('la mitad es un parámetro', () => {
    const fechas = [
      ...[1, 2, 3].map((n) => fecha(n, CIEN, [arquero('a', 'raso', { campo: 50 })])),
      fecha(4, MIXTO, [arquero('a', 'raso', { campo: 50, '3d': 50 })]),
    ];
    const r = calcularHandicapV1(fechas, { ...PARAMETROS_V1, minimoDelRecorrido: 60 });
    expect(filaDe(r, 't04', 'a').puesto).toBeNull();
  });
});

describe('el orden y el pasado', () => {
  const temporada = [
    fecha(1, MIXTO, [
      arquero('a', 'raso', { campo: 50, '3d': 60 }),
      arquero('b', 'longbow', { campo: 30, '3d': 45 }),
    ]),
    fecha(2, MIXTO, [
      arquero('b', 'longbow', { campo: 42, '3d': 41 }),
      arquero('a', 'raso', { campo: 55, '3d': 52 }),
    ]),
    fecha(3, CIEN, [arquero('a', 'raso', { campo: 61 })]),
  ];

  it('da lo mismo en qué orden llegan las fechas y los arqueros, y no muta la entrada', () => {
    const mezclada = [...temporada]
      .reverse()
      .map((f) => ({ ...f, participantes: [...f.participantes].reverse() }));
    const copia = structuredClone(mezclada);

    expect(calcularHandicapV1(mezclada)).toEqual(calcularHandicapV1(temporada));
    expect(mezclada).toEqual(copia);
  });

  it('dos torneos del mismo día se ordenan por id', () => {
    const mismoDia = temporada.map((f) => ({ ...f, fecha: '2026-05-01T00:00:00.000Z' }));
    const r = calcularHandicapV1([...mismoDia].reverse());
    expect(r.torneos.map((t) => t.id)).toEqual(['t03', 't02', 't01']);
    expect(r).toEqual(calcularHandicapV1(mismoDia));
  });

  it('una fecha nueva no mueve las tablas anteriores', () => {
    const antes = calcularHandicapV1(temporada.slice(0, 2));
    const despues = calcularHandicapV1(temporada);
    expect(despues.torneos.slice(1)).toEqual(antes.torneos);
  });

  it('usa el nombre más nuevo y ordena los arqueros por hándicap', () => {
    const r = calcularHandicapV1([
      ...temporada,
      fecha(4, CIEN, [arquero('a', 'raso', { campo: 60 }, { lastName: 'Nuevo' })]),
    ]);
    expect(r.arqueros.map((a) => a.lastName)).toEqual(['Nuevo', 'B']);
  });
});

describe('maximosPorModalidad', () => {
  it('suma los blancos de cada modalidad y no nombra las que no están', () => {
    expect(
      maximosPorModalidad([
        { modality: 'campo', arrows: 3 },
        { modality: 'sala', arrows: 3 },
        { modality: 'campo', arrows: 2 },
      ]),
    ).toEqual({ campo: 30, sala: 30 });
    expect(maximosPorModalidad([])).toEqual({});
  });
});
