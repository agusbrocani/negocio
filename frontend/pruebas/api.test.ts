import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api, ErrorApi, mensajeDe, pedir, siSeCierraLaSesion, useDatos } from '../src/api';
import { apiFalsa, enEspera } from './ayuda/api-falsa';

const SIN_CONEXION =
  'No se pudo conectar con el servidor. Revisá que la computadora que tiene la app esté prendida y probá de nuevo.';
const ALGO_SALIO_MAL = 'Algo salió mal. Probá de nuevo.';

// Lo que recibió fetch en el último pedido.
function ultimoFetch() {
  const llamadas = vi.mocked(fetch).mock.calls;
  const [url, init] = llamadas[llamadas.length - 1]!;
  return { url: String(url), init: init! };
}

async function errorDe(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (e) {
    return e as ErrorApi;
  }
  throw new Error('Se esperaba que el pedido fallara');
}

describe('ErrorApi y mensajeDe', () => {
  it('guarda el estado, el mensaje y los datos que mandó el servidor', () => {
    const e = new ErrorApi(409, 'Ya hay una cuenta con ese mail.', { campo: 'mail' });
    expect(e).toBeInstanceOf(Error);
    expect(e.status).toBe(409);
    expect(e.message).toBe('Ya hay una cuenta con ese mail.');
    expect(e.datos).toEqual({ campo: 'mail' });
  });

  it('sin datos del servidor, quedan vacíos', () => {
    expect(new ErrorApi(500, 'x').datos).toEqual({});
  });

  it('mensajeDe muestra el mensaje de un error de la API', () => {
    expect(mensajeDe(new ErrorApi(400, 'El mail no es válido.'))).toBe('El mail no es válido.');
  });

  it('mensajeDe muestra un mensaje genérico para cualquier otro error', () => {
    expect(mensajeDe(new Error('TypeError interno'))).toBe(ALGO_SALIO_MAL);
    expect(mensajeDe('cualquier cosa')).toBe(ALGO_SALIO_MAL);
  });
});

describe('pedir', () => {
  it('hace un GET a /api con las cookies del sitio y devuelve el JSON', async () => {
    apiFalsa.usar({ 'GET /articulos/botones': { datos: [{ id: 1, nombre: 'Copia Yale' }] } });

    await expect(pedir('/articulos/botones')).resolves.toEqual([{ id: 1, nombre: 'Copia Yale' }]);

    const { url, init } = ultimoFetch();
    expect(url).toBe('/api/articulos/botones');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers).toBeUndefined();
    expect(init.body).toBeUndefined();
  });

  it('manda los datos como JSON con su encabezado', async () => {
    apiFalsa.usar({ 'POST /ventas': { status: 201, datos: { mensaje: 'Venta registrada' } } });

    await expect(pedir('/ventas', { metodo: 'POST', datos: { total: 4750 } })).resolves.toEqual({ mensaje: 'Venta registrada' });

    expect(ultimoFetch().init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(apiFalsa.ultima('POST /ventas').cuerpo).toEqual({ total: 4750 });
  });

  it('manda un formulario tal cual, sin encabezado de JSON', async () => {
    apiFalsa.usar({ 'POST /importaciones': { datos: { mensaje: 'Listo' } } });
    const formulario = new FormData();
    formulario.append('proveedor_id', '3');

    await pedir('/importaciones', { metodo: 'POST', formulario });

    expect(ultimoFetch().init.headers).toBeUndefined();
    expect(apiFalsa.ultima('POST /importaciones').formulario?.get('proveedor_id')).toBe('3');
  });

  it('devuelve null si la respuesta correcta no trae JSON', async () => {
    apiFalsa.usar({ 'GET /algo': { texto: 'OK' } });

    await expect(pedir('/algo')).resolves.toBeNull();
  });

  it('avisa que no hay conexión si el servidor no responde', async () => {
    apiFalsa.usar({ 'GET /articulos': { red: true } });

    const e = await errorDe(pedir('/articulos'));

    expect(e).toBeInstanceOf(ErrorApi);
    expect(e.status).toBe(0);
    expect(e.message).toBe(SIN_CONEXION);
  });

  it('si el pedido se cancela, deja pasar la cancelación en vez de decir que no hay conexión', async () => {
    const espera = enEspera({ datos: [] });
    apiFalsa.usar({ 'GET /articulos': espera.manejador });
    const control = new AbortController();

    const promesa = pedir('/articulos', { senal: control.signal });
    control.abort();
    const e = await errorDe(promesa);

    expect(e).not.toBeInstanceOf(ErrorApi);
    expect((e as unknown as DOMException).name).toBe('AbortError');
  });

  it('si se cancela mientras llega la respuesta, lo marca como cancelado', async () => {
    const control = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const r = new Response('{"incompleto', { status: 200 });
        const leer = r.json.bind(r);
        r.json = () => {
          control.abort();
          return leer();
        };
        return r;
      }),
    );

    const e = await errorDe(pedir('/articulos', { senal: control.signal }));

    expect(e).toBeInstanceOf(ErrorApi);
    expect(e.status).toBe(0);
    expect(e.message).toBe('Cancelado');
  });

  it('muestra el mensaje de error que manda la API, con su estado y datos', async () => {
    apiFalsa.usar({
      'POST /auth/nueva-clave': { status: 400, datos: { error: 'El enlace ya no sirve. Pedí uno nuevo.', enlaceVencido: true } },
    });

    const e = await errorDe(pedir('/auth/nueva-clave', { metodo: 'POST', datos: {} }));

    expect(e.status).toBe(400);
    expect(e.message).toBe('El enlace ya no sirve. Pedí uno nuevo.');
    expect(e.datos).toEqual({ error: 'El enlace ya no sirve. Pedí uno nuevo.', enlaceVencido: true });
  });

  it('usa un mensaje genérico si el error de la API no trae texto', async () => {
    apiFalsa.usar({ 'GET /raro': { status: 500, datos: { error: 42 } } });

    const e = await errorDe(pedir('/raro'));

    expect(e.message).toBe(ALGO_SALIO_MAL);
    expect(e.datos).toEqual({ error: 42 });
  });

  it.each([502, 503, 504])('con un %d sin JSON (el servidor de la app caído) avisa que no hay conexión', async (status) => {
    apiFalsa.usar({ 'GET /articulos': { status, texto: '<html>Bad Gateway</html>' } });

    const e = await errorDe(pedir('/articulos'));

    expect(e.status).toBe(status);
    expect(e.message).toBe(SIN_CONEXION);
    expect(e.datos).toEqual({});
  });

  it.each([500, 501, 505])('con un %d sin JSON muestra el mensaje genérico', async (status) => {
    apiFalsa.usar({ 'GET /articulos': { status, texto: '<html>Error</html>' } });

    const e = await errorDe(pedir('/articulos'));

    expect(e.status).toBe(status);
    expect(e.message).toBe(ALGO_SALIO_MAL);
  });
});

describe('cuando la sesión se pierde', () => {
  it('sin nadie escuchando, un 401 sólo devuelve el error', async () => {
    vi.resetModules();
    const fresco = await import('../src/api');
    apiFalsa.usar({ 'GET /ventas': { status: 401, datos: { error: 'Iniciá sesión.' } } });

    const e = await errorDe(fresco.pedir('/ventas'));

    expect(e.status).toBe(401);
    expect(e.message).toBe('Iniciá sesión.');
  });

  it('un 401 avisa que la sesión se cerró', async () => {
    const alPerder = vi.fn();
    siSeCierraLaSesion(alPerder);
    apiFalsa.usar({ 'GET /ventas': { status: 401, datos: { error: 'Iniciá sesión.' } } });

    const e = await errorDe(pedir('/ventas'));

    expect(e.message).toBe('Iniciá sesión.');
    expect(alPerder).toHaveBeenCalledTimes(1);
  });

  it('un 401 al iniciar sesión es una contraseña mal puesta, no una sesión perdida', async () => {
    const alPerder = vi.fn();
    siSeCierraLaSesion(alPerder);
    apiFalsa.usar({ 'POST /auth/login': { status: 401, datos: { error: 'El mail o la contraseña no son correctos.' } } });

    const e = await errorDe(api.post('/auth/login', { mail: 'a@b.com', clave: 'x' }));

    expect(e.message).toBe('El mail o la contraseña no son correctos.');
    expect(alPerder).not.toHaveBeenCalled();
  });

  it('otros errores no cierran la sesión', async () => {
    const alPerder = vi.fn();
    siSeCierraLaSesion(alPerder);
    apiFalsa.usar({ 'GET /usuarios': { status: 403, datos: { error: 'Sólo para administradores.' } } });

    await errorDe(pedir('/usuarios'));

    expect(alPerder).not.toHaveBeenCalled();
  });
});

describe('api', () => {
  it('get pasa la señal para poder cancelar', async () => {
    apiFalsa.usar({ 'GET /trabajos': { datos: [] } });
    const control = new AbortController();

    await api.get('/trabajos', control.signal);

    expect(ultimoFetch().init.signal).toBe(control.signal);
    expect(ultimoFetch().init.method).toBe('GET');
  });

  it('post manda los datos, o un objeto vacío si no hay', async () => {
    apiFalsa.usar({ 'POST /auth/logout': { datos: { ok: true } }, 'POST /ventas/3/anular': { datos: { mensaje: 'Anulada' } } });

    await expect(api.post('/auth/logout')).resolves.toEqual({ ok: true });
    await api.post('/ventas/3/anular', { motivo: 'Error de carga' });

    expect(apiFalsa.ultima('POST /auth/logout').cuerpo).toEqual({});
    expect(apiFalsa.ultima('POST /ventas/3/anular').cuerpo).toEqual({ motivo: 'Error de carga' });
  });

  it('put manda los datos con el método PUT', async () => {
    apiFalsa.usar({ 'PUT /articulos/5/precio': { datos: { mensaje: 'Precio actualizado' } } });

    await expect(api.put('/articulos/5/precio', { precio: 5200 })).resolves.toEqual({ mensaje: 'Precio actualizado' });

    expect(apiFalsa.ultima('PUT /articulos/5/precio').cuerpo).toEqual({ precio: 5200 });
  });

  it('subir manda el formulario con POST', async () => {
    apiFalsa.usar({ 'POST /importaciones/columnas': { datos: { columnas: ['A', 'B'] } } });
    const formulario = new FormData();
    formulario.append('archivo', new Blob(['codigo;costo']), 'lista.csv');

    await expect(api.subir('/importaciones/columnas', formulario)).resolves.toEqual({ columnas: ['A', 'B'] });

    const pedido = apiFalsa.ultima('POST /importaciones/columnas');
    expect(pedido.formulario?.get('archivo')).toBeInstanceOf(File);
  });
});

describe('useDatos', () => {
  it('con ruta null no pide nada ni queda cargando', () => {
    const { result } = renderHook(() => useDatos<string[]>(null));

    expect(result.current.cargando).toBe(false);
    expect(result.current.datos).toBeUndefined();
    expect(result.current.error).toBe('');
    expect(apiFalsa.llamadas).toHaveLength(0);
  });

  it('queda cargando hasta que llegan los datos', async () => {
    const espera = enEspera({ datos: [{ id: 1 }] });
    apiFalsa.usar({ 'GET /trabajos': espera.manejador });

    const { result } = renderHook(() => useDatos<{ id: number }[]>('/trabajos'));

    expect(result.current.cargando).toBe(true);
    expect(result.current.datos).toBeUndefined();
    espera.soltar();
    await waitFor(() => expect(result.current.cargando).toBe(false));
    expect(result.current.datos).toEqual([{ id: 1 }]);
    expect(result.current.error).toBe('');
  });

  it('muestra el error y conserva los datos que ya tenía', async () => {
    let vuelta = 0;
    apiFalsa.usar({
      'GET /trabajos': () => (++vuelta === 1 ? { datos: ['viejo'] } : { status: 500, datos: { error: 'Se cayó la base de datos.' } }),
    });

    const { result } = renderHook(() => useDatos<string[]>('/trabajos'));
    await waitFor(() => expect(result.current.datos).toEqual(['viejo']));
    act(() => result.current.recargar());

    await waitFor(() => expect(result.current.error).toBe('Se cayó la base de datos.'));
    expect(result.current.cargando).toBe(false);
    expect(result.current.datos).toEqual(['viejo']);
  });

  it('recargar vuelve a pedir, borra el error y queda cargando mientras tanto', async () => {
    const segunda = enEspera({ datos: ['nuevo'] });
    let vuelta = 0;
    apiFalsa.usar({
      'GET /ordenes': () => (++vuelta === 1 ? { red: true } : segunda.manejador()),
    });

    const { result } = renderHook(() => useDatos<string[]>('/ordenes'));
    await waitFor(() => expect(result.current.error).toBe(SIN_CONEXION));
    act(() => result.current.recargar());

    expect(result.current.cargando).toBe(true);
    expect(result.current.error).toBe('');
    segunda.soltar();
    await waitFor(() => expect(result.current.datos).toEqual(['nuevo']));
    expect(apiFalsa.llamadasA('GET /ordenes')).toHaveLength(2);
  });

  it('al cambiar la ruta cancela el pedido anterior y su respuesta tardía no pisa la nueva', async () => {
    let soltarVieja!: (datos: unknown) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/ventas?dia=2026-12-23') {
          return { ok: true, status: 200, json: () => new Promise((r) => (soltarVieja = r)) } as unknown as Response;
        }
        return new Response(JSON.stringify({ dia: '2026-12-24' }));
      }),
    );

    const { result, rerender } = renderHook(({ ruta }) => useDatos<{ dia: string }>(ruta), {
      initialProps: { ruta: '/ventas?dia=2026-12-23' },
    });
    await waitFor(() => expect(soltarVieja).toBeDefined());
    const senalVieja = vi.mocked(fetch).mock.calls[0]![1]!.signal!;
    rerender({ ruta: '/ventas?dia=2026-12-24' });

    expect(senalVieja.aborted).toBe(true);
    await waitFor(() => expect(result.current.datos).toEqual({ dia: '2026-12-24' }));
    await act(async () => soltarVieja({ dia: '2026-12-23' }));
    expect(result.current.datos).toEqual({ dia: '2026-12-24' });
    expect(result.current.cargando).toBe(false);
  });

  it('al cambiar la ruta, la cancelación del pedido anterior no se muestra como error', async () => {
    const vieja = enEspera({ datos: ['de ayer'] });
    apiFalsa.usar({ 'GET /ventas?dia=2026-12-23': vieja.manejador, 'GET /ventas?dia=2026-12-24': { datos: ['de hoy'] } });

    const { result, rerender } = renderHook(({ ruta }) => useDatos<string[]>(ruta), {
      initialProps: { ruta: '/ventas?dia=2026-12-23' },
    });
    rerender({ ruta: '/ventas?dia=2026-12-24' });

    await waitFor(() => expect(result.current.datos).toEqual(['de hoy']));
    expect(result.current.error).toBe('');
    expect(result.current.cargando).toBe(false);
  });

  it('si la pantalla se cierra, cancela el pedido', () => {
    apiFalsa.usar({ 'GET /usuarios': enEspera().manejador });

    const { unmount } = renderHook(() => useDatos<unknown[]>('/usuarios'));
    const senal = vi.mocked(fetch).mock.calls[0]![1]!.signal!;
    expect(senal.aborted).toBe(false);
    unmount();

    expect(senal.aborted).toBe(true);
  });

  it('recargar es siempre la misma función, para poder usarla en efectos', async () => {
    apiFalsa.usar({ 'GET /trabajos': { datos: [] } });

    const { result } = renderHook(() => useDatos<unknown[]>('/trabajos'));
    const primera = result.current.recargar;
    await waitFor(() => expect(result.current.cargando).toBe(false));

    expect(result.current.recargar).toBe(primera);
  });
});
