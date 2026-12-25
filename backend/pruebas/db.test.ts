import { describe, expect, it, vi } from 'vitest';
import { esperarDb, migrar, pool, todos, tx, uno } from '../src/db.js';
import { borrarBase, crearBase, nombreNuevo } from './ayuda/bases.js';
import { sql } from './ayuda/api.js';

describe('conversión de tipos', () => {
  it('NUMERIC y BIGINT llegan como números y DATE como AAAA-MM-DD', async () => {
    const f = await uno(pool, "SELECT 1234.56::numeric AS n, 9007199254740::bigint AS b, '2026-12-24'::date AS d, NULL::date AS nada");
    expect(f).toEqual({ n: 1234.56, b: 9007199254740, d: '2026-12-24', nada: null });
  });
});

describe('uno y todos', () => {
  it('uno devuelve la primera fila o nada', async () => {
    expect(await uno(pool, 'SELECT $1::int AS x', [7])).toEqual({ x: 7 });
    expect(await uno(pool, 'SELECT 1 WHERE FALSE')).toBeUndefined();
  });

  it('todos devuelve todas las filas', async () => {
    expect(await todos(pool, 'SELECT generate_series(1, $1) AS x', [3])).toEqual([{ x: 1 }, { x: 2 }, { x: 3 }]);
    expect(await todos(pool, 'SELECT 1 WHERE FALSE')).toEqual([]);
  });
});

describe('tx', () => {
  it('confirma los cambios si todo sale bien y devuelve el resultado', async () => {
    const r = await tx(async (c) => {
      await c.query("INSERT INTO proveedores (nombre) VALUES ('Proveedor tx ok')");
      return 'hecho';
    });
    expect(r).toBe('hecho');
    expect(await sql("SELECT 1 FROM proveedores WHERE nombre = 'Proveedor tx ok'")).toHaveLength(1);
  });

  it('deshace todo si algo falla y deja pasar el error', async () => {
    const error = new Error('se cortó a la mitad');
    await expect(
      tx(async (c) => {
        await c.query("INSERT INTO proveedores (nombre) VALUES ('Proveedor tx falla')");
        throw error;
      }),
    ).rejects.toBe(error);
    expect(await sql("SELECT 1 FROM proveedores WHERE nombre = 'Proveedor tx falla'")).toHaveLength(0);
  });

  it('si tampoco se puede deshacer, igual devuelve el error original y libera la conexión', async () => {
    const release = vi.fn();
    const query = vi.fn(async (q: string) => {
      if (q === 'ROLLBACK') throw new Error('se cayó la conexión');
      return { rows: [] };
    });
    vi.spyOn(pool, 'connect').mockResolvedValueOnce({ query, release } as never);
    const error = new Error('falla original');
    await expect(
      tx(async () => {
        throw error;
      }),
    ).rejects.toBe(error);
    expect(query).toHaveBeenCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalled();
  });
});

describe('esperarDb', () => {
  it('vuelve enseguida si la base contesta', async () => {
    await expect(esperarDb()).resolves.toBeUndefined();
  });

  it('reintenta cada 2 segundos mientras la base no contesta', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(pool, 'query').mockRejectedValueOnce(new Error('todavía no arrancó'));
    try {
      const espera = esperarDb(3);
      await vi.advanceTimersByTimeAsync(2000);
      await expect(espera).resolves.toBeUndefined();
      expect(log).toHaveBeenCalledWith('Esperando la base de datos...');
    } finally {
      vi.useRealTimers();
    }
  });

  it('se rinde después de los intentos pedidos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const caida = new Error('no hay base');
    vi.spyOn(pool, 'query').mockRejectedValue(caida);
    try {
      const espera = esperarDb(2);
      const resultado = expect(espera).rejects.toBe(caida);
      await vi.advanceTimersByTimeAsync(2000);
      await resultado;
      expect(pool.query).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('migrar', () => {
  it('en una base vacía crea el esquema una sola vez', async () => {
    const nombre = nombreNuevo();
    const url = await crearBase(nombre, true);
    vi.resetModules();
    vi.stubEnv('DATABASE_URL', url);
    const db = await import('../src/db.js');
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await db.migrar();
      expect(log.mock.calls).toEqual([
        ['Migración aplicada:', '001_inicial.sql'],
        ['Migración aplicada:', '002_fnbc.sql'],
        ['Migración aplicada:', '003_confirmar_mail.sql'],
      ]);
      const tablas = await db.todos(db.pool, "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
      expect(tablas.map((t) => t.tablename)).toEqual(
        expect.arrayContaining(['articulos', 'migraciones', 'pagos', 'registro', 'sesiones', 'usuarios', 'ventas']),
      );
      log.mockClear();
      await db.migrar();
      expect(log).not.toHaveBeenCalled();
      expect(await db.todos(db.pool, 'SELECT nombre FROM migraciones ORDER BY nombre')).toEqual([
        { nombre: '001_inicial.sql' },
        { nombre: '002_fnbc.sql' },
        { nombre: '003_confirmar_mail.sql' },
      ]);
    } finally {
      await db.pool.end();
      await borrarBase(nombre);
    }
  });

  it('en la base de la app no vuelve a aplicar lo que ya está', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await migrar();
    expect(log).not.toHaveBeenCalled();
  });
});

describe('conexiones cortadas', () => {
  it('si la base corta una conexión sin usar, lo anota y la API sigue andando', async () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    pool.emit('error', new Error('terminating connection due to administrator command'));
    expect(consola).toHaveBeenCalledWith('Se cortó una conexión con la base de datos:', 'terminating connection due to administrator command');
    expect(await uno(pool, 'SELECT 1 AS ok')).toEqual({ ok: 1 });
  });
});
