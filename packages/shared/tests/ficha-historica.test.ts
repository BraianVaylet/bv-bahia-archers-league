import { describe, expect, it } from 'vitest';
import { fichaHistorica, type ParticipacionHistorica } from '../src/index.js';

/**
 * Ficha histórica de un arquero (`SH-16`, Fase 11).
 *
 * Toda su carrera, no una temporada: temporadas y torneos disputados, podios
 * (1º-3º en su categoría, decisión 6), mejores marcas, cada modalidad y la
 * evolución. Ver docs/DOMAIN_WA.md §10.
 */

let n = 0;

/** Un torneo publicado de 18 m, con lo mínimo. */
function torneo(o: Partial<ParticipacionHistorica> = {}): ParticipacionHistorica {
  n++;
  return {
    tournamentId: `t${n}`,
    tournamentName: `Fecha ${n}`,
    date: `2026-0${(n % 9) + 1}-01`,
    seasonId: 's1',
    category: 'raso',
    position: 4,
    total: 80,
    maxPossibleScore: 100,
    firstRingCount: 2,
    secondRingCount: 3,
    xCount: 1,
    mCount: 0,
    porModalidad: [
      {
        modality: 'sala',
        targets: 4,
        total: 80,
        maxPossible: 100,
        firstRingCount: 2,
        secondRingCount: 3,
        xCount: 1,
        mCount: 0,
      },
    ],
    ...o,
  };
}

describe('fichaHistorica', () => {
  it('cuenta torneos, temporadas y podios por medalla; los puestos compartidos cuentan', () => {
    const f = fichaHistorica([
      torneo({ seasonId: 's1', position: 1 }),
      torneo({ seasonId: 's1', position: 2 }),
      torneo({ seasonId: 's2', position: 2 }),
      torneo({ seasonId: 's2', position: 3 }),
      torneo({ seasonId: 's2', position: 4 }),
    ]);

    expect(f.torneos).toBe(5);
    expect(f.temporadas).toBe(2);
    expect(f.podios).toEqual({ oro: 1, plata: 2, bronce: 1 });
  });

  it('el mejor % y el mejor puntaje pueden ser de torneos distintos', () => {
    const f = fichaHistorica([
      // 300 de 400 = 75 %: el puntaje más alto, en un recorrido largo.
      torneo({ tournamentId: 'largo', tournamentName: 'Largo', total: 300, maxPossibleScore: 400 }),
      // 90 de 100 = 90 %: el mejor tiro.
      torneo({ tournamentId: 'corto', tournamentName: 'Corto', total: 90, maxPossibleScore: 100 }),
    ]);

    expect(f.mejorPct).toEqual({
      pct: 90,
      total: 90,
      tournamentId: 'corto',
      tournamentName: 'Corto',
    });
    expect(f.mejorPuntaje).toEqual({
      pct: 75,
      total: 300,
      tournamentId: 'largo',
      tournamentName: 'Largo',
    });
  });

  it('suma anillos, X y M de toda la carrera', () => {
    const f = fichaHistorica([
      torneo({ firstRingCount: 2, secondRingCount: 3, xCount: 1, mCount: 0 }),
      torneo({ firstRingCount: 5, secondRingCount: 1, xCount: 4, mCount: 2 }),
    ]);
    expect(f.totales).toEqual({ firstRingCount: 7, secondRingCount: 4, xCount: 5, mCount: 2 });
  });

  const campo = (total: number, maxPossible: number, targets = 2) => ({
    modality: 'campo' as const,
    targets,
    total,
    maxPossible,
    firstRingCount: 1,
    secondRingCount: 1,
    xCount: 0,
    mCount: 0,
  });

  it('por modalidad: acumula todos sus blancos y guarda el mejor % de un torneo', () => {
    const f = fichaHistorica([
      torneo({ tournamentId: 'a', porModalidad: [campo(30, 36)] }),
      torneo({ tournamentId: 'b', porModalidad: [campo(18, 36)] }),
    ]);

    expect(f.porModalidad).toEqual([
      {
        modality: 'campo',
        torneos: 2,
        targets: 4,
        total: 48,
        maxPossible: 72,
        pct: 66.67,
        mejorPct: 83.33,
        mejorTournamentId: 'a',
        firstRingCount: 2,
        secondRingCount: 2,
        xCount: null,
        mCount: 0,
      },
    ]);
  });

  it('las modalidades van en el orden de siempre y sólo las que tiró', () => {
    const f = fichaHistorica([torneo({ porModalidad: [campo(30, 36)] }), torneo()]);
    expect(f.porModalidad.map((m) => m.modality)).toEqual(['sala', 'campo']);
  });

  it('la evolución va por fecha, general y por modalidad', () => {
    const f = fichaHistorica([
      torneo({
        tournamentId: 'nuevo',
        date: '2026-10-01',
        total: 70,
        porModalidad: [campo(30, 36)],
      }),
      torneo({ tournamentId: 'viejo', date: '2026-03-01', total: 60 }),
    ]);

    expect(f.evolucion.map((e) => [e.tournamentId, e.pct])).toEqual([
      ['viejo', 60],
      ['nuevo', 70],
    ]);
    expect(f.evolucionPorModalidad.sala?.map((e) => e.tournamentId)).toEqual(['viejo']);
    expect(f.evolucionPorModalidad.campo?.map((e) => [e.tournamentId, e.pct])).toEqual([
      ['nuevo', 83.33],
    ]);
  });

  /**
   * `SH-19`: un torneo con 0 puntos se toma como que no participó. No baja el acumulado ni su
   * % por modalidad, no es un punto de la evolución ni suma sus `M`. Sigue contando como torneo
   * jugado (figura en «Puntajes») y su puesto, como en la liga.
   */
  it('un torneo en 0 no entra en las cuentas, pero sigue siendo un torneo jugado', () => {
    const jugado = torneo({ seasonId: 's1' });
    const enCero = torneo({
      seasonId: 's2',
      position: 3,
      total: 0,
      firstRingCount: 0,
      secondRingCount: 0,
      xCount: 0,
      mCount: 12,
      porModalidad: [
        {
          modality: 'sala',
          targets: 4,
          total: 0,
          maxPossible: 100,
          firstRingCount: 0,
          secondRingCount: 0,
          xCount: 0,
          mCount: 12,
        },
      ],
    });

    const sinElCero = fichaHistorica([jugado]);
    expect(fichaHistorica([jugado, enCero])).toEqual({
      ...sinElCero,
      torneos: 2,
      temporadas: 2,
      podios: { oro: 0, plata: 0, bronce: 1 },
    });
  });

  it('sin torneos no hay marcas', () => {
    const f = fichaHistorica([]);
    expect([f.mejorPct, f.mejorPuntaje]).toEqual([null, null]);
  });
});
