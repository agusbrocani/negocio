import { describe, expect, it, vi } from 'vitest';
import { sembrarDemo } from '../src/semilla.js';
import { sql, unaFila, vaciarBase } from './ayuda/api.js';

const contar = async (tabla: string, donde = 'TRUE') => (await unaFila<{ n: number }>(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${donde}`)).n;

describe('datos de ejemplo', () => {
  it('si ya hay cuentas no carga nada', async () => {
    const ventas = await contar('ventas');
    await sembrarDemo();
    expect(await contar('ventas')).toBe(ventas);
  });

  it('en una base vacía carga cuentas, catálogo, ventas, trabajos y órdenes', async () => {
    await vaciarBase();
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await sembrarDemo();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Datos de ejemplo cargados'));

    // Las tres confirmaron su mail: las de ejemplo pueden entrar y la nueva espera un rol.
    expect(await sql('SELECT nombre, mail, rol, mail_confirmado_en IS NOT NULL AS confirmada FROM usuarios ORDER BY id')).toEqual([
      { nombre: 'Oscar', mail: 'admin@ejemplo.com', rol: 'Administrador', confirmada: true },
      { nombre: 'Vendedor de ejemplo', mail: 'vendedor@ejemplo.com', rol: 'Vendedor', confirmada: true },
      { nombre: 'Persona nueva', mail: 'nueva@ejemplo.com', rol: null, confirmada: true },
    ]);
    expect(await contar('proveedores')).toBe(2);
    expect(await contar('articulos')).toBe(18);
    expect(await contar('articulos', "tipo = 'Servicio' AND precio IS NULL")).toBe(3);
    // Las copias descuentan de su llave virgen.
    expect(await sql("SELECT a.codigo, d.codigo AS de FROM articulos a JOIN articulos d ON d.id = a.descuenta_de_id ORDER BY a.codigo")).toEqual([
      { codigo: '101', de: '501' },
      { codigo: '102', de: '502' },
      { codigo: '103', de: '503' },
      { codigo: '104', de: '504' },
    ]);
    expect(await contar('ventas', 'anulada_en IS NOT NULL')).toBe(1);
    expect(await contar('venta_items', 'no_cargado')).toBe(3);
    // Cada venta tiene su pago por el total.
    expect(await contar('ventas v', 'v.total <> (SELECT SUM(monto) FROM pagos p WHERE p.venta_id = v.id)')).toBe(0);
    expect(await sql('SELECT estado, COUNT(*)::int AS n FROM trabajos GROUP BY estado ORDER BY estado')).toEqual([
      { estado: 'En curso', n: 1 },
      { estado: 'Entregado', n: 1 },
      { estado: 'Listo', n: 1 },
      { estado: 'Pendiente', n: 2 },
    ]);
    expect(await sql('SELECT estado, COUNT(*)::int AS n FROM ordenes GROUP BY estado ORDER BY estado')).toEqual([
      { estado: 'PENDIENTE', n: 2 },
      { estado: 'RECIBIDA', n: 1 },
    ]);
    expect(await contar('registro')).toBeGreaterThanOrEqual(4);
  });

  it('siempre carga las mismas ventas (no son al azar en cada instalación)', async () => {
    const totales = async () => sql<{ total: number }>('SELECT total FROM ventas ORDER BY id');
    const primera = await totales();
    await vaciarBase();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await sembrarDemo();
    expect(await totales()).toEqual(primera);
  });
});
