import { describe, expect, it } from 'vitest';
import {
  articulo,
  comoAdmin,
  comoVendedor,
  idArticulo,
  idProveedor,
  MAYORISTA,
  REPUESTOS,
  sql,
  ultimoCambio,
  unaFila,
  usarApi,
} from './ayuda/api.js';

usarApi();

let n = 0;
const nuevo = (cambios: Record<string, unknown> = {}) => ({
  nombre: `Artículo de prueba ${++n}`,
  tipo: 'Producto',
  codigo: null,
  codigo_barras: null,
  boton: false,
  costo: 1000,
  ganancia: 100,
  precio: 2000,
  stock: 5,
  minimo: 2,
  descuenta_de_id: null,
  proveedores: [],
  ...cambios,
});

const codigos = (filas: { codigo: string | null }[]) => filas.map((f) => f.codigo);

describe('GET /articulos (catálogo)', () => {
  it('el administrador ve costos y ganancias; el vendedor no', async () => {
    const admin = await (await comoAdmin()).get('/articulos?q=203');
    expect(admin.datos[0]).toMatchObject({ codigo: '203', costo: 4750, ganancia: 100, precio: 9500 });
    const vendedor = await (await comoVendedor()).get('/articulos?q=203');
    expect(vendedor.datos[0].precio).toBe(9500);
    expect(vendedor.datos[0]).not.toHaveProperty('costo');
    expect(vendedor.datos[0]).not.toHaveProperty('ganancia');
  });

  it('busca por código exacto o por el comienzo del código, ordenando por código', async () => {
    const admin = await comoAdmin();
    expect(codigos((await admin.get('/articulos?q=50')).datos)).toEqual(['501', '502', '503', '504']);
  });

  it('busca por código de barras y por código del proveedor', async () => {
    const admin = await comoAdmin();
    expect(codigos((await admin.get('/articulos?q=7791234000203')).datos)).toEqual(['203']);
    expect(codigos((await admin.get('/articulos?q=rc-2210')).datos)).toEqual(['301']);
  });

  it('busca por todas las palabras del nombre, sin importar acentos ni el orden', async () => {
    const admin = await comoAdmin();
    expect(codigos((await admin.get('/articulos?q=paleta  llave')).datos)).toEqual(['101', '501']);
    await sql("UPDATE articulos SET nombre = 'Cilindro de bronce reforzado' WHERE codigo = '202'");
    expect(codigos((await admin.get(`/articulos?q=${encodeURIComponent('BRÓNCE')}`)).datos)).toEqual(['202']);
    await sql("UPDATE articulos SET nombre = 'Cilindro' WHERE codigo = '202'");
  });

  it('los comodines de la búsqueda se toman como texto', async () => {
    const admin = await comoAdmin();
    expect((await admin.get('/articulos?q=%25')).datos).toEqual([]);
  });

  it('una copia muestra el stock y el mínimo de su llave virgen; un servicio no tiene stock', async () => {
    const admin = await comoAdmin();
    const [copia] = (await admin.get('/articulos?q=101')).datos;
    expect(copia).toMatchObject({ descuenta_de_nombre: 'Llave virgen doble paleta', stock: 48, minimo: 30 });
    const [servicio] = (await admin.get('/articulos?q=401')).datos;
    expect(servicio).toMatchObject({ tipo: 'Servicio', stock: null, minimo: null, precio: null });
  });

  it('filtra servicios, stock bajo y dados de baja', async () => {
    const admin = await comoAdmin();
    expect(codigos((await admin.get('/articulos?filtro=servicios')).datos)).toEqual(['401', '402', '403']);
    // Stock bajo: productos (o copias, por su llave virgen) con menos que el mínimo.
    expect(codigos((await admin.get('/articulos?filtro=stock-bajo')).datos)).toEqual(['103', '202', '203', '204', '503']);
    const id = await idArticulo('303');
    await sql('UPDATE articulos SET activo = FALSE WHERE id = $1', [id]);
    expect(codigos((await admin.get('/articulos?filtro=bajas')).datos)).toEqual(['303']);
    expect(codigos((await admin.get('/articulos')).datos)).not.toContain('303');
    await sql('UPDATE articulos SET activo = TRUE WHERE id = $1', [id]);
  });
});

describe('GET /articulos/buscar (para vender)', () => {
  it('pone primero la coincidencia exacta y la marca', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.get('/articulos/buscar?q=203');
    expect(r.datos[0]).toMatchObject({ codigo: '203', exacto: true });
    expect(r.datos[0]).not.toHaveProperty('costo');
    const porBarras = await vendedor.get('/articulos/buscar?q=7791234000203');
    expect(porBarras.datos[0]).toMatchObject({ codigo: '203', exacto: true });
  });

  it('sin texto trae los artículos con botón primero, hasta el límite pedido (máximo 60)', async () => {
    const admin = await comoAdmin();
    const r = await admin.get('/articulos/buscar?limite=3');
    expect(r.datos).toHaveLength(3);
    expect(r.datos.every((a: { boton: boolean }) => a.boton)).toBe(true);
    expect(r.datos[0]).toHaveProperty('costo');
    expect((await admin.get('/articulos/buscar')).datos).toHaveLength(18);
    expect((await admin.get('/articulos/buscar?limite=500')).datos).toHaveLength(18);
    expect((await admin.get('/articulos/buscar?limite=abc')).datos).toHaveLength(18);
  });

  it('con un proveedor, muestra su código y pone primero lo que él vende', async () => {
    const admin = await comoAdmin();
    const r = await admin.get(`/articulos/buscar?q=llave&proveedor_id=${await idProveedor(REPUESTOS)}`);
    expect(r.datos[0]).toMatchObject({ codigo: '303', codigo_proveedor: 'LC-0480' });
    expect(r.datos[1].codigo_proveedor).toBeNull();
  });

  it('tampoco para la orden de compra de un proveedor le manda al vendedor el costo ni la ganancia', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.get(`/articulos/buscar?q=303&productos=1&proveedor_id=${await idProveedor(REPUESTOS)}`);
    expect(r.datos[0]).toMatchObject({ codigo: '303', codigo_proveedor: 'LC-0480' });
    expect(r.datos[0]).not.toHaveProperty('costo');
    expect(r.datos[0]).not.toHaveProperty('ganancia');
  });

  it('con productos=1 deja sólo productos con stock propio', async () => {
    const admin = await comoAdmin();
    const r = await admin.get('/articulos/buscar?q=llave&productos=1');
    expect(codigos(r.datos).sort()).toEqual(['303', '501', '502', '503', '504']);
  });

  it('no muestra los dados de baja', async () => {
    const admin = await comoAdmin();
    const id = await idArticulo('204');
    await sql('UPDATE articulos SET activo = FALSE WHERE id = $1', [id]);
    expect((await admin.get('/articulos/buscar?q=204')).datos).toEqual([]);
    await sql('UPDATE articulos SET activo = TRUE WHERE id = $1', [id]);
  });
});

describe('GET /articulos/botones', () => {
  it('trae los artículos con botón, primero los más vendidos de los últimos 90 días', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.get('/articulos/botones');
    expect(r.datos.length).toBe(12);
    expect(r.datos.every((a: { boton: boolean }) => a.boton)).toBe(true);
    expect(r.datos[0]).not.toHaveProperty('costo');
    const admin = await (await comoAdmin()).get('/articulos/botones');
    expect(admin.datos[0]).toHaveProperty('costo');
    // El más vendido primero.
    const [mas] = await sql(`SELECT a.codigo FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id JOIN articulos a ON a.id = vi.articulo_id
      WHERE v.anulada_en IS NULL AND a.boton GROUP BY a.codigo ORDER BY SUM(vi.cantidad) DESC LIMIT 1`);
    expect(r.datos[0].codigo).toBe(mas!.codigo);
  });
});

describe('GET /articulos/:id', () => {
  it('el administrador ve el artículo completo con sus proveedores', async () => {
    const admin = await comoAdmin();
    const r = await admin.get(`/articulos/${await idArticulo('101')}`);
    expect(r.datos).toMatchObject({ codigo: '101', descuenta_de_nombre: 'Llave virgen doble paleta', proveedores: [] });
    const conProveedor = await admin.get(`/articulos/${await idArticulo('201')}`);
    expect(conProveedor.datos.proveedores).toEqual([{ proveedor_id: await idProveedor(MAYORISTA), codigo: 'CE-01', nombre: MAYORISTA, ganancia: 100 }]);
  });

  it('un artículo que no existe da 404 y el vendedor no puede verlo así', async () => {
    const admin = await comoAdmin();
    const r = await admin.get('/articulos/999999');
    expect(r.status).toBe(404);
    expect(r.datos.error).toBe('Ese artículo no existe.');
    expect((await (await comoVendedor()).get(`/articulos/${await idArticulo('101')}`)).status).toBe(403);
  });
});

describe('POST /articulos', () => {
  it('crea un producto con proveedores, lo anota y guarda el precio en el historial', async () => {
    const admin = await comoAdmin();
    const mayorista = await idProveedor(MAYORISTA);
    const r = await admin.post('/articulos', nuevo({ nombre: '  Picaporte  ', codigo: ' 601 ', codigo_barras: '', proveedores: [{ proveedor_id: mayorista, codigo: 'PI-1' }] }));
    expect(r.status).toBe(201);
    expect(r.datos).toEqual({ id: expect.any(Number), mensaje: 'Artículo guardado' });
    const a = await unaFila('SELECT * FROM articulos WHERE id = $1', [r.datos.id]);
    expect(a).toMatchObject({ nombre: 'Picaporte', codigo: '601', codigo_barras: null, costo: 1000, precio: 2000, stock: 5, minimo: 2, activo: true });
    expect(await sql('SELECT proveedor_id, codigo FROM articulo_proveedor WHERE articulo_id = $1', [r.datos.id])).toEqual([{ proveedor_id: mayorista, codigo: 'PI-1' }]);
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Artículos', descripcion: 'Creó el artículo: Picaporte', despues: '$2.000' });
    expect(await sql('SELECT origen, precio_antes, precio_despues FROM historial_precios WHERE articulo_id = $1', [r.datos.id])).toEqual([
      { origen: 'a mano', precio_antes: null, precio_despues: 2000 },
    ]);
  });

  it('un artículo sin precio avisa que se pide en cada venta y no anota historial', async () => {
    const admin = await comoAdmin();
    const r = await admin.post('/articulos', nuevo({ tipo: 'Servicio', costo: null, ganancia: null, precio: null }));
    expect(r.datos.mensaje).toBe('Artículo guardado. El precio se pide en cada venta.');
    expect(await ultimoCambio()).toMatchObject({ despues: 'A definir' });
    expect(await sql('SELECT 1 FROM historial_precios WHERE articulo_id = $1', [r.datos.id])).toEqual([]);
  });

  it('una copia descuenta de un producto con stock propio', async () => {
    const admin = await comoAdmin();
    const r = await admin.post('/articulos', nuevo({ descuenta_de_id: await idArticulo('502') }));
    expect(r.status).toBe(201);
  });

  it.each([
    [{ nombre: ' ' }, 'Ingresá el nombre.'],
    [{ costo: -1 }, 'El costo no puede ser negativo.'],
    [{ ganancia: -101 }, 'La ganancia no es válida.'],
    [{ precio: 0 }, 'El precio tiene que ser mayor que cero.'],
    [{ stock: 1.5 }, 'El stock tiene que ser un número entero.'],
    [{ minimo: 0.5 }, 'El mínimo tiene que ser un número entero.'],
    [{ minimo: -1 }, 'El mínimo no puede ser negativo.'],
    [{ proveedores: [{ proveedor_id: 1, codigo: ' ' }] }, 'Ingresá el código de cada proveedor.'],
  ])('valida los datos (%j)', async (cambios, error) => {
    const r = await (await comoAdmin()).post('/articulos', nuevo(cambios));
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe(error);
  });

  it('no deja repetir códigos ni descontar de algo que no tiene stock propio', async () => {
    const admin = await comoAdmin();
    const mayorista = await idProveedor(MAYORISTA);
    const casos: [Record<string, unknown>, number, string][] = [
      [{ codigo: '201' }, 409, 'Ese código ya es de otro artículo: Cerradura de embutir.'],
      [{ codigo_barras: '7791234000203' }, 409, 'Ese código de barras ya es de otro artículo: Candado 40 mm.'],
      [{ descuenta_de_id: await idArticulo('101') }, 400, 'Para descontar, elegí un producto que tenga su propio stock.'],
      [{ descuenta_de_id: await idArticulo('401') }, 400, 'Para descontar, elegí un producto que tenga su propio stock.'],
      [{ descuenta_de_id: 999999 }, 400, 'Para descontar, elegí un producto que tenga su propio stock.'],
      [{ proveedores: [{ proveedor_id: mayorista, codigo: 'A' }, { proveedor_id: mayorista, codigo: 'B' }] }, 400, 'Hay un proveedor repetido.'],
      [{ proveedores: [{ proveedor_id: mayorista, codigo: 'ce-01' }] }, 409, 'El código ce-01 de Mayorista de cerrajería ya es de otro artículo: Cerradura de embutir.'],
    ];
    for (const [cambios, status, error] of casos) {
      const r = await admin.post('/articulos', nuevo(cambios));
      expect(r.status, JSON.stringify(cambios)).toBe(status);
      expect(r.datos.error).toBe(error);
    }
  });

  it('guarda un código de barras nuevo, y al editar el artículo no choca consigo mismo', async () => {
    const admin = await comoAdmin();
    const datos = nuevo({ codigo_barras: '7790000000017' });
    const r = await admin.post('/articulos', datos);
    expect(r.status).toBe(201);
    expect((await admin.put(`/articulos/${r.datos.id}`, { ...datos, stock: 6 })).status).toBe(200);
    expect(await unaFila('SELECT codigo_barras, stock FROM articulos WHERE id = $1', [r.datos.id])).toEqual({ codigo_barras: '7790000000017', stock: 6 });
  });

  it('el vendedor no puede crear artículos', async () => {
    expect((await (await comoVendedor()).post('/articulos', nuevo())).status).toBe(403);
  });
});

describe('PUT /articulos/:id', () => {
  async function creado(cambios: Record<string, unknown> = {}) {
    const admin = await comoAdmin();
    const datos = nuevo(cambios);
    const r = await admin.post('/articulos', datos);
    return { admin, id: r.datos.id as number, datos };
  }

  it('cambiar el precio lo anota en el registro y en el historial', async () => {
    const { admin, id, datos } = await creado();
    const r = await admin.put(`/articulos/${id}`, { ...datos, costo: 1200, precio: 2500 });
    expect(r.datos).toEqual({ id, mensaje: 'Artículo guardado' });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Precios', descripcion: `Cambió el precio: ${datos.nombre}`, antes: '$2.000', despues: '$2.500' });
    const [h] = await sql('SELECT * FROM historial_precios WHERE articulo_id = $1 ORDER BY id DESC LIMIT 1', [id]);
    expect(h).toMatchObject({ costo_antes: 1000, costo_despues: 1200, precio_antes: 2000, precio_despues: 2500 });
  });

  it('cambiar sólo el costo anota el costo', async () => {
    const { admin, id, datos } = await creado();
    await admin.put(`/articulos/${id}`, { ...datos, costo: 1100 });
    expect(await ultimoCambio()).toMatchObject({ descripcion: `Cambió el costo: ${datos.nombre}`, antes: '$1.000', despues: '$1.100' });
    await admin.put(`/articulos/${id}`, { ...datos, costo: null });
    expect(await ultimoCambio()).toMatchObject({ antes: '$1.100', despues: 'Sin costo' });
    await admin.put(`/articulos/${id}`, { ...datos, costo: 900 });
    expect(await ultimoCambio()).toMatchObject({ antes: 'Sin costo', despues: '$900' });
  });

  it('quitar el precio lo deja "A definir"', async () => {
    const { admin, id, datos } = await creado();
    const r = await admin.put(`/articulos/${id}`, { ...datos, precio: null });
    expect(r.datos.mensaje).toBe('Artículo guardado. El precio se pide en cada venta.');
    expect(await ultimoCambio()).toMatchObject({ antes: '$2.000', despues: 'A definir' });
  });

  it('corregir el stock lo anota aparte', async () => {
    const { admin, id, datos } = await creado();
    await admin.put(`/articulos/${id}`, { ...datos, stock: 9 });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Stock', descripcion: `Corrigió el stock: ${datos.nombre}`, antes: '5', despues: '9' });
  });

  it('otros cambios se anotan como modificación del artículo; si no cambió nada, no se anota nada', async () => {
    const { admin, id, datos } = await creado();
    await admin.put(`/articulos/${id}`, { ...datos, boton: true });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Artículos', descripcion: `Modificó el artículo: ${datos.nombre}` });
    const ultimo = await ultimoCambio();
    await admin.put(`/articulos/${id}`, { ...datos, boton: true });
    expect((await ultimoCambio()).id).toBe(ultimo.id);
  });

  it('reemplaza los proveedores y permite conservar el propio código', async () => {
    const mayorista = await idProveedor(MAYORISTA);
    const repuestos = await idProveedor(REPUESTOS);
    const { admin, id, datos } = await creado({ codigo: `X-${Date.now()}`, proveedores: [{ proveedor_id: mayorista, codigo: `M-${Date.now()}` }] });
    const r = await admin.put(`/articulos/${id}`, { ...datos, proveedores: [{ proveedor_id: repuestos, codigo: 'R-1' }] });
    expect(r.status).toBe(200);
    expect(await sql('SELECT proveedor_id FROM articulo_proveedor WHERE articulo_id = $1', [id])).toEqual([{ proveedor_id: repuestos }]);
  });

  it('un artículo no puede descontar de sí mismo', async () => {
    const { admin, id, datos } = await creado();
    const r = await admin.put(`/articulos/${id}`, { ...datos, descuenta_de_id: id });
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe('Un artículo no puede descontar de sí mismo.');
  });

  it('un artículo que no existe da 404', async () => {
    const admin = await comoAdmin();
    const r = await admin.put('/articulos/999999', nuevo());
    expect(r.status).toBe(404);
    expect(r.datos.error).toBe('Ese artículo no existe.');
  });
});

describe('baja y reactivación', () => {
  it('da de baja y reactiva, y lo anota', async () => {
    const admin = await comoAdmin();
    const { datos } = await admin.post('/articulos', nuevo({ nombre: 'Para dar de baja' }));
    expect((await admin.post(`/articulos/${datos.id}/baja`)).datos).toEqual({ mensaje: 'Artículo dado de baja' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Dio de baja el artículo: Para dar de baja' });
    expect((await admin.post(`/articulos/${datos.id}/reactivar`)).datos).toEqual({ mensaje: 'Artículo reactivado' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Reactivó el artículo: Para dar de baja' });
  });

  it('un artículo que no existe da 404', async () => {
    const admin = await comoAdmin();
    expect((await admin.post('/articulos/999999/baja')).status).toBe(404);
    expect((await admin.post('/articulos/999999/reactivar')).status).toBe(404);
  });
});

describe('PUT /articulos/:id/precio (Actualizar Precio)', () => {
  it('el vendedor actualiza el precio y la ganancia se recalcula con el costo', async () => {
    const vendedor = await comoVendedor();
    const id = await idArticulo('302');
    const r = await vendedor.put(`/articulos/${id}/precio`, { precio: 3300 });
    expect(r.datos).toEqual({ mensaje: 'Precio actualizado' });
    expect(await articulo('302')).toMatchObject({ precio: 3300, ganancia: 120 });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Precios', descripcion: 'Actualizó el precio: Pila para control', antes: '$3.000', despues: '$3.300' });
  });

  it('a un artículo sin costo le pone el precio sin tocar la ganancia', async () => {
    const admin = await comoAdmin();
    const id = await idArticulo('402');
    const r = await admin.put(`/articulos/${id}/precio`, { precio: '26000' });
    expect(r.status).toBe(200);
    expect(await articulo('402')).toMatchObject({ precio: 26000, ganancia: null });
    expect(await ultimoCambio()).toMatchObject({ antes: 'A definir', despues: '$26.000' });
  });

  it.each([[{ precio: 0 }], [{ precio: 'abc' }], [{}]])('pide un precio mayor que cero (%j)', async (datos) => {
    const r = await (await comoVendedor()).put(`/articulos/${await idArticulo('302')}/precio`, datos);
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe('Ingresá un precio mayor que cero.');
  });

  it('sin datos JSON también lo pide', async () => {
    const vendedor = await comoVendedor();
    expect((await vendedor.crudo('PUT', `/articulos/${await idArticulo('302')}/precio`, { cuerpo: '' })).status).toBe(400);
  });

  it('un artículo dado de baja o inexistente da 404', async () => {
    const vendedor = await comoVendedor();
    const id = await idArticulo('303');
    await sql('UPDATE articulos SET activo = FALSE WHERE id = $1', [id]);
    const r = await vendedor.put(`/articulos/${id}/precio`, { precio: 100 });
    expect(r.status).toBe(404);
    expect(r.datos.error).toBe('Ese artículo no existe.');
    await sql('UPDATE articulos SET activo = TRUE WHERE id = $1', [id]);
  });
});

describe('GET /articulos/:id/precios (historial)', () => {
  it('el administrador ve costos y precios; el vendedor sólo los cambios de precio', async () => {
    const id = await idArticulo('203');
    const admin = await (await comoAdmin()).get(`/articulos/${id}/precios`);
    expect(admin.datos[0]).toMatchObject({ origen: 'por Excel', costo_antes: 4450, costo_despues: 4750, precio_antes: 8900, precio_despues: 9500, quien: 'Oscar' });
    await sql(
      "INSERT INTO historial_precios (articulo_id, origen, costo_antes, costo_despues, precio_antes, precio_despues, fecha) VALUES ($1, 'por Excel', 4750, 4800, 9500, 9500, now())",
      [id],
    );
    const vendedor = await (await comoVendedor()).get(`/articulos/${id}/precios`);
    expect(vendedor.datos).toHaveLength(2);
    expect(vendedor.datos[0]).toEqual({ fecha: expect.any(String), origen: 'por Excel', precio_antes: 8900, precio_despues: 9500, quien: 'Oscar' });
  });
});
