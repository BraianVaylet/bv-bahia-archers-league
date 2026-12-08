/**
 * Qué app tiene la sesión abierta en esta página.
 *
 * **Atrás no se puede bloquear del todo.** `useSalidaBloqueada` empuja una entrada de historia
 * propia, pero Chrome en Android marca como salteables las entradas agregadas con `pushState` sin
 * un gesto del usuario (la «history manipulation intervention»): el botón Atrás del sistema puede
 * caer en la puerta (`/app/`) igual. Entonces, en vez de depender del bloqueo, se hace inofensivo
 * salir: la puerta mira esto y, si hay una sesión abierta, manda de vuelta a esa app.
 *
 * **Vive en memoria del módulo y no en `sessionStorage`**, a propósito: dura lo que dura la página.
 * Recargar o cerrar la app lo borra, y recargar tiene que seguir comportándose como siempre.
 */

export type AppConSesion = 'wafa' | 'wafl';

let activa: AppConSesion | null = null;

/** Anota qué app tiene la sesión abierta, o `null` cuando se cierra. */
export function marcarSesionActiva(app: AppConSesion | null): void {
  activa = app;
}

/** La app con la sesión abierta en esta página, si hay alguna. */
export function sesionActiva(): AppConSesion | null {
  return activa;
}
