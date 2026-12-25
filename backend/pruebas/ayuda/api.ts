import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect } from 'vitest';
import { app } from '../../src/app.js';
import { pool, type Fila } from '../../src/db.js';

// Cuentas de los datos de ejemplo (contraseña demo1234).
export const ADMIN = 'admin@ejemplo.com';
export const VENDEDOR = 'vendedor@ejemplo.com';
export const SIN_ROL = 'nueva@ejemplo.com';
export const CLAVE = 'demo1234';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface Respuesta<T = any> {
  status: number;
  datos: T;
  headers: Headers;
}

interface Pedido {
  json?: unknown;
  form?: FormData;
  cuerpo?: string;
  headers?: Record<string, string>;
}

let base = '';

// Levanta la API en un puerto libre mientras corren las pruebas del archivo.
export function usarApi(): void {
  let servidor: Server;
  beforeAll(async () => {
    servidor = app.listen(0, '127.0.0.1');
    await once(servidor, 'listening');
    base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`;
  });
  afterAll(async () => {
    await new Promise((r) => servidor.close(r));
  });
}

export type Cliente = ReturnType<typeof cliente>;

// Un navegador de mentira: guarda la cookie de sesión. Con ip, simula entrar desde otra computadora.
export function cliente(ip?: string) {
  let cookie = '';
  const llamar = async (metodo: string, ruta: string, p: Pedido = {}): Promise<Respuesta> => {
    const headers: Record<string, string> = { ...p.headers };
    if (cookie) headers.cookie = cookie;
    if (ip) headers['x-forwarded-for'] = ip;
    let body: RequestInit["body"] = p.form ?? p.cuerpo;
    if (p.json !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(p.json);
    }
    const r = await fetch(base + ruta, { method: metodo, headers, body });
    const nueva = r.headers.get('set-cookie');
    if (nueva) cookie = nueva.split(';')[0]!.endsWith('=') ? '' : nueva.split(';')[0]!;
    const texto = await r.text();
    let datos: unknown = texto;
    try {
      datos = JSON.parse(texto);
    } catch {
      // No era JSON: queda el texto.
    }
    return { status: r.status, datos, headers: r.headers };
  };
  return {
    get: (ruta: string) => llamar('GET', ruta),
    post: (ruta: string, json: unknown = {}) => llamar('POST', ruta, { json }),
    put: (ruta: string, json: unknown) => llamar('PUT', ruta, { json }),
    subir: (ruta: string, form: FormData) => llamar('POST', ruta, { form }),
    crudo: (metodo: string, ruta: string, p: Pedido) => llamar(metodo, ruta, p),
    async entrar(mail: string, clave = CLAVE) {
      const r = await llamar('POST', '/auth/login', { json: { mail, clave } });
      expect(r.status, JSON.stringify(r.datos)).toBe(200);
      return r;
    },
    get cookie() {
      return cookie;
    },
    set cookie(c: string) {
      cookie = c;
    },
  };
}

export async function comoAdmin() {
  const c = cliente();
  await c.entrar(ADMIN);
  return c;
}

export async function comoVendedor() {
  const c = cliente();
  await c.entrar(VENDEDOR);
  return c;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const sql = async <T = Fila>(consulta: string, params: unknown[] = []): Promise<T[]> =>
  (await pool.query(consulta, params)).rows as T[];

export const unaFila = async <T = Fila>(consulta: string, params: unknown[] = []): Promise<T> => {
  const filas = await sql<T>(consulta, params);
  expect(filas.length, consulta).toBeGreaterThan(0);
  return filas[0]!;
};

export const idArticulo = async (codigo: string) =>
  (await unaFila<{ id: number }>('SELECT id FROM articulos WHERE codigo = $1', [codigo])).id;

export const articulo = (codigo: string) => unaFila('SELECT * FROM articulos WHERE codigo = $1', [codigo]);

export const idUsuario = async (mail: string) =>
  (await unaFila<{ id: number }>('SELECT id FROM usuarios WHERE mail = $1', [mail])).id;

export const idProveedor = async (nombre: string) =>
  (await unaFila<{ id: number }>('SELECT id FROM proveedores WHERE nombre = $1', [nombre])).id;

export const MAYORISTA = 'Mayorista de cerrajería';
export const REPUESTOS = 'Repuestos para autos';

// Último cambio anotado en el Registro de Cambios.
export const ultimoCambio = () => unaFila('SELECT * FROM registro ORDER BY id DESC LIMIT 1');

// Deja la base del archivo sin datos (con las tablas), como recién instalada.
export async function vaciarBase() {
  const tablas = await sql<{ t: string }>("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'migraciones'");
  await pool.query(`TRUNCATE ${tablas.map((x) => x.t).join(', ')} RESTART IDENTITY CASCADE`);
}

// Hace fallar la próxima escritura en una tabla con el error de Postgres que se pida (p. ej. 23505, un duplicado).
export async function fallarAlEscribir(tabla: string, codigo: string, momento: 'INSERT' | 'UPDATE' = 'INSERT') {
  const nombre = `fallar_${tabla}`;
  await pool.query(`
    CREATE OR REPLACE FUNCTION ${nombre}() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'falla de prueba' USING ERRCODE = '${codigo}'; END; $$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS ${nombre} ON ${tabla};
    CREATE TRIGGER ${nombre} BEFORE ${momento} ON ${tabla} FOR EACH ROW EXECUTE FUNCTION ${nombre}();`);
  return async () => {
    await pool.query(`DROP TRIGGER IF EXISTS ${nombre} ON ${tabla}; DROP FUNCTION IF EXISTS ${nombre}();`);
  };
}
