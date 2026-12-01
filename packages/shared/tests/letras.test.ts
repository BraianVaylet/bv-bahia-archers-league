import { describe, expect, it } from 'vitest';
import {
  type BowCategory,
  buildPatrols,
  cuantosEnElPrimerTurno,
  incorporarArqueros,
  letraDelArquero,
  lugarEnLaPatrulla,
  type ParticipantInput,
  type PlannedPatrol,
  ROTULO_DE_TURNO,
} from '../src/index';

/**
 * La letra de cada arquero de la patrulla (`SH-23`, Fase 14).
 *
 * La letra es el **lugar** del arquero: el turno en que tira y el lado. `A` y `B` tiran en el
 * primer turno, `C` y `D` en el segundo; `A` y `C` a la izquierda, `B` y `D` a la derecha.
 * Ver `docs/DOMAIN_WA.md` §5.
 */

describe('letraDelArquero', () => {
  it('deriva la letra del turno y el lado', () => {
    expect(letraDelArquero('A', 'izquierda')).toBe('A');
    expect(letraDelArquero('A', 'derecha')).toBe('B');
    expect(letraDelArquero('B', 'izquierda')).toBe('C');
    expect(letraDelArquero('B', 'derecha')).toBe('D');
  });
});

describe('ROTULO_DE_TURNO', () => {
  it('nombra cada unidad por las letras que tiran en ella', () => {
    expect(ROTULO_DE_TURNO.A).toBe('Turno AB');
    expect(ROTULO_DE_TURNO.B).toBe('Turno CD');
  });
});

describe('letras en patrullas armadas', () => {
  const arqueros = (category: BowCategory, cantidad: number, prefijo: string): ParticipantInput[] =>
    Array.from({ length: cantidad }, (_, i) => ({
      archerId: `${prefijo}${i}`,
      firstName: `Nombre ${prefijo}${i}`,
      lastName: `Apellido ${prefijo}${String(i).padStart(2, '0')}`,
      category,
    }));

  const letras = (p: PlannedPatrol) =>
    p.units.flatMap((u) => u.members.map((m) => letraDelArquero(u.label, m.position)));

  const inscriptos = [
    ...arqueros('compuesto', 5, 'c'),
    ...arqueros('recurvo', 3, 'r'),
    ...arqueros('escuela', 3, 'e'),
  ];

  it('ningún lugar se repite dentro de una patrulla', () => {
    const { patrols } = buildPatrols(inscriptos);
    expect(patrols.length).toBeGreaterThan(1);
    for (const p of patrols) expect(new Set(letras(p)).size).toBe(letras(p).length);
  });

  it('una patrulla de cuatro tiene los cuatro lugares', () => {
    const { patrols } = buildPatrols(arqueros('compuesto', 4, 'x'));
    expect(patrols.map(letras)).toEqual([['A', 'B', 'C', 'D']]);
  });

  it('después de una baja los lugares siguen sin repetirse', () => {
    const { patrols } = buildPatrols(inscriptos);
    const quitados = patrols.map((p) => p.units[0]?.members[0]?.archerId ?? '');
    const despues = incorporarArqueros(patrols, { nuevos: [], quitados }).patrols;
    for (const p of despues) expect(new Set(letras(p)).size).toBe(letras(p).length);
  });
});

describe('lugarEnLaPatrulla', () => {
  it('da letra y turno de lo que viene guardado en el teléfono', () => {
    expect(lugarEnLaPatrulla('B', 'derecha')).toEqual({ letra: 'D', turno: 'Turno CD' });
  });

  it('un dato que no es una unidad o un lado no inventa una letra', () => {
    expect(lugarEnLaPatrulla('C', 'izquierda')).toBeNull();
    expect(lugarEnLaPatrulla('A', 'centro')).toBeNull();
  });
});

describe('cuantosEnElPrimerTurno', () => {
  it('dos de la misma categoría adelante tiran juntos', () => {
    expect(cuantosEnElPrimerTurno(['compuesto', 'compuesto', 'recurvo'])).toBe(2);
  });

  it('si los dos primeros son de categorías distintas, el primero tira solo', () => {
    expect(cuantosEnElPrimerTurno(['recurvo', 'compuesto', 'compuesto'])).toBe(1);
    expect(cuantosEnElPrimerTurno(['recurvo', 'escuela'])).toBe(1);
  });

  it('con cuatro van dos: el segundo turno no puede llevar tres', () => {
    expect(cuantosEnElPrimerTurno(['recurvo', 'compuesto', 'compuesto', 'longbow'])).toBe(2);
  });

  it('uno solo, o nadie', () => {
    expect(cuantosEnElPrimerTurno(['raso'])).toBe(1);
    expect(cuantosEnElPrimerTurno([])).toBe(0);
  });
});
