import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { borrarBase, crearBase, nombreNuevo } from './ayuda/bases.js';

// Migración 002 (FNBC) sobre una base como las que ya están instaladas: el esquema de 001 con datos cargados
// en el formato de entonces. Se aplica con migrar(), como al arrancar la API, y después se usa la API sobre esa base.

type Filas = Record<string, unknown>[];
type Consultar = (consulta: string, params?: unknown[]) => Promise<Filas>;

const ESQUEMA_001 = await readFile(new URL('../migraciones/001_inicial.sql', import.meta.url), 'utf8');
const CLAVE_HASH = await bcrypt.hash('demo1234', 4);

// Una base nueva con sólo la migración 001 aplicada, y lo que cargue cargar() con esa conexión.
async function baseVieja<T>(cargar: (consultar: Consultar) => Promise<T>) {
  const nombre = nombreNuevo();
  const url = await crearBase(nombre, true);
  const datos = await conectado(url, async (consultar) => {
    await consultar(ESQUEMA_001);
    await consultar('CREATE TABLE migraciones (nombre TEXT PRIMARY KEY, aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now())');
    await consultar("INSERT INTO migraciones (nombre) VALUES ('001_inicial.sql')");
    return cargar(consultar);
  });
  return { nombre, url, datos };
}

async function conectado<T>(url: string, fn: (consultar: Consultar) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(async (consulta, params) => (await c.query(consulta, params)).rows);
  } finally {
    await c.end();
  }
}

// Inserta y devuelve el id de la fila nueva.
const nueva = async (consultar: Consultar, consulta: string, params: unknown[] = []) =>
  (await consultar(`${consulta} RETURNING id`, params))[0]!.id as number;

async function usuarioYProveedor(consultar: Consultar) {
  const admin = await nueva(consultar, "INSERT INTO usuarios (nombre, mail, clave_hash, rol) VALUES ('Oscar', 'admin@ejemplo.com', $1, 'Administrador')", [CLAVE_HASH]);
  const mayorista = await nueva(
    consultar,
    `INSERT INTO proveedores (nombre, forma_pedido, columnas) VALUES ('Mayorista', 'Mail', '{"codigo": "Código", "descripcion": "Descripción", "costo": "Precio"}')`,
  );
  return { admin, mayorista };
}

type Precios = [costoAntes: number | null, costoDespues: number | null, precioAntes: number | null, precioDespues: number | null];

const precio = (consultar: Consultar, usuario: number, articulo: number, origen: string, fecha: string, p: Precios) =>
  nueva(
    consultar,
    `INSERT INTO historial_precios (articulo_id, usuario_id, origen, fecha, costo_antes, costo_despues, precio_antes, precio_despues)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [articulo, usuario, origen, fecha, ...p],
  );

// Un cambio de una importación, como lo guardaba la versión anterior en importaciones.cambios.
const cambio = (articulo_id: number, nombre: string, codigo: string, [costo_antes, costo_despues, precio_antes, precio_despues]: Precios) => ({
  articulo_id,
  nombre,
  codigo,
  costo_antes,
  costo_despues,
  precio_antes,
  precio_despues,
});

interface NoUsado {
  fila: number;
  codigo: string;
  descripcion: string;
  motivo: string;
}

const importacion = (
  consultar: Consultar,
  i: { proveedor: number; usuario: number; fecha: string; archivo: string; cambios: unknown[]; noUsados: NoUsado[]; deshecha?: string },
) =>
  nueva(
    consultar,
    `INSERT INTO importaciones (proveedor_id, usuario_id, fecha, archivo, cambios, no_usados, deshecha_en, deshecha_por)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [i.proveedor, i.usuario, i.fecha, i.archivo, JSON.stringify(i.cambios), JSON.stringify(i.noUsados), i.deshecha ?? null, i.deshecha ? i.usuario : null],
  );

// Las fechas tienen microsegundos: la importación y su historial se buscan por la fecha exacta.
const OCTUBRE = '2026-10-01 10:00:00.111111-03';
const NOVIEMBRE = '2026-11-01 10:00:00.222222-03';
const DICIEMBRE = '2026-12-01 10:00:00.333333-03';
const REPUESTOS = '2026-12-10 10:00:00.444444-03';

const NO_USADOS_NOVIEMBRE = [{ fila: 5, codigo: 'XX-1', descripcion: 'Otra cosa', motivo: 'No está en el catálogo' }];
const NO_USADOS_DICIEMBRE = [
  { fila: 6, codigo: 'XX-99', descripcion: 'No la vendemos', motivo: 'No está en el catálogo' },
  { fila: 7, codigo: 'CA-40', descripcion: 'Candado', motivo: 'El costo no es válido' },
];

// El negocio con algunos meses de uso: cuatro importaciones (una sin cambios y una deshecha), precios cambiados a mano
// y trabajos en distintos estados.
async function cargarNegocio(consultar: Consultar) {
  const { admin, mayorista } = await usuarioYProveedor(consultar);
  const repuestos = await nueva(consultar, "INSERT INTO proveedores (nombre) VALUES ('Repuestos')");
  const articulo = (nombre: string, codigo: string, costo: number, precio: number, stock = 0) =>
    nueva(consultar, 'INSERT INTO articulos (nombre, codigo, costo, ganancia, precio, stock) VALUES ($1, $2, $3, 100, $4, $5)', [nombre, codigo, costo, precio, stock]);
  const llave = await articulo('Llave virgen doble paleta', '501', 700, 1400);
  const cerradura = await articulo('Cerradura de embutir', '201', 15000.5, 30001);
  const carcasa = await articulo('Carcasa de llave', '301', 1000, 2000);
  const cerrojo = await articulo('Cerrojo', '204', 9000, 18000, 4);
  await consultar('INSERT INTO articulo_proveedor (articulo_id, proveedor_id, codigo) VALUES ($1, $4, $5), ($2, $4, $6), ($3, $7, $8)', [
    llave,
    cerradura,
    carcasa,
    mayorista,
    'LV-DP',
    'CE-01',
    repuestos,
    'RC-2210',
  ]);

  const p = (articulo: number, origen: string, fecha: string, precios: Precios) => precio(consultar, admin, articulo, origen, fecha, precios);
  const octubre = await importacion(consultar, { proveedor: mayorista, usuario: admin, fecha: OCTUBRE, archivo: 'octubre.xlsx', cambios: [], noUsados: [] });

  await p(llave, 'por Excel', NOVIEMBRE, [500, 600, 1000, 1200]);
  const cambiosNoviembre = [cambio(llave, 'Llave virgen doble paleta', 'LV-DP', [500, 600, 1000, 1200])];
  const noviembre = await importacion(consultar, {
    proveedor: mayorista,
    usuario: admin,
    fecha: NOVIEMBRE,
    archivo: 'noviembre.xlsx',
    cambios: cambiosNoviembre,
    noUsados: NO_USADOS_NOVIEMBRE,
  });

  await p(cerradura, 'a mano', '2026-11-15 09:00-03', [14000, 14000, 27000, 28000]);

  await p(llave, 'por Excel', DICIEMBRE, [600, 700, 1200, 1400]);
  await p(cerradura, 'por Excel', DICIEMBRE, [14000, 15000.5, 28000, 30001]);
  // Otra fila del mismo artículo en el mismo instante, pero a mano: no es de la importación.
  await p(llave, 'a mano', DICIEMBRE, [600, 700, 1200, 1400]);
  const cambiosDiciembre = [
    cambio(llave, 'Llave virgen doble paleta', 'LV-DP', [600, 700, 1200, 1400]),
    cambio(cerradura, 'Cerradura de embutir', 'CE-01', [14000, 15000.5, 28000, 30001]),
  ];
  const diciembre = await importacion(consultar, {
    proveedor: mayorista,
    usuario: admin,
    fecha: DICIEMBRE,
    archivo: 'diciembre.xlsx',
    cambios: cambiosDiciembre,
    noUsados: NO_USADOS_DICIEMBRE,
  });

  await p(carcasa, 'por Excel', REPUESTOS, [1000, 1100, 2000, 2200]);
  await p(carcasa, 'al deshacer una importación', '2026-12-10 11:00-03', [1100, 1000, 2200, 2000]);
  const deshecha = await importacion(consultar, {
    proveedor: repuestos,
    usuario: admin,
    fecha: REPUESTOS,
    archivo: 'repuestos.xlsx',
    cambios: [cambio(carcasa, 'Carcasa de llave', 'RC-2210', [1000, 1100, 2000, 2200])],
    noUsados: [],
    deshecha: '2026-12-10 11:00-03',
  });

  const trabajo = (estado: string, descripcion: string, descontado: boolean) =>
    nueva(consultar, 'INSERT INTO trabajos (estado, descripcion, creado_por, stock_descontado) VALUES ($1, $2, $3, $4)', [estado, descripcion, admin, descontado]);
  const entregado = await trabajo('Entregado', 'Colocación de cerrojo', true);
  const pendiente = await trabajo('Pendiente', 'Cambio de cerradura', false);
  const cancelado = await trabajo('Cancelado', 'Copia de llaves', false);
  await consultar("UPDATE trabajos SET entregado_en = '2026-12-20 15:00-03' WHERE id = $1", [entregado]);
  await consultar("UPDATE trabajos SET cancelado_en = '2026-12-21 09:00-03' WHERE id = $1", [cancelado]);
  await consultar('INSERT INTO trabajo_productos (trabajo_id, articulo_id, cantidad) VALUES ($1, $3, 1), ($2, $3, 2)', [entregado, pendiente, cerrojo]);
  await consultar("INSERT INTO pagos (trabajo_id, medio, monto, usuario_id) VALUES ($1, 'Efectivo', 5000, $2)", [pendiente, admin]);

  return {
    mayorista,
    repuestos,
    llave,
    cerradura,
    carcasa,
    importaciones: { octubre, noviembre, diciembre, deshecha },
    cambiosNoviembre,
    cambiosDiciembre,
    trabajos: { entregado, pendiente, cancelado },
    antes: await leerAntes(consultar),
  };
}

// Lo que mostraba la versión anterior, leído con sus mismas consultas.
async function leerAntes(consultar: Consultar) {
  const [ultima] = await consultar(
    `SELECT i.id, i.fecha, i.archivo, i.cambios, jsonb_array_length(i.no_usados) AS no_usados, p.nombre AS proveedor, u.nombre AS quien
       FROM importaciones i JOIN proveedores p ON p.id = i.proveedor_id JOIN usuarios u ON u.id = i.usuario_id
      WHERE i.deshecha_en IS NULL ORDER BY i.id DESC LIMIT 1`,
  );
  return {
    ultima: JSON.parse(JSON.stringify(ultima)) as Record<string, unknown>,
    proveedores: await consultar('SELECT id, nombre, columnas FROM proveedores ORDER BY id'),
    importaciones: (await consultar('SELECT id, no_usados FROM importaciones ORDER BY id')) as { id: number; no_usados: NoUsado[] }[],
    trabajos: await consultar('SELECT id, estado FROM trabajos ORDER BY id'),
    filas: await contarFilas(consultar),
  };
}

async function contarFilas(consultar: Consultar) {
  const tablas = await consultar("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
  const filas: Record<string, number> = {};
  for (const { tablename } of tablas) filas[tablename as string] = (await consultar(`SELECT count(*)::int AS n FROM ${tablename as string}`))[0]!.n as number;
  return filas;
}

const columnasDe = async (consultar: Consultar, tabla: string) =>
  (await consultar('SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position', [tabla])).map((c) => c.column_name);

// La base de este archivo: la API y migrar() la usan a ella, no a la copia de la plantilla.
const negocio = await baseVieja(cargarNegocio);
const { antes, importaciones: imp, trabajos } = negocio.datos;
vi.resetModules();
process.env.DATABASE_URL = negocio.url;
const api = await import('./ayuda/api.js');
const { migrar, pool } = await import('../src/db.js');
api.usarApi();

const aplicadas: unknown[][] = [];
beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void aplicadas.push(args));
  await migrar();
});

afterAll(async () => {
  await pool.end();
  await borrarBase(negocio.nombre);
});

const consultarApp: Consultar = (consulta, params) => api.sql(consulta, params);

describe('migración 002 (FNBC) con datos cargados', () => {
  it('se aplica, no pierde ninguna fila y la API muestra lo mismo que antes', async () => {
    // Después de la 002 se aplican también las migraciones que vinieron más tarde.
    expect(aplicadas[0]).toEqual(['Migración aplicada:', '002_fnbc.sql']);
    expect((await api.sql('SELECT nombre FROM migraciones ORDER BY nombre')).slice(0, 2)).toEqual([{ nombre: '001_inicial.sql' }, { nombre: '002_fnbc.sql' }]);
    expect(await contarFilas(consultarApp)).toMatchObject({ ...antes.filas, migraciones: aplicadas.length + 1, importacion_cambios: 4, importacion_no_usados: 3 });

    const admin = await api.comoAdmin();
    expect((await admin.get('/importaciones/ultima')).datos).toEqual(antes.ultima);
    expect(antes.ultima).toMatchObject({ id: imp.diciembre, archivo: 'diciembre.xlsx', no_usados: 2, cambios: negocio.datos.cambiosDiciembre });
    const proveedores = (await admin.get('/proveedores')).datos as { id: number; nombre: string; columnas: unknown }[];
    expect(proveedores.map(({ id, nombre, columnas }) => ({ id, nombre, columnas })).sort((a, b) => a.id - b.id)).toEqual(antes.proveedores);
  });

  it('1. trabajos: ya no tiene stock_descontado; el stock está descontado si el trabajo está Entregado', async () => {
    expect(await columnasDe(consultarApp, 'trabajos')).not.toContain('stock_descontado');
    expect(await api.sql('SELECT id, estado FROM trabajos ORDER BY id')).toEqual(antes.trabajos);
    const admin = await api.comoAdmin();
    const stock = async () => (await api.articulo('204')).stock;
    expect(await stock()).toBe(4);
    // El pendiente no había descontado nada: al cancelarlo, el stock queda igual y se devuelve la seña.
    expect((await admin.post(`/trabajos/${trabajos.pendiente}/cancelar`)).datos).toEqual({ devolver: 5000, mensaje: 'Trabajo cancelado. Hay que devolver $5.000 de seña.' });
    expect(await stock()).toBe(4);
    // El entregado sí lo había descontado: al cancelarlo, vuelve.
    expect((await admin.post(`/trabajos/${trabajos.entregado}/cancelar`)).datos).toEqual({ devolver: 0, mensaje: 'Trabajo cancelado' });
    expect(await stock()).toBe(5);
    expect((await admin.post(`/trabajos/${trabajos.cancelado}/cancelar`)).status).toBe(409);
  });

  it('2. importacion_cambios: cada cambio queda vinculado a su fila del historial, y la última importación y deshacer la leen de ahí', async () => {
    expect(await columnasDe(consultarApp, 'importaciones')).not.toContain('cambios');
    const { llave, cerradura, carcasa } = negocio.datos;
    expect(
      await api.sql(
        `SELECT ic.importacion_id, h.articulo_id, h.origen, h.fecha = i.fecha AS misma_fecha, h.costo_antes, h.costo_despues, h.precio_antes, h.precio_despues
           FROM importacion_cambios ic JOIN historial_precios h ON h.id = ic.historial_id JOIN importaciones i ON i.id = ic.importacion_id
          ORDER BY ic.historial_id`,
      ),
    ).toEqual([
      { importacion_id: imp.noviembre, articulo_id: llave, origen: 'por Excel', misma_fecha: true, costo_antes: 500, costo_despues: 600, precio_antes: 1000, precio_despues: 1200 },
      { importacion_id: imp.diciembre, articulo_id: llave, origen: 'por Excel', misma_fecha: true, costo_antes: 600, costo_despues: 700, precio_antes: 1200, precio_despues: 1400 },
      { importacion_id: imp.diciembre, articulo_id: cerradura, origen: 'por Excel', misma_fecha: true, costo_antes: 14000, costo_despues: 15000.5, precio_antes: 28000, precio_despues: 30001 },
      { importacion_id: imp.deshecha, articulo_id: carcasa, origen: 'por Excel', misma_fecha: true, costo_antes: 1000, costo_despues: 1100, precio_antes: 2000, precio_despues: 2200 },
    ]);
    // Lo que no es de una importación (a mano, al deshacer) no quedó vinculado.
    expect(
      await api.sql(
        `SELECT h.origen, count(*)::int AS filas FROM historial_precios h
          WHERE NOT EXISTS (SELECT 1 FROM importacion_cambios ic WHERE ic.historial_id = h.id) GROUP BY h.origen ORDER BY 1`,
      ),
    ).toEqual([
      { origen: 'a mano', filas: 2 },
      { origen: 'al deshacer una importación', filas: 1 },
    ]);

    // Se deshacen de la última a la primera: cada una muestra sus cambios como antes y deja los precios anteriores.
    const admin = await api.comoAdmin();
    const ultima = async () => (await admin.get('/importaciones/ultima')).datos;
    const deshacer = async (id: number, precios: string) => {
      expect((await admin.post(`/importaciones/${id}/deshacer`)).datos).toEqual({ mensaje: 'Importación deshecha' });
      expect(await api.ultimoCambio()).toMatchObject({ descripcion: 'Deshizo la importación de la lista de Mayorista', antes: precios, entidad_id: id });
    };
    expect(await ultima()).toMatchObject({ id: imp.diciembre, cambios: negocio.datos.cambiosDiciembre, no_usados: 2 });
    await deshacer(imp.diciembre, '2 precios');
    expect(await api.articulo('501')).toMatchObject({ costo: 600, precio: 1200 });
    expect(await api.articulo('201')).toMatchObject({ costo: 14000, precio: 28000 });
    expect(await ultima()).toMatchObject({ id: imp.noviembre, archivo: 'noviembre.xlsx', cambios: negocio.datos.cambiosNoviembre, no_usados: 1 });
    await deshacer(imp.noviembre, '1 precios');
    expect(await api.articulo('501')).toMatchObject({ costo: 500, precio: 1000 });
    expect(await ultima()).toMatchObject({ id: imp.octubre, archivo: 'octubre.xlsx', cambios: [], no_usados: 0 });
    await deshacer(imp.octubre, '0 precios');
    expect(await ultima()).toBeNull();
  });

  it('3. importacion_no_usados: cada fila que no se usó de cada importación queda como una fila', async () => {
    expect(await columnasDe(consultarApp, 'importaciones')).not.toContain('no_usados');
    const esperadas = antes.importaciones.flatMap((i) => i.no_usados.map((n) => ({ importacion_id: i.id, ...n })));
    expect(esperadas).toEqual([
      ...NO_USADOS_NOVIEMBRE.map((n) => ({ importacion_id: imp.noviembre, ...n })),
      ...NO_USADOS_DICIEMBRE.map((n) => ({ importacion_id: imp.diciembre, ...n })),
    ]);
    expect(await api.sql('SELECT importacion_id, fila, codigo, descripcion, motivo FROM importacion_no_usados ORDER BY importacion_id, fila')).toEqual(esperadas);
  });

  it('4. proveedores: una columna por campo, que quedan vacías si nunca se importó su lista', async () => {
    expect(await columnasDe(consultarApp, 'proveedores')).not.toContain('columnas');
    expect(await api.sql('SELECT id, columna_codigo, columna_descripcion, columna_costo FROM proveedores ORDER BY id')).toEqual([
      { id: negocio.datos.mayorista, columna_codigo: 'Código', columna_descripcion: 'Descripción', columna_costo: 'Precio' },
      { id: negocio.datos.repuestos, columna_codigo: null, columna_descripcion: null, columna_costo: null },
    ]);
    const admin = await api.comoAdmin();
    expect((await admin.get(`/proveedores/${negocio.datos.mayorista}`)).datos.columnas).toEqual({ codigo: 'Código', descripcion: 'Descripción', costo: 'Precio' });
    expect((await admin.get(`/proveedores/${negocio.datos.repuestos}`)).datos.columnas).toBeNull();
  });
});

// Aplica las migraciones pendientes en otra base, con otra copia de los módulos.
async function migrarAparte(url: string) {
  vi.resetModules();
  vi.stubEnv('DATABASE_URL', url);
  const db = await import('../src/db.js');
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    await db.migrar();
  } finally {
    await db.pool.end();
  }
}

// La base sigue entera como estaba antes de 002.
async function sinMigrar(url: string) {
  await conectado(url, async (consultar) => {
    expect(await consultar('SELECT nombre FROM migraciones')).toEqual([{ nombre: '001_inicial.sql' }]);
    expect(await columnasDe(consultar, 'trabajos')).toContain('stock_descontado');
    expect(await columnasDe(consultar, 'importaciones')).toEqual(expect.arrayContaining(['cambios', 'no_usados']));
    expect(await columnasDe(consultar, 'proveedores')).toContain('columnas');
    expect(await columnasDe(consultar, 'proveedores')).not.toContain('columna_codigo');
    expect(await consultar("SELECT tablename FROM pg_tables WHERE tablename LIKE 'importacion\\_%'")).toEqual([]);
  });
}

// Una importación de un artículo con su fila del historial; ajustar() la deja con lo que se quiera probar.
async function conUnaImportacion(consultar: Consultar, ajustar: (ids: { admin: number; articulo: number; historial: number }) => Promise<void>) {
  const { admin, mayorista } = await usuarioYProveedor(consultar);
  const articulo = await nueva(consultar, "INSERT INTO articulos (nombre, codigo, costo, precio) VALUES ('Llave', '501', 700, 1400)");
  await consultar("INSERT INTO articulo_proveedor (articulo_id, proveedor_id, codigo) VALUES ($1, $2, 'LV-DP')", [articulo, mayorista]);
  const historial = await precio(consultar, admin, articulo, 'por Excel', DICIEMBRE, [600, 700, 1200, 1400]);
  const importada = await importacion(consultar, {
    proveedor: mayorista,
    usuario: admin,
    fecha: DICIEMBRE,
    archivo: 'diciembre.xlsx',
    cambios: [cambio(articulo, 'Llave', 'LV-DP', [600, 700, 1200, 1400])],
    noUsados: NO_USADOS_DICIEMBRE,
  });
  await ajustar({ admin, articulo, historial });
  return { importada, articulo, historial };
}

describe('migración 002: si algo no se puede pasar, frena, avisa y no cambia nada', () => {
  it('un cambio de una importación sin su fila en el historial', async () => {
    const base = await baseVieja((consultar) =>
      conUnaImportacion(consultar, async ({ historial }) => {
        // Un segundo después: no es la fila de la importación.
        await consultar("UPDATE historial_precios SET fecha = fecha + interval '1 second' WHERE id = $1", [historial]);
      }),
    );
    try {
      const { importada, articulo } = base.datos;
      await expect(migrarAparte(base.url)).rejects.toMatchObject({
        message: `Migración 002: el cambio 1 de la importación ${importada} (artículo ${articulo}) no tiene su fila en historial_precios. No se migró nada.`,
      });
      await sinMigrar(base.url);
    } finally {
      await borrarBase(base.nombre);
    }
  });

  it('un cambio con más de una fila posible en el historial', async () => {
    const base = await baseVieja((consultar) =>
      conUnaImportacion(consultar, async ({ admin, articulo }) => {
        await precio(consultar, admin, articulo, 'por Excel', DICIEMBRE, [600, 700, 1200, 1400]);
      }),
    );
    try {
      const { importada, articulo, historial } = base.datos;
      await expect(migrarAparte(base.url)).rejects.toMatchObject({
        message: `Migración 002: el cambio 1 de la importación ${importada} (artículo ${articulo}) tiene 2 filas posibles en historial_precios (${historial}, ${historial + 1}). No se migró nada.`,
      });
      await sinMigrar(base.url);
    } finally {
      await borrarBase(base.nombre);
    }
  });

  it('un cambio cuya fila del historial dice otro costo o precio', async () => {
    const base = await baseVieja((consultar) =>
      conUnaImportacion(consultar, async ({ historial }) => {
        await consultar('UPDATE historial_precios SET precio_despues = 1500 WHERE id = $1', [historial]);
      }),
    );
    try {
      const { importada, articulo, historial } = base.datos;
      await expect(migrarAparte(base.url)).rejects.toMatchObject({
        message: `Migración 002: el cambio 1 de la importación ${importada} (artículo ${articulo}) no coincide con la fila ${historial} de historial_precios: los costos o precios son distintos. No se migró nada.`,
      });
      await sinMigrar(base.url);
    } finally {
      await borrarBase(base.nombre);
    }
  });

  it('un trabajo con el stock descontado sin estar entregado, o al revés; corregido, se aplica', async () => {
    const base = await baseVieja(async (consultar) => {
      const { admin } = await usuarioYProveedor(consultar);
      const trabajo = (estado: string, descontado: boolean) =>
        nueva(consultar, "INSERT INTO trabajos (estado, descripcion, creado_por, stock_descontado) VALUES ($1, 'Trabajo', $2, $3)", [estado, admin, descontado]);
      await trabajo('Entregado', true);
      return [await trabajo('Entregado', false), await trabajo('Listo', true)];
    });
    try {
      const [sinDescontar, descontado] = base.datos;
      await expect(migrarAparte(base.url)).rejects.toMatchObject({
        message: `Migración 002: los trabajos ${sinDescontar}, ${descontado} tienen el stock descontado sin estar entregados, o al revés. No se migró nada.`,
      });
      await sinMigrar(base.url);

      await conectado(base.url, (consultar) => consultar('UPDATE trabajos SET stock_descontado = (estado = $1)', ['Entregado']));
      await migrarAparte(base.url);
      await conectado(base.url, async (consultar) => {
        expect((await consultar('SELECT nombre FROM migraciones ORDER BY nombre')).slice(0, 2)).toEqual([{ nombre: '001_inicial.sql' }, { nombre: '002_fnbc.sql' }]);
        expect(await columnasDe(consultar, 'trabajos')).not.toContain('stock_descontado');
      });
    } finally {
      await borrarBase(base.nombre);
    }
  });
});
