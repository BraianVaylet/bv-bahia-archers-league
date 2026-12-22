/**
 * El botón que abre el documento con todas las cuentas (`FE-94`). El PDF está en `public/` y lo hace
 * `scripts/handicap-pdf.mjs`, con los ejemplos calculados por el motor.
 */

import { botonClases } from '@bal/ui';
import { cn } from '../../components/ui.js';

export function VerElDocumento() {
  return (
    // En otra pestaña: en el celular, volver atrás desde un PDF no siempre deja donde estaba.
    <a
      href="/handicap-v1.pdf"
      target="_blank"
      rel="noopener"
      className={cn(botonClases({ variante: 'secundario' }), 'min-h-[52px]')}
    >
      Ver todas las cuentas (PDF)
      <span className="sr-only">, se abre en otra pestaña</span>
    </a>
  );
}
