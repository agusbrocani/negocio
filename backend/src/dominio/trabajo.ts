import { falla, plata, redondear2 } from '../util.js';
import type { Articulo } from './articulo.js';
import { estadoDe, Pendiente, type EstadoTrabajo, type NombreEstado } from './estadoTrabajo.js';

export interface DatosTrabajo {
  tipo: string;
  responsable_id: number | null;
  descripcion: string;
  cliente: string;
  telefono: string;
  direccion: string;
  dia: string | null;
  hora: string | null;
  presupuesto: number | null;
}

export class UsoDeProducto {
  constructor(
    readonly articulo: Articulo,
    readonly cantidad: number,
  ) {}

  descontar(): void {
    this.articulo.descontarStock(this.cantidad);
  }

  reponer(): void {
    this.articulo.reponerStock(this.cantidad);
  }
}

export class Pago {
  // guardado: si ya está en la base. Un monto negativo es una devolución.
  constructor(
    readonly medio: string,
    readonly monto: number,
    readonly guardado = false,
  ) {}
}

// Lo que se puede hacer con un trabajo depende de su estado, así que se lo delega (patrón State).
export class Trabajo {
  private estado: EstadoTrabajo = new Pendiente();
  private pagos: Pago[] = [];
  private movidos = new Set<Articulo>();

  constructor(
    private datos: DatosTrabajo,
    private usos: UsoDeProducto[],
  ) {}

  // Arma uno que ya existe, tal como está en la base.
  static existente(datos: DatosTrabajo, estado: NombreEstado, usos: UsoDeProducto[], pagos: Pago[]): Trabajo {
    const t = new Trabajo(datos, usos);
    t.estado = estadoDe(estado);
    t.pagos = pagos;
    return t;
  }

  dejarPendiente(): void {
    this.estado = this.estado.dejarPendiente(this);
  }

  empezar(): void {
    this.estado = this.estado.empezar(this);
  }

  terminar(): void {
    this.estado = this.estado.terminar(this);
  }

  entregar(): void {
    this.estado = this.estado.entregar(this);
  }

  deshacerEntrega(): void {
    this.estado = this.estado.deshacerEntrega(this);
  }

  // Devuelve cuánta plata hay que devolverle al cliente.
  cancelar(): number {
    const pagado = this.totalPagado();
    this.estado = this.estado.cancelar(this);
    return pagado;
  }

  modificar(datos: DatosTrabajo, usos: UsoDeProducto[]): void {
    this.estado.modificar(this, datos, usos);
  }

  cobrar(pagos: Pago[]): void {
    this.estado.cobrar(this, pagos);
  }

  // Desde la pantalla se elige el estado directamente. De Entregado se sale deshaciendo la entrega.
  pasarA(destino: NombreEstado): void {
    if (this.nombreEstado() === destino) return;
    if (this.nombreEstado() === 'Entregado') this.deshacerEntrega();
    if (destino === 'Pendiente') this.dejarPendiente();
    else if (destino === 'En curso') this.empezar();
    else if (destino === 'Listo') this.terminar();
    else this.entregar();
  }

  nombreEstado(): NombreEstado {
    return this.estado.nombre;
  }

  totalPagado(): number {
    return redondear2(this.pagos.reduce((t, p) => t + p.monto, 0));
  }

  // Lo que falta cobrar. Sin presupuesto no se sabe.
  saldo(): number | null {
    return this.datos.presupuesto == null ? null : redondear2(this.datos.presupuesto - this.totalPagado());
  }

  // ---------- lo que le piden sus estados ----------

  cambiarDatos(datos: DatosTrabajo, usos: UsoDeProducto[]): void {
    this.datos = datos;
    this.usos = usos;
  }

  agregarPagos(pagos: Pago[]): void {
    const saldo = this.saldo();
    const monto = pagos.reduce((t, p) => t + p.monto, 0);
    if (saldo != null && monto > saldo + 0.009) throw falla(400, `El monto es mayor que el saldo (${plata(saldo)}).`);
    this.pagos.push(...pagos);
  }

  // Lo pagado se devuelve entero, con cada medio: queda anotado como un pago negativo.
  devolverPagos(): void {
    const porMedio = new Map<string, number>();
    for (const p of this.pagos) porMedio.set(p.medio, (porMedio.get(p.medio) ?? 0) + p.monto);
    for (const [medio, monto] of porMedio) this.pagos.push(new Pago(medio, -redondear2(monto)));
  }

  descontarProductos(): void {
    for (const uso of this.usos) {
      uso.descontar();
      this.movidos.add(uso.articulo);
    }
  }

  reponerProductos(): void {
    for (const uso of this.usos) {
      uso.reponer();
      this.movidos.add(uso.articulo);
    }
  }

  // ---------- lo que hay que guardar ----------

  datosActuales(): DatosTrabajo {
    return this.datos;
  }

  productos(): readonly UsoDeProducto[] {
    return this.usos;
  }

  pagosNuevos(): Pago[] {
    return this.pagos.filter((p) => !p.guardado);
  }

  articulosMovidos(): Articulo[] {
    return [...this.movidos];
  }
}
