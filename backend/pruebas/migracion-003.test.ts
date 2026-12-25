import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { borrarBase, crearBase, nombreNuevo } from './ayuda/bases.js';

// Migración 003 (confirmar el mail) sobre una base como las que ya están instaladas: 001 y 002 aplicadas y cuentas
// que ya usaban la app. Se aplica con migrar(), como al arrancar la API, y después se entra con la API sobre esa base.

const MIGRACIONES = new URL('../migraciones/', import.meta.url);
const ESQUEMA_001 = await readFile(new URL('001_inicial.sql', MIGRACIONES), 'utf8');
const ESQUEMA_002 = await readFile(new URL('002_fnbc.sql', MIGRACIONES), 'utf8');
const CLAVE = 'demo1234';
const CLAVE_HASH = await bcrypt.hash(CLAVE, 4);

const CUENTAS = [
  { nombre: 'Oscar', mail: 'admin@ejemplo.com', rol: 'Administrador', activo: true, creado: '2026-01-10 09:00:00.123456-03' },
  { nombre: 'Vendedora', mail: 'vendedora@ejemplo.com', rol: 'Vendedor', activo: true, creado: '2026-03-02 10:30:00-03' },
  { nombre: 'Espera rol', mail: 'espera@ejemplo.com', rol: null, activo: true, creado: '2026-12-20 18:00:00-03' },
  { nombre: 'De baja', mail: 'baja@ejemplo.com', rol: 'Vendedor', activo: false, creado: '2026-02-01 08:00:00-03' },
];

const nombre = nombreNuevo();
const url = await crearBase(nombre, true);
const vieja = new pg.Client({ connectionString: url });
await vieja.connect();
try {
  await vieja.query(ESQUEMA_001);
  await vieja.query(ESQUEMA_002);
  await vieja.query('CREATE TABLE migraciones (nombre TEXT PRIMARY KEY, aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now())');
  await vieja.query("INSERT INTO migraciones (nombre) VALUES ('001_inicial.sql'), ('002_fnbc.sql')");
  for (const c of CUENTAS) {
    await vieja.query('INSERT INTO usuarios (nombre, mail, clave_hash, rol, activo, creado_en) VALUES ($1, $2, $3, $4, $5, $6)', [
      c.nombre,
      c.mail,
      CLAVE_HASH,
      c.rol,
      c.activo,
      c.creado,
    ]);
  }
} finally {
  await vieja.end();
}

// La API y migrar() usan esta base, no la copia de la plantilla.
vi.resetModules();
process.env.DATABASE_URL = url;
const api = await import('./ayuda/api.js');
const { migrar, pool } = await import('../src/db.js');
api.usarApi();

const aplicadas: unknown[][] = [];
beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void aplicadas.push(args));
  await migrar();
});

afterAll(async () => {
  await pool.end();
  await borrarBase(nombre);
});

describe('migración 003: confirmar el mail', () => {
  it('se aplica sólo ella', () => {
    expect(aplicadas).toEqual([['Migración aplicada:', '003_confirmar_mail.sql']]);
  });

  it('las cuentas que ya existían quedan confirmadas, con la fecha en que se crearon', async () => {
    expect(await api.sql('SELECT mail, mail_confirmado_en = creado_en AS igual FROM usuarios ORDER BY id')).toEqual(
      CUENTAS.map((c) => ({ mail: c.mail, igual: true })),
    );
    expect(await api.sql('SELECT 1 FROM confirmaciones')).toHaveLength(0);
  });

  it('cada cuenta entra o no entra igual que antes', async () => {
    for (const mail of ['admin@ejemplo.com', 'vendedora@ejemplo.com']) {
      expect((await api.cliente().post('/auth/login', { mail, clave: CLAVE })).status, mail).toBe(200);
    }
    const espera = await api.cliente().post('/auth/login', { mail: 'espera@ejemplo.com', clave: CLAVE });
    expect(espera.datos).toEqual({ error: 'Tu cuenta todavía no tiene un rol. Pedile a un administrador que te lo asigne.' });
    const baja = await api.cliente().post('/auth/login', { mail: 'baja@ejemplo.com', clave: CLAVE });
    expect(baja.datos).toEqual({ error: 'Tu cuenta está dada de baja. Consultá a un administrador.' });
  });

  it('la cuenta que esperaba un rol lo sigue esperando', async () => {
    const admin = await api.comoAdmin();
    expect((await admin.get('/resumen')).datos.usuariosSinRol).toBe(1);
    expect((await admin.get('/usuarios')).datos[0]).toMatchObject({ mail: 'espera@ejemplo.com', rol: null, mail_confirmado: true });
  });
});
