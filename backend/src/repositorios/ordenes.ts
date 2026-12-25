import { todos, uno, type Cliente } from '../db.js';
import { Articulo } from '../dominio/articulo.js';
import { LineaDeOrden, OrdenDeCompra, type Cantidad, type EstadoOrden } from '../dominio/ordenDeCompra.js';
import { falla } from '../util.js';
import { guardarStock } from './stock.js';

// Trae y guarda órdenes de compra: las clases del dominio no saben de la base.
export class RepositorioOrdenes {
  constructor(private c: Cliente) {}

  async buscar(id: number): Promise<OrdenDeCompra> {
    const o = await uno<{ proveedor_id: number; proveedor: string; estado: EstadoOrden }>(
      this.c,
      `SELECT o.proveedor_id, o.estado, p.nombre AS proveedor
         FROM ordenes o JOIN proveedores p ON p.id = o.proveedor_id WHERE o.id = $1 FOR UPDATE OF o`,
      [id],
    );
    if (!o) throw falla(404, 'Esa orden no existe.');
    const items = await todos<{ articulo_id: number; nombre: string; codigo: string; pedida: number; recibida: number; costo: number | null }>(
      this.c,
      `SELECT oi.articulo_id, a.nombre, oi.codigo, oi.pedida, oi.recibida, oi.costo
         FROM orden_items oi JOIN articulos a ON a.id = oi.articulo_id WHERE oi.orden_id = $1 ORDER BY a.nombre`,
      [id],
    );
    const lineas = items.map((i) => new LineaDeOrden(new Articulo(i.articulo_id, i.nombre, i.articulo_id), i.codigo, i.pedida, i.costo, i.recibida));
    return new OrdenDeCompra(o.proveedor_id, o.proveedor, lineas, o.estado);
  }

  async nombreDelProveedor(id: number): Promise<string> {
    const p = await uno<{ nombre: string }>(this.c, 'SELECT nombre FROM proveedores WHERE id = $1 AND activo', [id]);
    if (!p) throw falla(404, 'Ese proveedor no existe o está dado de baja.');
    return p.nombre;
  }

  // Líneas nuevas, con el código del proveedor y el costo de este momento.
  async lineasDe(proveedorId: number, cantidades: Cantidad[]): Promise<LineaDeOrden[]> {
    const lineas: LineaDeOrden[] = [];
    for (const { articulo_id, cantidad } of cantidades) {
      const a = await uno<{ nombre: string; costo: number | null; codigo: string }>(
        this.c,
        `SELECT a.nombre, a.costo, COALESCE(ap.codigo, a.codigo, '') AS codigo
           FROM articulos a LEFT JOIN articulo_proveedor ap ON ap.articulo_id = a.id AND ap.proveedor_id = $2
          WHERE a.id = $1 AND a.tipo = 'Producto'`,
        [articulo_id, proveedorId],
      );
      if (!a) throw falla(404, 'Uno de los artículos no existe o no es un producto.');
      lineas.push(new LineaDeOrden(new Articulo(articulo_id, a.nombre, articulo_id), a.codigo, cantidad, a.costo));
    }
    return lineas;
  }

  async agregar(orden: OrdenDeCompra, usuarioId: number): Promise<number> {
    const o = await uno<{ id: number }>(this.c, 'INSERT INTO ordenes (proveedor_id, creada_por) VALUES ($1, $2) RETURNING id', [orden.proveedorId, usuarioId]);
    await this.guardarLineas(o!.id, orden);
    return o!.id;
  }

  async guardar(id: number, orden: OrdenDeCompra): Promise<void> {
    await this.c.query(`UPDATE ordenes SET estado = $2, cerrada_en = CASE WHEN $2 <> 'PENDIENTE' THEN now() END WHERE id = $1`, [id, orden.estadoActual()]);
    await this.guardarLineas(id, orden);
  }

  private async guardarLineas(id: number, orden: OrdenDeCompra): Promise<void> {
    const lineas = orden.lineasActuales();
    await this.c.query('DELETE FROM orden_items WHERE orden_id = $1 AND articulo_id <> ALL ($2::int[])', [id, lineas.map((l) => l.articulo.id)]);
    for (const l of lineas) {
      await this.c.query(
        `INSERT INTO orden_items (orden_id, articulo_id, codigo, pedida, recibida, costo) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (orden_id, articulo_id) DO UPDATE SET pedida = EXCLUDED.pedida, recibida = EXCLUDED.recibida`,
        [id, l.articulo.id, l.codigo, l.cantidadPedida(), l.cantidadRecibida(), l.costo],
      );
    }
    await guardarStock(this.c, lineas.map((l) => l.articulo));
  }
}
