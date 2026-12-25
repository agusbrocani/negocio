import legacy from '@vitejs/plugin-legacy';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Navegadores mínimos: Chrome y Edge 109 son los últimos que hay para Windows 7,
// Firefox 115 ESR también corre en Windows 7, y Safari 15 cubre las Mac desde Big Sur.
// El plugin legacy fija el objetivo del JavaScript a partir de esta lista; el del CSS se fija abajo.
const navegadores = ['chrome >= 109', 'edge >= 109', 'firefox >= 115', 'safari >= 15'];

export default defineConfig({
  plugins: [
    react(),
    // Agrega sólo los polyfills que hacen falta para esos navegadores, según lo que use el código.
    legacy({ modernTargets: navegadores, modernPolyfills: true, renderLegacyChunks: false }),
  ],
  build: {
    cssTarget: ['chrome109', 'edge109', 'firefox115', 'safari15'],
  },
  server: {
    // En desarrollo, la API se alcanza a través del contenedor web (docker compose up).
    proxy: { '/api': 'http://localhost:8080' },
  },
});
