/**
 * Una flecha de la tarjeta, en su caja de 44 px (regla 9). La usan la tarjeta y Arena (`FE-87`).
 */

import type { TarjetaDePuntajes } from '@bal/shared';

type Flecha = NonNullable<TarjetaDePuntajes['rows'][number]['arrows']>[number];

const puntos = (n: number) => `${n} ${n === 1 ? 'punto' : 'puntos'}`;

/**
 * Una flecha: su token, y debajo lo que vale **sólo si el token no lo dice**.
 *
 * Una `X` vale 10 y una `M` vale 0: sin el valor al lado, quien no conoce la
 * notación no puede sumar lo que ve. Un `9` que vale 9 no necesita aclaración, y
 * repetirlo en cada caja sería ruido.
 *
 * Las cajas miden lo mismo con o sin aclaración, para que los totales de cada
 * renglón queden alineados. El nombre accesible dice las dos cosas con palabras.
 */
export function CajaDeFlecha({ flecha }: { readonly flecha: Flecha }) {
  const aclara = flecha.token !== String(flecha.value);

  return (
    <li
      aria-label={`${flecha.token}, ${puntos(flecha.value)}`}
      className="min-w-[44px] h-11 px-2 grid place-content-center rounded-[var(--radius-md)] border bg-[var(--surface)] text-center font-mono font-semibold leading-none"
    >
      <span className="text-base font-semibold">{flecha.token}</span>
      {aclara && <span className="pt-0.5 text-xs text-[var(--ink-muted)]">{flecha.value}</span>}
    </li>
  );
}
