import type { Articulo, ArticuloCompleto, CambioPrecio, Faltante, OrdenDetalle, OrdenResumen, Proveedor } from '../../src/tipos';

// Datos de ejemplo para las pruebas de artículos, ítems no cargados y órdenes de compra.
// Cada fábrica arma un registro válido, con la forma que devuelve la API, y se le cambia lo que haga falta.

export const proveedor = (p: Partial<Proveedor> = {}): Proveedor => ({
  id: 1,
  nombre: 'Llaves Sur',
  forma_pedido: 'WhatsApp',
  telefono: '11 5555-0000',
  mail: 'pedidos@llavessur.com',
  ganancia: 40,
  columnas: null,
  activo: true,
  ordenes_pendientes: 0,
  ...p,
});

export const articulo = (a: Partial<Articulo> = {}): Articulo => ({
  id: 10,
  codigo: 'Y1',
  codigo_barras: null,
  nombre: 'Llave Yale',
  tipo: 'Producto',
  boton: false,
  costo: 1000,
  ganancia: 50,
  precio: 1500,
  activo: true,
  descuenta_de_id: null,
  descuenta_de_nombre: null,
  stock: 8,
  minimo: 2,
  ...a,
});

export const articuloCompleto = (a: Partial<ArticuloCompleto> = {}): ArticuloCompleto => ({
  id: 5,
  codigo: 'Y1',
  codigo_barras: '7790001112223',
  nombre: 'Llave Yale',
  tipo: 'Producto',
  boton: false,
  costo: 1000,
  ganancia: 50,
  precio: 1500,
  stock: 8,
  minimo: 2,
  activo: true,
  descuenta_de_id: null,
  descuenta_de_nombre: null,
  proveedores: [],
  ...a,
});

export const cambioPrecio = (c: Partial<CambioPrecio> = {}): CambioPrecio => ({
  fecha: '2025-03-10T15:30:00',
  origen: 'a mano',
  precio_antes: 1200,
  precio_despues: 1500,
  costo_antes: 800,
  costo_despues: 1000,
  quien: 'Oscar',
  ...c,
});

export const ordenResumen = (o: Partial<OrdenResumen> = {}): OrdenResumen => ({
  id: 7,
  estado: 'PENDIENTE',
  creada_en: '2025-03-10T10:00:00',
  cerrada_en: null,
  proveedor_id: 1,
  proveedor: 'Llaves Sur',
  pidio: 'Oscar',
  falta_recibir: 2,
  total_estimado: 25000,
  ...o,
});

export type ItemOrden = OrdenDetalle['items'][number];

export const itemOrden = (i: Partial<ItemOrden> = {}): ItemOrden => ({
  articulo_id: 10,
  nombre: 'Llave Yale',
  codigo: 'LS-10',
  pedida: 10,
  recibida: 0,
  costo: 1000,
  stock: 1,
  minimo: 5,
  ya_pedido_otras: 0,
  ...i,
});

export const ordenDetalle = (o: Partial<OrdenDetalle> = {}): OrdenDetalle => ({
  id: 7,
  estado: 'PENDIENTE',
  creada_en: '2025-03-10T10:00:00',
  cerrada_en: null,
  proveedor_id: 3,
  proveedor: 'Llaves Sur',
  forma_pedido: 'WhatsApp',
  pidio: 'Oscar',
  items: [itemOrden()],
  ...o,
});

export const faltante = (f: Partial<Faltante> = {}): Faltante => ({
  articulo_id: 10,
  nombre: 'Llave Yale',
  codigo: 'LS-10',
  stock: 1,
  minimo: 5,
  ya_pedido: 2,
  costo: 1000,
  sugerida: 7,
  ...f,
});

export interface ItemNoCargado {
  id: number;
  descripcion: string;
  cantidad: number;
  precio: number;
  fecha: string;
  vendio: string;
}

export const itemNoCargado = (i: Partial<ItemNoCargado> = {}): ItemNoCargado => ({
  id: 21,
  descripcion: 'Llave de candado chino',
  cantidad: 2,
  precio: 1500.5,
  fecha: '2025-03-10T15:30:00',
  vendio: 'Vendedor de ejemplo',
  ...i,
});
