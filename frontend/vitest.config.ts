import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Pruebas de la web: cada pantalla y componente en un navegador simulado (jsdom), con la API simulada.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['pruebas/**/*.test.{ts,tsx}'],
    setupFiles: ['pruebas/ayuda/preparar.ts'],
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
    testTimeout: 15_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/vite-env.d.ts'],
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: 'cobertura',
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
