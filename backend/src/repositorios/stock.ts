import type { Cliente } from '../db.js';
import type { Articulo } from '../dominio/articulo.js';
import { moverStock } from '../stock.js';

// Suma al stock lo que se movió de cada artículo.
export async function guardarStock(c: Cliente, articulos: Articulo[]): Promise<void> {
  for (const a of articulos) await moverStock(c, a.descuentaDe, a.movimientoDeStock());
}
