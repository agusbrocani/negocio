import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { cargarUsuario, requiereSesion, soloAdmin } from './auth.js';
import { pool } from './db.js';
import { rutasArticulos } from './rutas/articulos.js';
import { rutasAuth } from './rutas/auth.js';
import { rutasImportaciones } from './rutas/importaciones.js';
import { rutasNoCargados } from './rutas/noCargados.js';
import { rutasOrdenes } from './rutas/ordenes.js';
import { rutasProveedores } from './rutas/proveedores.js';
import { rutasRegistro, rutasReportes, rutasResumen } from './rutas/reportes.js';
import { rutasTrabajos } from './rutas/trabajos.js';
import { rutasUsuarios } from './rutas/usuarios.js';
import { rutasVentas } from './rutas/ventas.js';
import { ErrorApp } from './util.js';

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.get('/api/salud', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
});

app.use('/api', cargarUsuario);
app.use('/api/auth', rutasAuth);
app.use('/api/resumen', requiereSesion, rutasResumen);
app.use('/api/articulos', requiereSesion, rutasArticulos);
app.use('/api/ventas', requiereSesion, rutasVentas);
app.use('/api/trabajos', requiereSesion, rutasTrabajos);
app.use('/api/ordenes', requiereSesion, rutasOrdenes);
app.use('/api/proveedores', requiereSesion, rutasProveedores);
app.use('/api/usuarios', requiereSesion, rutasUsuarios);
app.use('/api/no-cargados', requiereSesion, soloAdmin, rutasNoCargados);
app.use('/api/importaciones', requiereSesion, soloAdmin, rutasImportaciones);
app.use('/api/reportes', requiereSesion, soloAdmin, rutasReportes);
app.use('/api/registro', requiereSesion, soloAdmin, rutasRegistro);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'No existe.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ErrorApp) {
    res.status(err.status).json({ error: err.message, ...err.extra });
    return;
  }
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'El archivo es muy grande: puede tener hasta 15 MB.' : 'No se pudo subir el archivo.' });
    return;
  }
  const tipo = (err as { type?: string }).type;
  if (tipo === 'entity.parse.failed') {
    res.status(400).json({ error: 'Los datos no son válidos.' });
    return;
  }
  if (tipo === 'entity.too.large') {
    res.status(413).json({ error: 'Se mandaron demasiados datos de una vez.' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Algo salió mal. Probá de nuevo y, si sigue pasando, avisale a un administrador.' });
});
