import { vi } from 'vitest';

// API simulada: reemplaza fetch y contesta según lo que cada prueba declara.
// Un pedido sin respuesta declarada hace fallar la prueba al terminar (ver preparar.ts).

export interface RespuestaFalsa {
  status?: number;
  datos?: unknown;
  // Cuerpo que no es JSON (p. ej. la página de error de nginx).
  texto?: string;
  // Simula que no hay conexión: fetch falla.
  red?: true;
}

export interface PedidoFalso {
  metodo: string;
  // Ruta sin el /api del principio, con la consulta: '/articulos/buscar?q=llave'.
  ruta: string;
  camino: string;
  params: URLSearchParams;
  cuerpo: unknown;
  formulario: FormData | null;
}

export type Manejador = RespuestaFalsa | ((p: PedidoFalso) => RespuestaFalsa | Promise<RespuestaFalsa>);

const abortado = () => new DOMException('The operation was aborted.', 'AbortError');

class ApiFalsa {
  private manejadores = new Map<string, Manejador>();
  llamadas: PedidoFalso[] = [];
  sinManejar: string[] = [];

  instalar() {
    this.manejadores.clear();
    this.llamadas = [];
    this.sinManejar = [];
    vi.stubGlobal('fetch', vi.fn(this.fetch));
  }

  // Declara respuestas. La clave es 'MÉTODO /ruta', con o sin la consulta: 'GET /articulos/buscar?q=llave' tiene
  // prioridad sobre 'GET /articulos/buscar'. Volver a declarar una clave reemplaza la respuesta.
  usar(rutas: Record<string, Manejador>) {
    for (const [clave, m] of Object.entries(rutas)) this.manejadores.set(clave, m);
  }

  // Pedidos hechos a 'MÉTODO /camino' (sin la consulta), en orden.
  llamadasA(clave: string): PedidoFalso[] {
    return this.llamadas.filter((l) => `${l.metodo} ${l.camino}` === clave || `${l.metodo} ${l.ruta}` === clave);
  }

  ultima(clave: string): PedidoFalso {
    const l = this.llamadasA(clave);
    if (!l.length) throw new Error(`No hubo ningún pedido a ${clave}. Pedidos: ${this.llamadas.map((x) => `${x.metodo} ${x.ruta}`).join(', ')}`);
    return l[l.length - 1]!;
  }

  verificar() {
    const pendientes = this.sinManejar;
    this.sinManejar = [];
    if (pendientes.length) {
      throw new Error(`La pantalla pidió a la API algo sin respuesta declarada en la prueba:\n  ${pendientes.join('\n  ')}`);
    }
  }

  private fetch = async (entrada: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(entrada), 'http://localhost');
    const camino = url.pathname.replace(/^\/api/, '');
    const ruta = camino + url.search;
    const metodo = init.method ?? 'GET';
    let cuerpo: unknown;
    let formulario: FormData | null = null;
    if (typeof init.body === 'string') cuerpo = JSON.parse(init.body);
    else if (init.body instanceof FormData) formulario = init.body;
    const pedido: PedidoFalso = { metodo, ruta, camino, params: url.searchParams, cuerpo, formulario };
    this.llamadas.push(pedido);

    const m = this.manejadores.get(`${metodo} ${ruta}`) ?? this.manejadores.get(`${metodo} ${camino}`);
    if (!m) {
      this.sinManejar.push(`${metodo} ${ruta}`);
      return new Response(JSON.stringify({ error: `Sin respuesta declarada: ${metodo} ${ruta}` }), { status: 500 });
    }
    const senal = init.signal;
    const r = await new Promise<RespuestaFalsa>((resolver, rechazar) => {
      if (senal?.aborted) return rechazar(abortado());
      senal?.addEventListener('abort', () => rechazar(abortado()));
      Promise.resolve(typeof m === 'function' ? m(pedido) : m).then(resolver, rechazar);
    });
    if (r.red) throw new TypeError('Failed to fetch');
    const status = r.status ?? 200;
    const cuerpoRespuesta = r.texto ?? JSON.stringify(r.datos ?? {});
    return new Response(cuerpoRespuesta, { status, headers: { 'Content-Type': r.texto === undefined ? 'application/json' : 'text/html' } });
  };
}

export const apiFalsa = new ApiFalsa();

// Respuesta que queda en espera hasta que la prueba la suelta: sirve para ver los estados de "Cargando…" o "Guardando…".
export function enEspera(respuesta: RespuestaFalsa = {}) {
  let soltar!: (r?: RespuestaFalsa) => void;
  const promesa = new Promise<RespuestaFalsa>((r) => {
    soltar = (otra) => r(otra ?? respuesta);
  });
  return { manejador: () => promesa, soltar };
}
