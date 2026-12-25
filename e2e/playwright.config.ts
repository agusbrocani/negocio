import { defineConfig, devices } from '@playwright/test';

// Pruebas de punta a punta contra la app de prueba (docker-compose.pruebas.yml).
// Dentro de Docker la app está en http://web; desde esta computadora, en http://localhost:8081.
const URL_APP = process.env.URL_APP ?? 'http://localhost:8081';

export default defineConfig({
  testDir: './pruebas',
  // Todas comparten la misma app y la misma base: corren de a una, en orden.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: 'informe', open: 'never' }]],
  outputDir: 'resultados',
  use: {
    baseURL: URL_APP,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Chromium es el motor de Chrome y Edge; WebKit, el de Safari en Mac.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1366, height: 768 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1366, height: 768 } } },
  ],
});
