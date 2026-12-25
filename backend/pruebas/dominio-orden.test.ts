import { describe, expect, it } from 'vitest';
import { Articulo } from '../src/dominio/articulo.js';
import { LineaDeOrden, OrdenDeCompra, type EstadoOrden } from '../src/dominio/ordenDeCompra.js';

function orden(estado: EstadoOrden = 'PENDIENTE') {
  const candado = new Articulo(1, 'Candado', 1);
  return { candado, orden: new OrdenDeCompra(1, 'Mayorista', [new LineaDeOrden(candado, 'CA-40', 5, 4750)], estado) };
}
const llegan = (cantidad: number) => [{ articulo_id: 1, cantidad }];

describe('estados de una orden de compra', () => {
  it('con una recepción parcial sigue PENDIENTE; cuando llega todo, queda RECIBIDA', () => {
    const { orden: o, candado } = orden();
    o.registrarRecepcion(llegan(2), false);
    expect([o.estadoActual(), o.faltaRecibir()]).toEqual(['PENDIENTE', true]);
    o.registrarRecepcion(llegan(3), false);
    expect([o.estadoActual(), o.faltaRecibir()]).toEqual(['RECIBIDA', false]);
    expect(candado.movimientoDeStock()).toBe(5);
  });

  it('cerrar la deja RECIBIDA aunque falte algo, y cancelar, CANCELADA', () => {
    const cerrada = orden().orden;
    cerrada.cerrar();
    expect([cerrada.estadoActual(), cerrada.faltaRecibir()]).toEqual(['RECIBIDA', true]);
    const cancelada = orden().orden;
    cancelada.cancelar();
    expect(cancelada.estadoActual()).toBe('CANCELADA');
  });

  it.each(['RECIBIDA', 'CANCELADA'] as const)('%s no acepta nada', (estado) => {
    const { orden: o, candado } = orden(estado);
    const operaciones = [() => o.modificar(llegan(9), []), () => o.registrarRecepcion(llegan(1), true), () => o.cerrar(), () => o.cancelar()];
    for (const operacion of operaciones) expect(operacion).toThrow('Esa orden ya no está pendiente.');
    expect(o.estadoActual()).toBe(estado);
    expect(candado.movimientoDeStock()).toBe(0);
  });
});
