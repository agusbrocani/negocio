import { describe, expect, it, vi } from 'vitest';

const VARIABLES = [
  'PORT',
  'DATABASE_URL',
  'ZONA_HORARIA',
  'NEGOCIO_NOMBRE',
  'APP_URL',
  'COOKIE_SECURE',
  'DIAS_SESION',
  'SEED_DEMO',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
];

async function leerConfig() {
  vi.resetModules();
  return (await import('../src/config.js')).config;
}

describe('configuración', () => {
  it('sin variables de entorno usa los valores para la red del local', async () => {
    for (const v of VARIABLES) vi.stubEnv(v, undefined);
    expect(await leerConfig()).toEqual({
      puerto: 3000,
      databaseUrl: 'postgres://cerrajeria:cerrajeria@localhost:5433/cerrajeria',
      zonaHoraria: 'America/Argentina/Buenos_Aires',
      negocio: 'Cerrajería Oscar',
      appUrl: '',
      cookieSegura: false,
      diasSesion: 30,
      sembrarDemo: false,
      smtp: {
        host: 'localhost',
        port: 1025,
        secure: false,
        user: '',
        pass: '',
        from: 'Cerrajería Oscar <no-responder@cerrajeria.local>',
      },
    });
  });

  it('toma cada valor de su variable de entorno', async () => {
    const valores: Record<string, string> = {
      PORT: '4000',
      DATABASE_URL: 'postgres://u:c@servidor:5432/base',
      ZONA_HORARIA: 'America/Montevideo',
      NEGOCIO_NOMBRE: 'Llaves Rápidas',
      APP_URL: 'https://caja.ejemplo.com.ar//',
      COOKIE_SECURE: 'true',
      DIAS_SESION: '7',
      SEED_DEMO: 'true',
      SMTP_HOST: 'smtp.ejemplo.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'caja@ejemplo.com',
      SMTP_PASS: 'secreta',
      SMTP_FROM: 'Llaves Rápidas <caja@ejemplo.com>',
    };
    for (const [k, v] of Object.entries(valores)) vi.stubEnv(k, v);
    expect(await leerConfig()).toEqual({
      puerto: 4000,
      databaseUrl: 'postgres://u:c@servidor:5432/base',
      zonaHoraria: 'America/Montevideo',
      negocio: 'Llaves Rápidas',
      // Sin las barras del final, para armar los enlaces de los mails.
      appUrl: 'https://caja.ejemplo.com.ar',
      cookieSegura: true,
      diasSesion: 7,
      sembrarDemo: true,
      smtp: {
        host: 'smtp.ejemplo.com',
        port: 465,
        secure: true,
        user: 'caja@ejemplo.com',
        pass: 'secreta',
        from: 'Llaves Rápidas <caja@ejemplo.com>',
      },
    });
  });

  it('cualquier valor que no sea "true" deja apagadas las opciones de sí o no', async () => {
    vi.stubEnv('COOKIE_SECURE', 'TRUE');
    vi.stubEnv('SEED_DEMO', '1');
    vi.stubEnv('SMTP_SECURE', 'si');
    const c = await leerConfig();
    expect([c.cookieSegura, c.sembrarDemo, c.smtp.secure]).toEqual([false, false, false]);
  });
});
