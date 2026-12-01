import { describe, expect, it } from 'vitest';
import {
  type ArqueroEnArena,
  blancoABlanco,
  type ComparacionEnArena,
  compararEnArena,
  type FilaDeTarjeta,
  laCarrera,
  type Modality,
  puedenEnfrentarse,
  resumenDeTarjeta,
  tokenValue,
} from '../src/index.js';

/**
 * Arena (`SH-25`, Fase 15): dos arqueros del mismo torneo cara a cara.
 *
 * Ver docs/DOMAIN_WA.md §10 y la Fase 15 de docs/ACTION_PLAN.md.
 */

describe('puedenEnfrentarse', () => {
  it('dos arqueros distintos de la misma categoría se pueden comparar', () => {
    expect(
      puedenEnfrentarse({ id: 'p1', category: 'recurvo' }, { id: 'p2', category: 'recurvo' }),
    ).toEqual({ ok: true });
  });

  it('un arquero no se compara consigo mismo', () => {
    expect(
      puedenEnfrentarse({ id: 'p1', category: 'recurvo' }, { id: 'p1', category: 'recurvo' }),
    ).toEqual({ ok: false, code: 'MISMO_ARQUERO' });
  });

  it('de categorías distintas no se comparan (decisión 1)', () => {
    expect(
      puedenEnfrentarse({ id: 'p1', category: 'recurvo' }, { id: 'p2', category: 'compuesto' }),
    ).toEqual({ ok: false, code: 'CATEGORIAS_DISTINTAS' });
  });
});

// ── Fixtures ────────────────────────────────────────────────────────────────

const MAXIMO_POR_FLECHA: Record<Modality, number> = {
  sala: 10,
  aire_libre: 10,
  campo: 6,
  '3d': 11,
};

/** Una fila de tarjeta tal como la arma `armarTarjetaDePuntajes`. `null`: blanco sin tirar. */
function fila(index: number, modality: Modality, flechas: string[] | null): FilaDeTarjeta {
  const arrows = flechas?.map((token) => ({ token, value: tokenValue(modality, token) })) ?? null;
  return {
    index,
    modality,
    arrows,
    total: (arrows ?? []).reduce((n, f) => n + f.value, 0),
    maxTotal: MAXIMO_POR_FLECHA[modality] * (flechas?.length ?? 3),
  };
}

/** Un arquero como lo arma la landing desde su tarjeta pública. */
function arquero(id: string, cambios: Partial<ArqueroEnArena> = {}): ArqueroEnArena {
  return {
    id,
    category: 'recurvo',
    total: 50,
    normalizedPct: 50,
    firstRingCount: 2,
    secondRingCount: 2,
    xCount: 1,
    mCount: 1,
    categoria: null,
    blancoDeInicio: 1,
    rows: [fila(1, '3d', ['11', '8']), fila(2, '3d', ['10', 'M'])],
    ...cambios,
  };
}

function filaDe(c: ComparacionEnArena, clave: string) {
  return c.secciones.flatMap((s) => s.filas).find((f) => f.clave === clave);
}

describe('compararEnArena: el resumen', () => {
  it('en puntaje, %, Máx, 2° y X queda arriba el que tiene más', () => {
    const c = compararEnArena(
      arquero('p1', { total: 60, normalizedPct: 60, firstRingCount: 1, secondRingCount: 5 }),
      arquero('p2', { total: 40, normalizedPct: 40, firstRingCount: 3, secondRingCount: 2 }),
    );

    expect(filaDe(c, 'puntaje')).toMatchObject({ a: 60, b: 40, mejor: 'a' });
    expect(filaDe(c, 'porcentaje')).toMatchObject({ a: 60, b: 40, mejor: 'a' });
    expect(filaDe(c, 'maximo')).toMatchObject({ a: 1, b: 3, mejor: 'b' });
    expect(filaDe(c, 'segundo')).toMatchObject({ a: 5, b: 2, mejor: 'a' });
  });

  it('en M queda arriba el que erró menos', () => {
    const c = compararEnArena(arquero('p1', { mCount: 4 }), arquero('p2', { mCount: 1 }));

    expect(filaDe(c, 'm')).toMatchObject({ a: 4, b: 1, mejor: 'b' });
  });

  it('con el mismo valor es empate: nadie queda arriba', () => {
    const c = compararEnArena(arquero('p1'), arquero('p2'));

    expect(filaDe(c, 'puntaje')?.mejor).toBe('empate');
  });
});

describe('compararEnArena: filas que no aplican', () => {
  it('sin blancos de 18 m ni aire libre no hay fila de X', () => {
    const c = compararEnArena(arquero('p1'), arquero('p2'));

    expect(filaDe(c, 'x')).toBeUndefined();
  });

  it('con un blanco de sala, la fila de X aparece', () => {
    const rows = [fila(1, 'sala', ['X', '9', '8']), fila(2, '3d', ['10', 'M'])];
    const c = compararEnArena(
      arquero('p1', { rows, xCount: 3 }),
      arquero('p2', { rows, xCount: 1 }),
    );

    expect(filaDe(c, 'x')).toMatchObject({ a: 3, b: 1, mejor: 'a' });
  });
});

describe('compararEnArena: frente a su categoría', () => {
  const frente = (diferencia: number, sentido: 'arriba' | 'abajo' | 'sin-puntaje' = 'arriba') => ({
    promedio: 50,
    diferencia,
    sentido,
    arqueros: 3,
  });

  it('queda arriba el que más le sacó al promedio de la categoría', () => {
    const c = compararEnArena(
      arquero('p1', { categoria: frente(-4.5, 'abajo') }),
      arquero('p2', { categoria: frente(8) }),
    );

    expect(c.secciones.map((s) => s.clave)).toContain('categoria');
    expect(filaDe(c, 'categoria')).toMatchObject({ a: -4.5, b: 8, mejor: 'b' });
  });

  it('un arquero con 0 puntos no se mide contra la categoría: la fila no tiene ganador', () => {
    const c = compararEnArena(
      arquero('p1', { categoria: frente(0, 'sin-puntaje') }),
      arquero('p2', { categoria: frente(8) }),
    );

    expect(filaDe(c, 'categoria')).toMatchObject({ a: null, b: 8, mejor: null });
  });

  it('si ninguna tarjeta trae la comparación, no hay sección', () => {
    const c = compararEnArena(arquero('p1'), arquero('p2'));

    expect(c.secciones.map((s) => s.clave)).not.toContain('categoria');
  });
});

describe('compararEnArena: el más fácil y el más difícil', () => {
  it('compara el % del blanco más fácil y el del más difícil de cada uno, con su número', () => {
    const c = compararEnArena(
      // Blanco 1: 19/22 = 86,36 %; blanco 2: 10/22 = 45,45 %.
      arquero('p1', { rows: [fila(1, '3d', ['11', '8']), fila(2, '3d', ['10', 'M'])] }),
      // Blanco 1: 16/22 = 72,73 %; blanco 2: 20/22 = 90,91 %.
      arquero('p2', { rows: [fila(1, '3d', ['8', '8']), fila(2, '3d', ['10', '10'])] }),
    );

    expect(filaDe(c, 'facil')).toMatchObject({
      a: 86.36,
      b: 90.91,
      mejor: 'b',
      blancos: { a: 1, b: 2 },
    });
    // Al que menos se le complicó su peor blanco (decisión 6).
    expect(filaDe(c, 'dificil')).toMatchObject({
      a: 45.45,
      b: 72.73,
      mejor: 'b',
      blancos: { a: 2, b: 1 },
    });
  });

  it('con un solo blanco tirado no hay extremos: la fila queda sin ganador', () => {
    const c = compararEnArena(
      arquero('p1', { rows: [fila(1, '3d', ['11', '8']), fila(2, '3d', null)] }),
      arquero('p2'),
    );

    expect(filaDe(c, 'facil')).toMatchObject({ a: null, mejor: null, blancos: { a: null } });
  });
});

describe('compararEnArena: por modalidad', () => {
  it('compara el % de cada modalidad que tiraron los dos, en el orden canónico', () => {
    const c = compararEnArena(
      // 3D: 19/22 = 86,36 %; campo: 6/12 = 50 %.
      arquero('p1', { rows: [fila(1, '3d', ['11', '8']), fila(2, 'campo', ['5', '1'])] }),
      // 3D: 20/22 = 90,91 %; campo: 10/12 = 83,33 %.
      arquero('p2', { rows: [fila(1, '3d', ['10', '10']), fila(2, 'campo', ['5', '5'])] }),
    );

    const porModalidad = c.secciones.find((s) => s.clave === 'modalidad')?.filas;
    expect(porModalidad).toEqual([
      { clave: 'modalidad', modality: 'campo', a: 50, b: 83.33, mejor: 'b' },
      { clave: 'modalidad', modality: '3d', a: 86.36, b: 90.91, mejor: 'b' },
    ]);
  });

  it('una modalidad que sólo uno tiró no se compara', () => {
    const c = compararEnArena(
      arquero('p1', {
        rows: [fila(1, '3d', ['11', '8']), fila(2, 'campo', ['5', '1']), fila(3, 'sala', null)],
      }),
      arquero('p2', {
        rows: [fila(1, '3d', ['10', '10']), fila(2, 'campo', ['5', '5']), fila(3, 'sala', ['X'])],
      }),
    );

    const modalidades = c.secciones
      .find((s) => s.clave === 'modalidad')
      ?.filas.map((f) => f.modality);
    expect(modalidades).toEqual(['campo', '3d']);
  });

  it('con una sola modalidad no hay sección: repetiría el %', () => {
    const c = compararEnArena(arquero('p1'), arquero('p2'));

    expect(c.secciones.map((s) => s.clave)).not.toContain('modalidad');
  });
});

describe('compararEnArena: el marcador', () => {
  it('cuenta las filas que ganó cada uno y los empates; las sin ganador no cuentan', () => {
    const c = compararEnArena(
      arquero('p1', {
        total: 60,
        normalizedPct: 60,
        mCount: 3,
        rows: [fila(1, '3d', ['11', '8']), fila(2, '3d', null)],
      }),
      arquero('p2', { total: 40, normalizedPct: 40, mCount: 1 }),
    );

    // Arriba A: puntaje y %. Arriba B: M. Empates: Máx y 2°. Sin ganador: fácil y difícil.
    expect(c.marcador).toEqual({ a: 2, b: 1, empates: 2 });
  });

  it('el marcador suma exactamente lo que dicen las filas', () => {
    const c = compararEnArena(arquero('p1', { mCount: 0 }), arquero('p2', { total: 70 }));
    const filas = c.secciones.flatMap((s) => s.filas);

    expect(c.marcador).toEqual({
      a: filas.filter((f) => f.mejor === 'a').length,
      b: filas.filter((f) => f.mejor === 'b').length,
      empates: filas.filter((f) => f.mejor === 'empate').length,
    });
  });
});

describe('blancoABlanco (SH-26)', () => {
  it('empareja por número de blanco, en el orden del recorrido, con la diferencia en puntos de %', () => {
    const r = blancoABlanco(
      // Blanco 1: 19/22 = 86,36 %; blanco 2: 10/22 = 45,45 %.
      arquero('p1', { rows: [fila(1, '3d', ['11', '8']), fila(2, '3d', ['10', 'M'])] }),
      // Las filas en otro orden: se empareja por número, no por posición.
      arquero('p2', { rows: [fila(2, '3d', ['10', '10']), fila(1, '3d', ['8', '8'])] }),
    );

    expect(r.blancos).toEqual([
      { index: 1, modality: '3d', pctA: 86.36, pctB: 72.73, diferencia: 13.63, mejor: 'a' },
      { index: 2, modality: '3d', pctA: 45.45, pctB: 90.91, diferencia: -45.46, mejor: 'b' },
    ]);
  });
});

describe('blancoABlanco: sin tirar y el conteo', () => {
  it('un blanco que alguno no tiró queda sin diferencia ni ganador', () => {
    const r = blancoABlanco(
      arquero('p1', { rows: [fila(1, '3d', ['11', '8']), fila(2, '3d', null)] }),
      arquero('p2'),
    );

    expect(r.blancos[1]).toMatchObject({ index: 2, pctA: null, diferencia: null, mejor: null });
  });

  it('cuenta los blancos que ganó cada uno y los empates, sólo entre los que tiraron los dos', () => {
    const r = blancoABlanco(
      arquero('p1', {
        rows: [
          fila(1, '3d', ['11', '8']),
          fila(2, '3d', ['10', '10']),
          fila(3, '3d', ['8', '8']),
          fila(4, '3d', null),
        ],
      }),
      arquero('p2', {
        rows: [
          fila(1, '3d', ['8', '8']),
          fila(2, '3d', ['10', '10']),
          fila(3, '3d', ['10', '8']),
          fila(4, '3d', ['11', '11']),
        ],
      }),
    );

    expect(r.ganados).toEqual({ a: 1, b: 1, empates: 1 });
  });
});

describe('laCarrera (FE-86): el % acumulado de los dos, blanco tirado por blanco tirado', () => {
  it('va por blancos tirados, cada uno en su orden de tiro aunque hayan arrancado en blancos distintos', () => {
    const r = laCarrera(
      // Arranca en el 1: 19/22 = 86,36 %; después 29/44 = 65,91 %.
      arquero('p1', { blancoDeInicio: 1 }),
      // Arranca en el 2: 20/22 = 90,91 %; después 36/44 = 81,82 %.
      arquero('p2', {
        blancoDeInicio: 2,
        rows: [fila(1, '3d', ['8', '8']), fila(2, '3d', ['10', '10'])],
      }),
    );

    expect(r.puntos).toEqual([
      { paso: 1, pctA: 86.36, pctB: 90.91, adelante: 'b' },
      { paso: 2, pctA: 65.91, pctB: 81.82, adelante: 'b' },
    ]);
  });
});

describe('laCarrera: quién iba adelante', () => {
  it('cuenta en cuántos pasos iba adelante cada uno, sólo donde los dos llevaban ese blanco tirado', () => {
    const r = laCarrera(
      // 86,36 % → 90,91 % → 80,3 % (tres tirados).
      arquero('p1', {
        rows: [fila(1, '3d', ['11', '8']), fila(2, '3d', ['11', '10']), fila(3, '3d', ['8', '5'])],
      }),
      // 90,91 % → 90,91 % → (no tiró el 3).
      arquero('p2', {
        rows: [fila(1, '3d', ['10', '10']), fila(2, '3d', ['10', '10']), fila(3, '3d', null)],
      }),
    );

    expect(r.puntos.map((p) => p.adelante)).toEqual(['b', 'empate', null]);
    expect(r.adelante).toEqual({ a: 0, b: 1, empates: 1 });
  });
});

describe('laCarrera: la llegada', () => {
  it('el último punto de cada uno es su % de los blancos tirados', () => {
    const a = arquero('p1', { blancoDeInicio: 2 });
    const b = arquero('p2', { rows: [fila(1, '3d', ['8', '8']), fila(2, '3d', ['10', '10'])] });
    const ultimo = laCarrera(a, b).puntos.at(-1);

    expect(ultimo?.pctA).toBe(resumenDeTarjeta(a.rows, 1).general.pct);
    expect(ultimo?.pctB).toBe(resumenDeTarjeta(b.rows, 1).general.pct);
  });
});
