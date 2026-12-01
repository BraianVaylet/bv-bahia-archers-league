import { describe, expect, it } from 'vitest';
import {
  agregarPatrulla,
  borradorDe,
  cambiarInicio,
  cuerpoDeDistribucion,
  eliminarPatrulla,
  type MiembroVista,
  moverArquero,
  moverAUnaNueva,
  moverEnPatrulla,
  type PatrullaVista,
  problemaDelBorrador,
  textoDeViolacion,
  unidadesDe,
  violacionesDe,
} from './patrullas.js';

/**
 * Lógica del editor de patrullas (FE-13).
 *
 * Ver docs/FUNCTIONAL.md §6.6 y docs/DOMAIN_WA.md §5.
 */

let n = 0;

function miembro(overrides: Partial<MiembroVista> = {}): MiembroVista {
  n++;
  return {
    id: `p${n}`,
    firstName: `Nombre${n}`,
    lastName: `Apellido${String(n).padStart(3, '0')}`,
    category: 'raso',
    stake: 'azul',
    unit: 'A',
    position: 'izquierda',
    signed: false,
    ...overrides,
  };
}

function patrulla(numero: number, members: MiembroVista[]): PatrullaVista {
  return {
    id: `x${numero}`,
    number: numero,
    startTargetIndex: numero,
    username: `patrulla${numero}`,
    status: 'pendiente',
    targetsCompleted: 0,
    members,
    pin: '481902',
  };
}

// ── Borrador ─────────────────────────────────────────────────────────────────

describe('borradorDe', () => {
  it('ordena por unidad y posición, no por como vino de la base', () => {
    const desordenados = [
      miembro({ id: 'd', unit: 'B', position: 'derecha' }),
      miembro({ id: 'b', unit: 'A', position: 'derecha' }),
      miembro({ id: 'c', unit: 'B', position: 'izquierda' }),
      miembro({ id: 'a', unit: 'A', position: 'izquierda' }),
    ];

    const [b] = borradorDe([patrulla(1, desordenados)]);

    // La `A` tira primero, y dentro de cada unidad la izquierda va primero.
    expect(b?.miembros.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('unidadesDe', () => {
  it('parte de a dos: A y B', () => {
    const cuatro = [miembro(), miembro(), miembro(), miembro()];
    const unidades = unidadesDe(cuatro);

    expect(unidades.map((u) => u.label)).toEqual(['A', 'B']);
    expect(unidades[0]?.members).toHaveLength(2);
    expect(unidades[1]?.members).toHaveLength(2);
  });

  it('con uno solo hay una sola unidad', () => {
    expect(unidadesDe([miembro()])).toHaveLength(1);
  });

  it('con tres, la B queda con uno', () => {
    const unidades = unidadesDe([miembro(), miembro(), miembro()]);
    expect(unidades[1]?.members).toHaveLength(1);
  });

  /**
   * Recortar en cuatro hacía que mover un 5º arquero lo moviera **y lo
   * perdiera**: desaparecía de la pantalla y del cuerpo que se manda. El
   * exceso tiene que verse; frenarlo es tarea de `problemaDelBorrador`.
   */
  it('con cinco no descarta a nadie: los cinco siguen ahí', () => {
    const cinco = [
      miembro({ id: 'a' }),
      miembro({ id: 'b' }),
      miembro({ id: 'c' }),
      miembro({ id: 'd' }),
      miembro({ id: 'e' }),
    ];

    const unidades = unidadesDe(cinco);
    const vistos = unidades.flatMap((u) => u.members.map((m) => m.id));

    expect(vistos).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

/**
 * `FE-81`, Fase 14: el armado automático puede dejar el primer turno con **un** arquero (una
 * patrulla de tres: un recurvo y dos compuestos). El editor partía siempre de a dos y esa patrulla
 * se veía con el recurvo y un compuesto en el mismo turno, avisaba un `H2` que no existía y, al
 * guardar, cambiaba los turnos: la letra impresa no coincidía con la del teléfono del líder.
 */
describe('los turnos que guardó el servidor', () => {
  const deTres = () =>
    patrulla(1, [
      miembro({ id: 'r', category: 'recurvo', stake: 'roja', unit: 'A', position: 'izquierda' }),
      miembro({ id: 'c1', category: 'compuesto', stake: 'roja', unit: 'B', position: 'izquierda' }),
      miembro({ id: 'c2', category: 'compuesto', stake: 'roja', unit: 'B', position: 'derecha' }),
    ]);

  it('se respetan al abrir el editor', () => {
    const [b] = borradorDe([deTres()]);
    if (!b) throw new Error('falta la patrulla');

    const unidades = unidadesDe(b.miembros, b.enTurnoAB);
    expect(unidades.map((u) => u.members.map((m) => m.id))).toEqual([['r'], ['c1', 'c2']]);
  });

  it('no avisan un H2 que no existe, y se guardan igual', () => {
    const borrador = borradorDe([deTres(), patrulla(2, [miembro(), miembro()])]);

    expect(violacionesDe(borrador)).toEqual([]);
    expect(cuerpoDeDistribucion(borrador).patrols[0]?.units).toEqual([
      { label: 'A', members: ['r'] },
      { label: 'B', members: ['c1', 'c2'] },
    ]);
  });

  it('al reacomodar la patrulla, el primer turno se recalcula por categoría', () => {
    const borrador = borradorDe([deTres(), patrulla(2, [miembro(), miembro()])]);
    const [p1] = moverArquero(borrador, 'c2', 2);
    if (!p1) throw new Error('falta la patrulla');

    // Quedan el recurvo y un compuesto: cada uno tira en su turno.
    expect(unidadesDe(p1.miembros, p1.enTurnoAB).map((u) => u.members.map((m) => m.id))).toEqual([
      ['r'],
      ['c1'],
    ]);
  });

  it('sin turnos guardados, dos de la misma categoría adelante tiran juntos', () => {
    const tres = [miembro(), miembro(), miembro({ category: 'longbow' })];
    expect(unidadesDe(tres).map((u) => u.members.length)).toEqual([2, 1]);
  });
});

// ── Mover ────────────────────────────────────────────────────────────────────

describe('moverArquero', () => {
  const base = () =>
    borradorDe([
      patrulla(1, [miembro({ id: 'a' }), miembro({ id: 'b' })]),
      patrulla(2, [miembro({ id: 'c' }), miembro({ id: 'd' })]),
    ]);

  it('lo saca de una y lo pone en la otra', () => {
    const r = moverArquero(base(), 'a', 2);

    expect(r[0]?.miembros.map((m) => m.id)).toEqual(['b']);
    expect(r[1]?.miembros.map((m) => m.id)).toEqual(['c', 'd', 'a']);
  });

  it('no lo duplica si ya está en la patrulla destino', () => {
    const r = moverArquero(base(), 'a', 1);
    expect(r[0]?.miembros.map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('un id que no existe no cambia nada', () => {
    // Se compara contra el MISMO borrador: `base()` genera arqueros nuevos en
    // cada llamada, así que dos invocaciones nunca serían iguales.
    const antes = base();
    expect(moverArquero(antes, 'zzz', 2)).toEqual(antes);
  });

  it('no muta el borrador recibido', () => {
    const original = base();
    moverArquero(original, 'a', 2);
    expect(original[0]?.miembros.map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe('cambiarInicio', () => {
  it('cambia sólo la patrulla indicada', () => {
    const r = cambiarInicio(borradorDe([patrulla(1, [miembro()]), patrulla(2, [miembro()])]), 1, 7);

    expect(r[0]?.startTargetIndex).toBe(7);
    expect(r[1]?.startTargetIndex).toBe(2);
  });
});

// ── Validación en vivo ───────────────────────────────────────────────────────

describe('violacionesDe', () => {
  it('una patrulla con un solo arquero viola H1', () => {
    const v = violacionesDe(borradorDe([patrulla(1, [miembro()])]));
    expect(v.some((x) => x.code === 'PATROL_SIZE')).toBe(true);
  });

  it('una unidad con categorías mezcladas viola H2', () => {
    const v = violacionesDe(
      borradorDe([patrulla(1, [miembro({ category: 'raso' }), miembro({ category: 'longbow' })])]),
    );

    expect(v.some((x) => x.code === 'MIXED_UNIT')).toBe(true);
  });

  it('una patrulla toda de escuela viola H3', () => {
    const escuela = { category: 'escuela' as const, stake: 'amarilla' as const };
    const v = violacionesDe(borradorDe([patrulla(1, [miembro(escuela), miembro(escuela)])]));

    expect(v.some((x) => x.code === 'ALL_ESCUELA')).toBe(true);
  });

  it('una patrulla válida no genera violaciones', () => {
    expect(violacionesDe(borradorDe([patrulla(1, [miembro(), miembro()])]))).toEqual([]);
  });

  // Una patrulla vacía es un estado intermedio esperable mientras se reacomoda:
  // marcarla como violación llenaría la pantalla de ruido durante la edición.
  it('una patrulla sin nadie no cuenta como violación', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro()]), patrulla(2, [])]);
    expect(violacionesDe(b)).toEqual([]);
  });
});

describe('textoDeViolacion', () => {
  it('nombra la patrulla y explica qué está mal', () => {
    expect(textoDeViolacion({ code: 'PATROL_SIZE', patrolNumber: 3, size: 1 })).toMatch(
      /Patrulla 3.*1 arquero.*entre 2 y 4/,
    );
    expect(textoDeViolacion({ code: 'ALL_ESCUELA', patrolNumber: 2 })).toMatch(
      /todos de escuela.*senior/,
    );
    expect(
      textoDeViolacion({
        code: 'MIXED_UNIT',
        patrolNumber: 1,
        unit: 'A',
        categories: ['raso', 'longbow'],
      }),
    ).toMatch(/unidad A.*raso, longbow/);
  });
});

// ── Guardado ─────────────────────────────────────────────────────────────────

describe('problemaDelBorrador', () => {
  it('frena una patrulla con más de 4 arqueros', () => {
    const cinco = [miembro(), miembro(), miembro(), miembro(), miembro()];
    expect(problemaDelBorrador(borradorDe([patrulla(1, cinco)]))).toMatch(/El máximo es 4/);
  });

  /**
   * El guardado exige 2–4 en todas.
   *
   * Antes una patrulla de uno se podía guardar: era una violación que «avisaba
   * sin bloquear». Pero un arquero solo no puede tirar —no tiene quién le
   * controle el puntaje— así que no es una excepción que el admin pueda tomar,
   * es un torneo que no se puede correr.
   */
  it('frena una patrulla con un solo arquero', () => {
    expect(problemaDelBorrador(borradorDe([patrulla(1, [miembro()])]))).toMatch(/al menos 2/);
  });

  it('nombra la patrulla que está mal, no dice sólo que algo falla', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro()]), patrulla(7, [miembro()])]);
    expect(problemaDelBorrador(b)).toMatch(/patrulla 7/i);
  });

  /**
   * **Esto cambió en `REF2-5`.**
   *
   * Antes decía «NO frena una patrulla sin nadie», con este razonamiento: una
   * patrulla vacía es un estado intermedio mientras se reacomoda, y no se manda
   * al servidor. La primera mitad sigue siendo cierta —por eso el editor deja
   * vaciarla— pero la segunda era el problema: `cuerpoDeDistribucion` la
   * filtraba **en silencio**, y el torneo terminaba con una patrulla menos y
   * una numeración con huecos que nadie había pedido.
   *
   * Ahora vaciarla se puede, guardarla no. Se elimina explícitamente, que es lo
   * que renumera al resto.
   */
  it('frena una patrulla sin nadie, en vez de descartarla en silencio', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro()]), patrulla(2, [])]);
    expect(problemaDelBorrador(b)).toMatch(/patrulla 2/i);
  });

  // Las violaciones de reglamento siguen avisando sin bloquear: el admin conoce
  // el terreno y la decisión queda registrada.
  it('NO frena una patrulla que viola el reglamento pero se puede correr', () => {
    const escuela = { category: 'escuela' as const, stake: 'amarilla' as const };
    const b = borradorDe([patrulla(1, [miembro(escuela), miembro(escuela)])]);

    expect(violacionesDe(b).some((v) => v.code === 'ALL_ESCUELA')).toBe(true);
    expect(problemaDelBorrador(b)).toBeUndefined();
  });
});

describe('textoDeViolacion · reglas nuevas', () => {
  it('nombra las patrullas de dos que se podrían juntar', () => {
    expect(textoDeViolacion({ code: 'TOO_MANY_PAIRS', patrolNumbers: [2, 5] })).toMatch(
      /patrullas 2 y 5.*dos arqueros/i,
    );
  });

  it('nombra el blanco compartido y quiénes lo comparten', () => {
    expect(
      textoDeViolacion({ code: 'DUPLICATE_START', targetIndex: 7, patrolNumbers: [1, 3] }),
    ).toMatch(/patrullas 1 y 3.*blanco 7/i);
  });
});

describe('cuerpoDeDistribucion', () => {
  it('manda las unidades derivadas del orden', () => {
    const cuerpo = cuerpoDeDistribucion(
      borradorDe([
        patrulla(1, [
          miembro({ id: 'a', unit: 'A', position: 'izquierda' }),
          miembro({ id: 'b', unit: 'A', position: 'derecha' }),
          miembro({ id: 'c', unit: 'B', position: 'izquierda' }),
        ]),
      ]),
    );

    expect(cuerpo.patrols[0]).toEqual({
      // El id identifica la patrulla; el número es editable (REF3-1).
      id: 'x1',
      number: 1,
      startTargetIndex: 1,
      units: [
        { label: 'A', members: ['a', 'b'] },
        { label: 'B', members: ['c'] },
      ],
    });
  });

  // El schema exige al menos una unidad por patrulla, así que una vacía no se
  // puede expresar. Al no mencionarla queda vacía, que es lo que se quiere.
  it('omite las patrullas que quedaron sin nadie', () => {
    const cuerpo = cuerpoDeDistribucion(
      borradorDe([patrulla(1, [miembro(), miembro()]), patrulla(2, [])]),
    );

    expect(cuerpo.patrols).toHaveLength(1);
    expect(cuerpo.patrols[0]?.number).toBe(1);
  });

  // El guardado está bloqueado en ese estado, pero si el cuerpo se armara igual
  // no puede salir con cuatro de los cinco: sería perder a un arquero en
  // silencio, que es exactamente el bug.
  it('con cinco arqueros no se pierde ninguno en el cuerpo', () => {
    const cinco = ['a', 'b', 'c', 'd', 'e'].map((id) => miembro({ id }));
    const cuerpo = cuerpoDeDistribucion(borradorDe([patrulla(1, cinco)]));
    const mandados = cuerpo.patrols[0]?.units.flatMap((u) => u.members);

    expect(mandados).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('no manda ni la estaca ni la posición: las deriva el servidor', () => {
    const cuerpo = cuerpoDeDistribucion(borradorDe([patrulla(1, [miembro(), miembro()])]));
    const unidad = cuerpo.patrols[0]?.units[0] as Record<string, unknown>;

    expect(Object.keys(unidad)).toEqual(['label', 'members']);
  });
});

// ── REF2-5 · Ordenar dentro de la patrulla ───────────────────────────────────

describe('moverEnPatrulla', () => {
  /**
   * **El orden dentro de la patrulla no es cosmético.**
   *
   * `unidadesDe` reparte por posición en la lista: los dos primeros son la
   * unidad `A` y el resto la `B`. Y la `A` tira primero. Así que subir a un
   * arquero lo puede pasar de la segunda tanda a la primera, que es justo lo
   * que el admin quiere poder hacer.
   */
  it('subir a un arquero lo pasa a la unidad que tira antes', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro(), miembro(), miembro()])]);
    const cuarto = b[0]?.miembros[3]?.id as string;

    // Estaba en B; sube dos veces y entra en A.
    let r = moverEnPatrulla(b, cuarto, 'arriba');
    r = moverEnPatrulla(r, cuarto, 'arriba');

    expect(unidadesDe(r[0]?.miembros ?? [])[0]?.members.map((m) => m.id)).toContain(cuarto);
  });

  it('bajar hace lo inverso', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro(), miembro()])]);
    const primero = b[0]?.miembros[0]?.id as string;

    const r = moverEnPatrulla(b, primero, 'abajo');
    expect(r[0]?.miembros[1]?.id).toBe(primero);
  });

  // Un botón que no hace nada es peor que uno apagado: la pantalla los
  // deshabilita en los extremos, y esto garantiza que además no pase nada.
  it('en los extremos no hace nada', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro()])]);
    const antes = b[0]?.miembros.map((m) => m.id);

    expect(
      moverEnPatrulla(b, antes?.[0] as string, 'arriba')[0]?.miembros.map((m) => m.id),
    ).toEqual(antes);
    expect(moverEnPatrulla(b, antes?.[1] as string, 'abajo')[0]?.miembros.map((m) => m.id)).toEqual(
      antes,
    );
  });

  it('no toca las otras patrullas', () => {
    const b = borradorDe([
      patrulla(1, [miembro(), miembro()]),
      patrulla(2, [miembro(), miembro()]),
    ]);
    const otra = b[1]?.miembros.map((m) => m.id);

    const r = moverEnPatrulla(b, b[0]?.miembros[1]?.id as string, 'arriba');
    expect(r[1]?.miembros.map((m) => m.id)).toEqual(otra);
  });
});

// ── REF2-5 · Eliminar una patrulla y renumerar ───────────────────────────────

describe('eliminarPatrulla', () => {
  /**
   * **Renumerar no es un detalle de presentación.**
   *
   * El `username` de la patrulla es `patrulla${number}` y el líder lo tipea —o
   * lo elige de la botonera— para entrar. Una numeración con huecos deja un
   * `patrulla3` que no existe y un torneo con patrullas 1, 2 y 4.
   */
  it('elimina la del medio y renumera sin huecos', () => {
    const b = borradorDe([
      patrulla(1, [miembro(), miembro()]),
      patrulla(2, []),
      patrulla(3, [miembro(), miembro()]),
      patrulla(4, [miembro(), miembro()]),
    ]);

    const r = eliminarPatrulla(b, 2);

    expect(r.map((p) => p.numero)).toEqual([1, 2, 3]);
    expect(r).toHaveLength(3);
  });

  it('elimina la primera y renumera', () => {
    const b = borradorDe([patrulla(1, []), patrulla(2, [miembro(), miembro()])]);

    expect(eliminarPatrulla(b, 1).map((p) => p.numero)).toEqual([1]);
  });

  it('elimina la última', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro()]), patrulla(2, [])]);

    expect(eliminarPatrulla(b, 2).map((p) => p.numero)).toEqual([1]);
  });

  /**
   * **Sólo se elimina una patrulla vacía.** Con gente adentro, eliminarla
   * borraría arqueros del torneo sin decirlo: primero se los mueve.
   */
  it('NO elimina una patrulla con arqueros', () => {
    const b = borradorDe([
      patrulla(1, [miembro(), miembro()]),
      patrulla(2, [miembro(), miembro()]),
    ]);

    expect(eliminarPatrulla(b, 1)).toEqual(b);
  });

  // Los arqueros conservan su patrulla aunque el número cambie.
  it('los que quedan no pierden a su gente', () => {
    const b = borradorDe([patrulla(1, []), patrulla(2, [miembro(), miembro()])]);
    const suyos = b[1]?.miembros.map((m) => m.id);

    const r = eliminarPatrulla(b, 1);
    expect(r[0]?.miembros.map((m) => m.id)).toEqual(suyos);
  });
});

// ── REF2-5 · Una patrulla vacía frena el guardado ────────────────────────────

describe('problemaDelBorrador con patrullas vacías', () => {
  /**
   * **Antes se guardaba, y la patrulla vacía desaparecía en silencio.**
   *
   * `cuerpoDeDistribucion` la filtraba antes de mandar. El resultado era un
   * torneo con una patrulla menos y una numeración con huecos, sin que nadie
   * lo hubiera pedido. Ahora hay que eliminarla explícitamente, que es lo que
   * renumera al resto.
   */
  it('una patrulla sin arqueros frena el guardado y dice cuál', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro()]), patrulla(2, [])]);

    expect(problemaDelBorrador(b)).toMatch(/patrulla 2/i);
    expect(problemaDelBorrador(b)).toMatch(/sin arqueros|no tiene arqueros/i);
  });

  it('sin patrullas vacías no se queja', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro()])]);
    expect(problemaDelBorrador(b)).toBeUndefined();
  });
});

// ── REF3-1 · La patrulla se identifica por su id ─────────────────────────────

describe('cuerpoDeDistribucion identifica por id', () => {
  /**
   * **El número es editable; el id no.**
   *
   * Eliminar una patrulla renumera al resto, así que el número que viaja no
   * identifica nada. Sin el id, el servidor mapeaba por número y los arqueros
   * de la vieja patrulla 3 terminaban en el documento de la 2 — con el PIN de
   * la 2, que puede estar impreso.
   */
  it('cada patrulla manda su id', () => {
    const b = borradorDe([
      patrulla(1, [miembro(), miembro()]),
      patrulla(2, [miembro(), miembro()]),
    ]);
    const cuerpo = cuerpoDeDistribucion(b);

    expect(cuerpo.patrols.map((p) => p.id)).toEqual(['x1', 'x2']);
  });

  /**
   * **Y la eliminada no viaja, que es lo que ahora la borra.**
   *
   * Antes tampoco viajaba, pero el servidor la dejaba donde estaba: volvía a
   * aparecer vacía al recargar y frenaba el guardado para siempre.
   */
  it('la patrulla eliminada no aparece, y las que quedan van renumeradas', () => {
    const b = borradorDe([
      patrulla(1, [miembro(), miembro()]),
      patrulla(2, []),
      patrulla(3, [miembro(), miembro()]),
    ]);

    const cuerpo = cuerpoDeDistribucion(eliminarPatrulla(b, 2));

    expect(cuerpo.patrols).toHaveLength(2);
    // El id sigue siendo el de la patrulla original, aunque su número cambió.
    expect(cuerpo.patrols.map((p) => p.id)).toEqual(['x1', 'x3']);
    expect(cuerpo.patrols.map((p) => p.number)).toEqual([1, 2]);
  });
});

// ── FE-47 · Nueva patrulla ───────────────────────────────────────────────────

/*
  Devolución de la prueba 1: «que permita moverlos a una patrulla existente o crear una nueva (si
  se borra alguna no hay forma de crear una nueva)». El servidor crea usuario y PIN a una patrulla
  que llega sin `id` (`BE-30`).
*/
describe('agregarPatrulla', () => {
  it('agrega una vacía al final, sin id y con el número siguiente', () => {
    const b = borradorDe([
      patrulla(1, [miembro(), miembro()]),
      patrulla(2, [miembro(), miembro()]),
    ]);

    const con = agregarPatrulla(b, 6);

    expect(con).toHaveLength(3);
    expect(con[2]).toMatchObject({ id: undefined, numero: 3, miembros: [] });
    // No muta el borrador recibido.
    expect(b).toHaveLength(2);
  });

  it('arranca en el primer blanco que no usa nadie', () => {
    // `patrulla(n)` arranca en el blanco n: la 1 y la 2 ocupan el 1 y el 2.
    const b = borradorDe([
      patrulla(1, [miembro(), miembro()]),
      patrulla(2, [miembro(), miembro()]),
    ]);

    expect(agregarPatrulla(b, 6)[2]?.startTargetIndex).toBe(3);
  });

  it('si todos los blancos están ocupados, arranca en el 1', () => {
    const b = borradorDe([
      patrulla(1, [miembro(), miembro()]),
      patrulla(2, [miembro(), miembro()]),
    ]);

    expect(agregarPatrulla(b, 2)[2]?.startTargetIndex).toBe(1);
  });

  it('eliminar una y crear otra: la nueva no hereda el id de la que se fue', () => {
    const b = borradorDe([
      patrulla(1, [miembro(), miembro()]),
      patrulla(2, []),
      patrulla(3, [miembro(), miembro()]),
    ]);

    const despues = agregarPatrulla(eliminarPatrulla(b, 2), 6);

    expect(despues.map((p) => [p.numero, p.id])).toEqual([
      [1, 'x1'],
      [2, 'x3'],
      [3, undefined],
    ]);
  });
});

describe('moverAUnaNueva', () => {
  it('crea la patrulla y le pasa el arquero', () => {
    const pérez = miembro({ id: 'perez' });
    const b = borradorDe([patrulla(1, [pérez, miembro()]), patrulla(2, [miembro(), miembro()])]);

    const despues = moverAUnaNueva(b, 'perez', 6);

    expect(despues).toHaveLength(3);
    expect(despues[2]?.miembros.map((m) => m.id)).toEqual(['perez']);
    expect(despues[0]?.miembros.some((m) => m.id === 'perez')).toBe(false);
  });

  it('un arquero que no está no crea nada', () => {
    const b = borradorDe([patrulla(1, [miembro(), miembro()])]);

    expect(moverAUnaNueva(b, 'nadie', 6)).toHaveLength(1);
  });
});

describe('cuerpoDeDistribucion con una patrulla nueva', () => {
  it('la nueva va sin id: así la crea el servidor', () => {
    const b = moverAUnaNueva(
      borradorDe([patrulla(1, [miembro({ id: 'a' }), miembro({ id: 'b' }), miembro({ id: 'c' })])]),
      'c',
      6,
    );

    const [vieja, nueva] = cuerpoDeDistribucion(b).patrols;

    expect(vieja?.id).toBe('x1');
    expect(nueva).not.toHaveProperty('id');
    expect(nueva).toMatchObject({ number: 2, units: [{ label: 'A', members: ['c'] }] });
  });
});
