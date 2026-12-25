import { describe, expect, it, vi } from 'vitest';
import {
  ADMIN,
  CLAVE,
  cliente,
  comoAdmin,
  comoVendedor,
  fallarAlEscribir,
  idUsuario,
  SIN_ROL,
  sql,
  ultimoCambio,
  unaFila,
  usarApi,
  VENDEDOR,
} from './ayuda/api.js';

usarApi();

let n = 0;
async function cuenta(rol: 'Administrador' | 'Vendedor' | null, activo = true, confirmada = true) {
  n++;
  const r = await unaFila<{ id: number }>(
    `INSERT INTO usuarios (nombre, mail, clave_hash, rol, activo, mail_confirmado_en)
     VALUES ($1, $2, 'x', $3, $4, CASE WHEN $5 THEN now() END) RETURNING id`,
    [`Cuenta ${n}`, `cuenta${n}-${Date.now()}@ejemplo.com`, rol, activo, confirmada],
  );
  return r.id;
}

describe('GET /usuarios/activos', () => {
  it('cualquiera con sesión ve quiénes pueden hacer un trabajo: activos y con rol', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.get('/usuarios/activos');
    expect(r.status).toBe(200);
    const nombres = r.datos.map((u: { nombre: string }) => u.nombre);
    expect(nombres).toContain('Oscar');
    expect(nombres).toContain('Vendedor de ejemplo');
    expect(nombres).not.toContain('Persona nueva');
    expect(Object.keys(r.datos[0])).toEqual(['id', 'nombre']);
  });
});

describe('GET /usuarios', () => {
  it('el administrador ve todas las cuentas, primero las que esperan un rol', async () => {
    const admin = await comoAdmin();
    await cuenta('Vendedor', false);
    const sinConfirmar = await cuenta(null, true, false);
    const r = await admin.get('/usuarios');
    expect(Object.keys(r.datos[0])).toEqual(['id', 'nombre', 'mail', 'rol', 'activo', 'mail_confirmado', 'creado_en']);
    expect(r.datos[0]).toMatchObject({ nombre: 'Persona nueva', rol: null, activo: true, mail_confirmado: true });
    expect(r.datos.at(-1).activo).toBe(false);
    // Una cuenta que no confirmó su mail todavía no espera un rol: va con las demás activas, por nombre. Si esperara,
    // iría antes que Persona nueva.
    expect(r.datos.find((u: { id: number }) => u.id === sinConfirmar)).toMatchObject({ nombre: expect.stringMatching(/^Cuenta /), rol: null, activo: true, mail_confirmado: false });
  });

  it('el vendedor no puede verlas', async () => {
    expect((await (await comoVendedor()).get('/usuarios')).status).toBe(403);
  });
});

describe('PUT /usuarios/:id', () => {
  it('cambia el nombre y el mail y lo anota', async () => {
    const admin = await comoAdmin();
    const id = await cuenta('Vendedor');
    const r = await admin.put(`/usuarios/${id}`, { nombre: ' Nombre Nuevo ', mail: 'nuevo-mail@ejemplo.com' });
    expect(r.datos).toEqual({ mensaje: 'Usuario guardado' });
    expect(await unaFila('SELECT nombre, mail FROM usuarios WHERE id = $1', [id])).toEqual({ nombre: 'Nombre Nuevo', mail: 'nuevo-mail@ejemplo.com' });
    expect(await ultimoCambio()).toMatchObject({
      tipo: 'Usuarios',
      descripcion: 'Modificó la cuenta de Nombre Nuevo',
      despues: 'Nombre Nuevo · nuevo-mail@ejemplo.com',
      entidad: 'usuario',
      entidad_id: id,
    });
  });

  it('valida los datos', async () => {
    const admin = await comoAdmin();
    const id = await cuenta('Vendedor');
    const casos: [unknown, number, string][] = [
      [{ nombre: '', mail: 'a@b.com' }, 400, 'Completá el nombre y el mail.'],
      [{ nombre: 'A', mail: '' }, 400, 'Completá el nombre y el mail.'],
      [{ nombre: 'A', mail: 'no-es-un-mail' }, 400, 'El mail no es válido.'],
      [{ nombre: 'A', mail: 'ADMIN@ejemplo.com' }, 409, 'Ya hay una cuenta con ese mail.'],
    ];
    for (const [datos, status, error] of casos) {
      const r = await admin.put(`/usuarios/${id}`, datos);
      expect(r.status).toBe(status);
      expect(r.datos.error).toBe(error);
    }
    expect((await admin.crudo('PUT', `/usuarios/${id}`, { cuerpo: '' })).datos.error).toBe('Completá el nombre y el mail.');
  });

  it('una cuenta que no existe da 404', async () => {
    const admin = await comoAdmin();
    const r = await admin.put('/usuarios/999999', { nombre: 'A', mail: 'a@b.com' });
    expect(r.status).toBe(404);
    expect(r.datos.error).toBe('Ese usuario no existe.');
    expect((await admin.put('/usuarios/abc', { nombre: 'A', mail: 'a@b.com' })).status).toBe(404);
  });

  it('si al mismo tiempo otra cuenta tomó ese mail, avisa que ya existe', async () => {
    const admin = await comoAdmin();
    const id = await cuenta('Vendedor');
    const quitar = await fallarAlEscribir('usuarios', '23505', 'UPDATE');
    try {
      const r = await admin.put(`/usuarios/${id}`, { nombre: 'A', mail: 'libre@ejemplo.com' });
      expect(r.status).toBe(409);
      expect(r.datos.error).toBe('Ya hay una cuenta con ese mail.');
    } finally {
      await quitar();
    }
  });

  it('cualquier otro error al guardar es inesperado', async () => {
    const admin = await comoAdmin();
    const id = await cuenta('Vendedor');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const quitar = await fallarAlEscribir('usuarios', '23514', 'UPDATE');
    try {
      expect((await admin.put(`/usuarios/${id}`, { nombre: 'A', mail: 'libre2@ejemplo.com' })).status).toBe(500);
    } finally {
      await quitar();
    }
  });
});

describe('POST /usuarios/:id/rol', () => {
  it('asigna un rol a una cuenta nueva y ya puede entrar', async () => {
    const admin = await comoAdmin();
    const id = await idUsuario(SIN_ROL);
    const r = await admin.post(`/usuarios/${id}/rol`, { rol: 'Vendedor' });
    expect(r.datos).toEqual({ mensaje: 'Rol asignado' });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Roles', descripcion: 'Asignó un rol a Persona nueva', antes: 'Sin rol', despues: 'Vendedor' });
    await cliente().entrar(SIN_ROL, CLAVE);
    await sql('UPDATE usuarios SET rol = NULL WHERE id = $1', [id]);
  });

  it('cambia de rol y si ya lo tenía no anota nada', async () => {
    const admin = await comoAdmin();
    const id = await cuenta('Vendedor');
    await admin.post(`/usuarios/${id}/rol`, { rol: 'Administrador' });
    expect(await ultimoCambio()).toMatchObject({ antes: 'Vendedor', despues: 'Administrador' });
    const antes = await ultimoCambio();
    expect((await admin.post(`/usuarios/${id}/rol`, { rol: 'Administrador' })).status).toBe(200);
    expect((await ultimoCambio()).id).toBe(antes.id);
    // Con otro administrador activo, se le puede sacar el rol.
    await admin.post(`/usuarios/${id}/rol`, { rol: 'Vendedor' });
    expect(await ultimoCambio()).toMatchObject({ antes: 'Administrador', despues: 'Vendedor' });
  });

  it('no deja sin administradores: el único no puede pasar a vendedor', async () => {
    const admin = await comoAdmin();
    const r = await admin.post(`/usuarios/${await idUsuario(ADMIN)}/rol`, { rol: 'Vendedor' });
    expect(r.status).toBe(409);
    expect(r.datos.error).toBe('Tiene que quedar al menos un administrador.');
  });

  it('a un administrador dado de baja se le puede cambiar el rol aunque haya uno solo activo', async () => {
    const admin = await comoAdmin();
    const id = await cuenta('Administrador', false);
    expect((await admin.post(`/usuarios/${id}/rol`, { rol: 'Vendedor' })).status).toBe(200);
  });

  it('pide un rol válido y una cuenta que exista', async () => {
    const admin = await comoAdmin();
    const r = await admin.post(`/usuarios/${await cuenta(null)}/rol`, { rol: 'Dueño' });
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe('Elegí el rol.');
    expect((await admin.crudo('POST', `/usuarios/1/rol`, { cuerpo: '' })).status).toBe(400);
    const no = await admin.post('/usuarios/999999/rol', { rol: 'Vendedor' });
    expect(no.status).toBe(404);
    expect(no.datos.error).toBe('Ese usuario no existe.');
  });

  it('el vendedor no puede asignar roles', async () => {
    expect((await (await comoVendedor()).post('/usuarios/1/rol', { rol: 'Administrador' })).status).toBe(403);
  });
});

describe('baja y reactivación', () => {
  it('dar de baja cierra sus sesiones y no puede volver a entrar hasta que se reactive', async () => {
    const admin = await comoAdmin();
    const id = await idUsuario(VENDEDOR);
    const vendedor = await comoVendedor();
    const r = await admin.post(`/usuarios/${id}/baja`);
    expect(r.datos).toEqual({ mensaje: 'Usuario dado de baja' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Dio de baja a Vendedor de ejemplo', antes: 'Activa', despues: 'De baja' });
    expect((await vendedor.get('/auth/yo')).datos.usuario).toBeNull();
    expect((await cliente().post('/auth/login', { mail: VENDEDOR, clave: CLAVE })).status).toBe(403);

    // Darla de baja otra vez no cambia nada.
    const ultimo = await ultimoCambio();
    expect((await admin.post(`/usuarios/${id}/baja`)).status).toBe(200);
    expect((await ultimoCambio()).id).toBe(ultimo.id);

    const re = await admin.post(`/usuarios/${id}/reactivar`);
    expect(re.datos).toEqual({ mensaje: 'Usuario reactivado' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Reactivó a Vendedor de ejemplo', antes: 'De baja', despues: 'Activa' });
    await cliente().entrar(VENDEDOR);
  });

  it('nadie se puede dar de baja a sí mismo', async () => {
    const admin = await comoAdmin();
    const r = await admin.post(`/usuarios/${await idUsuario(ADMIN)}/baja`);
    expect(r.status).toBe(409);
    expect(r.datos.error).toBe('No podés darte de baja a vos mismo.');
  });

  it('un administrador puede dar de baja a otro administrador', async () => {
    const admin = await comoAdmin();
    const otro = await cuenta('Administrador');
    expect((await admin.post(`/usuarios/${otro}/baja`)).status).toBe(200);
    expect(await unaFila('SELECT activo FROM usuarios WHERE id = $1', [otro])).toEqual({ activo: false });
  });

  it('dar de baja o reactivar una cuenta que no existe da 404', async () => {
    const admin = await comoAdmin();
    expect((await admin.post('/usuarios/999999/baja')).status).toBe(404);
    const r = await admin.post('/usuarios/999999/reactivar');
    expect(r.status).toBe(404);
    expect(r.datos.error).toBe('Ese usuario no existe.');
  });

  it('el vendedor no puede dar de baja ni reactivar', async () => {
    const vendedor = await comoVendedor();
    expect((await vendedor.post('/usuarios/1/baja')).status).toBe(403);
    expect((await vendedor.post('/usuarios/1/reactivar')).status).toBe(403);
  });
});
