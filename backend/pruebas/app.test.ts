import { describe, expect, it, vi } from 'vitest';
import { cliente, comoAdmin, comoVendedor, fallarAlEscribir, usarApi } from './ayuda/api.js';

usarApi();

describe('la API', () => {
  it('contesta si está viva, sin guardar en caché y sin decir con qué está hecha', async () => {
    const r = await cliente().get('/salud');
    expect(r.status).toBe(200);
    expect(r.datos).toEqual({ ok: true });
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('x-powered-by')).toBeNull();
  });

  it('una dirección que no existe devuelve 404', async () => {
    const r = await cliente().get('/no-existe');
    expect(r.status).toBe(404);
    expect(r.datos).toEqual({ error: 'No existe.' });
  });

  it.each(['/resumen', '/articulos', '/ventas', '/trabajos', '/ordenes', '/proveedores', '/usuarios/activos'])(
    '%s pide iniciar sesión',
    async (ruta) => {
      const r = await cliente().get(ruta);
      expect(r.status).toBe(401);
      expect(r.datos).toEqual({ error: 'Tu sesión terminó. Volvé a iniciar sesión.' });
    },
  );

  it.each(['/no-cargados', '/importaciones/ultima', '/reportes?desde=2026-01-01&hasta=2026-01-31', '/registro', '/usuarios'])(
    '%s es sólo para administradores',
    async (ruta) => {
      const vendedor = await comoVendedor();
      const r = await vendedor.get(ruta);
      expect(r.status).toBe(403);
      expect(r.datos).toEqual({ error: 'Sólo un administrador puede hacer esto.' });
    },
  );
});

describe('errores', () => {
  it('un JSON mal armado es un 400', async () => {
    const r = await cliente().crudo('POST', '/auth/login', { cuerpo: '{"mail": ', headers: { 'content-type': 'application/json' } });
    expect(r.status).toBe(400);
    expect(r.datos).toEqual({ error: 'Los datos no son válidos.' });
  });

  it('más de 1 MB de datos de una vez es un 413', async () => {
    const r = await cliente().crudo('POST', '/auth/login', {
      cuerpo: JSON.stringify({ mail: 'x'.repeat(1_100_000) }),
      headers: { 'content-type': 'application/json' },
    });
    expect(r.status).toBe(413);
    expect(r.datos).toEqual({ error: 'Se mandaron demasiados datos de una vez.' });
  });

  it('un archivo de más de 15 MB no se acepta', async () => {
    const admin = await comoAdmin();
    const form = new FormData();
    form.append('archivo', new Blob([new Uint8Array(15 * 1024 * 1024 + 1)]), 'lista.xlsx');
    const r = await admin.subir('/importaciones/columnas', form);
    expect(r.status).toBe(400);
    expect(r.datos).toEqual({ error: 'El archivo es muy grande: puede tener hasta 15 MB.' });
  });

  it('un archivo con otro nombre de campo no se puede subir', async () => {
    const admin = await comoAdmin();
    const form = new FormData();
    form.append('otro', new Blob(['a,b']), 'lista.csv');
    const r = await admin.subir('/importaciones/columnas', form);
    expect(r.status).toBe(400);
    expect(r.datos).toEqual({ error: 'No se pudo subir el archivo.' });
  });

  it('un error inesperado se anota y la persona ve un mensaje para volver a probar', async () => {
    const admin = await comoAdmin();
    const consola = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const quitar = await fallarAlEscribir('proveedores', 'XX000');
    try {
      const r = await admin.post('/proveedores', { nombre: 'Nuevo', forma_pedido: 'Mail', telefono: '', mail: '', ganancia: null });
      expect(r.status).toBe(500);
      expect(r.datos).toEqual({ error: 'Algo salió mal. Probá de nuevo y, si sigue pasando, avisale a un administrador.' });
      expect(consola).toHaveBeenCalled();
    } finally {
      await quitar();
    }
  });
});
