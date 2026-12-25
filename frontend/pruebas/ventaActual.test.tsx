import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { ProveedorAvisos } from '../src/avisos';
import { ProveedorSesion, useSesion } from '../src/sesion';
import type { Articulo, Usuario } from '../src/tipos';
import { precioDe, ProveedorVentaActual, useVentaActual, type Renglon } from '../src/ventaActual';
import { apiFalsa, enEspera, type Manejador } from './ayuda/api-falsa';
import { ADMIN, NEGOCIO, VENDEDOR } from './ayuda/renderizar';

const LLAVE = 'venta-actual';

const articulo = (o: Partial<Articulo> = {}): Articulo => ({
  id: 1,
  codigo: 'Y-01',
  codigo_barras: null,
  nombre: 'Copia llave Yale',
  tipo: 'Producto',
  boton: true,
  precio: 4750,
  activo: true,
  descuenta_de_id: null,
  descuenta_de_nombre: null,
  stock: 10,
  minimo: 2,
  ...o,
});

const renglon = (o: Partial<Renglon> = {}): Renglon => ({
  clave: 'r1',
  articulo_id: 1,
  descripcion: 'Copia llave Yale',
  cantidad: 1,
  precioTexto: '4750',
  precioLista: 4750,
  stock: 10,
  tipo: 'Producto',
  ...o,
});

const guardada = () => JSON.parse(sessionStorage.getItem(LLAVE) ?? 'null') as Renglon[] | null;

const conProveedores = ({ children }: { children: ReactNode }) => (
  <ProveedorAvisos>
    <ProveedorSesion>
      <ProveedorVentaActual>{children}</ProveedorVentaActual>
    </ProveedorSesion>
  </ProveedorAvisos>
);

// La venta actual, como la usan las pantallas, con la sesión abierta por `usuario`.
async function renderizar(usuario: Usuario | null = VENDEDOR, api: Record<string, Manejador> = {}) {
  apiFalsa.usar({ 'GET /auth/yo': { datos: { usuario, negocio: NEGOCIO } }, ...api });
  const r = renderHook(() => ({ venta: useVentaActual(), sesion: useSesion() }), { wrapper: conProveedores });
  await waitFor(() => expect(r.result.current.sesion.estado).toBe('listo'));
  return r;
}

describe('venta actual', () => {
  it('empieza vacía, con total cero', async () => {
    const { result } = await renderizar();

    expect(result.current.venta.renglones).toEqual([]);
    expect(result.current.venta.total).toBe(0);
    expect(result.current.venta.preciosValidos).toBe(true);
  });

  it('agrega un producto con su precio de lista, su stock y un renglón nuevo', async () => {
    const { result } = await renderizar();

    act(() => result.current.venta.agregarArticulo(articulo({ precio: 4750.5, stock: 3 })));

    expect(result.current.venta.renglones).toEqual([
      {
        clave: expect.any(String),
        articulo_id: 1,
        descripcion: 'Copia llave Yale',
        cantidad: 1,
        precioTexto: '4750,5',
        precioLista: 4750.5,
        stock: 3,
        tipo: 'Producto',
      },
    ]);
    expect(result.current.venta.total).toBe(4750.5);
  });

  it('un servicio no tiene stock', async () => {
    const { result } = await renderizar();

    act(() => result.current.venta.agregarArticulo(articulo({ id: 7, nombre: 'Apertura de puerta', tipo: 'Servicio', stock: null })));

    expect(result.current.venta.renglones[0]).toMatchObject({ descripcion: 'Apertura de puerta', tipo: 'Servicio', stock: null });
  });

  it('se puede agregar con otro precio que el de lista, y se recuerda el de lista', async () => {
    const { result } = await renderizar();

    act(() => result.current.venta.agregarArticulo(articulo({ precio: 4750 }), 4000));

    expect(result.current.venta.renglones[0]).toMatchObject({ precioTexto: '4000', precioLista: 4750 });
    expect(result.current.venta.total).toBe(4000);
  });

  it('un artículo sin precio no se agrega si no se indica uno', async () => {
    const { result } = await renderizar();

    act(() => result.current.venta.agregarArticulo(articulo({ precio: null })));
    expect(result.current.venta.renglones).toEqual([]);

    act(() => result.current.venta.agregarArticulo(articulo({ precio: null }), 3000));
    expect(result.current.venta.renglones[0]).toMatchObject({ precioTexto: '3000', precioLista: null });
  });

  it('el mismo artículo al mismo precio suma uno a la cantidad en vez de agregar otro renglón', async () => {
    const { result } = await renderizar();

    act(() => result.current.venta.agregarArticulo(articulo()));
    act(() => result.current.venta.agregarArticulo(articulo({ id: 2, nombre: 'Copia llave Trabex', precio: 3000 })));
    act(() => result.current.venta.agregarArticulo(articulo()));

    expect(result.current.venta.renglones.map((r) => [r.descripcion, r.cantidad])).toEqual([
      ['Copia llave Yale', 2],
      ['Copia llave Trabex', 1],
    ]);
    expect(result.current.venta.total).toBe(12500);
  });

  it('el mismo artículo a otro precio va en otro renglón', async () => {
    const { result } = await renderizar();

    act(() => result.current.venta.agregarArticulo(articulo()));
    act(() => result.current.venta.agregarArticulo(articulo(), 4000));

    expect(result.current.venta.renglones.map((r) => [r.precioTexto, r.cantidad])).toEqual([
      ['4750', 1],
      ['4000', 1],
    ]);
    expect(new Set(result.current.venta.renglones.map((r) => r.clave)).size).toBe(2);
  });

  it('compara con el precio escrito en el renglón, aunque se haya cambiado a mano', async () => {
    const { result } = await renderizar();
    act(() => result.current.venta.agregarArticulo(articulo()));
    const clave = result.current.venta.renglones[0]!.clave;

    act(() => result.current.venta.cambiarPrecio(clave, '4.000'));
    act(() => result.current.venta.agregarArticulo(articulo(), 4000));

    expect(result.current.venta.renglones).toHaveLength(1);
    expect(result.current.venta.renglones[0]).toMatchObject({ precioTexto: '4.000', cantidad: 2 });
  });

  it('agrega un ítem que no está cargado en el catálogo', async () => {
    const { result } = await renderizar();

    act(() => result.current.venta.agregarNoCargado('Llave doble paleta', 2500.5));

    expect(result.current.venta.renglones).toEqual([
      {
        clave: expect.any(String),
        articulo_id: null,
        descripcion: 'Llave doble paleta',
        cantidad: 1,
        precioTexto: '2500,5',
        precioLista: null,
        stock: null,
        tipo: null,
      },
    ]);
  });

  it('sumar y restar cambia la cantidad de ese renglón, sin bajar de uno', async () => {
    const { result } = await renderizar();
    act(() => result.current.venta.agregarArticulo(articulo()));
    act(() => result.current.venta.agregarNoCargado('Llave doble paleta', 2500));
    const [yale, otra] = result.current.venta.renglones.map((r) => r.clave) as [string, string];

    act(() => result.current.venta.sumar(yale, 2));
    expect(result.current.venta.renglones.map((r) => r.cantidad)).toEqual([3, 1]);

    act(() => result.current.venta.sumar(yale, -1));
    expect(result.current.venta.renglones.map((r) => r.cantidad)).toEqual([2, 1]);

    act(() => result.current.venta.sumar(otra, -5));
    expect(result.current.venta.renglones.map((r) => r.cantidad)).toEqual([2, 1]);
    expect(result.current.venta.total).toBe(2 * 4750 + 2500);
  });

  it('cambiar el precio recalcula el total, con decimales', async () => {
    const { result } = await renderizar();
    act(() => result.current.venta.agregarArticulo(articulo()));
    act(() => result.current.venta.agregarNoCargado('Llave doble paleta', 2500));
    const clave = result.current.venta.renglones[0]!.clave;

    act(() => result.current.venta.cambiarPrecio(clave, '1.000,10'));

    expect(result.current.venta.renglones[0]!.precioTexto).toBe('1.000,10');
    expect(result.current.venta.renglones[1]!.precioTexto).toBe('2500');
    expect(result.current.venta.total).toBe(3500.1);
    expect(result.current.venta.preciosValidos).toBe(true);
  });

  it('un precio mal escrito, en cero o negativo no deja cobrar y no suma al total', async () => {
    const { result } = await renderizar();
    act(() => result.current.venta.agregarArticulo(articulo()));
    act(() => result.current.venta.agregarNoCargado('Llave doble paleta', 2500));
    const clave = result.current.venta.renglones[0]!.clave;

    for (const texto of ['abc', '', '0', '-100']) {
      act(() => result.current.venta.cambiarPrecio(clave, texto));
      expect(result.current.venta.preciosValidos).toBe(false);
    }
    act(() => result.current.venta.cambiarPrecio(clave, 'abc'));
    expect(result.current.venta.total).toBe(2500);
  });

  it('el total se redondea a dos decimales', async () => {
    const { result } = await renderizar();
    act(() => result.current.venta.agregarNoCargado('Tornillo', 0.1));
    act(() => result.current.venta.agregarNoCargado('Arandela', 0.2));

    expect(result.current.venta.total).toBe(0.3);
  });

  it('quitar saca sólo ese renglón', async () => {
    const { result } = await renderizar();
    act(() => result.current.venta.agregarArticulo(articulo()));
    act(() => result.current.venta.agregarNoCargado('Llave doble paleta', 2500));

    act(() => result.current.venta.quitar(result.current.venta.renglones[0]!.clave));

    expect(result.current.venta.renglones.map((r) => r.descripcion)).toEqual(['Llave doble paleta']);
  });

  it('vaciar deja la venta sin renglones', async () => {
    const { result } = await renderizar();
    act(() => result.current.venta.agregarArticulo(articulo()));
    act(() => result.current.venta.agregarNoCargado('Llave doble paleta', 2500));

    act(() => result.current.venta.vaciar());

    expect(result.current.venta.renglones).toEqual([]);
    expect(result.current.venta.total).toBe(0);
  });

  it('precioDe lee el precio escrito en el renglón', () => {
    expect(precioDe(renglon({ precioTexto: '4.750,50' }))).toBe(4750.5);
    expect(precioDe(renglon({ precioTexto: 'a definir' }))).toBeNull();
  });
});

describe('venta guardada en la pestaña', () => {
  it('guarda cada cambio para no perder la venta si se recarga la página', async () => {
    const { result } = await renderizar();

    act(() => result.current.venta.agregarArticulo(articulo()));

    expect(guardada()).toEqual(result.current.venta.renglones);
    expect(guardada()).toHaveLength(1);
  });

  it('al abrir, recupera la venta que estaba armando', async () => {
    sessionStorage.setItem(LLAVE, JSON.stringify([renglon({ cantidad: 2 })]));

    const { result } = await renderizar();

    expect(result.current.venta.renglones).toEqual([renglon({ cantidad: 2 })]);
    expect(result.current.venta.total).toBe(9500);
  });

  it('si lo guardado está roto, empieza con la venta vacía', async () => {
    sessionStorage.setItem(LLAVE, '{roto');

    const { result } = await renderizar();

    expect(result.current.venta.renglones).toEqual([]);
  });

  it('si lo guardado no es una lista, empieza con la venta vacía', async () => {
    sessionStorage.setItem(LLAVE, JSON.stringify({ clave: 'r1' }));

    const { result } = await renderizar();

    expect(result.current.venta.renglones).toEqual([]);
  });

  it('sin almacenamiento (Safari viejo en modo privado), la venta funciona igual en memoria', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });

    const { result } = await renderizar();
    act(() => result.current.venta.agregarArticulo(articulo()));

    expect(result.current.venta.renglones).toHaveLength(1);
    expect(sessionStorage.getItem(LLAVE)).toBeNull();
  });
});

describe('venta actual y sesión', () => {
  it('mientras se averigua la sesión, no descarta la venta guardada', () => {
    sessionStorage.setItem(LLAVE, JSON.stringify([renglon()]));
    apiFalsa.usar({ 'GET /auth/yo': enEspera().manejador });

    const { result } = renderHook(() => useVentaActual(), { wrapper: conProveedores });

    expect(result.current.renglones).toHaveLength(1);
  });

  it('con la sesión abierta conserva la venta guardada', async () => {
    sessionStorage.setItem(LLAVE, JSON.stringify([renglon()]));

    const { result } = await renderizar(ADMIN);

    expect(result.current.venta.renglones).toHaveLength(1);
  });

  it('si al abrir no hay sesión, descarta la venta que quedó a medio armar', async () => {
    sessionStorage.setItem(LLAVE, JSON.stringify([renglon()]));

    const { result } = await renderizar(null);

    await waitFor(() => expect(result.current.venta.renglones).toEqual([]));
    expect(guardada()).toEqual([]);
  });

  it('al cerrar la sesión, la venta a medio armar se descarta', async () => {
    const { result } = await renderizar(VENDEDOR, { 'POST /auth/logout': { datos: { ok: true } } });
    act(() => result.current.venta.agregarArticulo(articulo()));

    await act(() => result.current.sesion.salir());

    await waitFor(() => expect(result.current.venta.renglones).toEqual([]));
    expect(guardada()).toEqual([]);
  });

  it('si la sesión está caída por falta de conexión, no toca la venta', async () => {
    sessionStorage.setItem(LLAVE, JSON.stringify([renglon()]));
    apiFalsa.usar({ 'GET /auth/yo': { red: true } });

    const { result } = renderHook(() => ({ venta: useVentaActual(), sesion: useSesion() }), { wrapper: conProveedores });

    await waitFor(() => expect(result.current.sesion.estado).toBe('sin-conexion'));
    expect(result.current.venta.renglones).toHaveLength(1);
  });
});

describe('useVentaActual', () => {
  it('fuera del proveedor es un error de programación', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const evitar = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener('error', evitar);
    onTestFinished(() => window.removeEventListener('error', evitar));

    expect(() => renderHook(() => useVentaActual())).toThrow('useVentaActual fuera de ProveedorVentaActual');
  });
});
