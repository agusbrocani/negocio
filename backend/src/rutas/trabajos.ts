import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { anotar } from '../auditoria.js';
import { quien } from '../auth.js';
import { pool, todos, tx, uno, type Cliente } from '../db.js';
import { articuloDeStock, moverStock } from '../stock.js';
import { esquemaPagos, falla, fechaISO, idParam, leer, plata, redondear2 } from '../util.js';

export const rutasTrabajos = Router();

const SELECT_TRABAJO = `
  SELECT t.id, t.tipo, t.estado, t.responsable_id, r.nombre AS responsable, t.descripcion, t.cliente, t.telefono,
         t.direccion, t.dia, to_char(t.hora, 'HH24:MI') AS hora, t.presupuesto, t.creado_en, t.entregado_en,
         COALESCE(p.pagado, 0) AS pagado,
         CASE WHEN t.presupuesto IS NULL THEN NULL ELSE t.presupuesto - COALESCE(p.pagado, 0) END AS saldo
    FROM trabajos t
    LEFT JOIN usuarios r ON r.id = t.responsable_id
    LEFT JOIN (SELECT trabajo_id, SUM(monto) AS pagado FROM pagos WHERE trabajo_id IS NOT NULL GROUP BY trabajo_id) p
           ON p.trabajo_id = t.id`;

rutasTrabajos.get('/', async (_req, res) => {
  const filas = await todos(
    pool,
    `${SELECT_TRABAJO}
     WHERE t.estado <> 'Cancelado' AND (t.estado <> 'Entregado' OR t.entregado_en > now() - interval '14 days')
     ORDER BY t.dia NULLS LAST, t.hora NULLS LAST, t.id`,
  );
  res.json(filas);
});

rutasTrabajos.get('/con-saldo', async (_req, res) => {
  const filas = await todos(
    pool,
    `SELECT * FROM (${SELECT_TRABAJO} WHERE t.estado <> 'Cancelado') x WHERE x.saldo > 0 ORDER BY x.dia NULLS LAST, x.id`,
  );
  res.json(filas);
});

rutasTrabajos.get('/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const t = await uno(pool, `${SELECT_TRABAJO} WHERE t.id = $1`, [id]);
  if (!t) throw falla(404, 'Ese trabajo no existe.');
  t.cancelado = t.estado === 'Cancelado';
  t.productos = await todos(
    pool,
    `SELECT tp.articulo_id, tp.cantidad, a.nombre, a.codigo FROM trabajo_productos tp JOIN articulos a ON a.id = tp.articulo_id
      WHERE tp.trabajo_id = $1 ORDER BY a.nombre`,
    [id],
  );
  t.pagos = await todos(
    pool,
    `SELECT p.id, p.fecha, p.medio, p.monto, u.nombre AS cobro FROM pagos p JOIN usuarios u ON u.id = p.usuario_id
      WHERE p.trabajo_id = $1 ORDER BY p.fecha`,
    [id],
  );
  res.json(t);
});

const textoCorto = z.string().trim().max(300, 'Hay un dato muy largo.');
const esquemaTrabajo = z.object({
  descripcion: z.string().trim().min(1, 'Ingresá qué hay que hacer.').max(300, 'La descripción es muy larga.'),
  tipo: z.enum(['A domicilio', 'En el local']),
  estado: z.enum(['Pendiente', 'En curso', 'Listo', 'Entregado']),
  responsable_id: z.number().int().nullable(),
  cliente: textoCorto,
  telefono: textoCorto,
  direccion: textoCorto,
  dia: fechaISO.nullable(),
  hora: z.string().regex(/^\d{2}:\d{2}$/, 'La hora no es válida.').nullable(),
  presupuesto: z.number().positive('El presupuesto tiene que ser mayor que cero.').nullable(),
  productos: z
    .array(z.object({ articulo_id: z.number().int(), cantidad: z.number().int().positive('La cantidad tiene que ser mayor que cero.') }))
    .max(60),
  sena: esquemaPagos.optional(),
});
type DatosTrabajo = z.infer<typeof esquemaTrabajo>;

// Los productos de un trabajo se descuentan del stock cuando se entrega, y vuelven si deja de estar entregado.
async function moverStockTrabajo(c: Cliente, trabajoId: number, signo: 1 | -1) {
  const productos = await todos(c, 'SELECT articulo_id, cantidad FROM trabajo_productos WHERE trabajo_id = $1', [trabajoId]);
  for (const p of productos) await moverStock(c, await articuloDeStock(c, p.articulo_id), signo * p.cantidad);
}

// Se llama con el stock todavía sin descontar: al crear el trabajo, o al editarlo después de devolver lo descontado.
async function sincronizarStock(c: Cliente, trabajoId: number, estado: DatosTrabajo['estado']) {
  if (estado === 'Entregado') {
    await moverStockTrabajo(c, trabajoId, -1);
    await c.query('UPDATE trabajos SET stock_descontado = TRUE, entregado_en = COALESCE(entregado_en, now()) WHERE id = $1', [trabajoId]);
  } else {
    await c.query('UPDATE trabajos SET stock_descontado = FALSE, entregado_en = NULL WHERE id = $1', [trabajoId]);
  }
}

async function guardarProductos(c: pg.PoolClient, trabajoId: number, productos: DatosTrabajo['productos']) {
  await c.query('DELETE FROM trabajo_productos WHERE trabajo_id = $1', [trabajoId]);
  const juntos = new Map<number, number>();
  for (const p of productos) juntos.set(p.articulo_id, (juntos.get(p.articulo_id) ?? 0) + p.cantidad);
  for (const [articuloId, cantidad] of juntos) {
    const a = await uno(c, 'SELECT 1 FROM articulos WHERE id = $1', [articuloId]);
    if (!a) throw falla(404, 'Uno de los productos no existe.');
    await c.query('INSERT INTO trabajo_productos (trabajo_id, articulo_id, cantidad) VALUES ($1, $2, $3)', [trabajoId, articuloId, cantidad]);
  }
}

async function validarResponsable(c: Cliente, id: number | null) {
  if (id == null) return;
  if (!(await uno(c, 'SELECT 1 FROM usuarios WHERE id = $1 AND activo AND rol IS NOT NULL', [id]))) {
    throw falla(400, 'Elegí quién lo hace.');
  }
}

async function cobrar(c: Cliente, trabajoId: number, usuarioId: number, pagos: { medio: string; monto: number }[]) {
  for (const p of pagos) {
    await c.query('INSERT INTO pagos (trabajo_id, medio, monto, usuario_id) VALUES ($1, $2, $3, $4)', [trabajoId, p.medio, p.monto, usuarioId]);
  }
}

const sumar = (pagos: { monto: number }[]) => redondear2(pagos.reduce((t, p) => t + p.monto, 0));

rutasTrabajos.post('/', async (req, res) => {
  const yo = quien(req);
  const d = leer(esquemaTrabajo, req.body);
  const sena = d.sena ? sumar(d.sena) : 0;
  if (d.presupuesto != null && sena > d.presupuesto) throw falla(400, 'La seña no puede ser mayor que el presupuesto.');
  const id = await tx(async (c) => {
    await validarResponsable(c, d.responsable_id);
    const t = await uno(
      c,
      `INSERT INTO trabajos (tipo, estado, responsable_id, descripcion, cliente, telefono, direccion, dia, hora, presupuesto, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [d.tipo, d.estado, d.responsable_id, d.descripcion, d.cliente, d.telefono, d.direccion, d.dia, d.hora, d.presupuesto, yo.id],
    );
    const trabajoId: number = t!.id;
    await guardarProductos(c, trabajoId, d.productos);
    if (d.sena) await cobrar(c, trabajoId, yo.id, d.sena);
    await sincronizarStock(c, trabajoId, d.estado);
    await anotar(c, yo.id, { tipo: 'Trabajos', descripcion: `Creó el trabajo: ${d.descripcion}`, despues: d.estado, entidad: 'trabajo', entidadId: trabajoId });
    return trabajoId;
  });
  let mensaje = 'Trabajo guardado';
  if (sena > 0) {
    mensaje += `. Seña cobrada: ${plata(sena)}`;
    if (d.presupuesto != null) mensaje += `. Saldo: ${plata(d.presupuesto - sena)}`;
  }
  res.status(201).json({ id, mensaje });
});

rutasTrabajos.put('/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const d = leer(esquemaTrabajo, req.body);
  await tx(async (c) => {
    const antes = await uno(c, 'SELECT * FROM trabajos WHERE id = $1 FOR UPDATE', [id]);
    if (!antes) throw falla(404, 'Ese trabajo no existe.');
    if (antes.estado === 'Cancelado') throw falla(409, 'Ese trabajo está cancelado.');
    await validarResponsable(c, d.responsable_id);
    // Si ya se había descontado el stock, vuelve, y se descuenta de nuevo con los productos nuevos si sigue entregado.
    if (antes.stock_descontado) {
      await moverStockTrabajo(c, id, 1);
      await c.query('UPDATE trabajos SET stock_descontado = FALSE WHERE id = $1', [id]);
    }
    await c.query(
      `UPDATE trabajos SET tipo = $2, estado = $3, responsable_id = $4, descripcion = $5, cliente = $6, telefono = $7,
              direccion = $8, dia = $9, hora = $10, presupuesto = $11 WHERE id = $1`,
      [id, d.tipo, d.estado, d.responsable_id, d.descripcion, d.cliente, d.telefono, d.direccion, d.dia, d.hora, d.presupuesto],
    );
    await guardarProductos(c, id, d.productos);
    await sincronizarStock(c, id, d.estado);
    if (antes.estado !== d.estado) {
      await anotar(c, yo.id, { tipo: 'Trabajos', descripcion: `Cambió el estado del trabajo: ${d.descripcion}`, antes: antes.estado, despues: d.estado, entidad: 'trabajo', entidadId: id });
    } else {
      await anotar(c, yo.id, { tipo: 'Trabajos', descripcion: `Modificó el trabajo: ${d.descripcion}`, entidad: 'trabajo', entidadId: id });
    }
  });
  res.json({ id, mensaje: d.estado === 'Entregado' ? 'Trabajo entregado' : 'Trabajo guardado' });
});

rutasTrabajos.post('/:id/cancelar', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const devolver = await tx(async (c) => {
    const t = await uno(c, 'SELECT * FROM trabajos WHERE id = $1 FOR UPDATE', [id]);
    if (!t) throw falla(404, 'Ese trabajo no existe.');
    if (t.estado === 'Cancelado') throw falla(409, 'Ese trabajo ya está cancelado.');
    if (t.stock_descontado) await moverStockTrabajo(c, id, 1);
    // La seña se devuelve: queda anotada como un pago negativo en el mismo medio.
    const porMedio = await todos(c, 'SELECT medio, SUM(monto) AS monto FROM pagos WHERE trabajo_id = $1 GROUP BY medio', [id]);
    let total = 0;
    // Los pagos de un trabajo que no está cancelado son todos positivos: cada medio se devuelve entero.
    for (const p of porMedio) {
      await c.query('INSERT INTO pagos (trabajo_id, medio, monto, usuario_id) VALUES ($1, $2, $3, $4)', [id, p.medio, -p.monto, yo.id]);
      total += p.monto;
    }
    await c.query("UPDATE trabajos SET estado = 'Cancelado', cancelado_en = now(), stock_descontado = FALSE WHERE id = $1", [id]);
    await anotar(c, yo.id, {
      tipo: 'Trabajos',
      descripcion: `Canceló el trabajo: ${t.descripcion}`,
      antes: t.estado,
      despues: total > 0 ? `Cancelado, se devolvió ${plata(total)}` : 'Cancelado',
      entidad: 'trabajo',
      entidadId: id,
    });
    return redondear2(total);
  });
  res.json({ devolver, mensaje: devolver > 0 ? `Trabajo cancelado. Hay que devolver ${plata(devolver)} de seña.` : 'Trabajo cancelado' });
});

// Registrar Pago: una seña o el saldo de un trabajo.
rutasTrabajos.post('/:id/pagos', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const { pagos } = leer(z.object({ pagos: esquemaPagos }), req.body);
  const monto = sumar(pagos);
  const saldo = await tx(async (c) => {
    // Primero se bloquea el trabajo: así dos cobros al mismo tiempo no pueden pasarse del saldo.
    const bloqueado = await uno(c, 'SELECT estado FROM trabajos WHERE id = $1 FOR UPDATE', [id]);
    if (!bloqueado) throw falla(404, 'Ese trabajo no existe.');
    if (bloqueado.estado === 'Cancelado') throw falla(409, 'Ese trabajo está cancelado.');
    const t = (await uno(c, `${SELECT_TRABAJO} WHERE t.id = $1`, [id]))!;
    if (t.saldo != null && monto > t.saldo + 0.009) throw falla(400, `El monto es mayor que el saldo (${plata(t.saldo)}).`);
    await cobrar(c, id, yo.id, pagos);
    await anotar(c, yo.id, { tipo: 'Trabajos', descripcion: `Cobró ${plata(monto)} del trabajo: ${t.descripcion}`, entidad: 'trabajo', entidadId: id });
    return t.saldo == null ? null : redondear2(t.saldo - monto);
  });
  const medios = [...new Set(pagos.map((p) => p.medio))].join(' y ');
  res.json({ saldo, mensaje: `Pago registrado: ${plata(monto)} · ${medios}` + (saldo != null ? `. Saldo: ${plata(saldo)}` : '') });
});
