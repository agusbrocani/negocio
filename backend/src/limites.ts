// Cuenta cuántas veces se hace algo con cada clave (una dirección, un mail) dentro de una ventana de tiempo, para
// frenar a quien insiste. La ventana empieza con la primera vez y, cuando pasa, la cuenta vuelve a cero.
// Vive en memoria: si la API se reinicia, las cuentas empiezan de nuevo.

// A partir de cuántas claves guardadas se borran las que ya vencieron, para que la memoria no crezca sin fin.
export const LIMPIAR_DESDE = 1000;

export class Limitador {
  private readonly cuentas = new Map<string, { n: number; desde: number }>();

  constructor(
    private readonly maximo: number,
    private readonly ventana: number,
  ) {}

  /** true si la clave ya llegó al máximo dentro de su ventana. */
  lleno(clave: string): boolean {
    const c = this.cuentas.get(clave);
    return !!c && Date.now() - c.desde < this.ventana && c.n >= this.maximo;
  }

  /** Suma una vez y devuelve cuántas lleva la clave en su ventana. */
  sumar(clave: string): number {
    const ahora = Date.now();
    const c = this.cuentas.get(clave);
    if (c && ahora - c.desde < this.ventana) return ++c.n;
    if (this.cuentas.size >= LIMPIAR_DESDE) this.limpiar(ahora);
    this.cuentas.set(clave, { n: 1, desde: ahora });
    return 1;
  }

  borrar(clave: string): void {
    this.cuentas.delete(clave);
  }

  /** Cuántas claves hay guardadas. */
  get tamano(): number {
    return this.cuentas.size;
  }

  private limpiar(ahora: number): void {
    for (const [clave, c] of this.cuentas) if (ahora - c.desde >= this.ventana) this.cuentas.delete(clave);
  }
}
