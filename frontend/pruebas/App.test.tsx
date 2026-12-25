import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ArticuloCompleto, OrdenDetalle, TrabajoDetalle } from '../src/tipos';
import { apiFalsa, enEspera, type Manejador, type RespuestaFalsa } from './ayuda/api-falsa';
import { ADMIN, renderizarApp, ubicacion, VENDEDOR } from './ayuda/renderizar';

// Respuesta que nunca llega: alcanza para las pantallas que muestran el título mientras cargan.
const nunca: Manejador = () => new Promise<RespuestaFalsa>(() => undefined);

const trabajo: TrabajoDetalle = {
  id: 5,
  tipo: 'En el local',
  estado: 'Pendiente',
  responsable_id: null,
  responsable: null,
  descripcion: 'Copiar tres llaves Yale',
  cliente: 'Ana Gómez',
  telefono: '',
  direccion: '',
  dia: null,
  hora: null,
  presupuesto: null,
  creado_en: '2026-12-20T10:00:00',
  entregado_en: null,
  pagado: 0,
  saldo: null,
  cancelado: false,
  productos: [],
  pagos: [],
};

const orden = (estado: OrdenDetalle['estado']): OrdenDetalle => ({
  id: 7,
  estado,
  creada_en: '2026-12-20T10:00:00',
  cerrada_en: estado === 'PENDIENTE' ? null : '2026-12-22T10:00:00',
  proveedor_id: 1,
  proveedor: 'Distribuidora Sur',
  forma_pedido: 'WhatsApp',
  pidio: 'Oscar',
  items: [],
});

const articulo: ArticuloCompleto = {
  id: 5,
  codigo: 'Y-01',
  codigo_barras: null,
  nombre: 'Copia llave Yale',
  tipo: 'Producto',
  boton: true,
  costo: 1000,
  ganancia: 50,
  precio: 1500,
  stock: 10,
  minimo: 2,
  activo: true,
  descuenta_de_id: null,
  descuenta_de_nombre: null,
  proveedores: [],
};

// Cada dirección con lo mínimo que pide su pantalla y el título que la identifica.
const PANTALLAS_COMUNES: [string, Record<string, Manejador>, string][] = [
  ['/venta', { 'GET /articulos/botones': nunca }, 'Registrar Venta'],
  ['/ventas', { 'GET /ventas': nunca }, 'Ventas del día'],
  ['/trabajos', { 'GET /trabajos': nunca }, 'Trabajos'],
  ['/trabajos/nuevo', { 'GET /usuarios/activos': nunca }, 'Nuevo trabajo'],
  ['/trabajos/5', { 'GET /trabajos/5': { datos: trabajo }, 'GET /usuarios/activos': { datos: [] } }, 'Copiar tres llaves Yale'],
  ['/pagos', { 'GET /trabajos/con-saldo': nunca }, 'Registrar Pago'],
  ['/ordenes', { 'GET /ordenes': nunca }, 'Órdenes de Compra'],
  ['/ordenes/nueva', { 'GET /proveedores': { datos: [] } }, 'Nueva orden de compra'],
  ['/ordenes/7', { 'GET /ordenes/7': { datos: orden('PENDIENTE') } }, 'Orden Nº 7 · Distribuidora Sur'],
  ['/articulos', { 'GET /articulos': nunca }, 'Artículos'],
  ['/cambiar-contrasena', {}, 'Cambiar Contraseña'],
];

const PANTALLAS_DE_ADMIN: [string, Record<string, Manejador>, string][] = [
  ['/articulos/nuevo', { 'GET /proveedores': nunca }, 'Nuevo artículo'],
  [
    '/articulos/5',
    { 'GET /articulos/5': { datos: articulo }, 'GET /articulos/5/precios': { datos: [] }, 'GET /proveedores': nunca },
    'Copia llave Yale',
  ],
  ['/no-cargados', { 'GET /no-cargados': nunca }, 'Ítems No Cargados'],
  ['/lista-precios', { 'GET /proveedores': { datos: [] }, 'GET /importaciones/ultima': nunca }, 'Importar Lista de Precios'],
  ['/proveedores', { 'GET /proveedores': nunca }, 'Proveedores'],
  ['/reportes', { 'GET /reportes': nunca }, 'Reportes'],
  ['/usuarios', { 'GET /usuarios': { datos: [] } }, 'Usuarios'],
  ['/registro', { 'GET /registro/filtros': nunca, 'GET /registro': nunca }, 'Registro de Cambios'],
];

const titulo = (nombre: string) => screen.findByRole('heading', { level: 1, name: nombre });

describe('App: al abrir', () => {
  it('muestra "Abriendo…" mientras averigua si hay una sesión', async () => {
    const espera = enEspera({ datos: { usuario: null, negocio: 'Cerrajería Oscar' } });
    renderizarApp({ ruta: '/venta', api: { 'GET /auth/yo': espera.manejador } });

    expect(screen.getByText('Abriendo…')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    espera.soltar();
    expect(await titulo('Iniciar Sesión')).toBeInTheDocument();
    expect(screen.queryByText('Abriendo…')).not.toBeInTheDocument();
  });

  it('si no puede conectar con el servidor lo explica y deja probar de nuevo', async () => {
    const segunda = enEspera({ datos: { usuario: VENDEDOR, negocio: 'Cerrajería Oscar' } });
    let vuelta = 0;
    const { persona } = renderizarApp({
      ruta: '/cambiar-contrasena',
      api: { 'GET /auth/yo': () => (++vuelta === 1 ? { red: true } : segunda.manejador()) },
    });

    expect(await titulo('No se pudo conectar')).toBeInTheDocument();
    expect(screen.getByText(/La app no responde\. Revisá que la computadora donde está instalada esté prendida/)).toBeInTheDocument();
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    expect(screen.getByText('Abriendo…')).toBeInTheDocument();
    segunda.soltar();
    expect(await titulo('Cambiar Contraseña')).toBeInTheDocument();
    expect(screen.queryByText('No se pudo conectar')).not.toBeInTheDocument();
  });

  it('si al probar de nuevo sigue sin conexión, lo vuelve a decir', async () => {
    const { persona } = renderizarApp({ ruta: '/venta', api: { 'GET /auth/yo': { red: true } } });

    await persona.click(await screen.findByRole('button', { name: 'Probar de nuevo' }));

    expect(await titulo('No se pudo conectar')).toBeInTheDocument();
    expect(apiFalsa.llamadasA('GET /auth/yo')).toHaveLength(2);
  });
});

describe('App: sin sesión', () => {
  it.each(['/', '/venta', '/usuarios', '/trabajos/5', '/cualquier-cosa'])(
    '%s manda a Iniciar Sesión',
    async (ruta) => {
      renderizarApp({ ruta, usuario: null });

      expect(await titulo('Iniciar Sesión')).toBeInTheDocument();
      expect(ubicacion()).toBe('/entrar');
      expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument();
    },
  );

  it('después de iniciar sesión vuelve a la pantalla que quería abrir, con su consulta', async () => {
    const { persona } = renderizarApp({
      ruta: '/ventas?dia=2026-12-20',
      usuario: null,
      api: { 'POST /auth/login': { datos: { usuario: VENDEDOR } }, 'GET /ventas': nunca },
    });
    await titulo('Iniciar Sesión');

    await persona.type(screen.getByLabelText('Mail'), 'vendedor@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12');
    await persona.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));

    expect(await titulo('Ventas del día')).toBeInTheDocument();
    expect(ubicacion()).toBe('/ventas?dia=2026-12-20');
    expect(screen.getByText('Vendedor de ejemplo · Vendedor')).toBeInTheDocument();
  });

  it('si la sesión venció, al volver a entrar vuelve a la pantalla donde estaba', async () => {
    const { persona } = renderizarApp({
      ruta: '/trabajos',
      usuario: VENDEDOR,
      api: { 'GET /trabajos': { status: 401, datos: { error: 'Tu sesión terminó. Volvé a iniciar sesión.' } }, 'POST /auth/login': { datos: { usuario: VENDEDOR } } },
    });
    expect(await titulo('Iniciar Sesión')).toBeInTheDocument();

    apiFalsa.usar({ 'GET /trabajos': nunca });
    await persona.type(screen.getByLabelText('Mail'), 'vendedor@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12');
    await persona.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));

    expect(await titulo('Trabajos')).toBeInTheDocument();
    expect(ubicacion()).toBe('/trabajos');
  });

  it('después de Cerrar Sesión, quien entra va a Registrar Venta y no a la pantalla de la persona anterior', async () => {
    const { persona } = renderizarApp({
      ruta: '/usuarios',
      usuario: ADMIN,
      api: { 'GET /usuarios': nunca, 'POST /auth/logout': {}, 'POST /auth/login': { datos: { usuario: VENDEDOR } }, 'GET /articulos/botones': nunca },
    });
    await persona.click(await screen.findByRole('button', { name: 'Cerrar Sesión' }));
    expect(await titulo('Iniciar Sesión')).toBeInTheDocument();

    await persona.type(screen.getByLabelText('Mail'), 'vendedor@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12');
    await persona.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));

    expect(await titulo('Registrar Venta')).toBeInTheDocument();
    expect(ubicacion()).toBe('/venta');
  });

  it.each([
    ['/registrarse', 'Registrarse'],
    ['/recuperar', 'Recuperar Contraseña'],
    ['/nueva-contrasena', 'Crear contraseña nueva'],
    ['/confirmar-mail', 'Confirmar mail'],
  ])('%s se puede abrir sin sesión', async (ruta, nombre) => {
    renderizarApp({ ruta, usuario: null });

    expect(await titulo(nombre)).toBeInTheDocument();
    expect(ubicacion()).toBe(ruta);
  });
});

describe('App: con sesión', () => {
  it.each(['/entrar', '/registrarse', '/recuperar'])('%s manda a Registrar Venta', async (ruta) => {
    renderizarApp({ ruta, usuario: VENDEDOR, api: { 'GET /articulos/botones': nunca } });

    expect(await titulo('Registrar Venta')).toBeInTheDocument();
    expect(ubicacion()).toBe('/venta');
  });

  it('Iniciar Sesión con una pantalla pendiente manda a esa pantalla', async () => {
    renderizarApp({ ruta: { pathname: '/entrar', state: { desde: '/trabajos' } }, usuario: VENDEDOR, api: { 'GET /trabajos': nunca } });

    expect(await titulo('Trabajos')).toBeInTheDocument();
    expect(ubicacion()).toBe('/trabajos');
  });

  it('si la pantalla pendiente es la misma de Iniciar Sesión, manda a Registrar Venta', async () => {
    renderizarApp({ ruta: { pathname: '/entrar', state: { desde: '/entrar' } }, usuario: VENDEDOR, api: { 'GET /articulos/botones': nunca } });

    expect(await titulo('Registrar Venta')).toBeInTheDocument();
    expect(ubicacion()).toBe('/venta');
  });

  it('la dirección principal abre Registrar Venta', async () => {
    renderizarApp({ ruta: '/', usuario: VENDEDOR, api: { 'GET /articulos/botones': nunca } });

    expect(await titulo('Registrar Venta')).toBeInTheDocument();
    expect(ubicacion()).toBe('/venta');
  });

  it('el enlace para crear una contraseña nueva se puede abrir aunque haya una sesión', async () => {
    renderizarApp({ ruta: '/nueva-contrasena?token=abc', usuario: VENDEDOR, api: { 'GET /auth/recuperar/abc': { datos: { valido: true } } } });

    expect(await titulo('Crear contraseña nueva')).toBeInTheDocument();
    expect(await screen.findByLabelText('Contraseña nueva')).toBeInTheDocument();
    expect(ubicacion()).toBe('/nueva-contrasena?token=abc');
  });

  it('el enlace para confirmar el mail se puede abrir aunque haya una sesión', async () => {
    renderizarApp({ ruta: '/confirmar-mail?token=abc', usuario: VENDEDOR, api: { 'POST /auth/confirmar-mail': { datos: { mensaje: 'Mail confirmado.' } } } });

    expect(await titulo('Confirmar mail')).toBeInTheDocument();
    expect(await screen.findByText('Mail confirmado.')).toBeInTheDocument();
    expect(ubicacion()).toBe('/confirmar-mail?token=abc');
  });

  it.each(PANTALLAS_COMUNES)('el vendedor abre %s dentro del menú', async (ruta, api, nombre) => {
    renderizarApp({ ruta, usuario: VENDEDOR, api });

    expect(await titulo(nombre)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument();
    expect(ubicacion()).toBe(ruta);
  });

  it('la edición de una orden abre su propia pantalla', async () => {
    renderizarApp({ ruta: '/ordenes/7/editar', usuario: VENDEDOR, api: { 'GET /ordenes/7': { datos: orden('RECIBIDA') } } });

    expect(await screen.findByText(/Esta orden ya no está pendiente: no se puede modificar\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver la orden' })).toHaveAttribute('href', '/ordenes/7');
  });

  it.each(PANTALLAS_DE_ADMIN)('el administrador abre %s', async (ruta, api, nombre) => {
    renderizarApp({ ruta, usuario: ADMIN, api });

    expect(await titulo(nombre)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Administración' })).toBeInTheDocument();
    expect(screen.queryByText(/sólo para administradores/)).not.toBeInTheDocument();
  });

  it.each(PANTALLAS_DE_ADMIN)('al vendedor, %s le dice que es sólo para administradores, sin pedir sus datos', async (ruta, api) => {
    renderizarApp({ ruta, usuario: VENDEDOR });

    expect(await screen.findByText(/Esta pantalla es sólo para administradores\./)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument();
    for (const clave of Object.keys(api)) expect(apiFalsa.llamadasA(clave)).toHaveLength(0);
  });

  it('desde el aviso de "sólo para administradores" se puede ir a Registrar Venta', async () => {
    const { persona } = renderizarApp({ ruta: '/usuarios', usuario: VENDEDOR, api: { 'GET /articulos/botones': nunca } });

    await persona.click(await screen.findByRole('link', { name: 'Ir a Registrar Venta' }));

    expect(await titulo('Registrar Venta')).toBeInTheDocument();
    expect(ubicacion()).toBe('/venta');
  });

  it('una dirección que no existe lo dice dentro del menú y ofrece ir a Registrar Venta', async () => {
    const { persona } = renderizarApp({ ruta: '/ventas/de/ayer', usuario: ADMIN, api: { 'GET /articulos/botones': nunca } });

    expect(await screen.findByText(/Esta pantalla no existe\./)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument();
    await persona.click(screen.getByRole('link', { name: 'Ir a Registrar Venta' }));

    await waitFor(() => expect(ubicacion()).toBe('/venta'));
    expect(await titulo('Registrar Venta')).toBeInTheDocument();
  });
});
