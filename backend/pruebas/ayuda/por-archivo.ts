import { afterAll } from 'vitest';
import { borrarBase, crearBase, nombreNuevo } from './bases.js';

// Cada archivo de pruebas trabaja sobre su propia copia de la base: corren en paralelo sin pisarse.
const nombre = nombreNuevo();
process.env.DATABASE_URL = await crearBase(nombre);
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = '9';

// La conexión que usan la API y las pruebas del archivo (algunas pruebas cargan otra copia de los módulos y cierran la suya).
const { pool } = await import('../../src/db.js');

afterAll(async () => {
  await pool.end().catch(() => undefined);
  await borrarBase(nombre);
});
