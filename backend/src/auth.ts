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

// La cookie vence junto con la sesión guardada en la base.
function ponerCookie(res: Response, token: string): void {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSegura,
    maxAge: config.diasSesion * 86_400_000,
    path: '/',
  });
}

export async function crearSesion(db: Cliente, res: Response, usuarioId: number): Promise<void> {
  const token = tokenNuevo();
  await db.query(
    'INSERT INTO sesiones (token_hash, usuario_id, expira_en) VALUES ($1, $2, now() + make_interval(days => $3))',
    [hashToken(token), usuarioId, config.diasSesion],
  );
  ponerCookie(res, token);
}

export async function cerrarSesion(req: Request, res: Response): Promise<void> {
  if (req.tokenSesion) await pool.query('DELETE FROM sesiones WHERE token_hash = $1', [hashToken(req.tokenSesion)]);
  res.clearCookie(COOKIE, { path: '/' });
}

// Sólo entra quien tiene la cuenta activa y un rol asignado.
// Mientras se usa, la sesión se renueva para que no se cierre sola: el vencimiento vuelve a contar desde ahora.
// Para no escribir en cada pedido, se renueva si pasó más de una hora desde la última vez.
export async function cargarUsuario(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token: unknown = req.cookies?.[COOKIE];
  if (typeof token === 'string' && token) {
    const fila = await uno<UsuarioSesion & { renovar: boolean }>(
      pool,
      `SELECT u.id, u.nombre, u.mail, u.rol,
              s.expira_en < now() + make_interval(days => $2) - interval '1 hour' AS renovar
         FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
        WHERE s.token_hash = $1 AND s.expira_en > now() AND u.activo AND u.rol IS NOT NULL`,
      [hashToken(token), config.diasSesion],
    );
    if (fila) {
      const { renovar, ...u } = fila;
      if (renovar) {
        await pool.query('UPDATE sesiones SET expira_en = now() + make_interval(days => $2) WHERE token_hash = $1', [
          hashToken(token),
          config.diasSesion,
        ]);
        ponerCookie(res, token);
      }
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
