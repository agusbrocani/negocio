import { describe, expect, it, vi } from 'vitest';
import { config } from '../src/config.js';
import {
  ADMIN,
  CLAVE,
  cliente,
  comoAdmin,
  fallarAlEscribir,
  idUsuario,
  SIN_ROL,
  sql,
  ultimoCambio,
  unaFila,
  usarApi,
  VENDEDOR,
} from './ayuda/api.js';

const { enviarMail } = vi.hoisted(() => ({ enviarMail: vi.fn(async (..._a: unknown[]) => undefined) }));
vi.mock('../src/mail.js', () => ({ enviarMail }));

usarApi();

let n = 0;
// Una cuenta nueva con el mail confirmado y rol, para las pruebas que cambian contraseñas sin tocar las de ejemplo.
async function cuentaNueva() {
  const mail = `persona${++n}-${Date.now()}@ejemplo.com`;
  const r = await cliente().post('/auth/registro', { nombre: `Persona ${n}`, mail, clave: CLAVE, clave2: CLAVE });
  expect(r.status).toBe(201);
  await sql("UPDATE usuarios SET rol = 'Vendedor', mail_confirmado_en = now() WHERE mail = $1", [mail]);
  return mail;
}

// Una cuenta recién registrada, sin confirmar, y el código del enlace que le llegó por mail.
async function registrada(nombre = `Persona ${++n}`) {
  const mail = `registrada${++n}-${Date.now()}@ejemplo.com`;
  enviarMail.mockClear();
  const r = await cliente().post('/auth/registro', { nombre, mail, clave: CLAVE, clave2: CLAVE });
  expect(r.status).toBe(201);
  return { mail, id: await idUsuario(mail), ...enlaceDelMail() };
}

// El cuerpo del último mail mandado y el código de su enlace.
function enlaceDelMail() {
  const cuerpo = enviarMail.mock.calls.at(-1)![2] as string;
  return { cuerpo, token: /token=([\w-]+)/.exec(cuerpo)![1]! };
}

// Pide el enlace de recuperación y devuelve el token que llegó por mail.
async function pedirEnlace(mail: string) {
  enviarMail.mockClear();
  const r = await cliente().post('/auth/recuperar', { mail });
  expect(r.status).toBe(200);
  expect(enviarMail).toHaveBeenCalledTimes(1);
  return enlaceDelMail();
}

describe('GET /auth/yo', () => {
  it('sin sesión no hay persona, pero sí el nombre del negocio', async () => {
    const r = await cliente().get('/auth/yo');
    expect(r.datos).toEqual({ usuario: null, negocio: 'Cerrajería Oscar' });
  });

  it('con sesión devuelve la persona sin datos privados', async () => {
    const admin = await comoAdmin();
    const r = await admin.get('/auth/yo');
    expect(r.datos.usuario).toEqual({ id: expect.any(Number), nombre: 'Oscar', mail: ADMIN, rol: 'Administrador' });
  });

  it('mientras se usa, la sesión se renueva y no se cierra sola', async () => {
    await sql('DELETE FROM sesiones WHERE usuario_id = $1', [await idUsuario(VENDEDOR)]);
    const c = cliente();
    await c.entrar(VENDEDOR);
    // Como si le quedara un día: al usarla, el vencimiento vuelve a ser de 30 días.
    await sql("UPDATE sesiones SET expira_en = now() + interval '1 day' WHERE usuario_id = $1", [await idUsuario(VENDEDOR)]);

    const r = await c.get('/auth/yo');

    expect(r.datos.usuario.mail).toBe(VENDEDOR);
    expect(r.headers.get('set-cookie')).toMatch(/^sesion=[\w-]+; Max-Age=2592000; Path=\/; Expires=.+; HttpOnly; SameSite=Lax$/);
    const s = await unaFila("SELECT bool_and(expira_en > now() + interval '29 days') AS renovadas FROM sesiones WHERE usuario_id = $1", [
      await idUsuario(VENDEDOR),
    ]);
    expect(s).toEqual({ renovadas: true });
    // Recién renovada, no vuelve a mandar la cookie en cada pedido.
    expect((await c.get('/auth/yo')).headers.get('set-cookie')).toBeNull();
  });
});

describe('POST /auth/login', () => {
  it('entra con el mail sin importar mayúsculas ni espacios y deja la cookie de sesión', async () => {
    const c = cliente();
    const r = await c.post('/auth/login', { mail: '  ADMIN@Ejemplo.com ', clave: CLAVE });
    expect(r.status).toBe(200);
    expect(r.datos.usuario).toMatchObject({ nombre: 'Oscar', rol: 'Administrador' });
    expect(r.datos.usuario.clave_hash).toBeUndefined();
    expect(r.headers.get('set-cookie')).toMatch(/^sesion=[\w-]+; Max-Age=2592000; Path=\/; Expires=.+; HttpOnly; SameSite=Lax$/);
    expect((await c.get('/auth/yo')).datos.usuario.mail).toBe(ADMIN);
  });

  it.each([
    [{ mail: '', clave: CLAVE }],
    [{ mail: ADMIN, clave: '' }],
    [{ mail: ADMIN, clave: 12345678 }],
    [{}],
  ])('pide el mail y la contraseña (%j)', async (datos) => {
    const r = await cliente('10.0.1.1').post('/auth/login', datos);
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe('Ingresá el mail y la contraseña.');
  });

  it('sin datos JSON también los pide', async () => {
    const r = await cliente('10.0.1.2').crudo('POST', '/auth/login', { cuerpo: 'mail=a' });
    expect(r.status).toBe(400);
  });

  it('con una contraseña equivocada o un mail que no existe da el mismo mensaje', async () => {
    for (const datos of [
      { mail: ADMIN, clave: 'otra-clave' },
      { mail: 'nadie@ejemplo.com', clave: CLAVE },
    ]) {
      const r = await cliente('10.0.1.3').post('/auth/login', datos);
      expect(r.status).toBe(401);
      expect(r.datos.error).toBe('El mail o la contraseña no son correctos.');
    }
  });

  it('una cuenta sin rol no puede entrar hasta que un administrador se lo asigne', async () => {
    const r = await cliente().post('/auth/login', { mail: SIN_ROL, clave: CLAVE });
    expect(r.status).toBe(403);
    expect(r.datos.error).toBe('Tu cuenta todavía no tiene un rol. Pedile a un administrador que te lo asigne.');
  });

  it('una cuenta que no confirmó su mail no puede entrar, y lo dice sólo con la contraseña correcta', async () => {
    const { mail } = await registrada();
    const r = await cliente().post('/auth/login', { mail, clave: CLAVE });
    expect(r.status).toBe(403);
    expect(r.datos).toEqual({ error: 'Todavía no confirmaste tu mail. Abrí el enlace que te mandamos.', mailSinConfirmar: true });
    expect((await cliente('10.0.1.4').post('/auth/login', { mail, clave: 'otra-clave' })).status).toBe(401);
    // Aunque un administrador ya le haya asignado un rol.
    await sql("UPDATE usuarios SET rol = 'Vendedor' WHERE mail = $1", [mail]);
    expect((await cliente().post('/auth/login', { mail, clave: CLAVE })).datos.mailSinConfirmar).toBe(true);
  });

  it('una cuenta dada de baja no puede entrar', async () => {
    const mail = await cuentaNueva();
    await sql('UPDATE usuarios SET activo = FALSE WHERE mail = $1', [mail]);
    const r = await cliente().post('/auth/login', { mail, clave: CLAVE });
    expect(r.status).toBe(403);
    expect(r.datos.error).toBe('Tu cuenta está dada de baja. Consultá a un administrador.');
  });

  it('cada inicio de sesión queda en el Registro de Cambios, con la fecha y quién entró', async () => {
    const vendedor = await idUsuario(VENDEDOR);
    expect((await cliente().post('/auth/login', { mail: VENDEDOR, clave: CLAVE })).status).toBe(200);

    const cambio = await ultimoCambio();
    expect(cambio).toMatchObject({ usuario_id: vendedor, tipo: 'Inicios de sesión', descripcion: 'Inició sesión', entidad: 'usuario', entidad_id: vendedor });
    expect(Math.abs(Date.now() - new Date(cambio.fecha as string).getTime())).toBeLessThan(60_000);

    // En el Registro de Cambios se puede filtrar por ese tipo y se ve quién entró.
    const admin = await comoAdmin();
    const filtros = await admin.get('/registro/filtros');
    expect(filtros.datos.tipos).toContain('Inicios de sesión');
    const r = await admin.get(`/registro?tipo=${encodeURIComponent('Inicios de sesión')}`);
    expect(r.datos.slice(0, 2)).toMatchObject([
      { tipo: 'Inicios de sesión', descripcion: 'Inició sesión', quien: 'Oscar' },
      { tipo: 'Inicios de sesión', descripcion: 'Inició sesión', quien: 'Vendedor de ejemplo' },
    ]);
  });

  it('los intentos que no entran no quedan como inicios de sesión', async () => {
    const antes = (await ultimoCambio()).id;
    expect((await cliente('10.0.2.1').post('/auth/login', { mail: VENDEDOR, clave: 'otra-clave' })).status).toBe(401);
    expect((await cliente('10.0.2.1').post('/auth/login', { mail: SIN_ROL, clave: CLAVE })).status).toBe(403);
    expect((await ultimoCambio()).id).toBe(antes);
  });

  it('si no se puede anotar el inicio de sesión, no queda la sesión abierta', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const vendedor = await idUsuario(VENDEDOR);
    await sql('DELETE FROM sesiones WHERE usuario_id = $1', [vendedor]);
    const quitar = await fallarAlEscribir('registro', '23514');
    try {
      const c = cliente();
      const r = await c.post('/auth/login', { mail: VENDEDOR, clave: CLAVE });
      expect(r.status).toBe(500);
      expect(r.headers.get('set-cookie')).toBeNull();
      expect((await c.get('/auth/yo')).datos.usuario).toBeNull();
      expect(await sql('SELECT 1 FROM sesiones WHERE usuario_id = $1', [vendedor])).toHaveLength(0);
    } finally {
      await quitar();
    }
  });

  it('después de 10 intentos fallidos desde una computadora la frena 15 minutos, sin afectar a las demás', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const intruso = cliente('10.9.9.9');
      for (let i = 0; i < 10; i++) expect((await intruso.post('/auth/login', { mail: ADMIN, clave: 'mal' })).status).toBe(401);
      const frenado = await intruso.post('/auth/login', { mail: ADMIN, clave: CLAVE });
      expect(frenado.status).toBe(429);
      expect(frenado.datos.error).toBe('Demasiados intentos. Esperá unos minutos y probá de nuevo.');
      expect((await cliente('10.9.9.10').post('/auth/login', { mail: ADMIN, clave: CLAVE })).status).toBe(200);

      vi.setSystemTime(Date.now() + 15 * 60_000);
      // Pasada la ventana, los intentos vuelven a contar desde cero.
      expect((await intruso.post('/auth/login', { mail: ADMIN, clave: 'mal' })).status).toBe(401);
      expect((await intruso.post('/auth/login', { mail: ADMIN, clave: CLAVE })).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it('entrar bien borra los intentos fallidos anteriores', async () => {
    const c = cliente('10.9.8.7');
    for (let i = 0; i < 9; i++) await c.post('/auth/login', { mail: ADMIN, clave: 'mal' });
    expect((await c.post('/auth/login', { mail: ADMIN, clave: CLAVE })).status).toBe(200);
    for (let i = 0; i < 9; i++) await c.post('/auth/login', { mail: ADMIN, clave: 'mal' });
    expect((await c.post('/auth/login', { mail: ADMIN, clave: CLAVE })).status).toBe(200);
  });
});

describe('POST /auth/logout', () => {
  it('cierra la sesión en el servidor y borra la cookie', async () => {
    const c = await comoAdmin();
    const vieja = c.cookie;
    const r = await c.post('/auth/logout');
    expect(r.datos).toEqual({ ok: true });
    expect(r.headers.get('set-cookie')).toMatch(/^sesion=; Path=\/; Expires=Thu, 01 Jan 1970/);
    const otra = cliente();
    otra.cookie = vieja;
    expect((await otra.get('/auth/yo')).datos.usuario).toBeNull();
  });

  it('sin sesión también contesta bien', async () => {
    expect((await cliente().post('/auth/logout')).status).toBe(200);
  });
});

describe('POST /auth/registro', () => {
  const datos = (cambios: Record<string, unknown> = {}) => ({
    nombre: 'Juana Pérez',
    mail: `juana-${Date.now()}-${Math.random()}@ejemplo.com`,
    clave: 'clave-larga',
    clave2: 'clave-larga',
    ...cambios,
  });

  it('crea la cuenta sin rol y sin confirmar, y le manda por mail un enlace que vence en 24 horas', async () => {
    const d = datos();
    enviarMail.mockClear();
    const r = await cliente().post('/auth/registro', d);
    expect(r.status).toBe(201);
    expect(r.datos.mensaje).toBe(`Cuenta creada. Te mandamos un mail a ${d.mail} con un enlace para confirmarlo.`);
    expect(await unaFila('SELECT nombre, rol, activo, mail_confirmado_en FROM usuarios WHERE mail = $1', [d.mail])).toEqual({
      nombre: 'Juana Pérez',
      rol: null,
      activo: true,
      mail_confirmado_en: null,
    });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Usuarios', descripcion: 'Se registró Juana Pérez', despues: 'Falta confirmar el mail' });

    expect(enviarMail).toHaveBeenCalledTimes(1);
    expect(enviarMail).toHaveBeenCalledWith(d.mail, 'Cerrajería Oscar: confirmar tu mail', expect.any(String));
    const { cuerpo, token } = enlaceDelMail();
    expect(cuerpo).toMatch(
      /^Hola, Juana Pérez:\n\nPara confirmar tu mail y terminar de crear tu cuenta, abrí este enlace:\nhttp:\/\/127\.0\.0\.1:\d+\/confirmar-mail\?token=[\w-]+\n\n/,
    );
    expect(cuerpo).toContain('El enlace vence en 24 horas. Si no creaste una cuenta, ignorá este mail.');
    const c = await unaFila(
      `SELECT c.usuario_id, c.usada_en, c.expira_en BETWEEN now() + interval '23 hours 59 minutes' AND now() + interval '24 hours 1 minute' AS un_dia
         FROM confirmaciones c JOIN usuarios u ON u.id = c.usuario_id WHERE u.mail = $1`,
      [d.mail],
    );
    expect(c).toEqual({ usuario_id: await idUsuario(d.mail), usada_en: null, un_dia: true });
    // En la base queda el hash del código, no el código.
    expect(await sql('SELECT 1 FROM confirmaciones WHERE token_hash = $1', [token])).toHaveLength(0);
    expect((await cliente().post('/auth/login', { mail: d.mail, clave: d.clave })).datos.mailSinConfirmar).toBe(true);
  });

  it('con APP_URL configurada, el enlace usa esa dirección', async () => {
    const anterior = config.appUrl;
    config.appUrl = 'https://caja.ejemplo.com.ar';
    try {
      await cliente().post('/auth/registro', datos());
      expect(enlaceDelMail().cuerpo).toContain('https://caja.ejemplo.com.ar/confirmar-mail?token=');
    } finally {
      config.appUrl = anterior;
    }
  });

  it('aunque no haya ningún administrador, la cuenta nace sin rol: el rol se decide al confirmar el mail', async () => {
    await sql("UPDATE usuarios SET activo = FALSE WHERE rol = 'Administrador'");
    try {
      const d = datos();
      await cliente().post('/auth/registro', d);
      expect(await unaFila('SELECT rol FROM usuarios WHERE mail = $1', [d.mail])).toEqual({ rol: null });
    } finally {
      await sql("UPDATE usuarios SET activo = TRUE WHERE rol = 'Administrador'");
    }
  });

  it('si no se puede mandar el mail, la cuenta queda creada y lo dice para que pida otro enlace', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    enviarMail.mockRejectedValueOnce(new Error('SMTP caído'));
    const d = datos();
    const r = await cliente().post('/auth/registro', d);
    expect(r.status).toBe(502);
    expect(r.datos).toEqual({
      error: 'La cuenta quedó creada, pero no se pudo enviar el mail para confirmarla. Probá mandarlo de nuevo.',
      cuentaCreada: true,
    });
    expect(await unaFila('SELECT mail_confirmado_en FROM usuarios WHERE mail = $1', [d.mail])).toEqual({ mail_confirmado_en: null });
    enviarMail.mockClear();
    expect((await cliente().post('/auth/reenviar-confirmacion', { mail: d.mail })).status).toBe(200);
    expect(enviarMail).toHaveBeenCalledWith(d.mail, 'Cerrajería Oscar: confirmar tu mail', expect.any(String));
  });

  it.each([
    [{ nombre: '' }, 400, 'Completá todos los datos.'],
    [{ mail: '  ' }, 400, 'Completá todos los datos.'],
    [{ clave: '' }, 400, 'Completá todos los datos.'],
    [{ clave2: 5 }, 400, 'Completá todos los datos.'],
    [{ mail: 'sin-arroba.com' }, 400, 'El mail no es válido.'],
    [{ mail: 'Vendedor@Ejemplo.com' }, 409, 'Ya hay una cuenta con ese mail.'],
    [{ clave2: 'otra-clave' }, 400, 'Las contraseñas no coinciden.'],
    [{ clave: 'corta', clave2: 'corta' }, 400, 'La contraseña tiene que tener al menos 8 caracteres.'],
  ])('valida los datos (%j) sin mandar ningún mail', async (cambios, status, error) => {
    enviarMail.mockClear();
    const r = await cliente().post('/auth/registro', datos(cambios));
    expect(r.status).toBe(status);
    expect(r.datos.error).toBe(error);
    expect(enviarMail).not.toHaveBeenCalled();
  });

  it('sin datos JSON pide completar todo', async () => {
    const r = await cliente().crudo('POST', '/auth/registro', { cuerpo: 'nombre=x' });
    expect(r.datos.error).toBe('Completá todos los datos.');
  });

  it('si otra persona se registró con el mismo mail en el mismo momento, avisa que ya existe', async () => {
    const quitar = await fallarAlEscribir('usuarios', '23505');
    try {
      const r = await cliente().post('/auth/registro', datos());
      expect(r.status).toBe(409);
      expect(r.datos.error).toBe('Ya hay una cuenta con ese mail.');
    } finally {
      await quitar();
    }
  });

  it('cualquier otro error al guardar es un error inesperado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const quitar = await fallarAlEscribir('usuarios', '23514');
    try {
      expect((await cliente().post('/auth/registro', datos())).status).toBe(500);
    } finally {
      await quitar();
    }
  });
});

describe('POST /auth/confirmar-mail', () => {
  const confirmar = (token: unknown) => cliente().post('/auth/confirmar-mail', { token });

  it('confirma el mail con el enlace, lo anota y la cuenta espera que un administrador le asigne un rol', async () => {
    const { mail, id, token } = await registrada('Confirma Pérez');
    const r = await confirmar(token);
    expect(r.status).toBe(200);
    expect(r.datos).toEqual({ mensaje: 'Mail confirmado. Un administrador te tiene que asignar un rol para que puedas entrar.' });
    const u = await unaFila('SELECT rol, mail_confirmado_en FROM usuarios WHERE id = $1', [id]);
    expect(u.rol).toBeNull();
    expect(Math.abs(Date.now() - new Date(u.mail_confirmado_en as string).getTime())).toBeLessThan(60_000);
    expect(await unaFila('SELECT usada_en IS NOT NULL AS usada FROM confirmaciones WHERE usuario_id = $1', [id])).toEqual({ usada: true });
    expect(await ultimoCambio()).toMatchObject({ usuario_id: id, tipo: 'Usuarios', descripcion: 'Confirmó su mail', despues: 'Sin rol', entidad: 'usuario', entidad_id: id });
    const login = await cliente().post('/auth/login', { mail, clave: CLAVE });
    expect(login.datos.error).toBe('Tu cuenta todavía no tiene un rol. Pedile a un administrador que te lo asigne.');
  });

  it('si un administrador ya le había asignado un rol, lo mantiene y ya puede entrar', async () => {
    const { mail, id, token } = await registrada();
    await sql("UPDATE usuarios SET rol = 'Vendedor' WHERE id = $1", [id]);
    expect((await confirmar(token)).datos).toEqual({ mensaje: 'Mail confirmado. Ya podés iniciar sesión.' });
    expect(await unaFila('SELECT rol FROM usuarios WHERE id = $1', [id])).toEqual({ rol: 'Vendedor' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Confirmó su mail', despues: 'Vendedor' });
    expect((await cliente().post('/auth/login', { mail, clave: CLAVE })).status).toBe(200);
  });

  it('la primera cuenta que confirma su mail, sin ningún administrador activo y confirmado, queda como Administrador', async () => {
    const primera = await registrada();
    const segunda = await registrada();
    // Un administrador que no confirmó su mail no cuenta: no puede entrar a asignar roles.
    const sinConfirmar = await registrada();
    await sql("UPDATE usuarios SET activo = FALSE WHERE rol = 'Administrador'");
    await sql("UPDATE usuarios SET rol = 'Administrador' WHERE id = $1", [sinConfirmar.id]);
    try {
      const r = await confirmar(primera.token);
      expect(r.datos).toEqual({ mensaje: 'Mail confirmado. Como es la primera cuenta, quedó como Administrador y ya podés entrar.' });
      expect(await ultimoCambio()).toMatchObject({ usuario_id: primera.id, descripcion: 'Confirmó su mail', despues: 'Administrador' });
      expect((await cliente().post('/auth/login', { mail: primera.mail, clave: CLAVE })).datos.usuario.rol).toBe('Administrador');
      // Ya hay un administrador: la siguiente queda sin rol.
      expect((await confirmar(segunda.token)).datos.mensaje).toBe('Mail confirmado. Un administrador te tiene que asignar un rol para que puedas entrar.');
      expect(await unaFila('SELECT rol FROM usuarios WHERE id = $1', [segunda.id])).toEqual({ rol: null });
    } finally {
      await sql('UPDATE usuarios SET activo = FALSE, rol = NULL WHERE id = ANY($1)', [[primera.id, sinConfirmar.id]]);
      await sql("UPDATE usuarios SET activo = TRUE WHERE rol = 'Administrador'");
    }
  });

  it('abrir otra vez el enlace de un mail ya confirmado no es un error, aunque haya vencido', async () => {
    const { id, token } = await registrada();
    await confirmar(token);
    const antes = (await ultimoCambio()).id;
    expect((await confirmar(token)).datos).toEqual({
      mensaje: 'Tu mail ya estaba confirmado. Un administrador te tiene que asignar un rol para que puedas entrar.',
    });
    await sql("UPDATE usuarios SET rol = 'Vendedor' WHERE id = $1", [id]);
    await sql("UPDATE confirmaciones SET expira_en = now() - interval '1 second' WHERE usuario_id = $1", [id]);
    expect((await confirmar(token)).datos).toEqual({ mensaje: 'Tu mail ya estaba confirmado. Ya podés iniciar sesión.' });
    expect((await ultimoCambio()).id).toBe(antes);
  });

  it('con un enlace nuevo, los anteriores siguen sirviendo hasta que vencen', async () => {
    const { mail, id, token } = await registrada();
    await cliente().post('/auth/reenviar-confirmacion', { mail });
    const nuevo = enlaceDelMail().token;
    expect(nuevo).not.toBe(token);
    expect((await confirmar(token)).datos.mensaje).toMatch(/^Mail confirmado\./);
    expect(await unaFila('SELECT COUNT(*) AS n FROM confirmaciones WHERE usuario_id = $1 AND usada_en IS NULL', [id])).toEqual({ n: 1 });
  });

  it('un enlace vencido, inventado o de una cuenta dada de baja no sirve, y no confirma nada', async () => {
    const vencido = await registrada();
    await sql("UPDATE confirmaciones SET expira_en = now() - interval '1 second' WHERE usuario_id = $1", [vencido.id]);
    const deBaja = await registrada();
    await sql('UPDATE usuarios SET activo = FALSE WHERE id = $1', [deBaja.id]);
    for (const token of [vencido.token, deBaja.token, 'esto-no-es-un-token', '', 5, undefined]) {
      const r = await confirmar(token);
      expect(r.status, String(token)).toBe(400);
      expect(r.datos).toEqual({ error: 'El enlace ya no sirve. Pedí uno nuevo.', enlaceVencido: true });
    }
    expect((await cliente().crudo('POST', '/auth/confirmar-mail', { cuerpo: '' })).status).toBe(400);
    expect(await sql('SELECT 1 FROM usuarios WHERE id = ANY($1) AND mail_confirmado_en IS NOT NULL', [[vencido.id, deBaja.id]])).toHaveLength(0);
  });

  it('si no se puede anotar, el mail queda sin confirmar y el enlace sigue sirviendo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { id, token } = await registrada();
    const quitar = await fallarAlEscribir('registro', '23514');
    try {
      expect((await confirmar(token)).status).toBe(500);
    } finally {
      await quitar();
    }
    expect(await unaFila('SELECT mail_confirmado_en FROM usuarios WHERE id = $1', [id])).toEqual({ mail_confirmado_en: null });
    expect((await confirmar(token)).datos.mensaje).toMatch(/^Mail confirmado\./);
  });
});

describe('POST /auth/reenviar-confirmacion', () => {
  it('a una cuenta sin confirmar le manda un enlace nuevo', async () => {
    const { mail, token } = await registrada();
    enviarMail.mockClear();
    const r = await cliente().post('/auth/reenviar-confirmacion', { mail: `  ${mail.toUpperCase()} ` });
    expect(r.datos).toEqual({ mensaje: 'Si hay una cuenta sin confirmar con ese mail, te mandamos un enlace nuevo.' });
    expect(enviarMail).toHaveBeenCalledWith(mail, 'Cerrajería Oscar: confirmar tu mail', expect.any(String));
    const nuevo = enlaceDelMail().token;
    expect(nuevo).not.toBe(token);
    expect((await cliente().post('/auth/confirmar-mail', { token: nuevo })).datos.mensaje).toMatch(/^Mail confirmado\./);
  });

  it('no dice si el mail existe: a una cuenta inexistente, confirmada o dada de baja no le manda nada', async () => {
    const deBaja = await registrada();
    await sql('UPDATE usuarios SET activo = FALSE WHERE id = $1', [deBaja.id]);
    for (const mail of ['nadie@ejemplo.com', VENDEDOR, deBaja.mail]) {
      enviarMail.mockClear();
      const r = await cliente().post('/auth/reenviar-confirmacion', { mail });
      expect(r.datos).toEqual({ mensaje: 'Si hay una cuenta sin confirmar con ese mail, te mandamos un enlace nuevo.' });
      expect(enviarMail).not.toHaveBeenCalled();
    }
  });

  it('pide el mail', async () => {
    const r = await cliente().post('/auth/reenviar-confirmacion', { mail: ' ' });
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe('Ingresá el mail.');
    expect((await cliente().crudo('POST', '/auth/reenviar-confirmacion', { cuerpo: '' })).status).toBe(400);
  });

  it('si no se puede mandar el mail, lo dice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { mail } = await registrada();
    enviarMail.mockRejectedValueOnce(new Error('SMTP caído'));
    const r = await cliente().post('/auth/reenviar-confirmacion', { mail });
    expect(r.status).toBe(502);
    expect(r.datos.error).toBe('No se pudo enviar el mail. Intentá de nuevo.');
  });
});

describe('recuperar la contraseña', () => {
  it('manda por mail un enlace que sirve una vez y vence en una hora', async () => {
    const mail = await cuentaNueva();
    const { cuerpo, token } = await pedirEnlace(mail.toUpperCase());
    expect(enviarMail).toHaveBeenCalledWith(mail, 'Cerrajería Oscar: crear una contraseña nueva', expect.any(String));
    expect(cuerpo).toMatch(/^Hola, Persona \d+:\n\nPara crear una contraseña nueva, abrí este enlace:\nhttp:\/\/127\.0\.0\.1:\d+\/nueva-contrasena\?token=/);
    expect(cuerpo).toContain('El enlace sirve una sola vez y vence en una hora.');
    expect((await cliente().get(`/auth/recuperar/${token}`)).datos).toEqual({ valido: true });
    const [r] = await sql("SELECT expira_en BETWEEN now() + interval '59 minutes' AND now() + interval '61 minutes' AS una_hora FROM recuperaciones ORDER BY expira_en DESC LIMIT 1");
    expect(r!.una_hora).toBe(true);
  });

  it('con APP_URL configurada, el enlace usa esa dirección', async () => {
    const mail = await cuentaNueva();
    const anterior = config.appUrl;
    config.appUrl = 'https://caja.ejemplo.com.ar';
    try {
      const { cuerpo } = await pedirEnlace(mail);
      expect(cuerpo).toContain('https://caja.ejemplo.com.ar/nueva-contrasena?token=');
    } finally {
      config.appUrl = anterior;
    }
  });

  it('no dice si el mail existe: a una cuenta inexistente o dada de baja no le manda nada', async () => {
    const deBaja = await cuentaNueva();
    await sql('UPDATE usuarios SET activo = FALSE WHERE mail = $1', [deBaja]);
    for (const mail of ['nadie@ejemplo.com', deBaja]) {
      enviarMail.mockClear();
      const r = await cliente().post('/auth/recuperar', { mail });
      expect(r.datos).toEqual({ mensaje: 'Si hay una cuenta con ese mail, te mandamos un enlace.' });
      expect(enviarMail).not.toHaveBeenCalled();
    }
  });

  it('pide el mail', async () => {
    const r = await cliente().post('/auth/recuperar', { mail: ' ' });
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe('Ingresá el mail.');
    expect((await cliente().crudo('POST', '/auth/recuperar', { cuerpo: '' })).status).toBe(400);
  });

  it('si no se puede mandar el mail, lo dice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    enviarMail.mockRejectedValueOnce(new Error('SMTP caído'));
    const r = await cliente().post('/auth/recuperar', { mail: VENDEDOR });
    expect(r.status).toBe(502);
    expect(r.datos.error).toBe('No se pudo enviar el mail. Intentá de nuevo.');
  });

  it('con el enlace se crea la contraseña nueva, se cierran las sesiones y el enlace deja de servir', async () => {
    const mail = await cuentaNueva();
    const sesionVieja = cliente();
    await sesionVieja.entrar(mail);
    const { token } = await pedirEnlace(mail);
    const r = await cliente().post('/auth/nueva-clave', { token, clave: 'nueva-clave-1', clave2: 'nueva-clave-1' });
    expect(r.datos).toEqual({ mensaje: 'Contraseña guardada. Ya podés iniciar sesión.' });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Contraseñas', descripcion: 'Creó una contraseña nueva con el enlace del mail' });
    expect((await sesionVieja.get('/auth/yo')).datos.usuario).toBeNull();
    expect((await cliente().post('/auth/login', { mail, clave: CLAVE })).status).toBe(401);
    expect((await cliente().post('/auth/login', { mail, clave: 'nueva-clave-1' })).status).toBe(200);

    expect((await cliente().get(`/auth/recuperar/${token}`)).datos).toEqual({ valido: false });
    const otraVez = await cliente().post('/auth/nueva-clave', { token, clave: 'nueva-clave-2', clave2: 'nueva-clave-2' });
    expect(otraVez.status).toBe(400);
    expect(otraVez.datos).toEqual({ error: 'El enlace ya no sirve. Pedí uno nuevo.', enlaceVencido: true });
  });

  it('un enlace vencido o inventado no sirve', async () => {
    const mail = await cuentaNueva();
    const { token } = await pedirEnlace(mail);
    await sql("UPDATE recuperaciones SET expira_en = now() - interval '1 second'");
    expect((await cliente().get(`/auth/recuperar/${token}`)).datos).toEqual({ valido: false });
    expect((await cliente().post('/auth/nueva-clave', { token, clave: 'x', clave2: 'x' })).datos.enlaceVencido).toBe(true);
    expect((await cliente().post('/auth/nueva-clave', {})).datos.enlaceVencido).toBe(true);
    expect((await cliente().crudo('POST', '/auth/nueva-clave', { cuerpo: '' })).status).toBe(400);
  });

  it('valida la contraseña nueva', async () => {
    const mail = await cuentaNueva();
    const { token } = await pedirEnlace(mail);
    const distinta = await cliente().post('/auth/nueva-clave', { token, clave: 'una-clave-1', clave2: 'otra-clave' });
    expect(distinta.datos.error).toBe('Las contraseñas no coinciden.');
    const corta = await cliente().post('/auth/nueva-clave', { token, clave: 'corta', clave2: 'corta' });
    expect(corta.datos.error).toBe('La contraseña tiene que tener al menos 8 caracteres.');
    const sinTexto = await cliente().post('/auth/nueva-clave', { token, clave: 12345678, clave2: 12345678 });
    expect(sinTexto.datos.error).toBe('La contraseña tiene que tener al menos 8 caracteres.');
    // El enlace sigue sirviendo: no se usó.
    expect((await cliente().get(`/auth/recuperar/${token}`)).datos).toEqual({ valido: true });
  });
});

describe('POST /auth/cambiar-clave', () => {
  it('cambia la contraseña y cierra las otras sesiones, pero no la actual', async () => {
    const mail = await cuentaNueva();
    const aca = cliente();
    await aca.entrar(mail);
    const otraPc = cliente();
    await otraPc.entrar(mail);
    const r = await aca.post('/auth/cambiar-clave', { actual: CLAVE, nueva: 'clave-nueva-9', nueva2: 'clave-nueva-9' });
    expect(r.datos).toEqual({ mensaje: 'Contraseña guardada' });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Contraseñas', descripcion: 'Cambió su contraseña' });
    expect((await aca.get('/auth/yo')).datos.usuario.mail).toBe(mail);
    expect((await otraPc.get('/auth/yo')).datos.usuario).toBeNull();
    expect((await cliente().post('/auth/login', { mail, clave: 'clave-nueva-9' })).status).toBe(200);
  });

  it('valida las tres contraseñas', async () => {
    const mail = await cuentaNueva();
    const c = cliente();
    await c.entrar(mail);
    const casos: [Record<string, unknown>, string][] = [
      [{ actual: CLAVE, nueva: 'clave-nueva-9' }, 'Completá las tres contraseñas.'],
      [{ actual: 5, nueva: 'clave-nueva-9', nueva2: 'clave-nueva-9' }, 'Completá las tres contraseñas.'],
      [{ actual: CLAVE, nueva: 7, nueva2: 'x' }, 'Completá las tres contraseñas.'],
      [{ actual: CLAVE, nueva: 'clave-nueva-9', nueva2: 7 }, 'Completá las tres contraseñas.'],
      [{ actual: 'equivocada', nueva: 'clave-nueva-9', nueva2: 'clave-nueva-9' }, 'La contraseña actual no es correcta.'],
      [{ actual: CLAVE, nueva: 'clave-nueva-9', nueva2: 'clave-nueva-8' }, 'Las contraseñas no coinciden.'],
      [{ actual: CLAVE, nueva: 'corta', nueva2: 'corta' }, 'La contraseña tiene que tener al menos 8 caracteres.'],
    ];
    for (const [datos, error] of casos) {
      const r = await c.post('/auth/cambiar-clave', datos);
      expect(r.status, JSON.stringify(datos)).toBe(400);
      expect(r.datos.error).toBe(error);
    }
    expect((await c.crudo('POST', '/auth/cambiar-clave', { cuerpo: '' })).datos.error).toBe('Completá las tres contraseñas.');
  });

  it('sin sesión pide iniciarla', async () => {
    expect((await cliente().post('/auth/cambiar-clave', {})).status).toBe(401);
  });
});
