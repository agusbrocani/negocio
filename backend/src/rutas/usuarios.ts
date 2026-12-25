import { Router } from 'express';
import { anotar } from '../auditoria.js';
import { quien, soloAdmin } from '../auth.js';
import { pool, todos, tx, uno, type Cliente } from '../db.js';
import { esDuplicado, falla, idParam, texto } from '../util.js';

export const rutasUsuarios = Router();

// Para elegir quién hace un trabajo: cualquiera con sesión.
rutasUsuarios.get('/activos', async (_req, res) => {
  res.json(await todos(pool, 'SELECT id, nombre FROM usuarios WHERE activo AND rol IS NOT NULL ORDER BY nombre'));
});

rutasUsuarios.get('/', soloAdmin, async (_req, res) => {
  res.json(
    await todos(
      pool,
      `SELECT id, nombre, mail, rol, activo, mail_confirmado_en IS NOT NULL AS mail_confirmado, creado_en FROM usuarios
        ORDER BY (rol IS NULL AND activo AND mail_confirmado_en IS NOT NULL) DESC, activo DESC, nombre`,
    ),
  );
});

async function adminsActivos(c: Cliente): Promise<number> {
  const r = await uno(c, "SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'Administrador' AND activo");
  return r!.n;
}

rutasUsuarios.put('/:id', soloAdmin, async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const nombre = texto(req.body?.nombre);
  const mail = texto(req.body?.mail);
  if (!nombre || !mail) throw falla(400, 'Completá el nombre y el mail.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw falla(400, 'El mail no es válido.');
  try {
    await tx(async (c) => {
      const antes = await uno(c, 'SELECT nombre, mail FROM usuarios WHERE id = $1 FOR UPDATE', [id]);
      if (!antes) throw falla(404, 'Ese usuario no existe.');
      if (await uno(c, 'SELECT 1 FROM usuarios WHERE lower(mail) = lower($1) AND id <> $2', [mail, id])) {
        throw falla(409, 'Ya hay una cuenta con ese mail.');
      }
      await c.query('UPDATE usuarios SET nombre = $2, mail = $3 WHERE id = $1', [id, nombre, mail]);
      await anotar(c, yo.id, {
        tipo: 'Usuarios',
        descripcion: `Modificó la cuenta de ${nombre}`,
        antes: `${antes.nombre} · ${antes.mail}`,
        despues: `${nombre} · ${mail}`,
        entidad: 'usuario',
        entidadId: id,
      });
    });
  } catch (e) {
    if (esDuplicado(e)) throw falla(409, 'Ya hay una cuenta con ese mail.');
    throw e;
  }
  res.json({ mensaje: 'Usuario guardado' });
});

rutasUsuarios.post('/:id/rol', soloAdmin, async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  const rol = req.body?.rol;
  if (rol !== 'Administrador' && rol !== 'Vendedor') throw falla(400, 'Elegí el rol.');
  await tx(async (c) => {
    await c.query('LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE');
    const u = await uno(c, 'SELECT nombre, rol, activo FROM usuarios WHERE id = $1', [id]);
    if (!u) throw falla(404, 'Ese usuario no existe.');
    if (u.rol === rol) return;
    if (u.rol === 'Administrador' && u.activo && (await adminsActivos(c)) <= 1) {
      throw falla(409, 'Tiene que quedar al menos un administrador.');
    }
    await c.query('UPDATE usuarios SET rol = $2 WHERE id = $1', [id, rol]);
    await anotar(c, yo.id, { tipo: 'Roles', descripcion: `Asignó un rol a ${u.nombre}`, antes: u.rol ?? 'Sin rol', despues: rol, entidad: 'usuario', entidadId: id });
  });
  res.json({ mensaje: 'Rol asignado' });
});

rutasUsuarios.post('/:id/baja', soloAdmin, async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  if (id === yo.id) throw falla(409, 'No podés darte de baja a vos mismo.');
  await tx(async (c) => {
    await c.query('LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE');
    const u = await uno(c, 'SELECT nombre, activo FROM usuarios WHERE id = $1', [id]);
    if (!u) throw falla(404, 'Ese usuario no existe.');
    if (!u.activo) return;
    // Siempre queda al menos un administrador: quien da de baja lo es, está activo y no puede darse de baja a sí mismo.
    await c.query('UPDATE usuarios SET activo = FALSE WHERE id = $1', [id]);
    await c.query('DELETE FROM sesiones WHERE usuario_id = $1', [id]);
    await anotar(c, yo.id, { tipo: 'Usuarios', descripcion: `Dio de baja a ${u.nombre}`, antes: 'Activa', despues: 'De baja', entidad: 'usuario', entidadId: id });
  });
  res.json({ mensaje: 'Usuario dado de baja' });
});

rutasUsuarios.post('/:id/reactivar', soloAdmin, async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  await tx(async (c) => {
    const u = await uno(c, 'UPDATE usuarios SET activo = TRUE WHERE id = $1 RETURNING nombre', [id]);
    if (!u) throw falla(404, 'Ese usuario no existe.');
    await anotar(c, yo.id, { tipo: 'Usuarios', descripcion: `Reactivó a ${u.nombre}`, antes: 'De baja', despues: 'Activa', entidad: 'usuario', entidadId: id });
  });
  res.json({ mensaje: 'Usuario reactivado' });
});
