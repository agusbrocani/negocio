export type Rol = 'Administrador' | 'Vendedor';

export interface Usuario {
  id: number;
  nombre: string;
  mail: string;
  rol: Rol;
}

export const MEDIOS = ['Efectivo', 'Transferencia', 'Tarjeta'] as const;
export type Medio = (typeof MEDIOS)[number];

export interface Pago {
  medio: Medio;
  monto: number;
}

export type TipoArticulo = 'Producto' | 'Servicio';

// Stock y mínimo son los "efectivos": una copia muestra los de la llave virgen de la que descuenta.
export interface Articulo {
  id: number;
  codigo: string | null;
  codigo_barras: string | null;
  nombre: string;
  tipo: TipoArticulo;
  boton: boolean;
  costo?: number | null;
  ganancia?: number | null;
  precio: number | null;
  activo: boolean;
  descuenta_de_id: number | null;
  descuenta_de_nombre: string | null;
  stock: number | null;
  minimo: number | null;
  codigo_proveedor?: string | null;
  exacto?: boolean;
}

export interface ArticuloCompleto {
  id: number;
  codigo: string | null;
  codigo_barras: string | null;
  nombre: string;
  tipo: TipoArticulo;
  boton: boolean;
  costo: number | null;
  ganancia: number | null;
  precio: number | null;
  stock: number;
  minimo: number;
  activo: boolean;
  descuenta_de_id: number | null;
  descuenta_de_nombre: string | null;
  proveedores: { proveedor_id: number; codigo: string; nombre: string; ganancia: number | null }[];
}

export interface CambioPrecio {
  fecha: string;
  origen: string;
  precio_antes: number | null;
  precio_despues: number | null;
  costo_antes?: number | null;
  costo_despues?: number | null;
  quien: string | null;
}

export const FORMAS_PEDIDO = ['WhatsApp', 'Mail', 'En su app, por código', 'Por teléfono'] as const;

export interface Proveedor {
  id: number;
  nombre: string;
  forma_pedido: string;
  telefono: string;
  mail: string;
  // Sólo le llega al Administrador.
  ganancia?: number | null;
  columnas: { codigo: string; descripcion: string; costo: string } | null;
  activo: boolean;
  ordenes_pendientes: number;
}

export const ESTADOS_TRABAJO = ['Pendiente', 'En curso', 'Listo', 'Entregado'] as const;
export type EstadoTrabajo = (typeof ESTADOS_TRABAJO)[number];
export type TipoTrabajo = 'A domicilio' | 'En el local';

export interface Trabajo {
  id: number;
  tipo: TipoTrabajo;
  estado: EstadoTrabajo | 'Cancelado';
  responsable_id: number | null;
  responsable: string | null;
  descripcion: string;
  cliente: string;
  telefono: string;
  direccion: string;
  dia: string | null;
  hora: string | null;
  presupuesto: number | null;
  creado_en: string;
  entregado_en: string | null;
  pagado: number;
  saldo: number | null;
}

export interface TrabajoDetalle extends Trabajo {
  cancelado: boolean;
  productos: { articulo_id: number; cantidad: number; nombre: string; codigo: string | null }[];
  pagos: { id: number; fecha: string; medio: Medio; monto: number; cobro: string }[];
}

export type EstadoOrden = 'PENDIENTE' | 'RECIBIDA' | 'CANCELADA';

export interface OrdenResumen {
  id: number;
  estado: EstadoOrden;
  creada_en: string;
  cerrada_en: string | null;
  proveedor_id: number;
  proveedor: string;
  pidio: string;
  falta_recibir: number;
  total_estimado: number;
}

export interface OrdenDetalle {
  id: number;
  estado: EstadoOrden;
  creada_en: string;
  cerrada_en: string | null;
  proveedor_id: number;
  proveedor: string;
  forma_pedido: string;
  pidio: string;
  items: {
    articulo_id: number;
    nombre: string;
    codigo: string;
    pedida: number;
    recibida: number;
    // Sólo le llega al Administrador.
    costo?: number | null;
    stock: number;
    minimo: number;
    ya_pedido_otras: number;
  }[];
}

export interface Faltante {
  articulo_id: number;
  nombre: string;
  codigo: string;
  stock: number;
  minimo: number;
  ya_pedido: number;
  // Sólo le llega al Administrador.
  costo?: number | null;
  sugerida: number;
}

export interface CambioImportado {
  articulo_id: number;
  nombre: string;
  codigo: string;
  costo_antes: number | null;
  costo_despues: number;
  precio_antes: number | null;
  precio_despues: number | null;
}

export interface FilaNoUsada {
  fila: number;
  codigo: string;
  descripcion: string;
  motivo: string;
}
