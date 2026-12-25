import { Router } from 'express';
import { z } from 'zod';
import { esAdmin, quien } from '../auth.js';
import { ControladorOrdenes } from '../controladores/ordenes.js';
import { pool, todos, uno, type Fila } from '../db.js';
import { falla, idParam, leer } from '../util.js';

export const rutasOrdenes = Router();
const controlador = new ControladorOrdenes();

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

rutasOrdenes.post('/', async (req, res) => {
  const d = leer(z.object({ proveedor_id: z.number({ error: 'Elegí el proveedor.' }).int('Elegí el proveedor.'), items: esquemaItems }), req.body);
  const id = await controlador.registrarOrden(d.proveedor_id, d.items.filter((i) => i.cantidad > 0), quien(req).id);
  res.status(201).json({ id, mensaje: 'Orden guardada' });
});

rutasOrdenes.put('/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const { items } = leer(z.object({ items: esquemaItems }), req.body);
  await controlador.modificarOrden(id, items, quien(req).id);
  res.json({ id, mensaje: 'Orden guardada' });
});

rutasOrdenes.post('/:id/cancelar', async (req, res) => {
  await controlador.cancelarOrden(idParam(req.params.id), quien(req).id);
  res.json({ mensaje: 'Orden cancelada' });
});

// Registrar Recepción de Orden de Compra: lo que llegó suma al stock.
rutasOrdenes.post('/:id/recepcion', async (req, res) => {
  const id = idParam(req.params.id);
  const d = leer(
    z.object({ items: esquemaItems, cerrar: z.boolean().default(false), confirmar_exceso: z.boolean().default(false) }),
    req.body,
  );
  const orden = await controlador.registrarRecepcionDeOrdenDeCompra(id, d.items, d.cerrar, d.confirmar_exceso, quien(req).id);
  const estado = orden.estadoActual();
  const faltan = orden.lineasActuales().filter((l) => l.pendiente() > 0).map((l) => ({ nombre: l.articulo.nombre, falta: l.pendiente() }));
  if (estado === 'PENDIENTE') {
    res.json({ estado, pendientes: faltan, mensaje: 'Recepción registrada' });
    return;
  }
  res.json({ estado, pendientes: [], mensaje: faltan.length ? 'La orden quedó RECIBIDA.' : 'Recepción registrada. La orden quedó RECIBIDA.' });
});
