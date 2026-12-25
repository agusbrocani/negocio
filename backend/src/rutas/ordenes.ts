import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { anotar } from '../auditoria.js';
import { esAdmin, quien } from '../auth.js';
import { pool, todos, tx, uno, type Fila } from '../db.js';
import { falla, idParam, leer } from '../util.js';

export const rutasOrdenes = Router();

// Lo que ya está pedido y todavía no llegó, por artículo.
const YA_PEDIDO = `SELECT oi.articulo_id, SUM(GREATEST(oi.pedida - oi.recibida, 0)) AS ya_pedido
                     FROM orden_items oi JOIN ordenes o ON o.id = oi.orden_id
                    WHERE o.estado = 'PENDIENTE' GROUP BY oi.articulo_id`;
const FALTA = `a.activo AND a.tipo = 'Producto' AND a.descuenta_de_id IS NULL AND a.minimo > 0
               AND a.stock + COALESCE(yp.ya_pedido, 0) < a.minimo`;

// Cantidad sugerida: reponer hasta el doble del mínimo, sin contar lo que ya está pedido.
const sugerida = (f: Fila) => Math.max(0, 2 * f.minimo - f.stock - f.ya_pedido);

// El Vendedor no recibe costos: el total estimado se lo calcula la API (ver /total-estimado).
const sinCosto = ({ costo: _c, ...resto }: Fila): Fila => resto;

rutasOrdenes.get('/', async (_req, res) => {
  const ordenes = await todos(
    pool,
    `SELECT o.id, o.estado, o.creada_en, o.cerrada_en, o.proveedor_id, p.nombre AS proveedor, u.nombre AS pidio,
            (SELECT COUNT(*) FROM orden_items oi WHERE oi.orden_id = o.id AND oi.recibida < oi.pedida) AS falta_recibir,
            (SELECT COALESCE(SUM(oi.pedida * oi.costo), 0) FROM orden_items oi WHERE oi.orden_id = o.id) AS total_estimado
       FROM ordenes o JOIN proveedores p ON p.id = o.proveedor_id JOIN usuarios u ON u.id = o.creada_por
      ORDER BY (o.estado = 'PENDIENTE') DESC, o.id DESC
      LIMIT 300`,
  );
  const f = await uno(pool, `SELECT COUNT(*) AS n FROM articulos a LEFT JOIN (${YA_PEDIDO}) yp ON yp.articulo_id = a.id WHERE ${FALTA}`);
  res.json({ ordenes, faltantes: f!.n });
});

rutasOrdenes.get('/faltantes', async (req, res) => {
  const proveedorId = idParam(req.query.proveedor_id);
  const filas = await todos(
    pool,
    `SELECT a.id AS articulo_id, a.nombre, ap.codigo, a.stock, a.minimo, COALESCE(yp.ya_pedido, 0) AS ya_pedido, a.costo
       FROM articulos a
       JOIN articulo_proveedor ap ON ap.articulo_id = a.id AND ap.proveedor_id = $1
       LEFT JOIN (${YA_PEDIDO}) yp ON yp.articulo_id = a.id
      WHERE ${FALTA}
      ORDER BY a.nombre`,
    [proveedorId],
  );
  const conSugerida = filas.map((f) => ({ ...f, sugerida: sugerida(f) }));
  res.json(esAdmin(req) ? conSugerida : conSugerida.map(sinCosto));
});

rutasOrdenes.get('/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const o = await uno(
    pool,
    `SELECT o.id, o.estado, o.creada_en, o.cerrada_en, o.proveedor_id, p.nombre AS proveedor, p.forma_pedido, u.nombre AS pidio
       FROM ordenes o JOIN proveedores p ON p.id = o.proveedor_id JOIN usuarios u ON u.id = o.creada_por WHERE o.id = $1`,
    [id],
  );
  if (!o) throw falla(404, 'Esa orden no existe.');
  o.items = await todos(
    pool,
    `SELECT oi.articulo_id, a.nombre, oi.codigo, oi.pedida, oi.recibida, oi.costo, a.stock, a.minimo,
            COALESCE(yp.ya_pedido, 0) - GREATEST(oi.pedida - oi.recibida, 0) AS ya_pedido_otras
       FROM orden_items oi JOIN articulos a ON a.id = oi.articulo_id
       LEFT JOIN (${YA_PEDIDO}) yp ON yp.articulo_id = oi.articulo_id
      WHERE oi.orden_id = $1 ORDER BY a.nombre`,
    [id],
  );
  if (!esAdmin(req)) o.items = o.items.map(sinCosto);
  res.json(o);
});

const esquemaItems = z
  .array(
    z.object({
      articulo_id: z.number().int(),
      cantidad: z.number().int('Las cantidades tienen que ser números enteros.').min(0, 'Las cantidades no pueden ser negativas.'),
    }),
  )
  .max(500);

// Total estimado de lo que se va a pedir, con el costo actual de cada artículo (el que se guarda en la orden).
// Lo calcula la API para que el Vendedor vea el total, también de lo agregado a mano, sin recibir cada costo.
rutasOrdenes.post('/total-estimado', async (req, res) => {
  const pedidos = leer(z.object({ items: esquemaItems }), req.body).items.filter((i) => i.cantidad > 0);
  const r = await uno(
    pool,
    `SELECT COALESCE(SUM(a.costo * x.cantidad), 0) AS total, COALESCE(bool_or(a.costo IS NULL), FALSE) AS sin_costo
       FROM unnest($1::int[], $2::int[]) AS x (articulo_id, cantidad) JOIN articulos a ON a.id = x.articulo_id`,
    [pedidos.map((i) => i.articulo_id), pedidos.map((i) => i.cantidad)],
  );
  res.json({ total: r!.total, sin_costo: r!.sin_costo });
});

async function cargarItem(c: pg.PoolClient, proveedorId: number, articuloId: number) {
  const a = await uno(
    c,
    `SELECT a.id, a.nombre, a.costo, COALESCE(ap.codigo, a.codigo, '') AS codigo
       FROM articulos a LEFT JOIN articulo_proveedor ap ON ap.articulo_id = a.id AND ap.proveedor_id = $2
      WHERE a.id = $1 AND a.tipo = 'Producto'`,
    [articuloId, proveedorId],
  );
  if (!a) throw falla(404, 'Uno de los artículos no existe o no es un producto.');
  return a;
}

rutasOrdenes.post('/', async (req, res) => {
  const yo = quien(req);
  const d = leer(z.object({ proveedor_id: z.number({ error: 'Elegí el proveedor.' }).int('Elegí el proveedor.'), items: esquemaItems }), req.body);
  const items = d.items.filter((i) => i.cantidad > 0);
  if (!items.length) throw falla(400, 'Agregá al menos un artículo.');
  const id = await tx(async (c) => {
    const p = await uno(c, 'SELECT nombre FROM proveedores WHERE id = $1 AND activo', [d.proveedor_id]);
    if (!p) throw falla(404, 'Ese proveedor no existe o está dado de baja.');
    const o = await uno(c, 'INSERT INTO ordenes (proveedor_id, creada_por) VALUES ($1, $2) RETURNING id', [d.proveedor_id, yo.id]);
    const ordenId: number = o!.id;
    const vistos = new Set<number>();
    for (const it of items) {
      if (vistos.has(it.articulo_id)) throw falla(400, 'Hay un artículo repetido en la orden.');
      vistos.add(it.articulo_id);
      const a = await cargarItem(c, d.proveedor_id, it.articulo_id);
      await c.query('INSERT INTO orden_items (orden_id, articulo_id, codigo, pedida, costo) VALUES ($1, $2, $3, $4, $5)', [
        ordenId,
        a.id,
        a.codigo,
        it.cantidad,
        a.costo,
      ]);
    }
    await anotar(c, yo.id, { tipo: 'Órdenes', descripcion: `Creó la orden Nº ${ordenId} a ${p.nombre}`, despues: 'PENDIENTE', entidad: 'orden', entidadId: ordenId });
    return ordenId;
  });
  res.status(201).json({ id, mensaje: 'Orden guardada' });
});

async function ordenPendiente(c: pg.PoolClient, id: number): Promise<Fila> {
  const o = await uno(c, 'SELECT o.*, p.nombre AS proveedor FROM ordenes o JOIN proveedores p ON p.id = o.proveedor_id WHERE o.id = $1 FOR UPDATE OF o', [id]);
  if (!o) throw falla(404, 'Esa orden no existe.');
  if (o.estado !== 'PENDIENTE') throw falla(409, 'Esa orden ya no está pendiente.');
  return o;
}

rutasOrdenes.put('/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const { items } = leer(z.object({ items: esquemaItems }), req.body);
  await tx(async (c) => {
    const o = await ordenPendiente(c, id);
    const actuales = new Map((await todos(c, 'SELECT * FROM orden_items WHERE orden_id = $1', [id])).map((i) => [i.articulo_id as number, i]));
    const nuevos = new Map(items.map((i) => [i.articulo_id, i.cantidad]));
    for (const [articuloId, actual] of actuales) {
      const cantidad = nuevos.get(articuloId) ?? 0;
      if (cantidad < actual.recibida) {
        const a = await uno(c, 'SELECT nombre FROM articulos WHERE id = $1', [articuloId]);
        throw falla(400, `De ${a!.nombre} ya llegaron ${actual.recibida}: no se puede pedir menos.`);
      }
      if (cantidad === 0) await c.query('DELETE FROM orden_items WHERE orden_id = $1 AND articulo_id = $2', [id, articuloId]);
      else await c.query('UPDATE orden_items SET pedida = $3 WHERE orden_id = $1 AND articulo_id = $2', [id, articuloId, cantidad]);
    }
    for (const [articuloId, cantidad] of nuevos) {
      if (actuales.has(articuloId) || cantidad <= 0) continue;
      const a = await cargarItem(c, o.proveedor_id, articuloId);
      await c.query('INSERT INTO orden_items (orden_id, articulo_id, codigo, pedida, costo) VALUES ($1, $2, $3, $4, $5)', [id, a.id, a.codigo, cantidad, a.costo]);
    }
    const quedan = await uno(c, 'SELECT COUNT(*) AS n FROM orden_items WHERE orden_id = $1', [id]);
    if (!quedan!.n) throw falla(400, 'Agregá al menos un artículo.');
    await anotar(c, yo.id, { tipo: 'Órdenes', descripcion: `Modificó la orden Nº ${id} a ${o.proveedor}`, entidad: 'orden', entidadId: id });
  });
  res.json({ id, mensaje: 'Orden guardada' });
});

rutasOrdenes.post('/:id/cancelar', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  await tx(async (c) => {
    const o = await ordenPendiente(c, id);
    await c.query("UPDATE ordenes SET estado = 'CANCELADA', cerrada_en = now() WHERE id = $1", [id]);
    await anotar(c, yo.id, { tipo: 'Órdenes', descripcion: `Canceló la orden Nº ${id} a ${o.proveedor}`, antes: 'PENDIENTE', despues: 'CANCELADA', entidad: 'orden', entidadId: id });
  });
  res.json({ mensaje: 'Orden cancelada' });
});

// Registrar Recepción de Orden de Compra: lo que llegó suma al stock.
rutasOrdenes.post('/:id/recepcion', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const d = leer(
    z.object({ items: esquemaItems, cerrar: z.boolean().default(false), confirmar_exceso: z.boolean().default(false) }),
    req.body,
  );
  const r = await tx(async (c) => {
    const o = await ordenPendiente(c, id);
    const items = await todos(c, 'SELECT oi.*, a.nombre FROM orden_items oi JOIN articulos a ON a.id = oi.articulo_id WHERE oi.orden_id = $1', [id]);
    const porArticulo = new Map(items.map((i) => [i.articulo_id as number, i]));
    const llegan = d.items.filter((i) => i.cantidad > 0 && porArticulo.has(i.articulo_id));
    if (!llegan.length && !d.cerrar) throw falla(400, 'Ingresá qué llegó.');
    const exceso = llegan
      .map((i) => ({ ...i, item: porArticulo.get(i.articulo_id)! }))
      .filter((i) => i.cantidad > Math.max(0, i.item.pedida - i.item.recibida))
      .map((i) => ({ nombre: i.item.nombre, pendiente: Math.max(0, i.item.pedida - i.item.recibida), llego: i.cantidad }));
    if (exceso.length && !d.confirmar_exceso) throw falla(409, 'Llegó más de lo pedido. ¿Está bien?', { exceso });
    for (const i of llegan) {
      await c.query('UPDATE orden_items SET recibida = recibida + $3 WHERE orden_id = $1 AND articulo_id = $2', [id, i.articulo_id, i.cantidad]);
      await c.query('UPDATE articulos SET stock = stock + $2 WHERE id = $1', [i.articulo_id, i.cantidad]);
    }
    const pendientes = await todos(
      c,
      `SELECT a.nombre, oi.pedida - oi.recibida AS falta FROM orden_items oi JOIN articulos a ON a.id = oi.articulo_id
        WHERE oi.orden_id = $1 AND oi.recibida < oi.pedida ORDER BY a.nombre`,
      [id],
    );
    const cerrada = d.cerrar || pendientes.length === 0;
    if (cerrada) await c.query("UPDATE ordenes SET estado = 'RECIBIDA', cerrada_en = now() WHERE id = $1", [id]);
    const unidades = llegan.reduce((t, i) => t + i.cantidad, 0);
    await anotar(c, yo.id, {
      tipo: 'Órdenes',
      descripcion: `Registró la recepción de la orden Nº ${id} de ${o.proveedor}: ${unidades} unidades`,
      antes: 'PENDIENTE',
      despues: cerrada ? 'RECIBIDA' : 'PENDIENTE',
      entidad: 'orden',
      entidadId: id,
    });
    return { cerrada, pendientes, llegoTodo: pendientes.length === 0 };
  });
  const mensaje = r.cerrada
    ? r.llegoTodo
      ? 'Recepción registrada. La orden quedó RECIBIDA.'
      : 'La orden quedó RECIBIDA.'
    : 'Recepción registrada';
  res.json({ estado: r.cerrada ? 'RECIBIDA' : 'PENDIENTE', pendientes: r.cerrada ? [] : r.pendientes, mensaje });
});
