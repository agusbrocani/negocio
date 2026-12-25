import { describe, expect, it } from 'vitest';
import { anotar, anotarPrecio, TIPOS_CAMBIO } from '../src/auditoria.js';
import { pool } from '../src/db.js';
import { articuloDeStock, costoDeVenta, moverStock } from '../src/stock.js';
import { ADMIN, articulo, idArticulo, idUsuario, sql, ultimoCambio, unaFila } from './ayuda/api.js';

describe('anotar', () => {
  it('guarda el cambio con quién lo hizo y lo que no se dice queda vacío', async () => {
    const admin = await idUsuario(ADMIN);
    await anotar(pool, admin, { tipo: 'Stock', descripcion: 'Contó el stock' });
    expect(await ultimoCambio()).toMatchObject({
      usuario_id: admin,
      tipo: 'Stock',
      descripcion: 'Contó el stock',
      antes: null,
      despues: null,
      entidad: null,
      entidad_id: null,
    });
  });

  it('guarda el antes, el después y a qué se refiere', async () => {
    await anotar(pool, null, { tipo: 'Precios', descripcion: 'Cambió', antes: '$1', despues: '$2', entidad: 'articulo', entidadId: 9 });
    expect(await ultimoCambio()).toMatchObject({ usuario_id: null, antes: '$1', despues: '$2', entidad: 'articulo', entidad_id: 9 });
  });

  it('los tipos de cambio son los que se filtran en el Registro de Cambios', () => {
    expect(TIPOS_CAMBIO).toContain('Ventas anuladas');
    expect(TIPOS_CAMBIO).toContain('Inicios de sesión');
    expect(TIPOS_CAMBIO).toHaveLength(12);
  });
});

describe('anotarPrecio', () => {
  const contar = async (id: number) => (await unaFila<{ n: number }>('SELECT COUNT(*) AS n FROM historial_precios WHERE articulo_id = $1', [id])).n;

  it('anota en el historial cuando cambia el costo o el precio', async () => {
    const id = await idArticulo('302');
    const antes = await contar(id);
    const primera = await anotarPrecio(pool, null, id, 'a mano', { costo: 1500, precio: 3000 }, { costo: 1500, precio: 3200 });
    const segunda = await anotarPrecio(pool, null, id, 'por Excel', { costo: 1500, precio: 3200 }, { costo: 1600, precio: 3200 });
    expect(await contar(id)).toBe(antes + 2);
    // Devuelve la fila que anotó.
    const [ultimo] = await sql('SELECT * FROM historial_precios WHERE articulo_id = $1 ORDER BY id DESC LIMIT 1', [id]);
    expect(ultimo).toMatchObject({ id: segunda, origen: 'por Excel', costo_antes: 1500, costo_despues: 1600, precio_antes: 3200, precio_despues: 3200 });
    expect(segunda).toBe(primera! + 1);
  });

  it('no anota nada si no cambió nada', async () => {
    const id = await idArticulo('302');
    const antes = await contar(id);
    expect(await anotarPrecio(pool, null, id, 'a mano', { costo: null, precio: 10 }, { costo: null, precio: 10 })).toBeNull();
    expect(await contar(id)).toBe(antes);
  });
});

describe('articuloDeStock', () => {
  it('un producto descuenta de sí mismo, una copia de su llave virgen y un servicio de ninguno', async () => {
    expect(await articuloDeStock(pool, await idArticulo('201'))).toBe(await idArticulo('201'));
    expect(await articuloDeStock(pool, await idArticulo('101'))).toBe(await idArticulo('501'));
    expect(await articuloDeStock(pool, await idArticulo('401'))).toBeNull();
  });

  it('un artículo que no existe no descuenta de ninguno', async () => {
    expect(await articuloDeStock(pool, 999_999)).toBeNull();
  });
});

describe('moverStock', () => {
  it('suma o resta al stock', async () => {
    const id = await idArticulo('204');
    const { stock } = await articulo('204');
    await moverStock(pool, id, -2);
    expect((await articulo('204')).stock).toBe(stock - 2);
    await moverStock(pool, id, 2);
    expect((await articulo('204')).stock).toBe(stock);
  });

  it('sin artículo o sin cantidad no hace nada', async () => {
    const { stock } = await articulo('204');
    await moverStock(pool, null, 5);
    await moverStock(pool, await idArticulo('204'), 0);
    expect((await articulo('204')).stock).toBe(stock);
  });
});

describe('costoDeVenta', () => {
  it('usa el costo propio si lo tiene', async () => {
    expect(await costoDeVenta(pool, await idArticulo('201'))).toBe(14000);
  });

  it('una copia sin costo propio toma el de la llave virgen', async () => {
    const r = await unaFila<{ id: number }>(
      "INSERT INTO articulos (nombre, tipo, descuenta_de_id) VALUES ('Copia sin costo', 'Producto', $1) RETURNING id",
      [await idArticulo('502')],
    );
    expect(await costoDeVenta(pool, r.id)).toBe(450);
  });

  it('un servicio sin costo es todo ganancia y un producto sin costo queda sin costo', async () => {
    expect(await costoDeVenta(pool, await idArticulo('401'))).toBe(0);
    const p = await unaFila<{ id: number }>("INSERT INTO articulos (nombre, tipo) VALUES ('Producto sin costo', 'Producto') RETURNING id");
    expect(await costoDeVenta(pool, p.id)).toBeNull();
  });

  it('un artículo que no existe no tiene costo', async () => {
    expect(await costoDeVenta(pool, 999_999)).toBeNull();
  });
});
