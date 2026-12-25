import { screen, within } from '@testing-library/react';
import type { Articulo, Trabajo, TrabajoDetalle } from '../../src/tipos';
import type { Renglon } from '../../src/ventaActual';

// Datos de ejemplo para las pruebas de ventas y trabajos. Cada función arma un registro completo y se le cambian
// sólo los campos que importan en cada prueba.

export function articulo(datos: Partial<Articulo> = {}): Articulo {
  return {
    id: 1,
    codigo: 'Y-10',
    codigo_barras: null,
    nombre: 'Llave Yale',
    tipo: 'Producto',
    boton: true,
    precio: 4750,
    activo: true,
    descuenta_de_id: null,
    descuenta_de_nombre: null,
    stock: 10,
    minimo: 2,
    ...datos,
  };
}

export function trabajo(datos: Partial<Trabajo> = {}): Trabajo {
  return {
    id: 3,
    tipo: 'A domicilio',
    estado: 'Pendiente',
    responsable_id: null,
    responsable: null,
    descripcion: 'Cambiar cerradura',
    cliente: 'Ana Pérez',
    telefono: '11 5555-1234',
    direccion: 'Mitre 123',
    dia: null,
    hora: null,
    presupuesto: 10000,
    creado_en: '2025-03-01T10:00:00',
    entregado_en: null,
    pagado: 0,
    saldo: 10000,
    ...datos,
  };
}

export function trabajoDetalle(datos: Partial<TrabajoDetalle> = {}): TrabajoDetalle {
  return {
    ...trabajo(),
    cancelado: false,
    productos: [],
    pagos: [],
    ...datos,
  };
}

// La venta a medio armar que la app guarda en la pestaña (sessionStorage), para empezar una prueba con renglones.
export function guardarVenta(renglones: Partial<Renglon>[]) {
  const completos: Renglon[] = renglones.map((r, i) => ({
    clave: `prueba-${i}`,
    articulo_id: 1,
    descripcion: 'Llave Yale',
    cantidad: 1,
    precioTexto: '4750',
    precioLista: 4750,
    stock: 10,
    tipo: 'Producto',
    ...r,
  }));
  sessionStorage.setItem('venta-actual', JSON.stringify(completos));
}

// Los mensajes cortos que aparecen abajo ("Venta registrada…"). Es la región que se anuncia (aria-live); la otra con
// rol status es la que usa ubicacion() en las pruebas.
export function avisos() {
  const region = screen.getAllByRole('status').find((e) => e.getAttribute('aria-live') === 'polite');
  if (!region) throw new Error('No está la región de avisos');
  return within(region);
}
