// Un artículo, visto desde lo que le mueve el stock. El movimiento se junta acá y se suma al guardar,
// así dos operaciones al mismo tiempo no se pisan.
export class Articulo {
  private movimiento = 0;

  // descuentaDe: de qué artículo sale el stock. El propio, la llave virgen de una copia, o ninguno si es un servicio.
  constructor(
    readonly id: number,
    readonly nombre: string,
    readonly descuentaDe: number | null,
  ) {}

  descontarStock(cantidad: number): void {
    this.movimiento -= cantidad;
  }

  reponerStock(cantidad: number): void {
    this.movimiento += cantidad;
  }

  movimientoDeStock(): number {
    return this.movimiento;
  }
}
