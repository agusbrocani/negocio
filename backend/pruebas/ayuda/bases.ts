import pg from 'pg';

// Dirección del servidor de la base de pruebas (docker-compose.pruebas.yml). Se puede cambiar con PRUEBAS_DB_URL.
export const URL_SERVIDOR = process.env.PRUEBAS_DB_URL ?? 'postgres://pruebas:pruebas@localhost:5434/postgres';
export const PLANTILLA = 'plantilla_pruebas';

export const urlDe = (base: string) => {
  const u = new URL(URL_SERVIDOR);
  u.pathname = '/' + base;
  return u.toString();
};

export async function conAdministrador<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: URL_SERVIDOR });
  try {
    await c.connect();
  } catch (e) {
    throw new Error(
      `No se pudo conectar con la base de pruebas (${URL_SERVIDOR}). ` +
        'Levantala con: docker compose -f docker-compose.pruebas.yml up -d --wait db',
      { cause: e },
    );
  }
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

export const nombreNuevo = () => `prueba_${process.pid}_${Math.random().toString(36).slice(2, 10)}`;

// Base nueva: copia de la plantilla (esquema y datos de ejemplo) o, con vacia, sin ninguna tabla.
export async function crearBase(nombre: string, vacia = false): Promise<string> {
  await conAdministrador((c) => c.query(`CREATE DATABASE ${nombre} TEMPLATE ${vacia ? 'template0' : PLANTILLA}`));
  return urlDe(nombre);
}

export async function borrarBase(nombre: string): Promise<void> {
  await conAdministrador((c) => c.query(`DROP DATABASE IF EXISTS ${nombre} WITH (FORCE)`));
}
