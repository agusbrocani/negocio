import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { leerNumero, numeroATexto, redondear2 } from './formato';
import { useSesion } from './sesion';
import type { Articulo, TipoArticulo } from './tipos';

// La venta que se está armando. Se guarda en la pestaña para no perderla si se recarga la página.
export interface Renglon {
  clave: string;
  articulo_id: number | null;
  descripcion: string;
  cantidad: number;
  precioTexto: string;
  precioLista: number | null;
  stock: number | null;
  tipo: TipoArticulo | null;
}

interface VentaActual {
  renglones: Renglon[];
  total: number;
  preciosValidos: boolean;
  agregarArticulo: (a: Articulo, precio?: number) => void;
  agregarNoCargado: (descripcion: string, precio: number) => void;
  sumar: (clave: string, cuanto: number) => void;
  cambiarPrecio: (clave: string, texto: string) => void;
  quitar: (clave: string) => void;
  vaciar: () => void;
}

const LLAVE = 'venta-actual';
const Contexto = createContext<VentaActual | null>(null);

let contador = 0;
const claveNueva = () => `r${Date.now().toString(36)}${(++contador).toString(36)}`;

function leerGuardada(): Renglon[] {
  try {
    const r = JSON.parse(sessionStorage.getItem(LLAVE) ?? '[]');
    return Array.isArray(r) ? r : [];
  } catch {
    return [];
  }
}

export const precioDe = (r: Renglon) => leerNumero(r.precioTexto);

export function ProveedorVentaActual({ children }: { children: ReactNode }) {
  const { usuario, estado } = useSesion();
  const [renglones, setRenglones] = useState<Renglon[]>(leerGuardada);

  useEffect(() => {
    try {
      sessionStorage.setItem(LLAVE, JSON.stringify(renglones));
    } catch {
      // Sin almacenamiento (modo privado de Safari viejo): la venta vive sólo en memoria.
    }
  }, [renglones]);

  // Al cerrar la sesión la venta a medio armar se descarta.
  useEffect(() => {
    if (estado === 'listo' && !usuario) setRenglones([]);
  }, [estado, usuario]);

  const agregarArticulo = useCallback((a: Articulo, precio?: number) => {
    const p = precio ?? a.precio;
    if (p == null) return;
    setRenglones((lista) => {
      const igual = lista.find((r) => r.articulo_id === a.id && leerNumero(r.precioTexto) === p);
      if (igual) return lista.map((r) => (r === igual ? { ...r, cantidad: r.cantidad + 1 } : r));
      return [
        ...lista,
        {
          clave: claveNueva(),
          articulo_id: a.id,
          descripcion: a.nombre,
          cantidad: 1,
          precioTexto: numeroATexto(p),
          precioLista: a.precio,
          stock: a.tipo === 'Producto' ? a.stock : null,
          tipo: a.tipo,
        },
      ];
    });
  }, []);

  const agregarNoCargado = useCallback((descripcion: string, precio: number) => {
    setRenglones((lista) => [
      ...lista,
      {
        clave: claveNueva(),
        articulo_id: null,
        descripcion,
        cantidad: 1,
        precioTexto: numeroATexto(precio),
        precioLista: null,
        stock: null,
        tipo: null,
      },
    ]);
  }, []);

  const sumar = useCallback((clave: string, cuanto: number) => {
    setRenglones((l) => l.map((r) => (r.clave === clave ? { ...r, cantidad: Math.max(1, r.cantidad + cuanto) } : r)));
  }, []);

  const cambiarPrecio = useCallback((clave: string, texto: string) => {
    setRenglones((l) => l.map((r) => (r.clave === clave ? { ...r, precioTexto: texto } : r)));
  }, []);

  const quitar = useCallback((clave: string) => setRenglones((l) => l.filter((r) => r.clave !== clave)), []);
  const vaciar = useCallback(() => setRenglones([]), []);

  const valor = useMemo<VentaActual>(() => {
    const precios = renglones.map(precioDe);
    return {
      renglones,
      total: redondear2(renglones.reduce((t, r, i) => t + r.cantidad * (precios[i] ?? 0), 0)),
      preciosValidos: precios.every((p) => p != null && p > 0),
      agregarArticulo,
      agregarNoCargado,
      sumar,
      cambiarPrecio,
      quitar,
      vaciar,
    };
  }, [renglones, agregarArticulo, agregarNoCargado, sumar, cambiarPrecio, quitar, vaciar]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useVentaActual(): VentaActual {
  const v = useContext(Contexto);
  if (!v) throw new Error('useVentaActual fuera de ProveedorVentaActual');
  return v;
}
