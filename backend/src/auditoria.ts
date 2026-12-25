import type { Cliente } from './db.js';

// Tipos de cambio que se filtran en Registro de Cambios.
export const TIPOS_CAMBIO = [
  'Precios',
  'Stock',
  'Ventas anuladas',
  'Ítems no cargados',
  'Artículos',
  'Proveedores',
  'Órdenes',
  'Trabajos',
  'Roles',
  'Usuarios',
  'Contraseñas',
  'Inicios de sesión',
] as const;
export type TipoCambio = (typeof TIPOS_CAMBIO)[number];

export interface Cambio {
  tipo: TipoCambio;
  descripcion: string;
  antes?: string | null;
  despues?: string | null;
  entidad?: string;
  entidadId?: number;
}

export async function anotar(db: Cliente, usuarioId: number | null, c: Cambio): Promise<void> {
  await db.query(
    `INSERT INTO registro (usuario_id, tipo, descripcion, antes, despues, entidad, entidad_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [usuarioId, c.tipo, c.descripcion, c.antes ?? null, c.despues ?? null, c.entidad ?? null, c.entidadId ?? null],
  );
}

export async function anotarPrecio(
  db: Cliente,
  usuarioId: number | null,
  articuloId: number,
  origen: string,
  antes: { costo: number | null; precio: number | null },
  despues: { costo: number | null; precio: number | null },
): Promise<number | null> {
  // Devuelve la fila del historial, o null si no cambió nada y no se anotó.
  if (antes.costo === despues.costo && antes.precio === despues.precio) return null;
  const r = await db.query(
    `INSERT INTO historial_precios (articulo_id, usuario_id, origen, costo_antes, costo_despues, precio_antes, precio_despues)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [articuloId, usuarioId, origen, antes.costo, despues.costo, antes.precio, despues.precio],
  );
  return r.rows[0].id as number;
}
