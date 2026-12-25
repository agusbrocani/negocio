import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Renglon } from '../../src/ventaActual';
import { apiFalsa, enEspera, type RespuestaFalsa } from '../ayuda/api-falsa';
import { ADMIN, NEGOCIO, renderizarApp, ubicacion, VENDEDOR } from '../ayuda/renderizar';

const COMUNES = [
  ['Registrar Venta', '/venta'],
  ['Ventas del día', '/ventas'],
  ['Trabajos', '/trabajos'],
  ['Órdenes de Compra', '/ordenes'],
  ['Artículos', '/articulos'],
];

const DE_ADMIN = [
  ['Ítems No Cargados', '/no-cargados'],
  ['Lista de Precios', '/lista-precios'],
  ['Proveedores', '/proveedores'],
  ['Reportes', '/reportes'],
  ['Usuarios', '/usuarios'],
  ['Registro de Cambios', '/registro'],
];

// Pantallas sin pedidos a la API, para ver el marco solo: Cambiar Contraseña y la de "no existe".
const SIN_DATOS = '/cambiar-contrasena';
const NO_EXISTE = '/no-existe';

const enlaces = (nombreMenu: string) =>
  within(screen.getByRole('navigation', { name: nombreMenu }))
    .getAllByRole('link')
    .map((l) => [l.querySelector('span')!.textContent, l.getAttribute('href')]);

const menu = () => document.getElementById('menu')!;

// Señales con las que se pidieron los pendientes, para ver si se cancelaron.
const senalesDeResumen = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([url]) => url === '/api/resumen')
    .map(([, init]) => init!.signal!);
const velo = () => document.querySelector('.velo')!;

const ventaSinCobrar: Renglon[] = [
  {
    clave: 'r1',
    articulo_id: 1,
    descripcion: 'Copia llave Yale',
    cantidad: 2,
    precioTexto: '4750',
    precioLista: 4750,
    stock: 10,
    tipo: 'Producto',
  },
];

describe('Marco: menú según el rol', () => {
  it('el vendedor ve sólo el menú principal, sin pedir pendientes de administración', async () => {
    renderizarApp({ ruta: SIN_DATOS, usuario: VENDEDOR });

    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument();
    expect(enlaces('Principal')).toEqual(COMUNES);
    expect(screen.queryByRole('navigation', { name: 'Administración' })).not.toBeInTheDocument();
    expect(screen.getByText('Vendedor de ejemplo · Vendedor')).toBeInTheDocument();
    expect(apiFalsa.llamadasA('GET /resumen')).toHaveLength(0);
  });

  it('el administrador ve también el menú de administración', async () => {
    renderizarApp({ ruta: SIN_DATOS, usuario: ADMIN });

    expect(await screen.findByRole('navigation', { name: 'Administración' })).toBeInTheDocument();
    expect(enlaces('Principal')).toEqual(COMUNES);
    expect(enlaces('Administración')).toEqual(DE_ADMIN);
    expect(screen.getByText('Oscar · Administrador')).toBeInTheDocument();
  });

  it('muestra el nombre del negocio arriba y en el menú', async () => {
    renderizarApp({ ruta: SIN_DATOS, usuario: VENDEDOR });

    await screen.findByRole('navigation', { name: 'Principal' });
    expect(screen.getAllByText(NEGOCIO)).toHaveLength(2);
  });

  it('marca la pantalla en la que se está', async () => {
    renderizarApp({ ruta: SIN_DATOS, usuario: VENDEDOR });

    expect(await screen.findByRole('link', { name: 'Cambiar Contraseña' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Registrar Venta' })).not.toHaveAttribute('aria-current');
  });

  it('muestra el contenido de la pantalla al lado del menú', async () => {
    renderizarApp({ ruta: SIN_DATOS, usuario: VENDEDOR });

    expect(await screen.findByRole('main')).toContainElement(screen.getByRole('heading', { name: 'Cambiar Contraseña' }));
  });

  it('lleva a Cambiar Contraseña', async () => {
    const { persona } = renderizarApp({ ruta: NO_EXISTE, usuario: VENDEDOR });

    await persona.click(await screen.findByRole('link', { name: 'Cambiar Contraseña' }));

    expect(await screen.findByRole('heading', { name: 'Cambiar Contraseña' })).toBeInTheDocument();
    expect(ubicacion()).toBe('/cambiar-contrasena');
  });
});

describe('Marco: pendientes del administrador', () => {
  it('muestra cuántos ítems no cargados y usuarios sin rol hay', async () => {
    renderizarApp({ ruta: SIN_DATOS, api: { 'GET /resumen': { datos: { noCargados: 3, usuariosSinRol: 1 } } } });

    const noCargados = await screen.findByRole('link', { name: /Ítems No Cargados/ });
    expect(await within(noCargados).findByLabelText('3 pendientes')).toHaveTextContent('3');
    expect(within(screen.getByRole('link', { name: /Usuarios/ })).getByLabelText('1 pendientes')).toHaveTextContent('1');
  });

  it('sin pendientes no muestra números', async () => {
    renderizarApp({ ruta: SIN_DATOS, api: { 'GET /resumen': { datos: { noCargados: 0, usuariosSinRol: 0 } } } });

    await waitFor(() => expect(apiFalsa.llamadasA('GET /resumen')).toHaveLength(1));
    await screen.findByRole('heading', { name: 'Cambiar Contraseña' });
    expect(screen.queryByLabelText(/pendientes/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ítems No Cargados' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Usuarios' })).toBeInTheDocument();
  });

  it('vuelve a contar los pendientes al cambiar de pantalla', async () => {
    const respuestas: RespuestaFalsa[] = [{ datos: { noCargados: 2 } }, { datos: { noCargados: 0, usuariosSinRol: 4 } }];
    const { persona } = renderizarApp({ ruta: NO_EXISTE, api: { 'GET /resumen': () => respuestas.shift()! } });
    expect(await screen.findByLabelText('2 pendientes')).toBeInTheDocument();

    await persona.click(screen.getByRole('link', { name: 'Cambiar Contraseña' }));

    expect(await screen.findByLabelText('4 pendientes')).toBeInTheDocument();
    expect(screen.queryByLabelText('2 pendientes')).not.toBeInTheDocument();
    expect(apiFalsa.llamadasA('GET /resumen')).toHaveLength(2);
  });

  it('si no puede contar los pendientes, el menú funciona igual', async () => {
    renderizarApp({ ruta: SIN_DATOS, api: { 'GET /resumen': { status: 500, datos: { error: 'Error' } } } });

    await waitFor(() => expect(apiFalsa.llamadasA('GET /resumen')).toHaveLength(1));
    expect(await screen.findByRole('navigation', { name: 'Administración' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/pendientes/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('el vendedor no pide los pendientes ni al cambiar de pantalla', async () => {
    const { persona } = renderizarApp({ ruta: NO_EXISTE, usuario: VENDEDOR });

    await persona.click(await screen.findByRole('link', { name: 'Cambiar Contraseña' }));

    await screen.findByRole('heading', { name: 'Cambiar Contraseña' });
    expect(apiFalsa.llamadasA('GET /resumen')).toHaveLength(0);
  });

  it('al salir de la pantalla cancela el pedido de pendientes que no llegó', async () => {
    const { persona } = renderizarApp({ ruta: NO_EXISTE, api: { 'GET /resumen': enEspera().manejador } });
    await screen.findByRole('link', { name: 'Cambiar Contraseña' });
    await waitFor(() => expect(senalesDeResumen()).toHaveLength(1));
    expect(senalesDeResumen()[0]!.aborted).toBe(false);

    await persona.click(screen.getByRole('link', { name: 'Cambiar Contraseña' }));

    await waitFor(() => expect(senalesDeResumen()).toHaveLength(2));
    expect(senalesDeResumen()[0]!.aborted).toBe(true);
  });
});

describe('Marco: menú en ventanas angostas', () => {
  it('se abre con el botón Menú y se cierra tocando afuera', async () => {
    const { persona } = renderizarApp({ ruta: SIN_DATOS, usuario: VENDEDOR });
    const boton = await screen.findByRole('button', { name: 'Menú' });

    expect(boton).toHaveAttribute('aria-expanded', 'false');
    expect(boton).toHaveAttribute('aria-controls', 'menu');
    expect(menu()).not.toHaveClass('abierto');

    await persona.click(boton);
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    expect(menu()).toHaveClass('menu', 'abierto');
    expect(velo()).toHaveClass('visible');

    await persona.click(velo());
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    expect(menu()).not.toHaveClass('abierto');
    expect(velo()).not.toHaveClass('visible');
  });

  it('se cierra solo al elegir una pantalla', async () => {
    const { persona } = renderizarApp({ ruta: NO_EXISTE, usuario: VENDEDOR });
    await persona.click(await screen.findByRole('button', { name: 'Menú' }));
    expect(menu()).toHaveClass('abierto');

    await persona.click(screen.getByRole('link', { name: 'Cambiar Contraseña' }));

    await screen.findByRole('heading', { name: 'Cambiar Contraseña' });
    expect(menu()).not.toHaveClass('abierto');
    expect(screen.getByRole('button', { name: 'Menú' })).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('Marco: cerrar sesión', () => {
  it('sin una venta a medio armar, cierra la sesión enseguida y va a Iniciar Sesión', async () => {
    const { persona } = renderizarApp({ ruta: SIN_DATOS, usuario: VENDEDOR, api: { 'POST /auth/logout': { datos: { ok: true } } } });

    await persona.click(await screen.findByRole('button', { name: 'Cerrar Sesión' }));

    expect(await screen.findByRole('heading', { name: 'Iniciar Sesión' })).toBeInTheDocument();
    expect(ubicacion()).toBe('/entrar');
    expect(apiFalsa.llamadasA('POST /auth/logout')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('con una venta sin cobrar, pregunta antes de salir', async () => {
    sessionStorage.setItem('venta-actual', JSON.stringify(ventaSinCobrar));
    const { persona } = renderizarApp({ ruta: SIN_DATOS, usuario: VENDEDOR });

    await persona.click(await screen.findByRole('button', { name: 'Cerrar Sesión' }));

    const ventana = screen.getByRole('dialog', { name: '¿Cerrar la sesión?' });
    expect(ventana).toHaveTextContent('Tenés una venta sin cobrar. Si salís, se pierde.');
    expect(within(ventana).getByRole('button', { name: 'Volver a la venta' })).toHaveFocus();
    expect(apiFalsa.llamadasA('POST /auth/logout')).toHaveLength(0);
  });

  it('"Volver a la venta" no cierra la sesión ni toca la venta', async () => {
    sessionStorage.setItem('venta-actual', JSON.stringify(ventaSinCobrar));
    const { persona } = renderizarApp({ ruta: SIN_DATOS, usuario: VENDEDOR });
    await persona.click(await screen.findByRole('button', { name: 'Cerrar Sesión' }));

    await persona.click(screen.getByRole('button', { name: 'Volver a la venta' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(ubicacion()).toBe(SIN_DATOS);
    expect(JSON.parse(sessionStorage.getItem('venta-actual')!)).toEqual(ventaSinCobrar);
    expect(apiFalsa.llamadasA('POST /auth/logout')).toHaveLength(0);
  });

  it('"Salir igual" cierra la sesión y descarta la venta', async () => {
    sessionStorage.setItem('venta-actual', JSON.stringify(ventaSinCobrar));
    const { persona } = renderizarApp({ ruta: SIN_DATOS, usuario: VENDEDOR, api: { 'POST /auth/logout': { datos: { ok: true } } } });
    await persona.click(await screen.findByRole('button', { name: 'Cerrar Sesión' }));

    await persona.click(screen.getByRole('button', { name: 'Salir igual' }));

    expect(await screen.findByRole('heading', { name: 'Iniciar Sesión' })).toBeInTheDocument();
    expect(ubicacion()).toBe('/entrar');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem('venta-actual')!)).toEqual([]);
  });
});
