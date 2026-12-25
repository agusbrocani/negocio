import { uno, type Cliente } from './db.js';

// De qué artículo sale el stock al vender o usar este: el propio si es un producto,
// el que tenga en "Descuenta de otro artículo" (p. ej. la llave virgen de una copia), o ninguno.
export async function articuloDeStock(db: Cliente, articuloId: number): Promise<number | null> {
  const a = await uno<{ tipo: string; descuenta_de_id: number | null }>(
    db,
    'SELECT tipo, descuenta_de_id FROM articulos WHERE id = $1',
    [articuloId],
  );
  if (!a) return null;
  return a.descuenta_de_id ?? (a.tipo === 'Producto' ? articuloId : null);
}

export async function moverStock(db: Cliente, articuloId: number | null, cantidad: number): Promise<void> {
  if (articuloId == null || cantidad === 0) return;
  await db.query('UPDATE articulos SET stock = stock + $2 WHERE id = $1', [articuloId, cantidad]);
}

// Costo por unidad al momento de vender. Un servicio sin costo ni artículo del que descontar es todo ganancia;
// una copia sin costo propio toma el de la llave virgen. NULL: se vendió sin costo cargado.
export async function costoDeVenta(db: Cliente, articuloId: number): Promise<number | null> {
  const a = await uno<{ tipo: string; costo: number | null; costo_base: number | null; descuenta_de_id: number | null }>(
    db,
    `SELECT a.tipo, a.costo, a.descuenta_de_id, d.costo AS costo_base
       FROM articulos a LEFT JOIN articulos d ON d.id = a.descuenta_de_id
      WHERE a.id = $1`,
    [articuloId],
  );
  if (!a) return null;
  if (a.costo != null) return a.costo;
  if (a.descuenta_de_id != null) return a.costo_base;
  return a.tipo === 'Servicio' ? 0 : null;
}
