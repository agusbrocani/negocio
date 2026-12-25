import { describe, expect, it } from 'vitest';
import { Articulo } from '../src/dominio/articulo.js';
import type { NombreEstado } from '../src/dominio/estadoTrabajo.js';
import { Pago, Trabajo, UsoDeProducto, type DatosTrabajo } from '../src/dominio/trabajo.js';

const DATOS: DatosTrabajo = {
  tipo: 'En el local',
  responsable_id: null,
  descripcion: 'Cambio de cilindro',
  cliente: '',
  telefono: '',
  direccion: '',
  dia: null,
  hora: null,
  presupuesto: 10000,
};

function en(estado: NombreEstado) {
  const cerrojo = new Articulo(1, 'Cerrojo', 1);
  const trabajo = Trabajo.existente(DATOS, estado, [new UsoDeProducto(cerrojo, 2)], [new Pago('Efectivo', 4000, true)]);
  return { trabajo, cerrojo };
}

type Operacion = 'dejarPendiente' | 'empezar' | 'terminar' | 'entregar' | 'deshacerEntrega' | 'cancelar';
const SIN_ENTREGAR: NombreEstado[] = ['Pendiente', 'En curso', 'Listo'];

// El mismo recorrido del diagrama de estados: desde dónde, qué, a dónde y cuánto se mueve el stock.
const TRANSICIONES: [NombreEstado, Operacion, NombreEstado, number][] = [
  ...SIN_ENTREGAR.flatMap((desde): [NombreEstado, Operacion, NombreEstado, number][] => [
    [desde, 'dejarPendiente', 'Pendiente', 0],
    [desde, 'empezar', 'En curso', 0],
    [desde, 'terminar', 'Listo', 0],
    [desde, 'entregar', 'Entregado', -2],
    [desde, 'cancelar', 'Cancelado', 0],
  ]),
  ['Entregado', 'deshacerEntrega', 'Listo', 2],
  ['Entregado', 'cancelar', 'Cancelado', 2],
];

const RECHAZOS: [NombreEstado, Operacion, string][] = [
  ['Listo', 'deshacerEntrega', 'Ese trabajo está listo.'],
  ['Entregado', 'dejarPendiente', 'Ese trabajo está entregado.'],
  ['Entregado', 'empezar', 'Ese trabajo está entregado.'],
  ['Entregado', 'terminar', 'Ese trabajo está entregado.'],
  ['Entregado', 'entregar', 'Ese trabajo ya está entregado.'],
  ['Cancelado', 'dejarPendiente', 'Ese trabajo está cancelado.'],
  ['Cancelado', 'entregar', 'Ese trabajo ya está cancelado.'],
  ['Cancelado', 'cancelar', 'Ese trabajo ya está cancelado.'],
];

describe('estados de un trabajo', () => {
  it('uno nuevo está Pendiente', () => {
    expect(new Trabajo(DATOS, []).nombreEstado()).toBe('Pendiente');
  });

  it.each(TRANSICIONES)('%s: %s lo deja %s y mueve %i del stock', (desde, operacion, hasta, stock) => {
    const { trabajo, cerrojo } = en(desde);
    trabajo[operacion]();
    expect(trabajo.nombreEstado()).toBe(hasta);
    expect(cerrojo.movimientoDeStock()).toBe(stock);
  });

  it.each(RECHAZOS)('%s: no acepta %s', (desde, operacion, mensaje) => {
    const { trabajo, cerrojo } = en(desde);
    expect(() => trabajo[operacion]()).toThrow(mensaje);
    expect(trabajo.nombreEstado()).toBe(desde);
    expect(cerrojo.movimientoDeStock()).toBe(0);
  });

  it('uno cancelado tampoco se modifica ni se cobra', () => {
    const { trabajo } = en('Cancelado');
    expect(() => trabajo.modificar(DATOS, [])).toThrow('Ese trabajo está cancelado.');
    expect(() => trabajo.cobrar([new Pago('Efectivo', 1)])).toThrow('Ese trabajo está cancelado.');
  });
});

describe('pasarA', () => {
  const NOMBRES: NombreEstado[] = [...SIN_ENTREGAR, 'Entregado'];

  it.each(NOMBRES.flatMap((desde) => NOMBRES.map((hasta) => [desde, hasta] as const)))('de %s a %s', (desde, hasta) => {
    const { trabajo, cerrojo } = en(desde);
    trabajo.pasarA(hasta);
    expect(trabajo.nombreEstado()).toBe(hasta);
    const afuera = (e: NombreEstado) => (e === 'Entregado' ? 2 : 0);
    expect(cerrojo.movimientoDeStock()).toBe(afuera(desde) - afuera(hasta));
  });
});

describe('pagos', () => {
  it('se cobra uno entregado, y al cancelarlo se devuelve todo con cada medio', () => {
    const { trabajo } = en('Entregado');
    trabajo.cobrar([new Pago('Tarjeta', 6000)]);
    expect(trabajo.saldo()).toBe(0);
    expect(trabajo.cancelar()).toBe(10000);
    expect(trabajo.totalPagado()).toBe(0);
    expect(trabajo.pagosNuevos().map((p) => [p.medio, p.monto])).toEqual([
      ['Tarjeta', 6000],
      ['Efectivo', -4000],
      ['Tarjeta', -6000],
    ]);
  });
});
