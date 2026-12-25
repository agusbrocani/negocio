import { anotar } from '../auditoria.js';
import { tx } from '../db.js';
import type { NombreEstado } from '../dominio/estadoTrabajo.js';
import { Pago, Trabajo, type DatosTrabajo } from '../dominio/trabajo.js';
import { RepositorioTrabajos } from '../repositorios/trabajos.js';
import { falla, plata } from '../util.js';

export interface PedidoTrabajo extends DatosTrabajo {
  estado: NombreEstado;
  productos: { articulo_id: number; cantidad: number }[];
}
type Cobro = { medio: string; monto: number }[];

const pagosDe = (cobro: Cobro) => cobro.map((p) => new Pago(p.medio, p.monto));

// Recibe lo que pide la persona, se lo delega al trabajo y deja anotado quién lo hizo.
export class ControladorTrabajos {
  registrarTrabajo(datos: PedidoTrabajo, sena: Cobro, usuarioId: number): Promise<{ id: number; trabajo: Trabajo }> {
    return tx(async (c) => {
      const trabajos = new RepositorioTrabajos(c);
      await trabajos.validarResponsable(datos.responsable_id);
      const trabajo = new Trabajo(datos, await trabajos.usosDe(datos.productos));
      if (datos.presupuesto != null && sena.reduce((t, p) => t + p.monto, 0) > datos.presupuesto) {
        throw falla(400, 'La seña no puede ser mayor que el presupuesto.');
      }
      trabajo.cobrar(pagosDe(sena));
      trabajo.pasarA(datos.estado);
      const id = await trabajos.agregar(trabajo, usuarioId);
      await anotar(c, usuarioId, { tipo: 'Trabajos', descripcion: `Creó el trabajo: ${datos.descripcion}`, despues: datos.estado, entidad: 'trabajo', entidadId: id });
      return { id, trabajo };
    });
  }

  modificarTrabajo(id: number, datos: PedidoTrabajo, usuarioId: number): Promise<void> {
    return tx(async (c) => {
      const trabajos = new RepositorioTrabajos(c);
      const trabajo = await trabajos.buscar(id);
      const antes = trabajo.nombreEstado();
      await trabajos.validarResponsable(datos.responsable_id);
      trabajo.modificar(datos, await trabajos.usosDe(datos.productos));
      trabajo.pasarA(datos.estado);
      await trabajos.guardar(id, trabajo, usuarioId);
      const cambio =
        antes === datos.estado
          ? { descripcion: `Modificó el trabajo: ${datos.descripcion}` }
          : { descripcion: `Cambió el estado del trabajo: ${datos.descripcion}`, antes, despues: datos.estado };
      await anotar(c, usuarioId, { tipo: 'Trabajos', ...cambio, entidad: 'trabajo', entidadId: id });
    });
  }

  // Devuelve cuánta plata hay que devolverle al cliente.
  cancelarTrabajo(id: number, usuarioId: number): Promise<number> {
    return tx(async (c) => {
      const trabajos = new RepositorioTrabajos(c);
      const trabajo = await trabajos.buscar(id);
      const antes = trabajo.nombreEstado();
      const devolver = trabajo.cancelar();
      await trabajos.guardar(id, trabajo, usuarioId);
      await anotar(c, usuarioId, {
        tipo: 'Trabajos',
        descripcion: `Canceló el trabajo: ${trabajo.datosActuales().descripcion}`,
        antes,
        despues: devolver > 0 ? `Cancelado, se devolvió ${plata(devolver)}` : 'Cancelado',
        entidad: 'trabajo',
        entidadId: id,
      });
      return devolver;
    });
  }

  // Una seña o el saldo. Devuelve lo que falta cobrar.
  registrarPago(id: number, cobro: Cobro, usuarioId: number): Promise<number | null> {
    return tx(async (c) => {
      const trabajos = new RepositorioTrabajos(c);
      const trabajo = await trabajos.buscar(id);
      const antes = trabajo.totalPagado();
      trabajo.cobrar(pagosDe(cobro));
      await trabajos.guardar(id, trabajo, usuarioId);
      await anotar(c, usuarioId, {
        tipo: 'Trabajos',
        descripcion: `Cobró ${plata(trabajo.totalPagado() - antes)} del trabajo: ${trabajo.datosActuales().descripcion}`,
        entidad: 'trabajo',
        entidadId: id,
      });
      return trabajo.saldo();
    });
  }
}
