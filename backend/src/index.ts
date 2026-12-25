import { app } from './app.js';
import { config } from './config.js';
import { esperarDb, migrar, pool } from './db.js';
import { sembrarDemo } from './semilla.js';

await esperarDb();
await migrar();
if (config.sembrarDemo) await sembrarDemo();

// Limpieza diaria de sesiones y enlaces de recuperación vencidos.
const limpiar = () =>
  pool
    .query("DELETE FROM sesiones WHERE expira_en < now(); DELETE FROM recuperaciones WHERE expira_en < now() - interval '7 days'")
    .catch((e) => console.error('No se pudo limpiar sesiones vencidas:', e));
void limpiar();
setInterval(limpiar, 24 * 3_600_000).unref();

const servidor = app.listen(config.puerto, () => {
  console.log(`API de ${config.negocio} escuchando en el puerto ${config.puerto}`);
});

const cerrar = () => {
  servidor.close(() => {
    void pool.end().finally(() => process.exit(0));
  });
};
process.on('SIGTERM', cerrar);
process.on('SIGINT', cerrar);
