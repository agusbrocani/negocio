import { todos, uno, type Cliente } from '../db.js';
import { Articulo } from '../dominio/articulo.js';
import type { NombreEstado } from '../dominio/estadoTrabajo.js';
import { Pago, Trabajo, UsoDeProducto, type DatosTrabajo } from '../dominio/trabajo.js';
import { falla } from '../util.js';
import { guardarStock } from './stock.js';

const ARTICULO = `a.id, a.nombre, COALESCE(a.descuenta_de_id, CASE WHEN a.tipo = 'Producto' THEN a.id END) AS descuenta_de`;
type FilaArticulo = { id: number; nombre: string; descuenta_de: number | null };

// Trae y guarda trabajos: las clases del dominio no saben de la base.
export class RepositorioTrabajos {
  constructor(private c: Cliente) {}

  // Queda bloqueado hasta terminar: así dos cobros al mismo tiempo no pueden pasarse del saldo.
  async buscar(id: number): Promise<Trabajo> {
    const t = await uno<DatosTrabajo & { estado: NombreEstado }>(
      this.c,
      `SELECT tipo, estado, responsable_id, descripcion, cliente, telefono, direccion, dia, hora, presupuesto
         FROM trabajos WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!t) throw falla(404, 'Ese trabajo no existe.');
    const { estado, ...datos } = t;
    const usos = await todos<FilaArticulo & { cantidad: number }>(
      this.c,
      `SELECT ${ARTICULO}, tp.cantidad FROM trabajo_productos tp JOIN articulos a ON a.id = tp.articulo_id WHERE tp.trabajo_id = $1`,
      [id],
    );
    const pagos = await todos<{ medio: string; monto: number }>(this.c, 'SELECT medio, monto FROM pagos WHERE trabajo_id = $1 ORDER BY id', [id]);
    return Trabajo.existente(
      datos,
      estado,
      usos.map((u) => new UsoDeProducto(new Articulo(u.id, u.nombre, u.descuenta_de), u.cantidad)),
      pagos.map((p) => new Pago(p.medio, p.monto, true)),
    );
  }

  // Los productos que va a usar un trabajo. Si uno está repetido, se juntan las cantidades.
  async usosDe(productos: { articulo_id: number; cantidad: number }[]): Promise<UsoDeProducto[]> {
    const juntos = new Map<number, number>();
    for (const p of productos) juntos.set(p.articulo_id, (juntos.get(p.articulo_id) ?? 0) + p.cantidad);
    const usos: UsoDeProducto[] = [];
    for (const [id, cantidad] of juntos) {
      const a = await uno<FilaArticulo>(this.c, `SELECT ${ARTICULO} FROM articulos a WHERE a.id = $1`, [id]);
      if (!a) throw falla(404, 'Uno de los productos no existe.');
      usos.push(new UsoDeProducto(new Articulo(a.id, a.nombre, a.descuenta_de), cantidad));
    }
    return usos;
  }

  async validarResponsable(id: number | null): Promise<void> {
    if (id == null) return;
    if (!(await uno(this.c, 'SELECT 1 FROM usuarios WHERE id = $1 AND activo AND rol IS NOT NULL', [id]))) {
      throw falla(400, 'Elegí quién lo hace.');
    }
  }

  async agregar(trabajo: Trabajo, usuarioId: number): Promise<number> {
    const d = trabajo.datosActuales();
    const t = await uno<{ id: number }>(
      this.c,
      `INSERT INTO trabajos (tipo, estado, responsable_id, descripcion, cliente, telefono, direccion, dia, hora, presupuesto, creado_por, entregado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CASE WHEN $2 = 'Entregado' THEN now() END) RETURNING id`,
      [d.tipo, trabajo.nombreEstado(), d.responsable_id, d.descripcion, d.cliente, d.telefono, d.direccion, d.dia, d.hora, d.presupuesto, usuarioId],
    );
    await this.guardarLoDemas(t!.id, trabajo, usuarioId);
    return t!.id;
  }

  // La fecha de entrega se pone al entregarlo y se borra si se deshace. Un cancelado conserva la que tenía.
  async guardar(id: number, trabajo: Trabajo, usuarioId: number): Promise<void> {
    const d = trabajo.datosActuales();
    await this.c.query(
      `UPDATE trabajos SET tipo = $2, estado = $3, responsable_id = $4, descripcion = $5, cliente = $6, telefono = $7,
              direccion = $8, dia = $9, hora = $10, presupuesto = $11,
              entregado_en = CASE $3 WHEN 'Entregado' THEN COALESCE(entregado_en, now()) WHEN 'Cancelado' THEN entregado_en END,
              cancelado_en = CASE $3 WHEN 'Cancelado' THEN now() END
        WHERE id = $1`,
      [id, d.tipo, trabajo.nombreEstado(), d.responsable_id, d.descripcion, d.cliente, d.telefono, d.direccion, d.dia, d.hora, d.presupuesto],
    );
    await this.guardarLoDemas(id, trabajo, usuarioId);
  }

  private async guardarLoDemas(id: number, trabajo: Trabajo, usuarioId: number): Promise<void> {
    await this.c.query('DELETE FROM trabajo_productos WHERE trabajo_id = $1', [id]);
    for (const u of trabajo.productos()) {
      await this.c.query('INSERT INTO trabajo_productos (trabajo_id, articulo_id, cantidad) VALUES ($1, $2, $3)', [id, u.articulo.id, u.cantidad]);
    }
    for (const p of trabajo.pagosNuevos()) {
      await this.c.query('INSERT INTO pagos (trabajo_id, medio, monto, usuario_id) VALUES ($1, $2, $3, $4)', [id, p.medio, p.monto, usuarioId]);
    }
    await guardarStock(this.c, trabajo.articulosMovidos());
  }
}
