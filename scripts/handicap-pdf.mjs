/**
 * El documento «Hándicap v1: todas las cuentas» (`FE-94`): escribe
 * `packages/landing/public/handicap-v1.pdf`.
 *
 * **Los ejemplos salen del motor**, no están escritos a mano: con otros parámetros, el documento
 * cambia solo. Al final del archivo quedan anotados los parámetros con los que se hizo, y un test
 * (`handicap.test.tsx`) avisa si ya no son los vigentes.
 *
 * Usa el Chromium de Playwright, como `imagenes.mjs`: no hace falta otra dependencia.
 *
 * ```bash
 * pnpm --filter @bal/shared build && node scripts/handicap-pdf.mjs
 * ```
 *
 * Con `--html <ruta>` guarda además el HTML, para revisarlo en el navegador.
 */

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import {
  calcularHandicapV1,
  PARAMETROS_V1 as P,
  puntosDeAyuda,
} from '../packages/shared/dist/handicap/index.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const SALIDA = join(RAIZ, 'packages/landing/public/handicap-v1.pdf');
const MAX_KB = 1000;

const base64 = (ruta) => readFileSync(join(RAIZ, ruta)).toString('base64');
const FUENTES = 'packages/ui/node_modules/@fontsource-variable';
const LOGO = readFileSync(join(RAIZ, 'packages/ui/assets/liga.svg'), 'utf8').replace(
  /<!--[\s\S]*?-->/g,
  '',
);

// ── Números ──────────────────────────────────────────────────────────────────

/** Hasta `d` decimales, con coma. */
const num = (x, d = 2) =>
  (Math.round((x + Number.EPSILON) * 10 ** d) / 10 ** d)
    .toLocaleString('es-AR', { maximumFractionDigits: d, useGrouping: false })
    .replace('-', '−');
const pct = (x, d = 2) => `${num(x, d)}&nbsp;%`;
const signo = (x, d = 0) => (x > 0 ? `+${num(x, d)}` : num(x, d));
const suma = (xs) => xs.reduce((n, x) => n + x, 0);
const media = (xs) => suma(xs) / xs.length;

/** Las reglas 4 y 5 del documento, para los casos de un solo arquero. Más abajo se comprueba. */
function nivel(mu, xs, anterior = null) {
  const propios = xs.slice(-P.ventana);
  const calculado = (mu + suma(propios)) / (1 + propios.length);
  return anterior !== null && xs.length >= P.minimoDeFechas
    ? Math.max(calculado, anterior - P.topeDeSuba)
    : calculado;
}

// ── El ejemplo de punta a punta: cuatro arqueros, tres fechas previas y la de hoy ───────────────

const MAXIMOS = { campo: 108, '3d': 132 };
const MAXIMO = suma(Object.values(MAXIMOS));
const LIGA = [
  {
    id: 'ana',
    nombre: 'Ana',
    category: 'compuesto',
    puntos: [
      [80, 98],
      [83, 101],
      [78, 95],
      [82, 100],
    ],
  },
  {
    id: 'beto',
    nombre: 'Beto',
    category: 'compuesto',
    puntos: [
      [74, 90],
      [76, 94],
      [79, 92],
      [72, 91],
    ],
  },
  {
    id: 'dani',
    nombre: 'Dani',
    category: 'longbow',
    puntos: [
      [41, 66],
      [45, 62],
      [43, 70],
      [50, 75],
    ],
  },
  {
    id: 'eli',
    nombre: 'Eli',
    category: 'longbow',
    puntos: [
      [35, 55],
      [38, 60],
      [36, 58],
      [38, 57],
    ],
  },
];
const CATEGORIA = { compuesto: 'Compuesto', longbow: 'Longbow', raso: 'Raso' };

const participante = (a, campo, tresD) => ({
  participantId: a.id,
  archerId: a.id,
  firstName: a.nombre,
  lastName: a.nombre,
  category: a.category,
  status: 'activo',
  total: campo + tresD,
  byModality: { sala: 0, aire_libre: 0, campo, '3d': tresD },
});
const fecha = (i, maximos, participantes) => ({
  id: `f${i + 1}`,
  nombre: `Fecha ${i + 1}`,
  fecha: `2026-0${i + 1}-01T12:00:00.000Z`,
  maximos,
  participantes,
});

const FECHAS = [0, 1, 2, 3].map((i) =>
  fecha(
    i,
    MAXIMOS,
    LIGA.map((a) => participante(a, ...a.puntos[i])),
  ),
);
const previo = calcularHandicapV1(FECHAS.slice(0, 3));
const HOY = calcularHandicapV1(FECHAS).torneos[0];
const nivelesDe = (id) =>
  Object.fromEntries(
    previo.arqueros.find((a) => a.archerId === id).modalidades.map((m) => [m.modality, m]),
  );
const filaDe = (id) => HOY.filas.find((f) => f.archerId === id);

// La función de acá arriba y el motor dan lo mismo, y en el ejemplo no intervienen tope ni ajuste.
for (const a of LIGA) {
  for (const m of Object.values(nivelesDe(a.id))) {
    assert.ok(Math.abs(nivel(m.mediaDeCategoria, m.porcentajes) - m.nivel) < 1e-9);
    assert.equal(m.conTope, false);
  }
}
assert.ok(HOY.filas.every((f) => f.puesto !== null));

// ── El ejemplo del ajuste del día: nueve rasos y un recorrido difícil ────────────────────────────

const PREVIOS = [52, 58, 61, 55, 49, 63, 57, 60, 54];
const DIFICIL = [45, 53, 54, 50, 44, 55, 49, 55, 43];
const rasos = PREVIOS.map((_, i) => ({
  id: `r${i}`,
  nombre: `Arquero ${i + 1}`,
  category: 'raso',
}));
const conRasos = (i, xs) =>
  fecha(
    i,
    { campo: 200 },
    rasos.map((a, j) => participante(a, xs[j] * 2, 0)),
  );
const [difícil] = calcularHandicapV1([conRasos(0, PREVIOS), conRasos(1, DIFICIL)]).torneos;
const antesDelAjuste = calcularHandicapV1([conRasos(0, PREVIOS)]).arqueros;
const AJUSTE = difícil.ajustes.campo;
const DIFERENCIAS = rasos.map((a, i) => {
  const suNivel = antesDelAjuste.find((x) => x.archerId === a.id).modalidades[0].nivel;
  return { nombre: a.nombre, nivel: suNivel, hizo: DIFICIL[i], dif: DIFICIL[i] - suNivel };
});
const SUMA_DE_DIF = suma(DIFERENCIAS.map((d) => d.dif));
assert.ok(Math.abs(SUMA_DE_DIF / (DIFERENCIAS.length + P.contraccionDelAjuste) - AJUSTE) < 1e-9);

// ── MathML ───────────────────────────────────────────────────────────────────

const i = (x) => `<mi>${x}</mi>`;
const n = (x) => `<mn>${x}</mn>`;
const o = (x) => `<mo>${x}</mo>`;
const t = (x) => `<mtext>${x}</mtext>`;
const fila = (...xs) => `<mrow>${xs.join('')}</mrow>`;
const sub = (a, b) => `<msub>${a}${b}</msub>`;
const frac = (a, b) => `<mfrac>${a}${b}</mfrac>`;
const sumatoria = (abajo) => `<munder><mo>∑</mo>${abajo}</munder>`;
const paren = (...xs) => fila(o('('), ...xs, o(')'));
const formula = (...xs) => `<div class="formula"><math display="block">${fila(...xs)}</math></div>`;
const enLinea = (...xs) => `<math>${fila(...xs)}</math>`;
const am = fila(i('a'), o(','), i('m'));
const amt = fila(i('a'), o(','), i('m'), o(','), i('t'));
const mt = fila(i('m'), o(','), i('t'));
const cm = fila(i('c'), o(','), i('m'));
const at = fila(i('a'), o(','), i('t'));
const S = {
  P: sub(i('P'), amt),
  M: sub(i('M'), mt),
  Mt: sub(i('M'), i('t')),
  x: sub(i('x'), amt),
  y: sub(i('y'), amt),
  mu: sub(i('μ'), cm),
  n: sub(i('n'), am),
  L: sub(i('λ'), am),
  H: sub(i('H'), am),
  D: sub(i('δ'), mt),
  E: sub(i('E'), at),
  A: sub(i('A'), at),
  T: sub(i('T'), at),
  Pt: sub(i('P'), at),
};
const s = (k) => enLinea(S[k]);

// ── Piezas ───────────────────────────────────────────────────────────────────

/** `cols`: `[título, 'num' | '']`. */
const tabla = (cols, filas, pie = '') => `
  <figure class="tabla">
    <table>
      <thead><tr>${cols.map(([c, k]) => `<th class="${k ?? ''}">${c}</th>`).join('')}</tr></thead>
      <tbody>${filas
        .map(
          (f) =>
            `<tr>${f.map((c, j) => `<td class="${cols[j][1] ?? ''}">${c}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody>
    </table>
    ${pie ? `<figcaption>${pie}</figcaption>` : ''}
  </figure>`;
const nota = (html) => `<aside class="nota">${html}</aside>`;
const lista = (...xs) => `<ul>${xs.map((x) => `<li>${x}</li>`).join('')}</ul>`;

/**
 * Líneas con su nombre en la punta. La que importa va en verde; la de comparación, en gris y
 * punteada. `series`: `{ nombre, valores, principal, abajo }`.
 */
function lineas({ series, xs, titulo, ejeX, desde, hasta, paso }) {
  const [W, H, izq, der, arr, aba] = [640, 220, 40, 150, 12, 38];
  const px = (k) => izq + (k * (W - izq - der)) / (xs.length - 1);
  const py = (v) => arr + ((hasta - v) * (H - arr - aba)) / (hasta - desde);
  const marcas = [];
  for (let v = desde; v <= hasta; v += paso) marcas.push(v);
  return `<figure class="grafico">
    <p class="titulo">${titulo}</p>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${titulo}">
      ${marcas
        .map(
          (v) => `<line x1="${izq}" x2="${W - der}" y1="${py(v)}" y2="${py(v)}" class="guia"/>
      <text x="${izq - 8}" y="${py(v) + 3.5}" text-anchor="end">${num(v)}</text>`,
        )
        .join('')}
      ${xs.map((x, k) => `<text x="${px(k)}" y="${H - aba + 17}" text-anchor="middle">${x}</text>`).join('')}
      <text x="${(izq + W - der) / 2}" y="${H - 3}" text-anchor="middle">${ejeX}</text>
      ${[...series]
        .sort((a, b) => Number(a.principal ?? false) - Number(b.principal ?? false))
        .map(({ nombre, valores, principal, abajo }) => {
          const k = valores.length - 1;
          return `<g class="${principal ? 'principal' : 'otra'}">
        <polyline points="${valores.map((v, j) => `${px(j)},${py(v)}`).join(' ')}"/>
        ${valores.map((v, j) => `<circle cx="${px(j)}" cy="${py(v)}" r="4"/>`).join('')}
        <text x="${px(k) + 11}" y="${py(valores[k]) + (abajo ? 13 : -2)}" class="nombre">${nombre}</text>
      </g>`;
        })
        .join('')}
    </svg>
  </figure>`;
}

/** Barras verticales de una sola serie, con su valor arriba. */
function barras({ valores, xs, titulo, ejeX }) {
  const [W, H, arr, aba] = [640, 190, 22, 38];
  const paso = W / valores.length;
  const alto = (v) => (v * (H - arr - aba)) / 100;
  return `<figure class="grafico">
    <p class="titulo">${titulo}</p>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${titulo}">
      ${valores
        .map((v, k) => {
          const x = k * paso + paso / 2;
          const y = H - aba - alto(v);
          return `<path class="barra" d="M${x - 22} ${H - aba}V${y + 4}q0-4 4-4h36q4 0 4 4V${H - aba}z"/>
      <text x="${x}" y="${y - 6}" text-anchor="middle" class="nombre">${num(v, 0)} %</text>
      <text x="${x}" y="${H - aba + 17}" text-anchor="middle">${xs[k]}</text>`;
        })
        .join('')}
      <line x1="0" x2="${W}" y1="${H - aba}" y2="${H - aba}" class="eje"/>
      <text x="${W / 2}" y="${H - 3}" text-anchor="middle">${ejeX}</text>
    </svg>
  </figure>`;
}

// ── Las secciones ────────────────────────────────────────────────────────────

const ventana = Array.from({ length: P.ventana }, (_, k) => k + 1);
const ayudaDe = (maximo, esperado) => puntosDeAyuda(maximo, esperado, P);
const p100 = P.porcentajeDeAyuda;

const datos = () => `
  <p>La liga corre torneos multitarget: cada blanco del recorrido tiene su propia modalidad. De cada torneo publicado hacen falta dos cosas: los puntos que hizo cada arquero en cada modalidad y el máximo posible de esa modalidad. La app ya las guarda.</p>
  ${tabla(
    [['Símbolo'], ['Significado']],
    [
      [
        enLinea(i('a')),
        'Arquero, con la categoría en la que compitió. Con dos arcos hay dos historias separadas',
      ],
      [enLinea(i('c')), 'Categoría: compuesto, raso, longbow…'],
      [enLinea(i('m')), 'Modalidad del blanco: 18 m, aire libre, campo o 3D'],
      [enLinea(i('t')), 'Torneo publicado. También le decimos «fecha»'],
      [s('P'), 'Puntos que hizo el arquero en los blancos de esa modalidad'],
      [s('M'), 'Máximo posible de esa modalidad en ese torneo'],
      [s('x'), 'Porcentaje que hizo, de 0 a 100'],
      [s('D'), 'Ajuste del día: cuánto más fácil (+) o difícil (−) resultó esa modalidad'],
      [s('y'), 'Porcentaje ya ajustado. Es el que entra en el nivel'],
      [s('mu'), 'Media de la categoría en esa modalidad'],
      [s('n'), `Cuántas fechas propias entran en el nivel, ${P.ventana} como mucho`],
      [s('L'), 'Nivel del arquero en esa modalidad, de 0 a 100'],
      [s('H'), 'Hándicap del arquero en esa modalidad'],
      [`${s('E')}, ${s('A')}, ${s('T')}`, 'Puntos esperados, puntos de ayuda y total en un torneo'],
    ],
  )}
  <p>El máximo de una modalidad es la suma de flechas por el valor más alto de cada blanco: 6 por flecha en campo, 11 en 3D, y 10 en 18 m y aire libre. Seis blancos de campo a 3 flechas son 6 × 3 × 6 = 108 puntos. Seis de 3D a 2 flechas son 6 × 2 × 11 = 132.</p>
  <h3>Qué torneos y quiénes cuentan</h3>
  ${lista(
    'Los torneos <strong>publicados</strong> y no archivados, de todas las temporadas.',
    'Quienes participaron y sumaron puntos. No cuentan los ausentes ni quienes terminaron con 0.',
    'Cada torneo usa <strong>sólo los anteriores</strong>. Publicar uno nuevo no cambia las tablas viejas. Si dos son del mismo día, el orden es siempre el mismo.',
  )}
  ${nota('<strong>Por qué no cuentan los ceros.</strong> Quien se anotó y no tiró figura con todas las flechas en M. Si ese 0 entrara, en la fecha siguiente recibiría una ayuda enorme y además bajaría la media de su categoría.')}`;

const porcentaje = () => {
  const [campo, tresD] = LIGA[2].puntos[0];
  return `
  <p>Los torneos tienen distinto recorrido y distinto máximo, así que los puntos no se comparan directamente. Se comparan los porcentajes:</p>
  ${formula(S.x, o('='), n(100), o('·'), frac(S.P, S.M))}
  <p>Se calcula por modalidad. Si alguien hizo ${campo} de ${MAXIMOS.campo} en campo y ${tresD} de ${MAXIMOS['3d']} en 3D, sus porcentajes son ${pct((100 * campo) / MAXIMOS.campo)} y ${pct((100 * tresD) / MAXIMOS['3d'])}.</p>
  <p>El cálculo usa todos los decimales. En este documento se muestran hasta dos: si rehacés una cuenta con los números impresos, el último decimal puede variar.</p>`;
};

const mediaDeCategoria = () => {
  const dos = LIGA.filter((a) => a.category === 'compuesto');
  const proms = dos.map((a) => media(nivelesDe(a.id).campo.porcentajes));
  return `
  <p>Con una sola fecha se sabe poco de un arquero. Por eso el nivel arranca desde lo que hace, en promedio, la gente de su categoría. Primero se promedia a cada arquero y después se promedian esos promedios:</p>
  ${formula(
    S.mu,
    o('='),
    frac(n(1), sub(i('N'), cm)),
    sumatoria(fila(i('a'), o('∈'), i('c'))),
    sub(`<mover>${i('y')}<mo>¯</mo></mover>`, am),
  )}
  <p>${enLinea(sub(i('N'), cm))} es la cantidad de arqueros de la categoría que tiraron la modalidad, y ${enLinea(sub(`<mover>${i('y')}<mo>¯</mo></mover>`, am))} el promedio de las últimas ${P.ventana} fechas de cada uno. Así todos pesan igual: quien vino a seis fechas no pesa seis veces más que quien vino a una.</p>
  <p><strong>Ejemplo.</strong> En compuesto, ${dos.map((a, k) => `${a.nombre} promedia ${pct(proms[k])}`).join(' y ')} en campo. La media de la categoría es (${proms.map((x) => num(x)).join(' + ')}) / 2 = <strong>${pct(media(proms))}</strong>.</p>
  <p>Se recalcula después de cada torneo, así que tu nivel puede moverse apenas aunque no hayas ido.</p>`;
};

const elNivel = () => `
  <p>El nivel es un promedio común. Entran tus últimas ${P.ventana} fechas en esa modalidad y una «fecha extra», que es la media de tu categoría:</p>
  ${formula(
    S.L,
    o('='),
    frac(fila(S.mu, o('+'), sumatoria(t(`últimas ${P.ventana}`)), S.y), fila(n(1), o('+'), S.n)),
  )}
  <p><strong>Ejemplo.</strong> La media de la categoría es 39 y el arquero hizo 38, 42 y 40. Su nivel es (39 + 38 + 42 + 40) / 4 = <strong>${num(nivel(39, [38, 42, 40]))}</strong>.</p>
  <h3>Cuánto pesa lo tuyo</h3>
  <p>De los ${enLinea(n(1), o('+'), S.n)} números que se promedian, ${s('n')} son tuyos. Tu parte del nivel es:</p>
  ${formula(t('peso de lo propio'), o('='), frac(S.n, fila(n(1), o('+'), S.n)))}
  ${barras({
    titulo: 'Qué parte del nivel sale de tus propias fechas',
    ejeX: 'fechas tuyas en la modalidad',
    xs: ventana.map((k) => (k === P.ventana ? `${k} o más` : k)),
    valores: ventana.map((k) => (100 * k) / (k + 1)),
  })}
  <p>Con una fecha, la mitad del nivel es tuya y la otra mitad de tu categoría. Desde la sexta, lo tuyo es el ${num((100 * P.ventana) / (P.ventana + 1), 0)}&nbsp;%.</p>
  <h3>Si todavía no la tiraste</h3>
  ${lista(
    `Si alguien de tu categoría la tiró, tu nivel es la media de la categoría: ${enLinea(S.L, o('='), S.mu)}.`,
    'Si nadie de tu categoría la tiró, se usa el promedio de tus niveles en las otras modalidades.',
    'Si tampoco hay otras, no hay puntaje esperado ni ayuda. Pasa sólo en las primeras fechas.',
  )}`;

const elTope = () => {
  const antes = nivel(80, Array(5).fill(70));
  const calculado = (80 + 5 * 70 + 40) / 7;
  return `
  <p>Desde tu fecha ${P.minimoDeFechas}, el nivel de una modalidad no puede bajar más de ${P.topeDeSuba} puntos por torneo publicado. Dicho al revés: el hándicap no puede subir más de ${P.topeDeSuba}.</p>
  ${formula(
    sub(i('λ'), t('nuevo')),
    o('='),
    i('máx'),
    paren(sub(i('λ'), t('calculado')), o(','), sub(i('λ'), t('anterior')), o('−'), n(P.topeDeSuba)),
  )}
  <p>Protege de dos cosas: un día muy malo y tirar mal a propósito para recibir más ayuda. Para mejorar no hay tope: si el nivel sube, sube entero. Tampoco se aplica la primera vez que alguien de tu categoría tira una modalidad, porque no hay un nivel anterior.</p>
  <p><strong>Ejemplo.</strong> Compuesto con media de categoría 80 y cinco fechas a 70. Su nivel es ${num(antes)}. Si en la próxima hace 40, la cuenta daría ${num(calculado)}, pero queda en ${num(antes)} − ${P.topeDeSuba} = <strong>${num(antes - P.topeDeSuba)}</strong>.</p>`;
};

const elAjuste = () => `
  <p>Un recorrido difícil, o un día de viento, le baja el porcentaje a todos. Eso no quiere decir que hayan empeorado. Para separar una cosa de la otra se compara lo que hizo cada uno con su nivel previo, y se promedia:</p>
  ${formula(
    S.D,
    o('='),
    frac(
      fila(sumatoria(i('a')), paren(S.x, o('−'), S.L)),
      fila(sub(i('k'), mt), o('+'), n(P.contraccionDelAjuste)),
    ),
    o('&emsp;'),
    S.y,
    o('='),
    S.x,
    o('−'),
    S.D,
  )}
  <p>${enLinea(sub(i('k'), mt))} es la cantidad de arqueros que <strong>ya habían tirado</strong> esa modalidad. Los demás no entran, porque todavía no tienen con qué compararse.</p>
  ${lista(
    `Con menos de ${P.minimoParaAjuste} arqueros no se ajusta: ${enLinea(S.D, o('='), n(0))}. Con pocos, un par de días buenos parecería un recorrido fácil.`,
    `El ${P.contraccionDelAjuste} que se suma abajo achica el ajuste. Con ${P.minimoParaAjuste} arqueros se aplica el ${num((100 * P.minimoParaAjuste) / (P.minimoParaAjuste + P.contraccionDelAjuste), 0)}&nbsp;% de lo medido; con 20, el ${num(2000 / (20 + P.contraccionDelAjuste), 0)}&nbsp;%.`,
    'Es un solo número por modalidad, igual para todos. No cambia quién le ganó a quién ese día.',
    'El resultado queda siempre entre 0 y 100.',
  )}
  <p><strong>Ejemplo.</strong> Nueve rasos con una fecha previa tiran un recorrido de campo difícil:</p>
  ${tabla(
    [
      ['Arquero'],
      ['Nivel previo', 'num'],
      ['Hizo', 'num'],
      ['Diferencia', 'num'],
      ['Ajustado', 'num'],
    ],
    DIFERENCIAS.map((d) => [
      d.nombre,
      num(d.nivel),
      num(d.hizo),
      signo(d.dif, 2),
      num(d.hizo - AJUSTE),
    ]),
    `Suma de las diferencias: ${signo(SUMA_DE_DIF, 2)}. Ajuste: ${signo(SUMA_DE_DIF, 2)} / (${DIFERENCIAS.length} + ${P.contraccionDelAjuste}) = <strong>${signo(AJUSTE, 2)}</strong>. Restar un número negativo suma: a todos se les reconocen ${num(-AJUSTE)} puntos.`,
  )}
  ${nota('El ajuste se aplica <strong>después</strong> de armar la tabla de esa fecha, y cambia sólo lo que entra en los niveles que vienen.')}`;

const elHandicap = () => {
  const d = nivelesDe('dani');
  const general = previo.arqueros.find((a) => a.archerId === 'dani').handicap;
  return `
  <p>El hándicap de una modalidad es lo que le falta al nivel para llegar a 100:</p>
  ${formula(S.H, o('='), n(100), o('−'), S.L)}
  <p><strong>Más bajo es mejor.</strong> Con nivel 40, el hándicap es 60.</p>
  <h3>El hándicap general</h3>
  <p>Es un solo número para la lista y la ficha. Cada modalidad pesa según los puntos que tuvo en el último torneo publicado (${enLinea(i('u'))}):</p>
  ${formula(
    sub(i('H'), i('a')),
    o('='),
    sumatoria(i('m')),
    frac(sub(i('M'), fila(i('m'), o(','), i('u'))), sub(i('M'), i('u'))),
    o('·'),
    S.H,
  )}
  <p><strong>Ejemplo.</strong> Dani tiene hándicap ${num(d.campo.handicap)} en campo y ${num(d['3d'].handicap)} en 3D. En el último torneo hubo ${MAXIMOS.campo} puntos de campo y ${MAXIMOS['3d']} de 3D, sobre ${MAXIMO}: ${MAXIMOS.campo}/${MAXIMO} × ${num(d.campo.handicap)} + ${MAXIMOS['3d']}/${MAXIMO} × ${num(d['3d'].handicap)} = <strong>${num(general, 1)}</strong>. En la web se ve sin decimales: <strong>${Math.round(general)}</strong>.</p>
  ${nota('El general sirve para mirar. <strong>Para competir no se usa:</strong> cada torneo aplica el nivel de cada modalidad a su propio recorrido, como muestra la sección que sigue.')}`;
};

const laAyuda = () => {
  const casos = [
    ['Longbow', 108, 122],
    ['Compuesto', 185, 192],
  ].map(([quien, e, hizo]) => ({
    quien,
    e,
    hizo,
    a: ayudaDe(240, e),
  }));
  return `
  <h3>Los puntos esperados</h3>
  <p>Se aplica el nivel de cada modalidad a los puntos en juego ese día, y se suma. El resultado se redondea al entero:</p>
  ${formula(S.E, o('='), i('redondeo'), paren(sumatoria(i('m')), frac(fila(S.L, o('·'), S.M), n(100))))}
  <h3>Los puntos de ayuda</h3>
  <p>Son ${p100} de cada 100 puntos de los que faltan entre lo esperado y el máximo del torneo (${s('Mt')}). Los decimales se descartan, y eso es lo que indican los corchetes:</p>
  ${formula(S.A, o('='), o('⌊'), frac(n(p100), n(100)), o('·'), paren(S.Mt, o('−'), S.E), o('⌋'))}
  <p>Se usa el esperado <em>ya redondeado</em>, el mismo que se ve en la web. Así la cuenta se puede rehacer con una calculadora.</p>
  <h3>El total</h3>
  ${formula(S.T, o('='), S.Pt, o('+'), S.A)}
  <p>Gana el total más alto. Si dos empatan, comparten el puesto. Escuela e Iniciación tienen su propia tabla.</p>
  <h3>Por qué ${p100} y no 100</h3>
  <p>Llamemos ${enLinea(i('d'))} a la diferencia entre lo que hiciste y lo que se esperaba. Si se reemplaza en la fórmula, sin contar los redondeos:</p>
  ${formula(
    S.T,
    o('='),
    i('d'),
    o('+'),
    n(num(p100 / 100)),
    o('·'),
    S.Mt,
    o('+'),
    n(num(1 - p100 / 100)),
    o('·'),
    S.E,
  )}
  <p>El término del medio es igual para todos. Entonces deciden dos cosas: cuánto superaste lo esperado, y una ventaja de ${num(100 - p100, 0)} cada 100 puntos esperados para quien hace más puntos. Con 100, esa ventaja desaparece y ganan demasiado seguido quienes hacen menos puntos, porque sus resultados varían más de una fecha a otra. La sección 12 tiene los números.</p>
  ${tabla(
    [
      ['Sobre 240 puntos'],
      ['Esperado', 'num'],
      ['Hizo', 'num'],
      ['Diferencia', 'num'],
      ['Ayuda', 'num'],
      ['Total', 'num'],
    ],
    casos.map((c) => [
      c.quien,
      c.e,
      c.hizo,
      signo(c.hizo - c.e),
      c.a,
      `<strong>${c.hizo + c.a}</strong>`,
    ]),
    'El longbow superó lo esperado por el doble, y aun así el compuesto queda arriba por un punto. Es la ventaja de la que habla el párrafo anterior.',
  )}`;
};

const condiciones = () => {
  const casos = [
    ['108 de campo y 132 de 3D', '3D', 132, 240],
    ['108 de campo y 132 de 3D', 'Campo', 108, 240],
    ['30 de 18 m, 108 de campo y 132 de 3D', 'Campo y 3D', 240, 270],
    ['30 de 18 m, 108 de campo y 132 de 3D', '3D', 132, 270],
  ];
  return `
  <h3>Para tener hándicap en una modalidad</h3>
  <p>Hace falta haber tirado al menos una fecha con blancos de esa modalidad. Hasta entonces se usa la media de tu categoría para calcular lo esperado, y la web dice «Todavía no tiró» en lugar de mostrar ese número como tuyo.</p>
  <h3>Para tener puesto en una fecha</h3>
  <p>Hacen falta las dos condiciones:</p>
  ${lista(
    `<strong>${P.minimoDeFechas} fechas previas</strong> en la misma categoría.`,
    `Que las modalidades que ya tiraste sumen al menos el <strong>${P.minimoDelRecorrido}&nbsp;%</strong> de los puntos de ese torneo:`,
  )}
  ${formula(
    frac(fila(sumatoria(t('ya tiradas')), S.M), S.Mt),
    o('≥'),
    frac(n(P.minimoDelRecorrido), n(100)),
  )}
  ${tabla(
    [['Puntos del torneo'], ['Ya tiró'], ['Parte', 'num'], ['¿Tiene puesto?']],
    casos.map(([torneo, tiro, suyos, total]) => {
      const parte = (100 * suyos) / total;
      return [
        torneo,
        tiro,
        `${suyos} de ${total} = ${pct(parte, 1)}`,
        parte >= P.minimoDelRecorrido ? '<strong>Sí</strong>' : 'Todavía no',
      ];
    }),
    `Con ${P.minimoDeFechas} fechas previas o más en todos los casos.`,
  )}
  <p>Sin la segunda condición, alguien que sólo tiró en sala competiría en un recorrido de campo con la media de su categoría y ningún dato suyo. Se pide una parte, y no todas las modalidades, para que un blanco suelto de una modalidad poco común no deje a nadie afuera.</p>
  <p>A quien no llega se le muestran igual lo esperado, la ayuda y el total, al final y sin puesto. La fecha ya cuenta para la próxima. Ninguna de las dos condiciones cambia la ayuda de nadie.</p>`;
};

const ejemplo = () => {
  const d = nivelesDe('dani');
  const f = filaDe('dani');
  const crudo = suma(Object.keys(MAXIMOS).map((m) => (d[m].nivel * MAXIMOS[m]) / 100));
  const longbows = LIGA.filter((a) => a.category === 'longbow');
  const proms = (m) => longbows.map((a) => media(nivelesDe(a.id)[m].porcentajes));
  const cuentaDelNivel = (m) =>
    `(${[d[m].mediaDeCategoria, ...d[m].porcentajes].map((x) => num(x)).join(' + ')}) / ${1 + d[m].porcentajes.length} = <strong>${num(d[m].nivel)}</strong>`;
  const hoy = LIGA[2].puntos[3];
  return `
  <p>Cuatro arqueros con tres fechas cada uno. Los cuatro torneos tienen el mismo recorrido: ${MAXIMOS.campo} puntos de campo y ${MAXIMOS['3d']} de 3D. Los nombres y los puntajes son inventados.</p>
  ${tabla(
    [['Arquero'], ['Categoría'], ...[1, 2, 3].map((k) => [`Fecha ${k}`, 'num']), ['Hoy', 'num']],
    LIGA.map((a) => [
      a.nombre,
      CATEGORIA[a.category],
      ...a.puntos.map(([c, t3]) => `${c} + ${t3}`),
    ]),
    'Puntos de campo + puntos de 3D.',
  )}
  <p>Seguimos a <strong>Dani</strong>:</p>
  <ol>
    <li><strong>Sus porcentajes.</strong> En campo, ${LIGA[2].puntos
      .slice(0, 3)
      .map(([c]) => `${c}/${MAXIMOS.campo}`)
      .join(', ')}: ${d.campo.porcentajes.map((x) => num(x)).join(', ')}. En 3D, ${LIGA[2].puntos
      .slice(0, 3)
      .map(([, x]) => `${x}/${MAXIMOS['3d']}`)
      .join(', ')}: ${d['3d'].porcentajes.map((x) => num(x)).join(', ')}.</li>
    <li><strong>El ajuste del día.</strong> Son cuatro arqueros y hacen falta ${P.minimoParaAjuste}: no hay ajuste.</li>
    <li><strong>La media de longbow.</strong> En campo, (${proms('campo')
      .map((x) => num(x))
      .join(' + ')}) / 2 = ${num(d.campo.mediaDeCategoria)}. En 3D, (${proms('3d')
      .map((x) => num(x))
      .join(' + ')}) / 2 = ${num(d['3d'].mediaDeCategoria)}.</li>
    <li><strong>Su nivel.</strong> En campo, ${cuentaDelNivel('campo')}. En 3D, ${cuentaDelNivel('3d')}.</li>
    <li><strong>Lo esperado.</strong> ${num(d.campo.nivel)}&nbsp;% de ${MAXIMOS.campo} + ${num(d['3d'].nivel)}&nbsp;% de ${MAXIMOS['3d']} = ${num(crudo)}, que se redondea a <strong>${f.esperado}</strong>.</li>
    <li><strong>La ayuda.</strong> ${p100}&nbsp;% de (${MAXIMO} − ${f.esperado}) = ${num((p100 * (MAXIMO - f.esperado)) / 100)}. Sin decimales, <strong>${f.ayuda}</strong>.</li>
    <li><strong>El total.</strong> Hoy hizo ${hoy[0]} + ${hoy[1]} = ${f.hizo}. Con la ayuda, ${f.hizo} + ${f.ayuda} = <strong>${f.total}</strong>.</li>
  </ol>
  <p>La misma cuenta para los cuatro da la tabla de hoy:</p>
  ${tabla(
    [
      ['Puesto', 'num'],
      ['Arquero'],
      ['Esperado', 'num'],
      ['Hizo', 'num'],
      ['Diferencia', 'num'],
      ['Ayuda', 'num'],
      ['Total', 'num'],
    ],
    HOY.filas.map((x) => [
      x.puesto,
      x.firstName,
      x.esperado,
      x.hizo,
      signo(x.diferencia),
      x.ayuda,
      `<strong>${x.total}</strong>`,
    ]),
  )}`;
};

const situaciones = () => {
  const raso = ventana.map((k) => nivel(58, Array(k).fill(75)));
  const formado = nivel(80, Array(5).fill(70));
  const malDia = nivel(80, [...Array(5).fill(70), 60], formado);
  const estable = nivel(80, Array(6).fill(70));
  const aProposito = nivel(80, [...Array(6).fill(70), 30], estable);
  const mejora = Array.from({ length: 8 }, (_, k) => 50 + 3 * k);
  const detras = mejora.map((_, k) => nivel(48, mejora.slice(0, k + 1)));
  const solo3d = nivel(64, Array(6).fill(72));
  const mezclas = [
    ['2 de campo + 14 de 3D', 36, 308],
    ['12 de campo + 4 de 3D', 216, 88],
  ].map(([texto, campo, tresD]) => {
    const esperado = Math.round((55 * campo + 75 * tresD) / 100);
    return [texto, campo, tresD, campo + tresD, esperado, ayudaDe(campo + tresD, esperado)];
  });
  return `
  <p>Cada caso aplica las fórmulas anteriores a un solo arquero, sin ajuste del día y con la media de la categoría fija.</p>
  <h3>Un primer día excepcional</h3>
  <p>Raso con media de categoría 58. Hace 75 en su primera fecha y lo repite en todas. La primera vez queda a mitad de camino, y se acerca a 75 a medida que lo confirma:</p>
  ${tabla(
    [['Fechas'], ...ventana.map((k) => [`${k}`, 'num'])],
    [
      ['Nivel', ...raso.map((x) => num(x, 1))],
      ['Hándicap', ...raso.map((x) => num(100 - x, 1))],
    ],
  )}
  <h3>Un mal día</h3>
  <p>Compuesto con media 80 y cinco fechas a 70: nivel ${num(formado, 1)}. Un día hace 60 y pasa a ${num(malDia, 1)}. Su hándicap sube ${num(formado - malDia, 1)}, de ${num(100 - formado, 1)} a ${num(100 - malDia, 1)}. Un mal día se nota poco.</p>
  <h3>Tirar mal a propósito</h3>
  <p>El mismo arquero, con seis fechas a 70 y nivel ${num(estable, 1)}, hace 30 en todo el recorrido. Sin el tope bajaría a ${num(nivel(80, [...Array(6).fill(70), 30]), 1)}; con el tope queda en ${num(aProposito, 1)}. En un torneo de 240 puntos eso le da unos ${num((p100 / 100) * 240 * ((estable - aProposito) / 100), 1)} puntos más de ayuda en la fecha siguiente. A cambio, perdió una fecha entera.</p>
  <h3>Una sola modalidad</h3>
  <p>Raso con seis fechas, todas de 3D, a 72. Con media de categoría 64, su nivel en 3D es ${num(solo3d, 1)}. En campo usa la media de su categoría hasta que lo tire. En un torneo con 108 puntos de campo y 132 de 3D tiene puesto (${pct((100 * 132) / 240, 0)} ya tirado). En uno de campo solo, todavía no.</p>
  <h3>Faltar a fechas</h3>
  <p>No hay castigo ni vencimiento: las últimas ${P.ventana} fechas son las últimas ${P.ventana} que tiraste, aunque sean de la temporada pasada. Lo único que se mueve es la media de tu categoría, y poco.</p>
  <h3>Mejorar rápido</h3>
  <p>Longbow con media 48 que mejora 3 puntos por fecha. El nivel es un promedio, y un promedio siempre va detrás de quien mejora:</p>
  ${lineas({
    titulo: 'Porcentaje de cada fecha y nivel después de esa fecha',
    ejeX: 'fecha',
    xs: mejora.map((_, k) => k + 1),
    desde: 45,
    hasta: 75,
    paso: 10,
    series: [
      { nombre: 'Lo que hace', valores: mejora },
      { nombre: 'Su nivel', valores: detras, principal: true },
    ],
  })}
  <p>En la fecha 8 hace ${mejora.at(-1)} y su nivel es ${num(detras.at(-1), 1)}. Recibe más ayuda de la que le corresponde. En las categorías senior es pasajero, pero en Escuela e Iniciación pasa todo el tiempo: por eso compiten en una tabla aparte.</p>
  <h3>El mismo arquero, otro recorrido</h3>
  <p>Con hándicap 45 en campo y 25 en 3D, la ayuda depende de qué se tira ese día:</p>
  ${tabla(
    [
      ['Blancos'],
      ['Máx. campo', 'num'],
      ['Máx. 3D', 'num'],
      ['Total', 'num'],
      ['Esperado', 'num'],
      ['Ayuda', 'num'],
    ],
    mezclas.map((f) => f.map((x, k) => (k === 5 ? `<strong>${x}</strong>` : x))),
    'Con más campo, que es donde le va peor, recibe más ayuda aunque haya menos puntos en juego.',
  )}
  <h3>Cambiar de arco</h3>
  <p>El hándicap es de un arquero <em>en una categoría</em>. Con un arco de otra categoría se empieza de nuevo, desde la media de esa categoría. La historia anterior no se pierde: si volvés, sigue donde estaba.</p>`;
};

const validacion = () => `
  <p>Antes de elegir esta cuenta se simularon 400 ligas de 8 fechas, con 23 arqueros, 75&nbsp;% de asistencia y un recorrido real de la liga. Los puntajes se generaron con un modelo de dispersión de flechas que no usa estas fórmulas, para no favorecerlas.</p>
  <h3>¿Predice bien?</h3>
  <p>Error típico al predecir el puntaje de un arquero sobre 240 puntos, sin contar lo que el día le cambió a todos por igual:</p>
  ${tabla(
    [['Forma de calcular'], ['Error, en puntos', 'num']],
    [
      ['<strong>Promedio de las últimas 6 fechas (esta)</strong>', '<strong>8,8</strong>'],
      ['Primera propuesta', '9,0'],
      ['Promedio de las últimas 3', '9,5'],
      ['Mejores resultados, como en el golf', '9,9'],
      ['Sólo la media de la categoría', '15,5'],
    ],
  )}
  ${lineas({
    titulo: 'Error en puntos según las fechas previas del arquero',
    ejeX: 'fechas previas',
    xs: [1, 2, 3, 4, 5, '6 o más'],
    desde: 6,
    hasta: 16,
    paso: 2,
    series: [
      { nombre: 'Esta cuenta', valores: [13.8, 10.9, 9.3, 8.4, 7.7, 7.4], principal: true },
      { nombre: 'Primera propuesta', valores: [14.8, 11.2, 9.5, 8.6, 7.9, 7.3], abajo: true },
    ],
  })}
  <p>Las dos son igual de precisas. El error cae rápido hasta la tercera fecha, y por eso se piden ${P.minimoDeFechas} para tener puesto.</p>
  <h3>¿Es parejo?</h3>
  <p>Con una ayuda justa, cada grupo gana en proporción a cuántos son:</p>
  ${tabla(
    [
      ['Porcentaje de victorias'],
      ['Compuesto', 'num'],
      ['Raso y recurvo', 'num'],
      ['Longbow, Escuela e Iniciación', 'num'],
    ],
    [
      [
        '<strong>Inscriptos</strong>',
        '<strong>22</strong>',
        '<strong>31</strong>',
        '<strong>48</strong>',
      ],
      ['Con ayuda de 100 %', 8, 29, 63],
      ['Con ayuda de 90 %', 16, 31, 53],
      ['Con ayuda de 85 %', 23, 32, 45],
      ['Con ayuda de 80 %', 29, 32, 39],
    ],
    'Todos en una misma tabla. La suma puede no dar 100 por el redondeo.',
  )}
  ${tabla(
    [
      ['Sólo categorías senior'],
      ['Compuesto', 'num'],
      ['Raso y recurvo', 'num'],
      ['Longbow', 'num'],
    ],
    [
      [
        '<strong>Inscriptos</strong>',
        '<strong>33</strong>',
        '<strong>47</strong>',
        '<strong>20</strong>',
      ],
      ['Victorias con ayuda de 90 %', 30, 46, 24],
    ],
    'Con Escuela e Iniciación en su propia tabla, 90 % queda muy cerca de lo justo.',
  )}`;

const parametros = () => `
  <p>Todos los números que se eligieron, en un solo lugar. Cambiar uno cambia los resultados de todas las fechas.</p>
  ${tabla(
    [['Parámetro'], ['Valor', 'num'], ['Por qué']],
    [
      ['Fechas que entran en el nivel', P.ventana, 'Con 3 el error sube de 8,8 a 9,5'],
      ['Fechas para tener puesto', P.minimoDeFechas, 'El error cae rápido hasta la tercera'],
      [
        'Parte del recorrido ya tirada',
        `${P.minimoDelRecorrido} %`,
        'Que lo esperado salga, al menos por mitades, de datos propios',
      ],
      [
        'Parte que se da como ayuda',
        `${P.porcentajeDeAyuda} %`,
        'Entre las categorías senior queda muy cerca de lo justo',
      ],
      [
        'Tope de suba por torneo',
        `${P.topeDeSuba} puntos`,
        'Frena los abusos casi sin perder precisión: el error pasa de 8,8 a 8,9',
      ],
      ['Arqueros para ajustar el día', P.minimoParaAjuste, 'El mismo mínimo que usa el golf'],
      [
        'Achique del ajuste',
        P.contraccionDelAjuste,
        'Con pocos arqueros, el ajuste medido es menos confiable',
      ],
    ],
  )}`;

const limitaciones = () =>
  lista(
    '<strong>Hay pocos datos reales.</strong> La simulación se calibró con un solo torneo de campo y 3D. Los números se van a revisar cuando haya más fechas.',
    '<strong>18 m y aire libre no se simularon,</strong> porque la liga todavía no los había tirado.',
    '<strong>Categorías chicas.</strong> Con uno o dos arqueros, la media de la categoría depende mucho de cada uno.',
    '<strong>Va detrás de quien mejora,</strong> como cualquier promedio.',
    '<strong>El ajuste del día supone</strong> que la dificultad afecta a todos por igual. El viento, por ejemplo, puede pesar más en unos arcos que en otros.',
    '<strong>Es una versión en prueba.</strong> No da premios y no cambia el ranking de la liga.',
  );

const cambios = () => `
  <p>La idea es la misma: un hándicap por modalidad, que parte de la media de la categoría y se suma como puntos de ayuda. Cambió la cuenta.</p>
  ${tabla(
    [['Tema'], ['Primera propuesta'], ['Hándicap v1']],
    [
      ['Nivel', 'Mínimos cuadrados en 15 pasadas, con pesos según la varianza', 'Un promedio'],
      ['Dificultad', 'Por blanco y por estaca', 'Por modalidad y por fecha'],
      ['Datos', 'Todas las flechas', 'Un total por modalidad'],
      ['Fechas viejas', 'Se recalculan con cada torneo', 'No cambian'],
      ['Con pocos datos', 'Porcentaje de confianza', 'Cantidad de fechas y modalidades ya tiradas'],
      [
        'Tirar mal a propósito',
        'Sin límite automático',
        `No sube más de ${P.topeDeSuba} por torneo`,
      ],
      ['Ayuda', '90 % de lo que falta', `${P.porcentajeDeAyuda} % de lo que falta`],
      ['¿Se puede rehacer a mano?', 'No', 'Sí'],
    ],
  )}
  <h3>Referencias</h3>
  ${lista(
    'USGA y R&amp;A, <em>Rules of Handicapping</em> (World Handicap System): ajuste por las condiciones del día, tope de suba y porcentaje de hándicap.',
    'NFAA, <em>Constitution and By-Laws</em>, Handicap System: 80 % de la diferencia y fechas recientes.',
    'USBC, reglas de hándicap de bowling: porcentaje de la diferencia con un puntaje base.',
    'Archery GB, esquema de hándicap: modelo físico de dispersión. Necesita la distancia de cada blanco, que hoy no se registra.',
  )}`;

const SECCIONES = [
  ['Datos y notación', datos],
  ['El porcentaje de una fecha', porcentaje],
  ['La media de la categoría', mediaDeCategoria],
  ['El nivel', elNivel],
  ['El tope', elTope],
  ['El ajuste del día', elAjuste],
  ['El hándicap', elHandicap],
  ['Esperado, ayuda y total', laAyuda],
  ['Qué hace falta', condiciones],
  ['Un ejemplo de punta a punta', ejemplo],
  ['Situaciones típicas', situaciones],
  ['Cómo se probó', validacion],
  ['Parámetros', parametros],
  ['Limitaciones', limitaciones],
  ['Qué cambió desde la primera propuesta', cambios],
];

// ── El documento ─────────────────────────────────────────────────────────────

const CSS = `
@font-face { font-family: Archivo; src: url(data:font/woff2;base64,${base64(`${FUENTES}/archivo/files/archivo-latin-wdth-normal.woff2`)}); font-weight: 100 900; font-stretch: 62% 125%; }
@font-face { font-family: Mono; src: url(data:font/woff2;base64,${base64(`${FUENTES}/martian-mono/files/martian-mono-latin-wdth-normal.woff2`)}); font-weight: 100 800; font-stretch: 75% 112.5%; }
:root { --ink: #171a18; --muted: #4f5b53; --line: #d8e0d9; --suave: #ecf1ec; --nock: #00b85c; --nock-text: #00682f; --nock-soft: #dcf3e4; --monte: #06351d; --anillo: #145868; --monte-ink: #f4faf6; --monte-muted: #aecdb9; }
@page {
  size: A4; margin: 24mm 20mm 20mm;
  @top-left { content: 'LIGA BAHIENSE DE ARQUERÍA'; font: 600 6.5pt Mono; letter-spacing: .06em; color: #4f5b53; }
  @top-right { content: 'HÁNDICAP V1'; font: 600 6.5pt Mono; letter-spacing: .06em; color: #4f5b53; }
  @bottom-left { content: 'Todas las cuentas'; font: 400 6.5pt Mono; color: #4f5b53; }
  @bottom-right { content: counter(page); font: 600 7.5pt Mono; color: #171a18; }
}
@page :first { margin: 0; @top-left { content: none } @top-right { content: none } @bottom-left { content: none } @bottom-right { content: none } }
* { box-sizing: border-box; margin: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font: 400 10pt/1.5 Archivo, sans-serif; color: var(--ink); }
.portada { height: 296mm; display: flex; flex-direction: column; break-after: page; }
.banda { position: relative; overflow: hidden; background: var(--monte); color: var(--monte-ink); height: 150mm; padding: 20mm; display: flex; flex-direction: column; justify-content: space-between; }
.banda > * { position: relative; }
.banda .anillos { position: absolute; right: -66mm; top: -6mm; width: 162mm; height: 162mm; }
.marca { display: flex; align-items: center; gap: 4mm; font: 600 8pt/1.5 Mono; letter-spacing: .04em; }
.marca svg { width: 15mm; height: 15mm; }
.marca span { display: block; color: var(--monte-muted); font-weight: 400; }
h1 { font: 800 37pt/1.04 Archivo; font-stretch: 125%; letter-spacing: -.01em; max-width: 130mm; text-wrap: balance; }
h1::after { content: ''; display: block; width: 24mm; height: 2mm; background: var(--nock); margin: 7mm 0 5mm; }
.bajada { font-size: 13pt; line-height: 1.4; color: var(--monte-muted); max-width: 92mm; }
.resumen { flex: 1; padding: 12mm 20mm 14mm; display: grid; grid-template-columns: 1fr 1fr; gap: 12mm; }
.resumen h2 { font-size: 13pt; margin: 0 0 3mm; padding: 0; }
.resumen p { margin-bottom: 2.5mm; }
.resumen ol { padding: 0; list-style: none; counter-reset: s; }
.resumen li { counter-increment: s; margin: 0; line-height: 1.68; }
.resumen li a { color: inherit; text-decoration: none; display: flex; gap: 3mm; }
.resumen li a::before { content: counter(s); font: 600 8pt/1 Mono; color: var(--nock-text); width: 6mm; flex: none; text-align: right; align-self: center; }
.resumen .cuando { font: 400 7pt/1.5 Mono; color: var(--muted); margin-top: 6mm; }
h2 { font: 700 17pt/1.2 Archivo; font-stretch: 118%; margin: 11mm 0 3.5mm; break-after: avoid; }
h2 .nro { color: var(--nock-text); margin-right: 2.5mm; }
main > section:first-child h2 { margin-top: 0; }
p:has(+ .formula), p:has(+ figure) { break-after: avoid; break-inside: avoid; }
h3 { font: 650 11.5pt/1.3 Archivo; margin: 5.5mm 0 1.5mm; break-after: avoid; }
p { margin-bottom: 2.6mm; orphans: 3; widows: 3; }
ul, ol { padding-left: 5mm; margin: 0 0 3mm; }
li { margin-bottom: 1.4mm; break-inside: avoid; }
li::marker { color: var(--nock-text); font-weight: 600; }
math { font-family: 'Cambria Math', 'STIX Two Math', math; font-size: 1.06em; }
.formula { background: #fff; border: .3mm solid var(--line); border-left: 1.2mm solid var(--nock); border-radius: 1.5mm; padding: 3mm 5mm; margin: 2.5mm 0 4mm; break-inside: avoid; }
.formula math { font-size: 12.5pt; }
figure { margin: 3mm 0 5mm; break-inside: avoid; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; line-height: 1.4; }
th { font: 600 7pt/1.4 Mono; text-align: left; color: var(--muted); background: var(--suave); padding: 2mm 2.5mm; vertical-align: bottom; }
td { padding: 1.7mm 2.5mm; border-bottom: .25mm solid var(--line); vertical-align: top; }
th.num, td.num { text-align: right; }
td.num { font: 400 8pt/1.55 Mono; font-variant-numeric: tabular-nums; }
td.num strong { font-weight: 700; }
figcaption { font-size: 8.5pt; color: var(--muted); margin-top: 2mm; }
.nota { background: var(--nock-soft); border-radius: 2mm; padding: 3mm 4mm; margin: 3mm 0 4mm; break-inside: avoid; }
.grafico .titulo { font-weight: 600; font-size: 9pt; margin-bottom: 2mm; }
.grafico svg { width: 100%; display: block; }
.grafico text { font: 400 10.5px Mono; fill: var(--muted); }
.grafico text.nombre { font-weight: 600; fill: var(--ink); }
.guia { stroke: var(--line); } .eje { stroke: var(--muted); }
.barra { fill: var(--nock); }
.grafico polyline { fill: none; stroke-width: 2; }
.principal polyline { stroke: var(--nock-text); } .principal circle { fill: var(--nock-text); stroke: #fff; stroke-width: 2; }
.otra polyline { stroke: #7d8a81; stroke-dasharray: 5 4; } .otra circle { fill: #7d8a81; stroke: #fff; stroke-width: 2; }
`;

const mes = new Date().toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
const HTML = `<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><title>Hándicap v1: todas las cuentas</title><style>${CSS}</style></head>
<body>
<div class="portada">
  <header class="banda">
    <svg class="anillos" viewBox="0 0 162 162" aria-hidden="true" fill="none" stroke="#145868" stroke-width="1.1">
      ${[80, 66, 52, 38, 24, 10].map((r) => `<circle cx="81" cy="81" r="${r}"/>`).join('')}
    </svg>
    <div class="marca">${LOGO}<div>LIGA BAHIENSE DE ARQUERÍA<span>BAHÍA BLANCA</span></div></div>
    <div>
      <h1>Hándicap v1:<br>todas las<br>cuentas</h1>
      <p class="bajada">Cada regla y cada fórmula, con ejemplos que podés rehacer con una calculadora.</p>
    </div>
  </header>
  <div class="resumen">
    <section>
      <h2>Resumen</h2>
      <p>El hándicap permite que compitan juntos arqueros de distinto nivel y con distintos arcos.</p>
      <p>Para cada modalidad se calcula un <strong>nivel</strong>: el porcentaje de los puntos posibles que solés hacer, según tus últimas ${P.ventana} fechas y la media de tu categoría.</p>
      <p>Con ese nivel se estima cuántos puntos vas a hacer en un torneo. De lo que falta hasta el máximo, el ${p100}&nbsp;% se da como <strong>puntos de ayuda</strong>.</p>
      <p>El total es lo que hiciste más la ayuda. Sólo hacen falta sumas, promedios y porcentajes.</p>
      <p class="cuando">${mes[0].toUpperCase()}${mes.slice(1)}<br>Versión en prueba: no da premios ni cambia el ranking.</p>
    </section>
    <nav>
      <h2>Contenido</h2>
      <ol>${SECCIONES.map(([titulo], k) => `<li><a href="#s${k + 1}">${titulo}</a></li>`).join('')}</ol>
    </nav>
  </div>
</div>
<main>
${SECCIONES.map(([titulo, cuerpo], k) => `<section id="s${k + 1}"><h2><span class="nro">${k + 1}</span>${titulo}</h2>${cuerpo()}</section>`).join('\n')}
</main>
</body></html>`;

const pedido = process.argv.indexOf('--html');
if (pedido > 0) writeFileSync(process.argv[pedido + 1], HTML);

const navegador = await chromium.launch();
try {
  const pagina = await navegador.newPage();
  await pagina.setContent(HTML);
  await pagina.evaluate(() => document.fonts.ready);
  const pdf = await pagina.pdf({
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
    outline: true,
  });
  // Un comentario después del final: los lectores lo ignoran y el test lo lee.
  const salida = Buffer.concat([pdf, Buffer.from(`\n%parametros ${JSON.stringify(P)}\n`)]);
  writeFileSync(SALIDA, salida);
  const kb = Math.round(salida.length / 1024);
  console.info(`handicap-v1.pdf: ${kb} KB`);
  if (kb > MAX_KB) {
    console.error(`Se pasa de ${MAX_KB} KB.`);
    process.exitCode = 1;
  }
} finally {
  await navegador.close();
}
