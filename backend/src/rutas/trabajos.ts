import { Router } from 'express';
import { z } from 'zod';
import { quien } from '../auth.js';
import { ControladorTrabajos } from '../controladores/trabajos.js';
import { pool, todos, uno } from '../db.js';
import { esquemaPagos, falla, fechaISO, idParam, leer, plata } from '../util.js';

export const rutasTrabajos = Router();
const controlador = new ControladorTrabajos();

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

rutasTrabajos.post('/', async (req, res) => {
  const { sena = [], ...datos } = leer(esquemaTrabajo, req.body);
  const { id, trabajo } = await controlador.registrarTrabajo(datos, sena, quien(req).id);
  let mensaje = 'Trabajo guardado';
  if (sena.length) {
    mensaje += `. Seña cobrada: ${plata(trabajo.totalPagado())}`;
    const saldo = trabajo.saldo();
    if (saldo != null) mensaje += `. Saldo: ${plata(saldo)}`;
  }
  res.status(201).json({ id, mensaje });
});

rutasTrabajos.put('/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const { sena: _sena, ...datos } = leer(esquemaTrabajo, req.body);
  await controlador.modificarTrabajo(id, datos, quien(req).id);
  res.json({ id, mensaje: datos.estado === 'Entregado' ? 'Trabajo entregado' : 'Trabajo guardado' });
});

rutasTrabajos.post('/:id/cancelar', async (req, res) => {
  const devolver = await controlador.cancelarTrabajo(idParam(req.params.id), quien(req).id);
  res.json({ devolver, mensaje: devolver > 0 ? `Trabajo cancelado. Hay que devolver ${plata(devolver)} de seña.` : 'Trabajo cancelado' });
});

// Registrar Pago: una seña o el saldo de un trabajo.
rutasTrabajos.post('/:id/pagos', async (req, res) => {
  const id = idParam(req.params.id);
  const { pagos } = leer(z.object({ pagos: esquemaPagos }), req.body);
  const saldo = await controlador.registrarPago(id, pagos, quien(req).id);
  const monto = pagos.reduce((t, p) => t + p.monto, 0);
  const medios = [...new Set(pagos.map((p) => p.medio))].join(' y ');
  res.json({ saldo, mensaje: `Pago registrado: ${plata(monto)} · ${medios}` + (saldo != null ? `. Saldo: ${plata(saldo)}` : '') });
});
