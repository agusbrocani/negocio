import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

// NUMERIC y BIGINT llegan como texto: se convierten a número. DATE queda como 'AAAA-MM-DD'.
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 10,
  // Las fechas se agrupan por día según la hora del local.
  options: `-c timezone=${config.zonaHoraria}`,
});

// Si la base corta una conexión que estaba sin usar (por ejemplo, al reiniciarse), el pool abre otra la próxima vez.
// Sin este aviso, ese corte tiraría abajo la API entera.
pool.on('error', (e) => {
  console.error('Se cortó una conexión con la base de datos:', e.message);
});

export type Cliente = pg.Pool | pg.PoolClient;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Fila = Record<string, any>;

export async function uno<T = Fila>(db: Cliente, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await db.query(sql, params)).rows[0] as T | undefined;
}

export async function todos<T = Fila>(db: Cliente, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query(sql, params)).rows as T[];
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

export async function esperarDb(intentos = 30): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (e) {
      if (i >= intentos) throw e;
      console.log('Esperando la base de datos...');
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

const dirMigraciones = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migraciones');

export async function migrar(): Promise<void> {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS migraciones (nombre TEXT PRIMARY KEY, aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now())',
  );
  const hechas = new Set((await todos(pool, 'SELECT nombre FROM migraciones')).map((f) => f.nombre as string));
  const archivos = (await readdir(dirMigraciones)).filter((f) => f.endsWith('.sql')).sort();
  for (const archivo of archivos) {
    if (hechas.has(archivo)) continue;
    const sql = await readFile(path.join(dirMigraciones, archivo), 'utf8');
    await tx(async (c) => {
      await c.query(sql);
      await c.query('INSERT INTO migraciones (nombre) VALUES ($1)', [archivo]);
    });
    console.log('Migración aplicada:', archivo);
  }
}
