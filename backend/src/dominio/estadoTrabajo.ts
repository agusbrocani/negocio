import { falla } from '../util.js';
import type { DatosTrabajo, Pago, Trabajo, UsoDeProducto } from './trabajo.js';

export type NombreEstado = 'Pendiente' | 'En curso' | 'Listo' | 'Entregado' | 'Cancelado';

// Qué se puede hacer con un trabajo en cada estado. Acá se rechaza todo, y cada estado redefine sólo lo que acepta.
// Las operaciones que cambian el estado devuelven el que sigue, y el trabajo lo guarda.
export abstract class EstadoTrabajo {
  abstract readonly nombre: NombreEstado;

  dejarPendiente(_trabajo: Trabajo): EstadoTrabajo {
    return this.rechazar();
  }

  empezar(_trabajo: Trabajo): EstadoTrabajo {
    return this.rechazar();
  }

  terminar(_trabajo: Trabajo): EstadoTrabajo {
    return this.rechazar();
  }

  entregar(_trabajo: Trabajo): EstadoTrabajo {
    return this.rechazar('ya está');
  }

  deshacerEntrega(_trabajo: Trabajo): EstadoTrabajo {
    return this.rechazar();
  }

  cancelar(_trabajo: Trabajo): EstadoTrabajo {
    return this.rechazar('ya está');
  }

  modificar(_trabajo: Trabajo, _datos: DatosTrabajo, _usos: UsoDeProducto[]): void {
    this.rechazar();
  }

  cobrar(_trabajo: Trabajo, _pagos: Pago[]): void {
    this.rechazar();
  }

  private rechazar(esta = 'está'): never {
    throw falla(409, `Ese trabajo ${esta} ${this.nombre.toLowerCase()}.`);
  }
}

// Mientras no se entrega, los productos siguen en el stock y se puede pasar de una etapa a otra en cualquier orden.
abstract class SinEntregar extends EstadoTrabajo {
  override dejarPendiente(): EstadoTrabajo {
    return new Pendiente();
  }

  override empezar(): EstadoTrabajo {
    return new EnCurso();
  }

  override terminar(): EstadoTrabajo {
    return new Listo();
  }

  override entregar(trabajo: Trabajo): EstadoTrabajo {
    trabajo.descontarProductos();
    return new Entregado();
  }

  override cancelar(trabajo: Trabajo): EstadoTrabajo {
    trabajo.devolverPagos();
    return new Cancelado();
  }

  override modificar(trabajo: Trabajo, datos: DatosTrabajo, usos: UsoDeProducto[]): void {
    trabajo.cambiarDatos(datos, usos);
  }

  override cobrar(trabajo: Trabajo, pagos: Pago[]): void {
    trabajo.agregarPagos(pagos);
  }
}

export class Pendiente extends SinEntregar {
  readonly nombre = 'Pendiente';
}

export class EnCurso extends SinEntregar {
  readonly nombre = 'En curso';
}

export class Listo extends SinEntregar {
  readonly nombre = 'Listo';
}

// Entregado, sus productos ya salieron del stock: lo que lo deshace o los cambia, primero los devuelve.
export class Entregado extends EstadoTrabajo {
  readonly nombre = 'Entregado';

  override deshacerEntrega(trabajo: Trabajo): EstadoTrabajo {
    trabajo.reponerProductos();
    return new Listo();
  }

  override cancelar(trabajo: Trabajo): EstadoTrabajo {
    trabajo.devolverPagos();
    trabajo.reponerProductos();
    return new Cancelado();
  }

  override modificar(trabajo: Trabajo, datos: DatosTrabajo, usos: UsoDeProducto[]): void {
    trabajo.reponerProductos();
    trabajo.cambiarDatos(datos, usos);
    trabajo.descontarProductos();
  }

  override cobrar(trabajo: Trabajo, pagos: Pago[]): void {
    trabajo.agregarPagos(pagos);
  }
}

export class Cancelado extends EstadoTrabajo {
  readonly nombre = 'Cancelado';
}

const ESTADOS: Record<NombreEstado, new () => EstadoTrabajo> = {
  Pendiente,
  'En curso': EnCurso,
  Listo,
  Entregado,
  Cancelado,
};

// El estado de un trabajo guardado, a partir de su nombre en la base.
export const estadoDe = (nombre: NombreEstado): EstadoTrabajo => new ESTADOS[nombre]();
