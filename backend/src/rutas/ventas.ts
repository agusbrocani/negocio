import { Router } from 'express';
import { z } from 'zod';
import { anotar } from '../auditoria.js';
import { quien } from '../auth.js';
import { pool, todos, tx, uno } from '../db.js';
import { articuloDeStock, costoDeVenta, moverStock } from '../stock.js';
import { esquemaPagos, falla, fechaISO, idParam, leer, MEDIOS, plata, redondear2, texto } from '../util.js';

export const rutasVentas = Router();

const esquemaVenta = z.object({
  items: z
    .array(
      z.object({
        articulo_id: z.number().int().nullable(),
        descripcion: z.string().trim().min(1, 'Falta la descripción de un ítem.').max(200, 'La descripción es muy larga.'),
        cantidad: z.number().int('La cantidad tiene que ser un número entero.').positive('La cantidad tiene que ser mayor que cero.'),
        precio: z.number().positive('Cada ítem tiene que tener un precio mayor que cero.'),
      }),
    )
    .min(1, 'Agregá al menos un ítem a la venta.')
    .max(300),
  pagos: esquemaPagos,
});

rutasVentas.post('/', async (req, res) => {
  const yo = quien(req);
  const d = leer(esquemaVenta, req.body);
  const total = redondear2(d.items.reduce((t, i) => t + i.cantidad * i.precio, 0));
  const pagado = redondear2(d.pagos.reduce((t, p) => t + p.monto, 0));
  if (Math.abs(total - pagado) > 0.009) throw falla(400, 'Los montos tienen que completar el total.');

  const id = await tx(async (c) => {
    const v = await uno(c, 'INSERT INTO ventas (usuario_id, total) VALUES ($1, $2) RETURNING id', [yo.id, total]);
    const ventaId: number = v!.id;
    for (const it of d.items) {
      if (it.articulo_id == null) {
        await c.query(
          'INSERT INTO venta_items (venta_id, descripcion, cantidad, precio, no_cargado) VALUES ($1, $2, $3, $4, TRUE)',
          [ventaId, it.descripcion, it.cantidad, it.precio],
        );
        continue;
      }
      const a = await uno(c, 'SELECT id, nombre, precio, activo FROM articulos WHERE id = $1', [it.articulo_id]);
      if (!a || !a.activo) throw falla(409, `${it.descripcion} ya no está a la venta. Quitalo y volvé a buscarlo.`);
      const stockId = await articuloDeStock(c, a.id);
      const costo = await costoDeVenta(c, a.id);
      await moverStock(c, stockId, -it.cantidad);
      await c.query(
        `INSERT INTO venta_items (venta_id, articulo_id, descripcion, cantidad, precio, precio_lista, costo, stock_articulo_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [ventaId, a.id, a.nombre, it.cantidad, it.precio, a.precio, costo, stockId],
      );
      if (a.precio != null && Math.abs(a.precio - it.precio) > 0.009) {
        await anotar(c, yo.id, {
          tipo: 'Precios',
          descripcion: `Cambió el precio en una venta: ${a.nombre}`,
          antes: plata(a.precio),
          despues: plata(it.precio),
          entidad: 'venta',
          entidadId: ventaId,
        });
      }
    }
    for (const p of d.pagos) {
      await c.query('INSERT INTO pagos (venta_id, medio, monto, usuario_id) VALUES ($1, $2, $3, $4)', [ventaId, p.medio, p.monto, yo.id]);
    }
    return ventaId;
  });
  const medios = [...new Set(d.pagos.map((p) => p.medio))].join(' y ');
  res.status(201).json({ id, total, mensaje: `Venta registrada: ${plata(total)} · ${medios}` });
});

function totalesPorMedio(pagos: { medio: string; monto: number }[]) {
  const t: Record<string, number> = Object.fromEntries(MEDIOS.map((m) => [m, 0]));
  for (const p of pagos) t[p.medio] = redondear2(t[p.medio]! + p.monto);
  return { ...t, total: redondear2(MEDIOS.reduce((s, m) => s + t[m]!, 0)) };
}

// Ventas del día: las ventas, sus pagos y aparte lo cobrado en trabajos ese día.
rutasVentas.get('/', async (req, res) => {
  const dia = req.query.dia
    ? leer(fechaISO, req.query.dia)
    : (await uno<{ d: string }>(pool, "SELECT to_char(current_date, 'YYYY-MM-DD') AS d"))!.d;
  const ventas = await todos(
    pool,
    `SELECT v.id, v.fecha, to_char(v.fecha, 'HH24:MI') AS hora, v.total, v.anulada_en, v.motivo_anulacion,
            u.nombre AS vendio, ua.nombre AS anulo,
            COALESCE((SELECT json_agg(json_build_object('descripcion', vi.descripcion, 'cantidad', vi.cantidad,
                                                        'precio', vi.precio, 'no_cargado', vi.no_cargado) ORDER BY vi.id)
                        FROM venta_items vi WHERE vi.venta_id = v.id), '[]') AS items,
            COALESCE((SELECT json_agg(json_build_object('medio', p.medio, 'monto', p.monto) ORDER BY p.id)
                        FROM pagos p WHERE p.venta_id = v.id), '[]') AS pagos
       FROM ventas v JOIN usuarios u ON u.id = v.usuario_id LEFT JOIN usuarios ua ON ua.id = v.anulada_por
      WHERE v.fecha >= $1::date AND v.fecha < $1::date + 1
      ORDER BY v.fecha DESC`,
    [dia],
  );
  const cobros = await todos<{ medio: string; monto: number } & Record<string, unknown>>(
    pool,
    `SELECT p.id, to_char(p.fecha, 'HH24:MI') AS hora, p.medio, p.monto, t.id AS trabajo_id, t.descripcion, t.cliente,
            u.nombre AS cobro
       FROM pagos p JOIN trabajos t ON t.id = p.trabajo_id JOIN usuarios u ON u.id = p.usuario_id
      WHERE p.fecha >= $1::date AND p.fecha < $1::date + 1
      ORDER BY p.fecha DESC`,
    [dia],
  );
  const pagosValidos = ventas.filter((v) => !v.anulada_en).flatMap((v) => v.pagos as { medio: string; monto: number }[]);
  res.json({ dia, ventas, cobros, totales: totalesPorMedio(pagosValidos), totalesCobros: totalesPorMedio(cobros) });
});

rutasVentas.post('/:id/anular', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const motivo = texto(req.body?.motivo);
  if (!motivo) throw falla(400, 'Ingresá el motivo.');
  await tx(async (c) => {
    const v = await uno(c, "SELECT id, total, anulada_en, to_char(fecha, 'DD/MM HH24:MI') AS cuando FROM ventas WHERE id = $1 FOR UPDATE", [id]);
    if (!v) throw falla(404, 'Esa venta no existe.');
    if (v.anulada_en) throw falla(409, 'Esa venta ya está anulada.');
    const items = await todos(c, 'SELECT stock_articulo_id, cantidad FROM venta_items WHERE venta_id = $1', [id]);
    for (const it of items) await moverStock(c, it.stock_articulo_id, it.cantidad);
    await c.query('UPDATE ventas SET anulada_en = now(), anulada_por = $2, motivo_anulacion = $3 WHERE id = $1', [id, yo.id, motivo]);
    await anotar(c, yo.id, {
      tipo: 'Ventas anuladas',
      descripcion: `Anuló la venta del ${v.cuando}: ${motivo}`,
      antes: plata(v.total),
      despues: 'Anulada',
      entidad: 'venta',
      entidadId: id,
    });
  });
  res.json({ mensaje: 'Venta anulada' });
});
