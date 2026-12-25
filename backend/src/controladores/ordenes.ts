import { anotar } from '../auditoria.js';
import { tx } from '../db.js';
import { OrdenDeCompra, type Cantidad } from '../dominio/ordenDeCompra.js';
import { RepositorioOrdenes } from '../repositorios/ordenes.js';
import { falla } from '../util.js';

// Recibe lo que pide la persona, se lo delega a la orden y deja anotado quién lo hizo.
export class ControladorOrdenes {
  registrarOrden(proveedorId: number, cantidades: Cantidad[], usuarioId: number): Promise<number> {
    return tx(async (c) => {
      const ordenes = new RepositorioOrdenes(c);
      const proveedor = await ordenes.nombreDelProveedor(proveedorId);
      const orden = new OrdenDeCompra(proveedorId, proveedor, await ordenes.lineasDe(proveedorId, cantidades));
      const id = await ordenes.agregar(orden, usuarioId);
      await anotar(c, usuarioId, { tipo: 'Órdenes', descripcion: `Creó la orden Nº ${id} a ${proveedor}`, despues: orden.estadoActual(), entidad: 'orden', entidadId: id });
      return id;
    });
  }

  modificarOrden(id: number, cantidades: Cantidad[], usuarioId: number): Promise<void> {
    return tx(async (c) => {
      const ordenes = new RepositorioOrdenes(c);
      const orden = await ordenes.buscar(id);
      const estan = new Set(orden.lineasActuales().map((l) => l.articulo.id));
      const agregadas = [...new Map(cantidades.map((x) => [x.articulo_id, x])).values()].filter((x) => x.cantidad > 0 && !estan.has(x.articulo_id));
      orden.modificar(cantidades, await ordenes.lineasDe(orden.proveedorId, agregadas));
      await ordenes.guardar(id, orden);
      await anotar(c, usuarioId, { tipo: 'Órdenes', descripcion: `Modificó la orden Nº ${id} a ${orden.proveedor}`, entidad: 'orden', entidadId: id });
    });
  }

  cancelarOrden(id: number, usuarioId: number): Promise<void> {
    return tx(async (c) => {
      const ordenes = new RepositorioOrdenes(c);
      const orden = await ordenes.buscar(id);
      const antes = orden.estadoActual();
      orden.cancelar();
      await ordenes.guardar(id, orden);
      await anotar(c, usuarioId, { tipo: 'Órdenes', descripcion: `Canceló la orden Nº ${id} a ${orden.proveedor}`, antes, despues: orden.estadoActual(), entidad: 'orden', entidadId: id });
    });
  }

  // cerrar: además de lo que llegó, ya no se espera lo que falta.
  registrarRecepcionDeOrdenDeCompra(id: number, cantidades: Cantidad[], cerrar: boolean, confirmarExceso: boolean, usuarioId: number): Promise<OrdenDeCompra> {
    return tx(async (c) => {
      const ordenes = new RepositorioOrdenes(c);
      const orden = await ordenes.buscar(id);
      const antes = orden.estadoActual();
      const unidades = orden.unidadesQueLlegan(cantidades);
      orden.registrarRecepcion(cantidades, confirmarExceso);
      if (!unidades && !cerrar) throw falla(400, 'Ingresá qué llegó.');
      if (cerrar && orden.estaPendiente()) orden.cerrar();
      await ordenes.guardar(id, orden);
      await anotar(c, usuarioId, {
        tipo: 'Órdenes',
        descripcion: `Registró la recepción de la orden Nº ${id} de ${orden.proveedor}: ${unidades} unidades`,
        antes,
        despues: orden.estadoActual(),
        entidad: 'orden',
        entidadId: id,
      });
      return orden;
    });
  }
}
