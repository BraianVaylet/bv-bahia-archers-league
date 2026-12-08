import { afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';

// Los filtros recordados viven en `sessionStorage`: que no se filtren de un test al siguiente.
afterEach(() => sessionStorage.clear());
