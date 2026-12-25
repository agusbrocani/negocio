import { describe, expect, it } from 'vitest';
import { articulo, comoAdmin, comoVendedor, idArticulo, sql, ultimoCambio, unaFila, usarApi } from './ayuda/api.js';

usarApi();

// Vende un ítem no cargado y devuelve el id del renglón pendiente.
async function vendidoSinCargar(descripcion: string, cantidad = 1, precio = 5000) {
  const vendedor = await comoVendedor();
  const r = await vendedor.post('/ventas', { items: [{ articulo_id: null, descripcion, cantidad, precio }], pagos: [{ medio: 'Efectivo', monto: cantidad * precio }] });
  return (await unaFila<{ id: number }>('SELECT id FROM venta_items WHERE venta_id = $1', [r.datos.id])).id;
}

const renglon = (id: number) => unaFila('SELECT * FROM venta_items WHERE id = $1', [id]);

describe('GET /no-cargados', () => {
  it('lista los ítems vendidos sin estar cargados, sin los regularizados ni los de ventas anuladas', async () => {
    const admin = await comoAdmin();
    const r = await admin.get('/no-cargados');
    expect(r.datos.map((i: { descripcion: string }) => i.descripcion)).toEqual(['cerradura para portón', 'funda para llave', 'manija de aluminio']);
    expect(r.datos[0]).toMatchObject({ cantidad: 1, precio: 32000, vendio: 'Vendedor de ejemplo' });
    const id = await vendidoSinCargar('para anular');
    const venta = (await renglon(id)).venta_id;
    await admin.post(`/ventas/${venta}/anular`, { motivo: 'x' });
    expect((await admin.get('/no-cargados')).datos.map((i: { descripcion: string }) => i.descripcion)).not.toContain('para anular');
  });

  it('el vendedor no puede verlos', async () => {
    expect((await (await comoVendedor()).get('/no-cargados')).status).toBe(403);
  });
});

describe('vincular a un artículo', () => {
  it('lo vincula, descuenta el stock de lo vendido y toma el costo del artículo', async () => {
    const admin = await comoAdmin();
    const id = await vendidoSinCargar('candadito', 2, 9000);
    const stock = (await articulo('203')).stock;
    const r = await admin.post(`/no-cargados/${id}/vincular`, { articulo_id: await idArticulo('203') });
    expect(r.datos).toEqual({ mensaje: 'Ítem regularizado' });
    expect((await articulo('203')).stock).toBe(stock - 2);
    expect(await renglon(id)).toMatchObject({ articulo_id: await idArticulo('203'), costo: 4750, stock_articulo_id: await idArticulo('203'), regularizacion: 'Vinculado a un artículo' });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Ítems no cargados', descripcion: 'Vinculó "candadito" a Candado 40 mm' });
  });

  it('pide el artículo, que tiene que existir y estar activo', async () => {
    const admin = await comoAdmin();
    const id = await vendidoSinCargar('algo');
    for (const datos of [{}, { articulo_id: 'x' }, { articulo_id: 0 }]) {
      const r = await admin.post(`/no-cargados/${id}/vincular`, datos);
      expect(r.status).toBe(400);
      expect(r.datos.error).toBe('Elegí el artículo.');
    }
    expect((await admin.crudo('POST', `/no-cargados/${id}/vincular`, { cuerpo: '' })).status).toBe(400);
    const no = await admin.post(`/no-cargados/${id}/vincular`, { articulo_id: 999999 });
    expect(no.status).toBe(404);
    expect(no.datos.error).toBe('Ese artículo no existe.');
  });

  it('un ítem ya regularizado no se vuelve a regularizar', async () => {
    const admin = await comoAdmin();
    const id = await vendidoSinCargar('algo');
    await admin.post(`/no-cargados/${id}/unico`, {});
    const r = await admin.post(`/no-cargados/${id}/vincular`, { articulo_id: await idArticulo('203') });
    expect(r.status).toBe(409);
    expect(r.datos.error).toBe('Ese ítem ya no está pendiente de regularizar.');
  });
});

describe('crear el artículo', () => {
  it('crea el artículo con el stock de hoy y le vincula el ítem', async () => {
    const admin = await comoAdmin();
    const id = await vendidoSinCargar('manija de bronce');
    const r = await admin.post(`/no-cargados/${id}/crear`, {
      nombre: 'Manija de bronce',
      tipo: 'Producto',
      codigo: `M-${Date.now()}`,
      codigo_barras: null,
      boton: false,
      costo: 3000,
      ganancia: 100,
      precio: 6000,
      stock: 4,
      minimo: 1,
      descuenta_de_id: null,
      proveedores: [],
    });
    expect(r.datos).toEqual({ mensaje: 'Ítem regularizado' });
    const nuevo = await unaFila('SELECT id, stock FROM articulos WHERE nombre = $1', ['Manija de bronce']);
    expect(nuevo.stock).toBe(4);
    expect(await renglon(id)).toMatchObject({ articulo_id: nuevo.id, stock_articulo_id: nuevo.id, costo: 3000, regularizacion: 'Se creó el artículo' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Creó Manija de bronce a partir de "manija de bronce"' });
  });

  it('no mueve el stock al crearlo, pero si después se anula la venta, el stock vuelve', async () => {
    const admin = await comoAdmin();
    const id = await vendidoSinCargar('picaporte doble balancín', 2);
    await admin.post(`/no-cargados/${id}/crear`, {
      nombre: 'Picaporte doble balancín',
      tipo: 'Producto',
      codigo: `P-${Date.now()}`,
      codigo_barras: null,
      boton: false,
      costo: 2000,
      ganancia: 100,
      precio: 4000,
      stock: 5,
      minimo: 0,
      descuenta_de_id: null,
      proveedores: [],
    });
    const nuevo = await unaFila<{ id: number }>('SELECT id FROM articulos WHERE nombre = $1', ['Picaporte doble balancín']);
    expect((await unaFila('SELECT stock FROM articulos WHERE id = $1', [nuevo.id])).stock).toBe(5);

    const { venta_id } = await renglon(id);
    expect((await admin.post(`/ventas/${venta_id}/anular`, { motivo: 'Se equivocó de artículo' })).status).toBe(200);
    expect((await unaFila('SELECT stock FROM articulos WHERE id = $1', [nuevo.id])).stock).toBe(7);
  });

  it('valida el artículo', async () => {
    const admin = await comoAdmin();
    const id = await vendidoSinCargar('algo');
    expect((await admin.post(`/no-cargados/${id}/crear`, { nombre: '' })).status).toBe(400);
  });
});

describe('fue algo único', () => {
  it('lo marca como algo único con el costo que se diga, o sin costo', async () => {
    const admin = await comoAdmin();
    const conCosto = await vendidoSinCargar('arreglo raro');
    expect((await admin.post(`/no-cargados/${conCosto}/unico`, { costo: '1500' })).datos).toEqual({ mensaje: 'Ítem regularizado' });
    expect(await renglon(conCosto)).toMatchObject({ costo: 1500, regularizacion: 'Fue algo único' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Marcó "arreglo raro" como algo único' });
    for (const costo of [null, undefined, '']) {
      const id = await vendidoSinCargar('sin costo');
      expect((await admin.post(`/no-cargados/${id}/unico`, { costo })).status).toBe(200);
      expect((await renglon(id)).costo).toBeNull();
    }
    const sinCuerpo = await vendidoSinCargar('sin cuerpo');
    expect((await admin.crudo('POST', `/no-cargados/${sinCuerpo}/unico`, { cuerpo: '' })).status).toBe(200);
  });

  it('un costo negativo o que no es número no es válido', async () => {
    const admin = await comoAdmin();
    const id = await vendidoSinCargar('algo');
    for (const costo of [-1, 'abc']) {
      const r = await admin.post(`/no-cargados/${id}/unico`, { costo });
      expect(r.status).toBe(400);
      expect(r.datos.error).toBe('El costo no es válido.');
    }
  });

  it('el renglón de una venta anulada ya no está pendiente', async () => {
    const admin = await comoAdmin();
    const id = await vendidoSinCargar('algo');
    await sql('UPDATE ventas SET anulada_en = now() WHERE id = (SELECT venta_id FROM venta_items WHERE id = $1)', [id]);
    expect((await admin.post(`/no-cargados/${id}/unico`, {})).status).toBe(409);
  });
});
