import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { numeroDe } from '../src/rutas/importaciones.js';
import { articulo, comoAdmin, idArticulo, idProveedor, MAYORISTA, REPUESTOS, sql, ultimoCambio, unaFila, usarApi, type Cliente } from './ayuda/api.js';

usarApi();

// Una celda con el error #NULL! llega como null: se toma como vacía.
const ERROR_NULL = Symbol('#NULL!');

function excel(filas: unknown[][]): Blob {
  const libro = XLSX.utils.book_new();
  const hoja = XLSX.utils.aoa_to_sheet(filas.map((f) => f.map((c) => (c === ERROR_NULL ? '' : c))));
  filas.forEach((f, r) =>
    f.forEach((c, col) => {
      if (c === ERROR_NULL) hoja[XLSX.utils.encode_cell({ r, c: col })] = { t: 'e', v: 0 };
    }),
  );
  XLSX.utils.book_append_sheet(libro, hoja, 'Lista');
  return new Blob([XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' })]);
}

function formulario(archivo: Blob | null, campos: Record<string, string | number> = {}, nombre = 'lista.xlsx') {
  const f = new FormData();
  if (archivo) f.append('archivo', archivo, nombre);
  for (const [k, v] of Object.entries(campos)) f.append(k, String(v));
  return f;
}

const LISTA = [
  ['Lista de precios — diciembre'],
  [],
  ['Código', 'Descripción', 'Precio', 'Precio'],
  ['LV-DP', 'Llave doble paleta', 700, 1],
  ['ce-01', 'Cerradura embutir', '$ 15.000,50', 1],
  ['XX-99', 'No la vendemos', 100, 1],
  ['CA-40', 'Candado', 'consultar', 1],
  ['CJ-10', 'Cerrojo', 0, 1],
  ['', 'Fila sin código', 50, 1],
  ['LV-DP', 'Repetida', 800, 1],
  ['LV-YA', 'Llave yale (igual que antes)', 450, 1],
];

async function importar(admin: Cliente, filas: unknown[][], proveedor = MAYORISTA, nombre = 'lista.xlsx') {
  return admin.subir('/importaciones', formulario(excel(filas), { proveedor_id: await idProveedor(proveedor), col_codigo: 0, col_descripcion: 1, col_costo: 2 }, nombre));
}

describe('numeroDe', () => {
  it.each([
    [4750, 4750],
    ['4750', 4750],
    ['4.750', 4750],
    ['4.750,50', 4750.5],
    ['$ 4750.5', 4750.5],
    ['4,750.50', 4750.5],
    ['ARS 1.000', 1000],
    ['12,5', 12.5],
    ['1,234', 1234],
    ['1.5', 1.5],
  ])('entiende %j como %d', (v, n) => {
    expect(numeroDe(v)).toBe(n);
  });

  it.each([[''], ['  '], [null], [undefined], ['consultar'], [Number.NaN], [Number.POSITIVE_INFINITY]])('%j no es un número', (v) => {
    expect(numeroDe(v)).toBeNull();
  });
});

describe('POST /importaciones/columnas', () => {
  it('encuentra el encabezado debajo del título, nombra las columnas sin nombre o repetidas y muestra una muestra', async () => {
    const admin = await comoAdmin();
    const filas = [['Lista vieja'], ['Código', '', 'Costo', 'Costo'], ['A1', 'Uno', 10, 11, 'nota'], ['A2', 'Dos', 20, 21], [], ['A3', 'Tres', 30, 31]];
    const r = await admin.subir('/importaciones/columnas', formulario(excel(filas)));
    expect(r.status).toBe(200);
    expect(r.datos).toEqual({
      columnas: ['Código', 'Columna 2', 'Costo', 'Costo (2)', 'Columna 5'],
      filas: 3,
      muestra: [
        ['A1', 'Uno', '10', '11', 'nota'],
        ['A2', 'Dos', '20', '21', ''],
        ['A3', 'Tres', '30', '31', ''],
      ],
    });
  });

  it('una celda con error se muestra vacía', async () => {
    const r = await (await comoAdmin()).subir('/importaciones/columnas', formulario(excel([['Código', ERROR_NULL, 'Costo'], ['A1', ERROR_NULL, 10]])));
    expect(r.datos).toMatchObject({ columnas: ['Código', 'Columna 2', 'Costo'], muestra: [['A1', '', '10']] });
  });

  it('pide el archivo', async () => {
    const r = await (await comoAdmin()).subir('/importaciones/columnas', formulario(null));
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe('Elegí el archivo Excel.');
  });

  it('un archivo que no es un Excel, o que no tiene un encabezado, no se puede leer', async () => {
    const admin = await comoAdmin();
    const zipRoto = new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(40).fill(7)])]);
    const sinEncabezado = excel([['sólo una columna'], ['y otra fila']]);
    for (const archivo of [zipRoto, sinEncabezado]) {
      const r = await admin.subir('/importaciones/columnas', formulario(archivo));
      expect(r.status).toBe(400);
      expect(r.datos.error).toBe('No se pudo leer el archivo. Tiene que ser un Excel.');
    }
  });
});

describe('POST /importaciones (Importar Lista de Precios)', () => {
  it('actualiza costos y precios con la ganancia del artículo, y explica lo que no usó', async () => {
    const admin = await comoAdmin();
    const r = await importar(admin, LISTA, MAYORISTA, 'diciembre.xlsx');
    expect(r.status).toBe(201);
    expect(r.datos.mensaje).toBe('Lista importada');
    expect(r.datos.cambios).toEqual([
      { articulo_id: await idArticulo('501'), nombre: 'Llave virgen doble paleta', codigo: 'LV-DP', costo_antes: 600, costo_despues: 700, precio_antes: 1200, precio_despues: 1400 },
      { articulo_id: await idArticulo('201'), nombre: 'Cerradura de embutir', codigo: 'CE-01', costo_antes: 14000, costo_despues: 15000.5, precio_antes: 28000, precio_despues: 30001 },
    ]);
    expect(r.datos.noUsados).toEqual([
      { fila: 6, codigo: 'XX-99', descripcion: 'No la vendemos', motivo: 'No está en el catálogo' },
      { fila: 7, codigo: 'CA-40', descripcion: 'Candado', motivo: 'El costo no es válido' },
      { fila: 8, codigo: 'CJ-10', descripcion: 'Cerrojo', motivo: 'El costo no es válido' },
    ]);
    expect(await articulo('501')).toMatchObject({ costo: 700, precio: 1400 });
    expect(await articulo('502')).toMatchObject({ costo: 450, precio: 900 });
    const [h] = await sql("SELECT origen, costo_antes, costo_despues FROM historial_precios WHERE articulo_id = $1 ORDER BY id DESC LIMIT 1", [await idArticulo('501')]);
    expect(h).toEqual({ origen: 'por Excel', costo_antes: 600, costo_despues: 700 });
    expect(await unaFila('SELECT columna_codigo, columna_descripcion, columna_costo FROM proveedores WHERE nombre = $1', [MAYORISTA])).toEqual({
      columna_codigo: 'Código',
      columna_descripcion: 'Descripción',
      columna_costo: 'Precio',
    });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Precios', descripcion: `Importó la lista de ${MAYORISTA}`, despues: '2 precios', entidad_id: r.datos.id });
    expect((await unaFila('SELECT archivo FROM importaciones WHERE id = $1', [r.datos.id])).archivo).toBe('diciembre.xlsx');
    await admin.post(`/importaciones/${r.datos.id}/deshacer`);
  });

  it('cada cambio queda vinculado a su fila del historial, y cada fila que no usó se guarda aparte', async () => {
    const admin = await comoAdmin();
    const r = await importar(admin, LISTA, MAYORISTA, 'diciembre.xlsx');
    expect(
      await sql(
        `SELECT h.articulo_id, a.nombre, ap.codigo, h.costo_antes, h.costo_despues, h.precio_antes, h.precio_despues
           FROM importacion_cambios ic JOIN historial_precios h ON h.id = ic.historial_id JOIN articulos a ON a.id = h.articulo_id
           JOIN importaciones i ON i.id = ic.importacion_id
           JOIN articulo_proveedor ap ON ap.articulo_id = h.articulo_id AND ap.proveedor_id = i.proveedor_id
          WHERE ic.importacion_id = $1 AND h.origen = 'por Excel' AND h.fecha = i.fecha ORDER BY ic.historial_id`,
        [r.datos.id],
      ),
    ).toEqual(r.datos.cambios);
    expect(await sql('SELECT fila, codigo, descripcion, motivo FROM importacion_no_usados WHERE importacion_id = $1 ORDER BY fila', [r.datos.id])).toEqual(r.datos.noUsados);
    // Las filas de deshacerla no son de la importación.
    await admin.post(`/importaciones/${r.datos.id}/deshacer`);
    expect(await sql('SELECT COUNT(*) AS n FROM importacion_cambios WHERE importacion_id = $1', [r.datos.id])).toEqual([{ n: 2 }]);
  });

  it('guarda hasta 1000 filas que no usó', async () => {
    const admin = await comoAdmin();
    const filas = [['Código', 'Nombre', 'Costo'], ['LV-CH', 'China', 530], ...Array.from({ length: 1001 }, (_, i) => [`NO-${i}`, 'No está', 10])];
    const r = await importar(admin, filas);
    expect(r.datos.noUsados).toHaveLength(1001);
    expect(await sql('SELECT COUNT(*) AS n, MAX(fila) AS ultima FROM importacion_no_usados WHERE importacion_id = $1', [r.datos.id])).toEqual([{ n: 1000, ultima: 1002 }]);
    expect((await admin.get('/importaciones/ultima')).datos.no_usados).toBe(1000);
    await admin.post(`/importaciones/${r.datos.id}/deshacer`);
  });

  it('sin ganancia en el artículo usa la del proveedor; sin ninguna, o con el precio "A definir", sólo cambia el costo', async () => {
    const admin = await comoAdmin();
    const repuestos = await idProveedor(REPUESTOS);
    await sql('UPDATE proveedores SET ganancia = 50 WHERE id = $1', [repuestos]);
    await sql("UPDATE articulos SET ganancia = NULL WHERE codigo IN ('301', '302')");
    await sql("UPDATE articulos SET precio = NULL WHERE codigo = '303'");
    const r = await importar(admin, [
      ['Código', 'Nombre', 'Costo'],
      ['RC-2210', 'Carcasa', 10000],
      ['LC-0480', 'Llave codificada', 18000],
    ], REPUESTOS);
    expect(r.datos.cambios.map((c: { codigo: string; precio_despues: number | null }) => [c.codigo, c.precio_despues])).toEqual([
      ['RC-2210', 15000],
      ['LC-0480', null],
    ]);
    expect(r.datos.cambios.at(-1)).toMatchObject({ costo_despues: 18000, precio_antes: null });
    await sql('UPDATE proveedores SET ganancia = NULL WHERE id = $1', [repuestos]);
    const sinGanancia = await importar(admin, [
      ['Código', 'Nombre', 'Costo'],
      ['CR-2032', 'Pila', 1600],
    ], REPUESTOS);
    expect(sinGanancia.datos.cambios).toEqual([expect.objectContaining({ costo_despues: 1600, precio_antes: 3000, precio_despues: 3000 })]);
    expect(await ultimoCambio()).toMatchObject({ despues: '1 precio' });
  });

  it('una celda con error en el código saltea la fila, y en la descripción la deja vacía', async () => {
    const admin = await comoAdmin();
    const r = await importar(admin, [
      ['Código', 'Nombre', 'Costo'],
      [ERROR_NULL, 'Sin código', 10],
      ['ZZ-2', ERROR_NULL, 10],
      ['LV-CH', 'China', 510],
    ]);
    expect(r.datos.noUsados).toEqual([{ fila: 3, codigo: 'ZZ-2', descripcion: '', motivo: 'No está en el catálogo' }]);
    await admin.post(`/importaciones/${r.datos.id}/deshacer`);
  });

  it('si ningún código coincide, no importa nada y muestra las filas', async () => {
    const admin = await comoAdmin();
    const r = await importar(admin, [
      ['Código', 'Nombre', 'Costo'],
      ['ZZ-1', 'Otra cosa', 100],
    ]);
    expect(r.status).toBe(400);
    expect(r.datos).toEqual({ error: 'Ningún código coincide. Revisá las columnas.', noUsados: [{ fila: 2, codigo: 'ZZ-1', descripcion: 'Otra cosa', motivo: 'No está en el catálogo' }] });
  });

  it('pide el proveedor, el archivo y las tres columnas', async () => {
    const admin = await comoAdmin();
    const mayorista = await idProveedor(MAYORISTA);
    const archivo = excel(LISTA);
    expect((await admin.subir('/importaciones', formulario(archivo, { col_codigo: 0, col_descripcion: 1, col_costo: 2 }))).status).toBe(404);
    expect((await admin.subir('/importaciones', formulario(null, { proveedor_id: mayorista }))).datos.error).toBe('Elegí el archivo Excel.');
    const columnasMal: Record<string, string | number>[] = [
      { col_codigo: 0, col_descripcion: 1 },
      { col_codigo: 0, col_descripcion: 1, col_costo: 9 },
      { col_codigo: -1, col_descripcion: 1, col_costo: 2 },
      { col_codigo: 'a', col_descripcion: 1, col_costo: 2 },
    ];
    for (const columnas of columnasMal) {
      const r = await admin.subir('/importaciones', formulario(archivo, { proveedor_id: mayorista, ...columnas }));
      expect(r.status).toBe(400);
      expect(r.datos.error).toBe('Elegí las columnas del código, la descripción y el costo.');
    }
  });

  it('un proveedor dado de baja o que no existe no puede importar', async () => {
    const admin = await comoAdmin();
    const { datos } = await admin.post('/proveedores', { nombre: 'De baja', forma_pedido: 'Mail', telefono: '', mail: '', ganancia: null });
    await admin.post(`/proveedores/${datos.id}/baja`);
    for (const id of [datos.id, 999999]) {
      const r = await admin.subir('/importaciones', formulario(excel(LISTA), { proveedor_id: id, col_codigo: 0, col_descripcion: 1, col_costo: 2 }));
      expect(r.status).toBe(404);
      expect(r.datos.error).toBe('Ese proveedor no existe o está dado de baja.');
    }
  });
});

describe('última importación y deshacer', () => {
  it('sin importaciones no hay última ni nada que deshacer', async () => {
    const admin = await comoAdmin();
    await sql('UPDATE importaciones SET deshecha_en = now() WHERE deshecha_en IS NULL');
    expect((await admin.get('/importaciones/ultima')).datos).toBeNull();
    const r = await admin.post('/importaciones/1/deshacer');
    expect(r.status).toBe(409);
    expect(r.datos.error).toBe('Sólo se puede deshacer la última importación.');
  });

  it('muestra la última y al deshacerla cada artículo vuelve a su costo y precio anteriores', async () => {
    const admin = await comoAdmin();
    const primera = await importar(admin, [['Código', 'Nombre', 'Costo'], ['LV-CH', 'China', 550]]);
    const segunda = await importar(admin, [['Código', 'Nombre', 'Costo'], ['LV-CH', 'China', 600], ['CI-60', 'Cilindro', 8000], ['NADA', 'x', 1]]);
    const ultima = await admin.get('/importaciones/ultima');
    expect(ultima.datos).toMatchObject({ id: segunda.datos.id, archivo: 'lista.xlsx', proveedor: MAYORISTA, quien: 'Oscar', no_usados: 1 });
    expect(ultima.datos.cambios).toEqual(segunda.datos.cambios);
    expect(ultima.datos.cambios).toHaveLength(2);

    const vieja = await admin.post(`/importaciones/${primera.datos.id}/deshacer`);
    expect(vieja.status).toBe(409);

    expect((await admin.post(`/importaciones/${segunda.datos.id}/deshacer`)).datos).toEqual({ mensaje: 'Importación deshecha' });
    expect(await articulo('504')).toMatchObject({ costo: 550, precio: 1100 });
    expect(await articulo('202')).toMatchObject({ costo: 7500, precio: 15000 });
    const [h] = await sql('SELECT origen FROM historial_precios WHERE articulo_id = $1 ORDER BY id DESC LIMIT 1', [await idArticulo('202')]);
    expect(h).toEqual({ origen: 'al deshacer una importación' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: `Deshizo la importación de la lista de ${MAYORISTA}`, antes: '2 precios', despues: 'Precios anteriores' });
    // Ahora la última vuelve a ser la primera, y se puede deshacer.
    expect((await admin.get('/importaciones/ultima')).datos.id).toBe(primera.datos.id);
    await admin.post(`/importaciones/${primera.datos.id}/deshacer`);
    expect(await articulo('504')).toMatchObject({ costo: 500, precio: 1000 });
  });

  it('si un artículo de la importación ya no existe, deshace el resto igual', async () => {
    const admin = await comoAdmin();
    const mayorista = await idProveedor(MAYORISTA);
    const creado = await admin.post('/articulos', {
      nombre: 'Para borrar',
      tipo: 'Producto',
      codigo: null,
      codigo_barras: null,
      boton: false,
      costo: 100,
      ganancia: 100,
      precio: 200,
      stock: 0,
      minimo: 0,
      descuenta_de_id: null,
      proveedores: [{ proveedor_id: mayorista, codigo: 'BORRAR-1' }],
    });
    const imp = await importar(admin, [['Código', 'Nombre', 'Costo'], ['BORRAR-1', 'x', 150], ['LV-CH', 'China', 520]]);
    await sql('DELETE FROM articulos WHERE id = $1', [creado.datos.id]);
    expect((await admin.post(`/importaciones/${imp.datos.id}/deshacer`)).status).toBe(200);
    expect(await articulo('504')).toMatchObject({ costo: 500 });
  });
});
