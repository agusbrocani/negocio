import { Router } from 'express';
import { z } from 'zod';
import { anotar } from '../auditoria.js';
import { esAdmin, quien, soloAdmin, type UsuarioSesion } from '../auth.js';
import { pool, todos, tx, uno, type Fila } from '../db.js';
import { falla, idParam, leer } from '../util.js';

export const rutasProveedores = Router();

export const FORMAS_PEDIDO = ['WhatsApp', 'Mail', 'En su app, por código', 'Por teléfono'] as const;

const SELECT_PROVEEDOR = `
  SELECT p.id, p.nombre, p.forma_pedido, p.telefono, p.mail, p.ganancia,
         -- Las columnas recordadas de su lista, como las espera la pantalla: nada si nunca se importó.
         CASE WHEN p.columna_codigo IS NULL AND p.columna_descripcion IS NULL AND p.columna_costo IS NULL THEN NULL
              ELSE json_build_object('codigo', p.columna_codigo, 'descripcion', p.columna_descripcion, 'costo', p.columna_costo)
         END AS columnas,
         p.activo,
         (SELECT COUNT(*) FROM ordenes o WHERE o.proveedor_id = p.id AND o.estado = 'PENDIENTE') AS ordenes_pendientes
    FROM proveedores p`;

// La ganancia del proveedor es sólo para el Administrador.
const sinGanancia = ({ ganancia: _g, ...resto }: Fila): Fila => resto;

rutasProveedores.get('/', async (req, res) => {
  const filas = await todos(pool, `${SELECT_PROVEEDOR} ORDER BY p.activo DESC, p.nombre`);
  res.json(esAdmin(req) ? filas : filas.map(sinGanancia));
});

rutasProveedores.get('/:id', async (req, res) => {
  const p = await uno(pool, `${SELECT_PROVEEDOR} WHERE p.id = $1`, [idParam(req.params.id)]);
  if (!p) throw falla(404, 'Ese proveedor no existe.');
  res.json(esAdmin(req) ? p : sinGanancia(p));
});

const esquemaProveedor = z.object({
  nombre: z.string().trim().min(1, 'Ingresá el nombre.').max(120, 'El nombre es muy largo.'),
  forma_pedido: z.enum(FORMAS_PEDIDO, { error: 'Elegí cómo se le pide.' }),
  telefono: z.string().trim().max(60),
  mail: z.string().trim().max(120),
  ganancia: z.number().min(0, 'La ganancia no puede ser negativa.').max(10000).nullable(),
});

rutasProveedores.post('/', soloAdmin, async (req, res) => {
  const yo = quien(req);
  const d = leer(esquemaProveedor, req.body);
  const id = await tx(async (c) => {
    const p = await uno(
      c,
      'INSERT INTO proveedores (nombre, forma_pedido, telefono, mail, ganancia) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [d.nombre, d.forma_pedido, d.telefono, d.mail, d.ganancia],
    );
    await anotar(c, yo.id, { tipo: 'Proveedores', descripcion: `Creó el proveedor: ${d.nombre}`, entidad: 'proveedor', entidadId: p!.id });
    return p!.id as number;
  });
  res.status(201).json({ id, mensaje: 'Proveedor guardado' });
});

rutasProveedores.put('/:id', soloAdmin, async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const d = leer(esquemaProveedor, req.body);
  await tx(async (c) => {
    const antes = await uno(c, 'SELECT ganancia FROM proveedores WHERE id = $1 FOR UPDATE', [id]);
    if (!antes) throw falla(404, 'Ese proveedor no existe.');
    await c.query('UPDATE proveedores SET nombre = $2, forma_pedido = $3, telefono = $4, mail = $5, ganancia = $6 WHERE id = $1', [
      id,
      d.nombre,
      d.forma_pedido,
      d.telefono,
      d.mail,
      d.ganancia,
    ]);
    await anotar(c, yo.id, {
      tipo: 'Proveedores',
      descripcion: `Modificó el proveedor: ${d.nombre}`,
      antes: antes.ganancia !== d.ganancia ? `Ganancia ${antes.ganancia ?? '-'} %` : null,
      despues: antes.ganancia !== d.ganancia ? `Ganancia ${d.ganancia ?? '-'} %` : null,
      entidad: 'proveedor',
      entidadId: id,
    });
  });
  res.json({ mensaje: 'Proveedor guardado' });
});

async function cambiarActivo(id: number, activo: boolean, yo: UsuarioSesion) {
  await tx(async (c) => {
    const p = await uno(c, 'UPDATE proveedores SET activo = $2 WHERE id = $1 RETURNING nombre', [id, activo]);
    if (!p) throw falla(404, 'Ese proveedor no existe.');
    await anotar(c, yo.id, {
      tipo: 'Proveedores',
      descripcion: `${activo ? 'Reactivó' : 'Dio de baja'} el proveedor: ${p.nombre}`,
      entidad: 'proveedor',
      entidadId: id,
    });
  });
}

rutasProveedores.post('/:id/baja', soloAdmin, async (req, res) => {
  await cambiarActivo(idParam(req.params.id), false, quien(req));
  res.json({ mensaje: 'Proveedor dado de baja' });
});

rutasProveedores.post('/:id/reactivar', soloAdmin, async (req, res) => {
  await cambiarActivo(idParam(req.params.id), true, quien(req));
  res.json({ mensaje: 'Proveedor reactivado' });
});
