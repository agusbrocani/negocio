import { Router, type Request } from 'express';
import bcrypt from 'bcryptjs';
import { anotar } from '../auditoria.js';
import { cerrarSesion, crearSesion, hashToken, quien, requiereSesion, tokenNuevo } from '../auth.js';
import { config } from '../config.js';
import { pool, tx, uno, type Fila } from '../db.js';
import { enviarMail } from '../mail.js';
import { esDuplicado, falla, texto } from '../util.js';

export const rutasAuth = Router();

const publico = (u: Fila) => ({
  id: u.id,
  nombre: u.nombre,
  mail: u.mail,
  rol: u.rol,
});

// Freno simple a quien prueba contraseñas: 10 intentos fallidos cada 15 minutos por dirección.
const intentos = new Map<string, { n: number; desde: number }>();
const VENTANA = 15 * 60_000;
function controlarIntentos(ip: string) {
  const i = intentos.get(ip);
  if (i && Date.now() - i.desde < VENTANA && i.n >= 10) {
    throw falla(429, 'Demasiados intentos. Esperá unos minutos y probá de nuevo.');
  }
}
function sumarIntento(ip: string) {
  const i = intentos.get(ip);
  if (!i || Date.now() - i.desde >= VENTANA) intentos.set(ip, { n: 1, desde: Date.now() });
  else i.n++;
}

function validarClave(clave: string, repetida: string) {
  if (clave !== repetida) throw falla(400, 'Las contraseñas no coinciden.');
  if (clave.length < 8) throw falla(400, 'La contraseña tiene que tener al menos 8 caracteres.');
}

const baseUrl = (req: Request) => config.appUrl || `${req.protocol}://${req.get('host')}`;

// Crea un enlace para confirmar el mail, que vence en 24 horas, y lo manda. Si el mail no sale, tira el error.
async function mandarConfirmacion(req: Request, u: Fila) {
  const token = tokenNuevo();
  await pool.query(
    "INSERT INTO confirmaciones (token_hash, usuario_id, expira_en) VALUES ($1, $2, now() + interval '24 hours')",
    [hashToken(token), u.id],
  );
  const enlace = `${baseUrl(req)}/confirmar-mail?token=${token}`;
  await enviarMail(
    u.mail,
    `${config.negocio}: confirmar tu mail`,
    `Hola, ${u.nombre}:\n\nPara confirmar tu mail y terminar de crear tu cuenta, abrí este enlace:\n${enlace}\n\n` +
      'El enlace vence en 24 horas. Si no creaste una cuenta, ignorá este mail.\n',
  );
}

rutasAuth.get('/yo', (req, res) => {
  res.json({ usuario: req.usuario ? publico(req.usuario) : null, negocio: config.negocio });
});

rutasAuth.post('/login', async (req, res) => {
  const ip = String(req.ip);
  controlarIntentos(ip);
  const mail = texto(req.body?.mail);
  const clave = typeof req.body?.clave === 'string' ? req.body.clave : '';
  if (!mail || !clave) throw falla(400, 'Ingresá el mail y la contraseña.');
  const u = await uno(pool, 'SELECT * FROM usuarios WHERE lower(mail) = lower($1)', [mail]);
  if (!u || !(await bcrypt.compare(clave, u.clave_hash))) {
    sumarIntento(ip);
    throw falla(401, 'El mail o la contraseña no son correctos.');
  }
  if (!u.activo) throw falla(403, 'Tu cuenta está dada de baja. Consultá a un administrador.');
  if (!u.mail_confirmado_en) {
    throw falla(403, 'Todavía no confirmaste tu mail. Abrí el enlace que te mandamos.', { mailSinConfirmar: true });
  }
  if (!u.rol) throw falla(403, 'Tu cuenta todavía no tiene un rol. Pedile a un administrador que te lo asigne.');
  intentos.delete(ip);
  // Cada inicio de sesión queda en el Registro de Cambios, con la fecha y quién entró.
  await tx(async (c) => {
    await anotar(c, u.id, { tipo: 'Inicios de sesión', descripcion: 'Inició sesión', entidad: 'usuario', entidadId: u.id });
    await crearSesion(c, res, u.id);
  });
  res.json({ usuario: publico(u) });
});

rutasAuth.post('/logout', async (req, res) => {
  await cerrarSesion(req, res);
  res.json({ ok: true });
});

rutasAuth.post('/registro', async (req, res) => {
  const nombre = texto(req.body?.nombre);
  const mail = texto(req.body?.mail);
  const clave = typeof req.body?.clave === 'string' ? req.body.clave : '';
  const clave2 = typeof req.body?.clave2 === 'string' ? req.body.clave2 : '';
  if (!nombre || !mail || !clave || !clave2) throw falla(400, 'Completá todos los datos.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw falla(400, 'El mail no es válido.');
  if (await uno(pool, 'SELECT 1 FROM usuarios WHERE lower(mail) = lower($1)', [mail])) {
    throw falla(409, 'Ya hay una cuenta con ese mail.');
  }
  validarClave(clave, clave2);
  const claveHash = await bcrypt.hash(clave, 10);
  let u: Fila;
  try {
    // La cuenta nace sin rol y sin confirmar. El rol se decide al confirmar el mail.
    u = await tx(async (c) => {
      const nuevo = (await uno(c, 'INSERT INTO usuarios (nombre, mail, clave_hash) VALUES ($1, $2, $3) RETURNING id, nombre, mail', [
        nombre,
        mail,
        claveHash,
      ]))!;
      await anotar(c, nuevo.id, {
        tipo: 'Usuarios',
        descripcion: `Se registró ${nombre}`,
        despues: 'Falta confirmar el mail',
        entidad: 'usuario',
        entidadId: nuevo.id,
      });
      return nuevo;
    });
  } catch (e) {
    if (esDuplicado(e)) throw falla(409, 'Ya hay una cuenta con ese mail.');
    throw e;
  }
  // El mail sale después de guardar la cuenta: si no sale, la cuenta queda y se puede pedir otro enlace.
  try {
    await mandarConfirmacion(req, u);
  } catch (e) {
    console.error('No se pudo enviar el mail para confirmar la cuenta:', e);
    throw falla(502, 'La cuenta quedó creada, pero no se pudo enviar el mail para confirmarla. Probá mandarlo de nuevo.', {
      cuentaCreada: true,
    });
  }
  res.status(201).json({ mensaje: `Cuenta creada. Te mandamos un mail a ${u.mail} con un enlace para confirmarlo.` });
});

rutasAuth.post('/reenviar-confirmacion', async (req, res) => {
  const mail = texto(req.body?.mail);
  if (!mail) throw falla(400, 'Ingresá el mail.');
  const u = await uno(
    pool,
    'SELECT id, nombre, mail FROM usuarios WHERE lower(mail) = lower($1) AND activo AND mail_confirmado_en IS NULL',
    [mail],
  );
  if (u) {
    try {
      await mandarConfirmacion(req, u);
    } catch (e) {
      console.error('No se pudo enviar el mail para confirmar la cuenta:', e);
      throw falla(502, 'No se pudo enviar el mail. Intentá de nuevo.');
    }
  }
  res.json({ mensaje: 'Si hay una cuenta sin confirmar con ese mail, te mandamos un enlace nuevo.' });
});

rutasAuth.post('/confirmar-mail', async (req, res) => {
  const tokenHash = hashToken(texto(req.body?.token));
  const r = await tx(async (c) => {
    // La primera cuenta que confirma su mail queda como Administrador: si no, nadie podría asignar roles.
    await c.query('LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE');
    const u = await uno(
      c,
      `SELECT u.id, u.rol, u.mail_confirmado_en IS NOT NULL AS confirmado, c.usada_en IS NULL AND c.expira_en > now() AS vigente
         FROM confirmaciones c JOIN usuarios u ON u.id = c.usuario_id
        WHERE c.token_hash = $1 AND u.activo`,
      [tokenHash],
    );
    // Abrir otra vez el enlace de un mail ya confirmado no es un error.
    if (u?.confirmado) return { yaEstaba: true, rol: u.rol as string | null, primera: false };
    if (!u?.vigente) throw falla(400, 'El enlace ya no sirve. Pedí uno nuevo.', { enlaceVencido: true });
    const hayAdmin = await uno(c, "SELECT 1 FROM usuarios WHERE rol = 'Administrador' AND activo AND mail_confirmado_en IS NOT NULL");
    const rol: string | null = hayAdmin ? u.rol : 'Administrador';
    await c.query('UPDATE usuarios SET mail_confirmado_en = now(), rol = $2 WHERE id = $1', [u.id, rol]);
    await c.query('UPDATE confirmaciones SET usada_en = now() WHERE token_hash = $1', [tokenHash]);
    await anotar(c, u.id, { tipo: 'Usuarios', descripcion: 'Confirmó su mail', despues: rol ?? 'Sin rol', entidad: 'usuario', entidadId: u.id });
    return { yaEstaba: false, rol, primera: !hayAdmin };
  });
  let siguiente = 'Un administrador te tiene que asignar un rol para que puedas entrar.';
  if (r.primera) siguiente = 'Como es la primera cuenta, quedó como Administrador y ya podés entrar.';
  else if (r.rol) siguiente = 'Ya podés iniciar sesión.';
  res.json({ mensaje: `${r.yaEstaba ? 'Tu mail ya estaba confirmado.' : 'Mail confirmado.'} ${siguiente}` });
});

rutasAuth.post('/recuperar', async (req, res) => {
  const mail = texto(req.body?.mail);
  if (!mail) throw falla(400, 'Ingresá el mail.');
  const u = await uno(pool, 'SELECT id, nombre, mail FROM usuarios WHERE lower(mail) = lower($1) AND activo', [mail]);
  if (u) {
    const token = tokenNuevo();
    await pool.query(
      "INSERT INTO recuperaciones (token_hash, usuario_id, expira_en) VALUES ($1, $2, now() + interval '1 hour')",
      [hashToken(token), u.id],
    );
    const enlace = `${baseUrl(req)}/nueva-contrasena?token=${token}`;
    try {
      await enviarMail(
        u.mail,
        `${config.negocio}: crear una contraseña nueva`,
        `Hola, ${u.nombre}:\n\nPara crear una contraseña nueva, abrí este enlace:\n${enlace}\n\n` +
          'El enlace sirve una sola vez y vence en una hora. Si no lo pediste, ignorá este mail.\n',
      );
    } catch (e) {
      console.error('No se pudo enviar el mail de recuperación:', e);
      throw falla(502, 'No se pudo enviar el mail. Intentá de nuevo.');
    }
  }
  res.json({ mensaje: 'Si hay una cuenta con ese mail, te mandamos un enlace.' });
});

const RECUPERACION_VALIDA = `SELECT r.usuario_id FROM recuperaciones r JOIN usuarios u ON u.id = r.usuario_id
  WHERE r.token_hash = $1 AND r.usada_en IS NULL AND r.expira_en > now() AND u.activo`;

rutasAuth.get('/recuperar/:token', async (req, res) => {
  const r = await uno(pool, RECUPERACION_VALIDA, [hashToken(req.params.token)]);
  res.json({ valido: !!r });
});

rutasAuth.post('/nueva-clave', async (req, res) => {
  const token = texto(req.body?.token);
  const clave = typeof req.body?.clave === 'string' ? req.body.clave : '';
  const clave2 = typeof req.body?.clave2 === 'string' ? req.body.clave2 : '';
  const r = await uno(pool, RECUPERACION_VALIDA, [hashToken(token)]);
  if (!r) throw falla(400, 'El enlace ya no sirve. Pedí uno nuevo.', { enlaceVencido: true });
  validarClave(clave, clave2);
  const claveHash = await bcrypt.hash(clave, 10);
  await tx(async (c) => {
    await c.query('UPDATE usuarios SET clave_hash = $2 WHERE id = $1', [r.usuario_id, claveHash]);
    await c.query('UPDATE recuperaciones SET usada_en = now() WHERE token_hash = $1', [hashToken(token)]);
    await c.query('DELETE FROM sesiones WHERE usuario_id = $1', [r.usuario_id]);
    await anotar(c, r.usuario_id, {
      tipo: 'Contraseñas',
      descripcion: 'Creó una contraseña nueva con el enlace del mail',
      entidad: 'usuario',
      entidadId: r.usuario_id,
    });
  });
  res.json({ mensaje: 'Contraseña guardada. Ya podés iniciar sesión.' });
});

rutasAuth.post('/cambiar-clave', requiereSesion, async (req, res) => {
  const yo = quien(req);
  const actual = typeof req.body?.actual === 'string' ? req.body.actual : '';
  const nueva = typeof req.body?.nueva === 'string' ? req.body.nueva : '';
  const nueva2 = typeof req.body?.nueva2 === 'string' ? req.body.nueva2 : '';
  if (!actual || !nueva || !nueva2) throw falla(400, 'Completá las tres contraseñas.');
  // Con la sesión abierta la cuenta existe: las cuentas no se borran, se dan de baja.
  const u = (await uno(pool, 'SELECT clave_hash FROM usuarios WHERE id = $1', [yo.id]))!;
  if (!(await bcrypt.compare(actual, u.clave_hash))) throw falla(400, 'La contraseña actual no es correcta.');
  validarClave(nueva, nueva2);
  const claveHash = await bcrypt.hash(nueva, 10);
  await tx(async (c) => {
    await c.query('UPDATE usuarios SET clave_hash = $2 WHERE id = $1', [yo.id, claveHash]);
    // Las otras sesiones abiertas con la contraseña anterior se cierran. Hay token: quien() ya confirmó la sesión.
    await c.query('DELETE FROM sesiones WHERE usuario_id = $1 AND token_hash <> $2', [yo.id, hashToken(req.tokenSesion!)]);
    await anotar(c, yo.id, { tipo: 'Contraseñas', descripcion: 'Cambió su contraseña', entidad: 'usuario', entidadId: yo.id });
  });
  res.json({ mensaje: 'Contraseña guardada' });
});
