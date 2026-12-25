import { Router } from 'express';
import type pg from 'pg';
import { anotar } from '../auditoria.js';
import { quien } from '../auth.js';
import { pool, todos, tx, uno, type Fila } from '../db.js';
import { articuloDeStock, costoDeVenta, moverStock } from '../stock.js';
import { falla, idParam, leer } from '../util.js';
import { esquemaArticulo, guardarArticulo } from './articulos.js';

// Regularizar Ítem No Cargado (sólo Administrador).
export const rutasNoCargados = Router();

rutasNoCargados.get('/', async (_req, res) => {
  const filas = await todos(
    pool,
    `SELECT vi.id, vi.descripcion, vi.cantidad, vi.precio, v.fecha, u.nombre AS vendio
       FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id JOIN usuarios u ON u.id = v.usuario_id
      WHERE vi.no_cargado AND vi.regularizado_en IS NULL AND v.anulada_en IS NULL
      ORDER BY v.fecha DESC`,
  );
  res.json(filas);
});

async function itemPendiente(c: pg.PoolClient, id: number): Promise<Fila> {
  const it = await uno(
    c,
    `SELECT vi.* FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id
      WHERE vi.id = $1 AND vi.no_cargado AND vi.regularizado_en IS NULL AND v.anulada_en IS NULL FOR UPDATE OF vi`,
    [id],
  );
  if (!it) throw falla(409, 'Ese ítem ya no está pendiente de regularizar.');
  return it;
}

rutasNoCargados.post('/:id/vincular', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const articuloId = Number(req.body?.articulo_id);
  if (!Number.isInteger(articuloId) || articuloId <= 0) throw falla(400, 'Elegí el artículo.');
  await tx(async (c) => {
    const it = await itemPendiente(c, id);
    const a = await uno(c, 'SELECT id, nombre FROM articulos WHERE id = $1 AND activo', [articuloId]);
    if (!a) throw falla(404, 'Ese artículo no existe.');
    const stockId = await articuloDeStock(c, a.id);
    const costo = await costoDeVenta(c, a.id);
    await moverStock(c, stockId, -it.cantidad);
    await c.query(
      `UPDATE venta_items SET articulo_id = $2, costo = $3, stock_articulo_id = $4, regularizado_en = now(), regularizado_por = $5,
              regularizacion = 'Vinculado a un artículo' WHERE id = $1`,
      [id, a.id, costo, stockId, yo.id],
    );
    await anotar(c, yo.id, { tipo: 'Ítems no cargados', descripcion: `Vinculó "${it.descripcion}" a ${a.nombre}`, entidad: 'venta', entidadId: it.venta_id });
  });
  res.json({ mensaje: 'Ítem regularizado' });
});

// Crea el artículo con el stock que queda hoy (ya descontado lo vendido) y le vincula el ítem. El stock no se mueve
// ahora, pero queda anotado de qué artículo sale: si después se anula la venta, el stock vuelve.
rutasNoCargados.post('/:id/crear', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const d = leer(esquemaArticulo, req.body);
  await tx(async (c) => {
    const it = await itemPendiente(c, id);
    const articuloId = await guardarArticulo(c, yo, null, d);
    const costo = await costoDeVenta(c, articuloId);
    const stockId = await articuloDeStock(c, articuloId);
    await c.query(
      `UPDATE venta_items SET articulo_id = $2, costo = $3, stock_articulo_id = $4, regularizado_en = now(), regularizado_por = $5,
              regularizacion = 'Se creó el artículo' WHERE id = $1`,
      [id, articuloId, costo, stockId, yo.id],
    );
    await anotar(c, yo.id, { tipo: 'Ítems no cargados', descripcion: `Creó ${d.nombre} a partir de "${it.descripcion}"`, entidad: 'venta', entidadId: it.venta_id });
  });
  res.json({ mensaje: 'Ítem regularizado' });
});

rutasNoCargados.post('/:id/unico', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const bruto = req.body?.costo;
  const costo = bruto === null || bruto === undefined || bruto === '' ? null : Number(bruto);
  if (costo !== null && (!Number.isFinite(costo) || costo < 0)) throw falla(400, 'El costo no es válido.');
  await tx(async (c) => {
    const it = await itemPendiente(c, id);
    await c.query(
      `UPDATE venta_items SET costo = $2, regularizado_en = now(), regularizado_por = $3, regularizacion = 'Fue algo único' WHERE id = $1`,
      [id, costo, yo.id],
    );
    await anotar(c, yo.id, { tipo: 'Ítems no cargados', descripcion: `Marcó "${it.descripcion}" como algo único`, entidad: 'venta', entidadId: it.venta_id });
  });
  res.json({ mensaje: 'Ítem regularizado' });
});
