import { defineConfig } from 'vitest/config';

// Pruebas de la API. Necesitan la base de pruebas: docker compose -f ../docker-compose.pruebas.yml up -d --wait db
export default defineConfig({
  test: {
    include: ['pruebas/**/*.test.ts'],
    // Arma una vez la base plantilla (esquema + datos de ejemplo); cada archivo de pruebas trabaja sobre una copia.
    globalSetup: ['pruebas/ayuda/plantilla.ts'],
    setupFiles: ['pruebas/ayuda/por-archivo.ts'],
    pool: 'forks',
    testTimeout: 20_000,
    hookTimeout: 60_000,
    restoreMocks: true,
    unstubEnvs: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: 'cobertura',
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
