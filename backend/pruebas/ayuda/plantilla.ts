import { borrarBase, conAdministrador, PLANTILLA, urlDe } from './bases.js';

// Se corre una vez antes de todas las pruebas: arma la base plantilla con las migraciones y los datos de ejemplo.
export async function setup(): Promise<void> {
  await conAdministrador(async (c) => {
    // Restos de una corrida anterior que se cortó a la mitad.
    const viejas = await c.query("SELECT datname FROM pg_database WHERE datname LIKE 'prueba\\_%' OR datname = $1", [PLANTILLA]);
    for (const { datname } of viejas.rows) await c.query(`DROP DATABASE ${datname} WITH (FORCE)`);
    await c.query(`CREATE DATABASE ${PLANTILLA} TEMPLATE template0`);
  });
  process.env.DATABASE_URL = urlDe(PLANTILLA);
  const { migrar, pool } = await import('../../src/db.js');
  const { sembrarDemo } = await import('../../src/semilla.js');
  const log = console.log;
  console.log = () => undefined;
  try {
    await migrar();
    await sembrarDemo();
  } finally {
    console.log = log;
    await pool.end();
  }
}

export async function teardown(): Promise<void> {
  await borrarBase(PLANTILLA);
}
