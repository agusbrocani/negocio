import { createHash, randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config.js';
import { pool, uno, type Cliente } from './db.js';
import { falla } from './util.js';

export type Rol = 'Administrador' | 'Vendedor';
export interface UsuarioSesion {
  id: number;
  nombre: string;
  mail: string;
  rol: Rol;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      usuario?: UsuarioSesion;
      tokenSesion?: string;
    }
  }
}

const COOKIE = 'sesion';

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const tokenNuevo = () => randomBytes(32).toString('base64url');

export async function crearSesion(db: Cliente, res: Response, usuarioId: number): Promise<void> {
  const token = tokenNuevo();
  await db.query(
    'INSERT INTO sesiones (token_hash, usuario_id, expira_en) VALUES ($1, $2, now() + make_interval(days => $3))',
    [hashToken(token), usuarioId, config.diasSesion],
  );
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSegura,
    maxAge: config.diasSesion * 86_400_000,
    path: '/',
  });
}

export async function cerrarSesion(req: Request, res: Response): Promise<void> {
  if (req.tokenSesion) await pool.query('DELETE FROM sesiones WHERE token_hash = $1', [hashToken(req.tokenSesion)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// Sólo entra quien tiene la cuenta activa y un rol asignado.
export async function cargarUsuario(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token: unknown = req.cookies?.[COOKIE];
  if (typeof token === 'string' && token) {
    const u = await uno<UsuarioSesion>(
      pool,
      `SELECT u.id, u.nombre, u.mail, u.rol
         FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
        WHERE s.token_hash = $1 AND s.expira_en > now() AND u.activo AND u.rol IS NOT NULL`,
      [hashToken(token)],
    );
    if (u) {
      req.usuario = u;
      req.tokenSesion = token;
    }
  }
  next();
}

export function requiereSesion(req: Request, _res: Response, next: NextFunction): void {
  if (!req.usuario) throw falla(401, 'Tu sesión terminó. Volvé a iniciar sesión.');
  next();
}

export function soloAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.usuario?.rol !== 'Administrador') throw falla(403, 'Sólo un administrador puede hacer esto.');
  next();
}

export function quien(req: Request): UsuarioSesion {
  if (!req.usuario) throw falla(401, 'Tu sesión terminó. Volvé a iniciar sesión.');
  return req.usuario;
}

export const esAdmin = (req: Request) => req.usuario?.rol === 'Administrador';
