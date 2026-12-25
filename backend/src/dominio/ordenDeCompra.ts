import { falla } from '../util.js';
import type { Articulo } from './articulo.js';

export type EstadoOrden = 'PENDIENTE' | 'RECIBIDA' | 'CANCELADA';

export interface Cantidad {
  articulo_id: number;
  cantidad: number;
}

export class LineaDeOrden {
  constructor(
    readonly articulo: Articulo,
    readonly codigo: string,
    private pedida: number,
    readonly costo: number | null,
    private recibida = 0,
  ) {}

  pedir(cantidad: number): void {
    if (cantidad < this.recibida) {
      throw falla(400, `De ${this.articulo.nombre} ya llegaron ${this.recibida}: no se puede pedir menos.`);
    }
    this.pedida = cantidad;
  }

  // Lo que llega suma al stock.
  recibir(cantidad: number): void {
    this.recibida += cantidad;
    this.articulo.reponerStock(cantidad);
  }

  pendiente(): number {
    return Math.max(0, this.pedida - this.recibida);
  }

  cantidadPedida(): number {
    return this.pedida;
  }

  cantidadRecibida(): number {
    return this.recibida;
  }
}

// Sólo PENDIENTE acepta cambios. Es la única regla que depende del estado, así que alcanza con una enumeración.
export class OrdenDeCompra {
  constructor(
    readonly proveedorId: number,
    readonly proveedor: string,
    private lineas: LineaDeOrden[],
    private estado: EstadoOrden = 'PENDIENTE',
  ) {
    if (new Set(lineas.map((l) => l.articulo.id)).size < lineas.length) throw falla(400, 'Hay un artículo repetido en la orden.');
    this.exigirLineas();
  }

  // cantidades: lo que se pide ahora de cada artículo; lo que no figura o va en cero se saca. nuevas: las que no estaban.
  modificar(cantidades: Cantidad[], nuevas: LineaDeOrden[]): void {
    this.exigirPendiente();
    const pedidas = new Map(cantidades.map((c) => [c.articulo_id, c.cantidad]));
    for (const l of this.lineas) l.pedir(pedidas.get(l.articulo.id) ?? 0);
    this.lineas = [...this.lineas.filter((l) => l.cantidadPedida() > 0), ...nuevas];
    this.exigirLineas();
  }

  // Si llegó más de lo pedido, hay que confirmarlo. Cuando no falta nada, la orden queda RECIBIDA.
  registrarRecepcion(cantidades: Cantidad[], confirmarExceso: boolean): void {
    this.exigirPendiente();
    const llegan = this.lasQueLlegan(cantidades);
    const exceso = llegan
      .filter(({ linea, cantidad }) => cantidad > linea.pendiente())
      .map(({ linea, cantidad }) => ({ nombre: linea.articulo.nombre, pendiente: linea.pendiente(), llego: cantidad }));
    if (exceso.length && !confirmarExceso) throw falla(409, 'Llegó más de lo pedido. ¿Está bien?', { exceso });
    for (const { linea, cantidad } of llegan) linea.recibir(cantidad);
    if (!this.faltaRecibir()) this.estado = 'RECIBIDA';
  }

  // Ya no se espera lo que falta.
  cerrar(): void {
    this.exigirPendiente();
    this.estado = 'RECIBIDA';
  }

  cancelar(): void {
    this.exigirPendiente();
    this.estado = 'CANCELADA';
  }

  faltaRecibir(): boolean {
    return this.lineas.some((l) => l.pendiente() > 0);
  }

  estaPendiente(): boolean {
    return this.estado === 'PENDIENTE';
  }

  // Las unidades de lo que llegó que son de esta orden.
  unidadesQueLlegan(cantidades: Cantidad[]): number {
    return this.lasQueLlegan(cantidades).reduce((t, { cantidad }) => t + cantidad, 0);
  }

  estadoActual(): EstadoOrden {
    return this.estado;
  }

  lineasActuales(): readonly LineaDeOrden[] {
    return this.lineas;
  }

  private lasQueLlegan(cantidades: Cantidad[]): { linea: LineaDeOrden; cantidad: number }[] {
    const porArticulo = new Map(this.lineas.map((l) => [l.articulo.id, l]));
    return cantidades.flatMap(({ articulo_id, cantidad }) => {
      const linea = porArticulo.get(articulo_id);
      return linea && cantidad > 0 ? [{ linea, cantidad }] : [];
    });
  }

  private exigirPendiente(): void {
    if (!this.estaPendiente()) throw falla(409, 'Esa orden ya no está pendiente.');
  }

  private exigirLineas(): void {
    if (!this.lineas.length) throw falla(400, 'Agregá al menos un artículo.');
  }
}
