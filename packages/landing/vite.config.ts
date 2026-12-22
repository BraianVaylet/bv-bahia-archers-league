import { ambienteDeDesarrollo } from '@bal/ui/vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * En `pnpm dev` no hay API que marque el `index.html`: el hándicap (Fase 16) se ve prendido. Para
 * que también lleguen los datos, `HANDICAP_SISTEMAS=v1` en el `.env` de la API.
 */
const handicapEnDesarrollo = {
  name: 'bal:handicap-en-desarrollo',
  apply: 'serve',
  transformIndexHtml: (html: string) => html.replace(/<html(?=[\s>])/, '<html data-handicap="v1"'),
} as const;

// La landing se sirve en la raíz y NO registra service worker: es pública,
// tiene que cargar rápido y no debe arrastrar el bundle de administración.
// Ver docs/ARCHITECTURE.md §3.
export default defineConfig({
  base: '/',
  // `ambienteDeDesarrollo`: `pnpm dev` es desarrollo, y lo marca como la API en Railway.
  plugins: [react(), tailwindcss(), ambienteDeDesarrollo(), handicapEnDesarrollo],
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY ?? 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
});
