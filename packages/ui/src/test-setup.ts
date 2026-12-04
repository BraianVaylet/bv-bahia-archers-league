import { afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';

// Los filtros recordados viven en `sessionStorage`: que no se filtren de un test al siguiente.
// Algunos tests de este paquete corren en entorno `node`, donde no existe.
afterEach(() => {
  if (typeof sessionStorage !== 'undefined') sessionStorage.clear();
});
