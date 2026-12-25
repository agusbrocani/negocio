// Ayudas compartidas por las pruebas de punta a punta.
//
// Todas las pruebas usan la misma app y la misma base, y la corrida completa pasa una vez por navegador sin volver a
// cargar los datos. Por eso cada prueba crea sus propios datos con nombres únicos (unico()) y compara diferencias,
// no totales. Los datos que no son parte del flujo que se prueba se preparan por la API, con la sesión del admin.
import { expect, test as base, type APIRequestContext, type Locator, type Page, type PlaywrightWorkerArgs } from '@playwright/test';

export { expect };

export const CLAVE_DEMO = 'demo1234';
export const ADMIN = { mail: 'admin@ejemplo.com', nombre: 'Oscar' } as const;
export const VENDEDOR = { mail: 'vendedor@ejemplo.com', nombre: 'Vendedor de ejemplo' } as const;
export const NEGOCIO = 'Cerrajería Oscar';

// Buzón de prueba (Mailpit). Dentro de Docker es http://correo:8025; desde esta computadora, http://localhost:8026.
export const URL_CORREO = process.env.URL_CORREO ?? 'http://localhost:8026';

let vuelta = 0;

/** Sufijo único por navegador y por corrida: "chromium-1766612345678-3". */
export function unico(): string {
  vuelta += 1;
  return `${base.info().project.name}-${Date.now()}-${vuelta}`;
}

/** Sólo números, para códigos de barras únicos. */
export function numeroUnico(): string {
  vuelta += 1;
  return `${Date.now()}${vuelta}`;
}

/** Para armar una expresión regular con un texto literal. */
export function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Igual que la app: $1.234, -$500. */
export function plata(n: number): string {
  const abs = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '-$' : '$') + abs;
}

/** "$1.234.567" → 1234567. */
export function leerPlata(texto: string): number {
  const limpio = texto.replace(/[^\d-]/g, '');
  return Number(limpio);
}

/** Hoy en la hora del local, como AAAA-MM-DD. */
export function hoyISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
}

/** Fecha como se escribe en los campos de fecha: "2026-12-24" → "24/12/2026". */
export function fechaDMA(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/** Fecha como la muestra la app en este año: "24/12". */
export function fechaCorta(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

// ---------- API, para preparar datos ----------

export interface ArticuloApi {
  id: number;
  nombre: string;
  tipo: 'Producto' | 'Servicio';
  codigo: string | null;
  costo: number | null;
  ganancia: number | null;
  precio: number | null;
  stock: number;
  minimo: number;
  activo: boolean;
}

export interface NuevoArticulo {
  nombre: string;
  tipo?: 'Producto' | 'Servicio';
  codigo?: string | null;
  codigo_barras?: string | null;
  boton?: boolean;
  costo?: number | null;
  ganancia?: number | null;
  precio?: number | null;
  stock?: number;
  minimo?: number;
  descuenta_de_id?: number | null;
  proveedores?: { proveedor_id: number; codigo: string }[];
}

export interface NuevoTrabajo {
  descripcion: string;
  tipo?: 'A domicilio' | 'En el local';
  estado?: 'Pendiente' | 'En curso' | 'Listo' | 'Entregado';
  cliente?: string;
  telefono?: string;
  direccion?: string;
  dia?: string | null;
  hora?: string | null;
  presupuesto?: number | null;
  productos?: { articulo_id: number; cantidad: number }[];
  sena?: { medio: 'Efectivo' | 'Transferencia' | 'Tarjeta'; monto: number }[];
}

export type ItemVenta = { articulo_id: number | null; descripcion: string; cantidad: number; precio: number };

export class Api {
  constructor(readonly ctx: APIRequestContext) {}

  private async pedir<T>(metodo: 'get' | 'post' | 'put', ruta: string, datos?: unknown): Promise<T> {
    const r = await this.ctx[metodo]('/api' + ruta, datos === undefined ? undefined : { data: datos });
    if (!r.ok()) throw new Error(`${metodo.toUpperCase()} /api${ruta} respondió ${r.status()}: ${await r.text()}`);
    return (await r.json()) as T;
  }

  get<T>(ruta: string): Promise<T> {
    return this.pedir<T>('get', ruta);
  }

  post<T>(ruta: string, datos: unknown = {}): Promise<T> {
    return this.pedir<T>('post', ruta, datos);
  }

  put<T>(ruta: string, datos: unknown): Promise<T> {
    return this.pedir<T>('put', ruta, datos);
  }

  async crearProveedor(d: { nombre: string; forma_pedido?: string; telefono?: string; mail?: string; ganancia?: number | null }): Promise<number> {
    const r = await this.post<{ id: number }>('/proveedores', { forma_pedido: 'WhatsApp', telefono: '', mail: '', ganancia: null, ...d });
    return r.id;
  }

  async crearArticulo(d: NuevoArticulo): Promise<number> {
    const r = await this.post<{ id: number }>('/articulos', {
      tipo: 'Producto',
      codigo: null,
      codigo_barras: null,
      boton: false,
      costo: null,
      ganancia: null,
      precio: null,
      stock: 0,
      minimo: 0,
      descuenta_de_id: null,
      proveedores: [],
      ...d,
    });
    return r.id;
  }

  articulo(id: number): Promise<ArticuloApi> {
    return this.get<ArticuloApi>(`/articulos/${id}`);
  }

  async stock(id: number): Promise<number> {
    return (await this.articulo(id)).stock;
  }

  /** Registra una venta cobrada entera con un medio. Devuelve su id. */
  async crearVenta(items: ItemVenta[], medio: 'Efectivo' | 'Transferencia' | 'Tarjeta' = 'Efectivo'): Promise<number> {
    const total = Math.round(items.reduce((t, i) => t + i.cantidad * i.precio, 0) * 100) / 100;
    const r = await this.post<{ id: number }>('/ventas', { items, pagos: [{ medio, monto: total }] });
    return r.id;
  }

  async crearTrabajo(d: NuevoTrabajo): Promise<number> {
    const r = await this.post<{ id: number }>('/trabajos', {
      tipo: 'En el local',
      estado: 'Pendiente',
      responsable_id: null,
      cliente: '',
      telefono: '',
      direccion: '',
      dia: null,
      hora: null,
      presupuesto: null,
      productos: [],
      ...d,
    });
    return r.id;
  }

  async crearOrden(proveedorId: number, items: { articulo_id: number; cantidad: number }[]): Promise<number> {
    const r = await this.post<{ id: number }>('/ordenes', { proveedor_id: proveedorId, items });
    return r.id;
  }

  /** Registra una cuenta. Queda sin confirmar el mail y sin rol. */
  async registrarCuenta(nombre: string, mail: string, clave: string): Promise<void> {
    await this.post('/auth/registro', { nombre, mail, clave, clave2: clave });
  }

  /** Confirma el mail de una cuenta con el enlace que le llegó. */
  async confirmarMail(mail: string): Promise<void> {
    const token = await tokenDelMail(this.ctx, mail, 'confirmar');
    await this.post('/auth/confirmar-mail', { token });
  }

  /** Registra una cuenta y confirma su mail: queda esperando que un administrador le asigne un rol. */
  async crearCuentaSinRol(nombre: string, mail: string, clave: string): Promise<void> {
    await this.registrarCuenta(nombre, mail, clave);
    await this.confirmarMail(mail);
  }

  async idDeCuenta(mail: string): Promise<number> {
    const cuentas = await this.get<{ id: number; mail: string }[]>('/usuarios');
    const c = cuentas.find((x) => x.mail.toLowerCase() === mail.toLowerCase());
    if (!c) throw new Error(`No está la cuenta ${mail}`);
    return c.id;
  }

  /** Registra una cuenta, confirma su mail y le asigna un rol: queda lista para entrar. */
  async crearCuentaConRol(nombre: string, mail: string, clave: string, rol: 'Vendedor' | 'Administrador' = 'Vendedor'): Promise<number> {
    await this.crearCuentaSinRol(nombre, mail, clave);
    const id = await this.idDeCuenta(mail);
    await this.post(`/usuarios/${id}/rol`, { rol });
    return id;
  }
}

async function contextoConSesion(playwright: PlaywrightWorkerArgs['playwright'], baseURL: string | undefined, mail: string) {
  const ctx = await playwright.request.newContext({ baseURL });
  const r = await ctx.post('/api/auth/login', { data: { mail, clave: CLAVE_DEMO } });
  expect(r.ok(), `No se pudo entrar como ${mail}: ${await r.text()}`).toBe(true);
  return ctx;
}

/** test con dos ayudas más: api (sesión del admin) y apiVendedor (sesión del vendedor), para preparar datos. */
export const test = base.extend<{ api: Api; apiVendedor: Api }>({
  api: async ({ playwright, baseURL }, use) => {
    const ctx = await contextoConSesion(playwright, baseURL, ADMIN.mail);
    await use(new Api(ctx));
    await ctx.dispose();
  },
  apiVendedor: async ({ playwright, baseURL }, use) => {
    const ctx = await contextoConSesion(playwright, baseURL, VENDEDOR.mail);
    await use(new Api(ctx));
    await ctx.dispose();
  },
});

// ---------- Pantalla ----------

/** Inicia sesión por la API en el navegador de la prueba (la cookie queda en la página). */
export async function entrar(page: Page, mail: string = ADMIN.mail, clave: string = CLAVE_DEMO): Promise<void> {
  const r = await page.request.post('/api/auth/login', { data: { mail, clave } });
  expect(r.ok(), `No se pudo entrar como ${mail}: ${await r.text()}`).toBe(true);
}

/** Inicia sesión por la pantalla de Iniciar Sesión. */
export async function entrarPorPantalla(page: Page, mail: string, clave: string): Promise<void> {
  await page.getByLabel('Mail').fill(mail);
  await page.getByLabel('Contraseña', { exact: true }).fill(clave);
  await page.getByRole('button', { name: 'Iniciar Sesión' }).click();
}

/** Los mensajes cortos que aparecen abajo ("Venta registrada…") y se van solos. Si hay dos iguales, el último. */
export function aviso(page: Page, texto: string | RegExp): Locator {
  return page.getByRole('status').getByText(texto).last();
}

/** La ventana que pide confirmar un pago antes de cobrarlo. */
export function confirmacionDePago(page: Page): Locator {
  return page.getByRole('dialog', { name: '¿Confirmás el pago?' });
}

/** Confirma el pago en la ventana de confirmación. */
export async function confirmarPago(page: Page): Promise<void> {
  await confirmacionDePago(page).getByRole('button', { name: 'Confirmar', exact: true }).click();
}

/** Espera a que la pantalla termine de traer sus datos. */
export async function esperarCarga(page: Page): Promise<void> {
  await expect(page.getByText('Cargando…')).toHaveCount(0);
}

/** Fila de una tabla que contiene el texto. */
export function fila(page: Page | Locator, texto: string): Locator {
  return page.getByRole('row').filter({ hasText: texto });
}

// ---------- Mails (Mailpit) ----------

interface MensajeMailpit {
  ID: string;
  To: { Address: string }[];
  Subject: string;
}

// Cada mail de la app, con lo que dice su asunto y la dirección de su enlace.
const MAILS = {
  recuperar: { asunto: 'crear una contraseña nueva', enlace: /\/nueva-contrasena\?token=([A-Za-z0-9_-]+)/ },
  confirmar: { asunto: 'confirmar tu mail', enlace: /\/confirmar-mail\?token=([A-Za-z0-9_-]+)/ },
} as const;

/** Espera el último mail para esa dirección cuyo asunto termina con ese texto y devuelve lo que dice. */
export async function esperarMail(request: APIRequestContext, para: string, asunto: string): Promise<string> {
  let id = '';
  await expect
    .poll(
      async () => {
        // Mailpit devuelve primero los más nuevos.
        const r = await request.get(`${URL_CORREO}/api/v1/messages`);
        const datos = (await r.json()) as { messages: MensajeMailpit[] };
        id =
          datos.messages.find((m) => m.Subject.endsWith(asunto) && m.To.some((t) => t.Address.toLowerCase() === para.toLowerCase()))?.ID ?? '';
        return id;
      },
      { message: `Esperando el mail "${asunto}" para ${para}`, timeout: 20_000 },
    )
    .not.toBe('');
  const r = await request.get(`${URL_CORREO}/api/v1/message/${id}`);
  return ((await r.json()) as { Text: string }).Text;
}

/** Espera el último mail de ese tipo para esa dirección (por defecto, el de recuperar la contraseña) y devuelve el token del enlace. */
export async function tokenDelMail(request: APIRequestContext, para: string, tipo: keyof typeof MAILS = 'recuperar'): Promise<string> {
  const { asunto, enlace } = MAILS[tipo];
  const texto = await esperarMail(request, para, asunto);
  const encontrado = texto.match(enlace);
  expect(encontrado, `El mail no tiene el enlace: ${texto}`).not.toBeNull();
  return encontrado![1]!;
}
