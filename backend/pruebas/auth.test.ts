import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  cargarUsuario,
  cerrarSesion,
  crearSesion,
  esAdmin,
  hashToken,
  quien,
  requiereSesion,
  soloAdmin,
  tokenNuevo,
  type UsuarioSesion,
} from '../src/auth.js';
import { pool } from '../src/db.js';
import { ADMIN, idUsuario, sql, SIN_ROL } from './ayuda/api.js';

const admin: UsuarioSesion = { id: 1, nombre: 'Oscar', mail: ADMIN, rol: 'Administrador' };
const vendedor: UsuarioSesion = { id: 2, nombre: 'Vendedor', mail: 'v@e.com', rol: 'Vendedor' };

const pedido = (p: Partial<Request> = {}) => p as Request;

function respuesta() {
  return { cookie: vi.fn(), clearCookie: vi.fn() } as unknown as Response & {
    cookie: ReturnType<typeof vi.fn>;
    clearCookie: ReturnType<typeof vi.fn>;
  };
}

// Abre una sesión de verdad y devuelve el token que quedaría en la cookie.
async function sesionDe(usuarioId: number): Promise<string> {
  const res = respuesta();
  await crearSesion(pool, res, usuarioId);
  return res.cookie.mock.calls[0]![1] as string;
}

describe('tokens', () => {
  it('cada token nuevo es distinto y se guarda sólo su hash', () => {
    const a = tokenNuevo();
    const b = tokenNuevo();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(hashToken(b));
  });
});

describe('crearSesion', () => {
  it('guarda la sesión por 30 días y deja la cookie sólo para el servidor', async () => {
    const id = await idUsuario(ADMIN);
    const res = respuesta();
    await crearSesion(pool, res, id);
    const [nombre, token, opciones] = res.cookie.mock.calls[0]!;
    expect(nombre).toBe('sesion');
    expect(opciones).toEqual({ httpOnly: true, sameSite: 'lax', secure: false, maxAge: 30 * 86_400_000, path: '/' });
    const [s] = await sql("SELECT usuario_id, expira_en > now() + interval '29 days' AS dura FROM sesiones WHERE token_hash = $1", [
      hashToken(token as string),
    ]);
    expect(s).toEqual({ usuario_id: id, dura: true });
  });
});

describe('cerrarSesion', () => {
  it('borra la sesión y la cookie', async () => {
    const token = await sesionDe(await idUsuario(ADMIN));
    const res = respuesta();
    await cerrarSesion(pedido({ tokenSesion: token }), res);
    expect(await sql('SELECT 1 FROM sesiones WHERE token_hash = $1', [hashToken(token)])).toHaveLength(0);
    expect(res.clearCookie).toHaveBeenCalledWith('sesion', { path: '/' });
  });

  it('sin sesión, igual borra la cookie', async () => {
    const res = respuesta();
    await cerrarSesion(pedido(), res);
    expect(res.clearCookie).toHaveBeenCalledWith('sesion', { path: '/' });
  });
});

describe('cargarUsuario', () => {
  const correr = async (req: Request) => {
    const next = vi.fn() as unknown as NextFunction;
    await cargarUsuario(req, respuesta(), next);
    expect(next).toHaveBeenCalledWith();
    return req;
  };

  it('con una sesión válida deja a la persona en el pedido', async () => {
    const id = await idUsuario(ADMIN);
    const token = await sesionDe(id);
    const req = await correr(pedido({ cookies: { sesion: token } }));
    expect(req.usuario).toEqual({ id, nombre: 'Oscar', mail: ADMIN, rol: 'Administrador' });
    expect(req.tokenSesion).toBe(token);
  });

  it.each([
    ['sin cookies', pedido()],
    ['con la cookie vacía', pedido({ cookies: { sesion: '' } })],
    ['con una cookie que no es texto', pedido({ cookies: { sesion: 5 } })],
    ['con un token que no existe', pedido({ cookies: { sesion: 'inventado' } })],
  ])('%s sigue sin persona', async (_caso, req) => {
    const r = await correr(req);
    expect(r.usuario).toBeUndefined();
    expect(r.tokenSesion).toBeUndefined();
  });

  it('no acepta sesiones vencidas, de cuentas dadas de baja ni de cuentas sin rol', async () => {
    const admin = await idUsuario(ADMIN);
    const vencida = await sesionDe(admin);
    await sql("UPDATE sesiones SET expira_en = now() - interval '1 minute' WHERE token_hash = $1", [hashToken(vencida)]);
    expect((await correr(pedido({ cookies: { sesion: vencida } }))).usuario).toBeUndefined();

    const sinRol = await sesionDe(await idUsuario(SIN_ROL));
    expect((await correr(pedido({ cookies: { sesion: sinRol } }))).usuario).toBeUndefined();

    const deBaja = await sesionDe(admin);
    await sql('UPDATE usuarios SET activo = FALSE WHERE id = $1', [admin]);
    try {
      expect((await correr(pedido({ cookies: { sesion: deBaja } }))).usuario).toBeUndefined();
    } finally {
      await sql('UPDATE usuarios SET activo = TRUE WHERE id = $1', [admin]);
    }
  });
});

describe('controles de acceso', () => {
  it('requiereSesion deja pasar sólo con sesión', () => {
    const next = vi.fn();
    requiereSesion(pedido({ usuario: vendedor }), respuesta(), next);
    expect(next).toHaveBeenCalled();
    expect(() => requiereSesion(pedido(), respuesta(), next)).toThrow(
      expect.objectContaining({ status: 401, message: 'Tu sesión terminó. Volvé a iniciar sesión.' }),
    );
  });

  it('soloAdmin deja pasar sólo al administrador', () => {
    const next = vi.fn();
    soloAdmin(pedido({ usuario: admin }), respuesta(), next);
    expect(next).toHaveBeenCalled();
    for (const req of [pedido({ usuario: vendedor }), pedido()]) {
      expect(() => soloAdmin(req, respuesta(), next)).toThrow(
        expect.objectContaining({ status: 403, message: 'Sólo un administrador puede hacer esto.' }),
      );
    }
  });

  it('quien devuelve la persona o avisa que la sesión terminó', () => {
    expect(quien(pedido({ usuario: vendedor }))).toBe(vendedor);
    expect(() => quien(pedido())).toThrow(expect.objectContaining({ status: 401 }));
  });

  it('esAdmin', () => {
    expect(esAdmin(pedido({ usuario: admin }))).toBe(true);
    expect(esAdmin(pedido({ usuario: vendedor }))).toBe(false);
    expect(esAdmin(pedido())).toBe(false);
  });
});
