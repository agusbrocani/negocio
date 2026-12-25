import { describe, expect, it } from 'vitest';
import { articulo, comoAdmin, comoVendedor, idArticulo, idProveedor, MAYORISTA, REPUESTOS, sql, ultimoCambio, unaFila, usarApi } from './ayuda/api.js';

usarApi();

async function ordenNueva(items: [string, number][], proveedor = MAYORISTA) {
  const vendedor = await comoVendedor();
  const r = await vendedor.post('/ordenes', {
    proveedor_id: await idProveedor(proveedor),
    items: await Promise.all(items.map(async ([codigo, cantidad]) => ({ articulo_id: await idArticulo(codigo), cantidad }))),
  });
  expect(r.status, JSON.stringify(r.datos)).toBe(201);
  return { vendedor, id: r.datos.id as number };
}

const itemsDe = (id: number) => sql('SELECT a.codigo, oi.codigo AS codigo_proveedor, oi.pedida, oi.recibida, oi.costo FROM orden_items oi JOIN articulos a ON a.id = oi.articulo_id WHERE orden_id = $1 ORDER BY a.codigo', [id]);

describe('GET /ordenes', () => {
  it('lista las órdenes, primero las pendientes, con lo que falta recibir y el total estimado, y cuenta los faltantes', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.get('/ordenes');
    expect(r.datos.faltantes).toBe(3);
    expect(r.datos.ordenes.map((o: { estado: string }) => o.estado)).toEqual(['PENDIENTE', 'PENDIENTE', 'RECIBIDA']);
    expect(r.datos.ordenes.find((o: { proveedor: string }) => o.proveedor === REPUESTOS)).toMatchObject({
      pidio: 'Vendedor de ejemplo',
      falta_recibir: 3,
      total_estimado: 4 * 9000 + 10 * 1500 + 4 * 17500,
    });
  });
});

describe('GET /ordenes/faltantes', () => {
  it('sugiere reponer hasta el doble del mínimo, contando lo que ya está pedido', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.get(`/ordenes/faltantes?proveedor_id=${await idProveedor(MAYORISTA)}`);
    expect(r.datos.map((f: { codigo: string; stock: number; minimo: number; ya_pedido: number; sugerida: number }) => [f.codigo, f.stock, f.minimo, f.ya_pedido, f.sugerida])).toEqual([
      ['CA-40', 0, 6, 0, 12],
      ['CJ-10', 5, 8, 0, 11],
      ['LV-CA', 12, 20, 0, 28],
    ]);
  });

  it('lo ya pedido hace que algo deje de faltar, o baja la cantidad sugerida', async () => {
    const { vendedor } = await ordenNueva([['204', 1]]);
    const r = await vendedor.get(`/ordenes/faltantes?proveedor_id=${await idProveedor(MAYORISTA)}`);
    expect(r.datos.find((f: { codigo: string }) => f.codigo === 'CJ-10')).toMatchObject({ ya_pedido: 1, sugerida: 10 });
    await sql("UPDATE orden_items SET pedida = 20 WHERE articulo_id = (SELECT id FROM articulos WHERE codigo = '204')");
    const despues = await vendedor.get(`/ordenes/faltantes?proveedor_id=${await idProveedor(MAYORISTA)}`);
    expect(despues.datos.map((f: { codigo: string }) => f.codigo)).not.toContain('CJ-10');
  });

  it('pide el proveedor', async () => {
    expect((await (await comoVendedor()).get('/ordenes/faltantes')).status).toBe(404);
  });

  it('al vendedor no le manda el costo; al administrador, sí', async () => {
    const ruta = `/ordenes/faltantes?proveedor_id=${await idProveedor(MAYORISTA)}`;
    const vendedor = await (await comoVendedor()).get(ruta);
    expect(vendedor.datos.length).toBeGreaterThan(0);
    for (const f of vendedor.datos) expect(f).not.toHaveProperty('costo');
    const admin = await (await comoAdmin()).get(ruta);
    expect(admin.datos.find((f: { codigo: string }) => f.codigo === 'CA-40')).toMatchObject({ costo: 4750 });
  });
});

describe('GET /ordenes/:id', () => {
  it('muestra la orden con sus ítems y lo pedido en otras órdenes', async () => {
    const { vendedor, id } = await ordenNueva([['202', 2]]);
    const r = await vendedor.get(`/ordenes/${id}`);
    expect(r.datos).toMatchObject({ id, estado: 'PENDIENTE', proveedor: MAYORISTA, forma_pedido: 'WhatsApp', pidio: 'Vendedor de ejemplo' });
    // El cilindro ya tenía 6 pedidos en otra orden pendiente. El vendedor no recibe el costo.
    expect(r.datos.items).toEqual([
      { articulo_id: await idArticulo('202'), nombre: 'Cilindro', codigo: 'CI-60', pedida: 2, recibida: 0, stock: 9, minimo: 10, ya_pedido_otras: 6 },
    ]);
  });

  it('al administrador le muestra también el costo de cada ítem', async () => {
    const { id } = await ordenNueva([['202', 2]]);
    const r = await (await comoAdmin()).get(`/ordenes/${id}`);
    expect(r.datos.items).toEqual([expect.objectContaining({ codigo: 'CI-60', costo: 7500 })]);
  });

  it('una orden que no existe da 404', async () => {
    const r = await (await comoVendedor()).get('/ordenes/999999');
    expect(r.status).toBe(404);
    expect(r.datos.error).toBe('Esa orden no existe.');
  });
});

describe('POST /ordenes/total-estimado', () => {
  const pedir = async (items: [string, number][]) =>
    (await comoVendedor()).post('/ordenes/total-estimado', {
      items: await Promise.all(items.map(async ([codigo, cantidad]) => ({ articulo_id: await idArticulo(codigo), cantidad }))),
    });

  it('calcula el total con el costo de cada artículo, también de lo agregado a mano, y sólo devuelve el total', async () => {
    const r = await pedir([['203', 2], ['202', 3]]);
    expect(r.status).toBe(200);
    expect(r.datos).toEqual({ total: 2 * 4750 + 3 * 7500, sin_costo: false });
  });

  it('avisa si hay artículos sin costo cargado, y no cuenta los que van en cero', async () => {
    await sql("UPDATE articulos SET costo = NULL WHERE codigo = '301'");
    expect((await pedir([['202', 1], ['301', 2]])).datos).toEqual({ total: 7500, sin_costo: true });
    expect((await pedir([['202', 1], ['301', 0]])).datos).toEqual({ total: 7500, sin_costo: false });
    await sql("UPDATE articulos SET costo = 9000 WHERE codigo = '301'");
  });

  it('sin artículos el total es cero, y las cantidades se validan', async () => {
    expect((await pedir([])).datos).toEqual({ total: 0, sin_costo: false });
    const mal = await pedir([['202', -1]]);
    expect(mal.status).toBe(400);
    expect(mal.datos.error).toBe('Las cantidades no pueden ser negativas.');
  });
});

describe('POST /ordenes', () => {
  it('crea la orden con el código del proveedor y el costo de ese momento; sin código de proveedor usa el propio', async () => {
    const { id } = await ordenNueva([
      ['203', 12],
      ['301', 0],
    ]);
    expect(await itemsDe(id)).toEqual([{ codigo: '203', codigo_proveedor: 'CA-40', pedida: 12, recibida: 0, costo: 4750 }]);
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Órdenes', descripcion: `Creó la orden Nº ${id} a ${MAYORISTA}`, despues: 'PENDIENTE' });
    const { id: otra } = await ordenNueva([['301', 1]]);
    expect(await itemsDe(otra)).toEqual([{ codigo: '301', codigo_proveedor: '301', pedida: 1, recibida: 0, costo: 9000 }]);
  });

  it('valida la orden', async () => {
    const vendedor = await comoVendedor();
    const mayorista = await idProveedor(MAYORISTA);
    const casos: [unknown, number, string][] = [
      [{ items: [] }, 400, 'Elegí el proveedor.'],
      [{ proveedor_id: null, items: [] }, 400, 'Elegí el proveedor.'],
      [{ proveedor_id: 1.5, items: [] }, 400, 'Elegí el proveedor.'],
      [{ proveedor_id: mayorista, items: [{ articulo_id: await idArticulo('203'), cantidad: 0 }] }, 400, 'Agregá al menos un artículo.'],
      [{ proveedor_id: mayorista, items: [{ articulo_id: 1, cantidad: 1.5 }] }, 400, 'Las cantidades tienen que ser números enteros.'],
      [{ proveedor_id: mayorista, items: [{ articulo_id: 1, cantidad: -1 }] }, 400, 'Las cantidades no pueden ser negativas.'],
      [{ proveedor_id: 999999, items: [{ articulo_id: await idArticulo('203'), cantidad: 1 }] }, 404, 'Ese proveedor no existe o está dado de baja.'],
      [
        { proveedor_id: mayorista, items: [{ articulo_id: await idArticulo('203'), cantidad: 1 }, { articulo_id: await idArticulo('203'), cantidad: 2 }] },
        400,
        'Hay un artículo repetido en la orden.',
      ],
      [{ proveedor_id: mayorista, items: [{ articulo_id: await idArticulo('401'), cantidad: 1 }] }, 404, 'Uno de los artículos no existe o no es un producto.'],
    ];
    for (const [datos, status, error] of casos) {
      const r = await vendedor.post('/ordenes', datos);
      expect(r.status, JSON.stringify(datos)).toBe(status);
      expect(r.datos.error).toBe(error);
    }
  });
});

describe('PUT /ordenes/:id', () => {
  it('cambia cantidades, quita los que quedan en cero y agrega nuevos', async () => {
    const { vendedor, id } = await ordenNueva([
      ['203', 5],
      ['204', 3],
    ]);
    const r = await vendedor.put(`/ordenes/${id}`, {
      items: [
        { articulo_id: await idArticulo('203'), cantidad: 8 },
        { articulo_id: await idArticulo('204'), cantidad: 0 },
        { articulo_id: await idArticulo('503'), cantidad: 20 },
        { articulo_id: await idArticulo('501'), cantidad: 0 },
      ],
    });
    expect(r.datos).toEqual({ id, mensaje: 'Orden guardada' });
    expect((await itemsDe(id)).map((i) => [i.codigo, i.pedida])).toEqual([
      ['203', 8],
      ['503', 20],
    ]);
    expect(await ultimoCambio()).toMatchObject({ descripcion: `Modificó la orden Nº ${id} a ${MAYORISTA}` });
  });

  it('no deja pedir menos de lo que ya llegó ni dejar la orden vacía', async () => {
    const { vendedor, id } = await ordenNueva([['203', 5]]);
    await vendedor.post(`/ordenes/${id}/recepcion`, { items: [{ articulo_id: await idArticulo('203'), cantidad: 2 }] });
    const menos = await vendedor.put(`/ordenes/${id}`, { items: [{ articulo_id: await idArticulo('203'), cantidad: 1 }] });
    expect(menos.status).toBe(400);
    expect(menos.datos.error).toBe('De Candado 40 mm ya llegaron 2: no se puede pedir menos.');
    const { id: otra } = await ordenNueva([['204', 1]]);
    const vacia = await vendedor.put(`/ordenes/${otra}`, { items: [] });
    expect(vacia.status).toBe(400);
    expect(vacia.datos.error).toBe('Agregá al menos un artículo.');
  });

  it('una orden cerrada o inexistente no se puede editar', async () => {
    const { vendedor, id } = await ordenNueva([['204', 1]]);
    await vendedor.post(`/ordenes/${id}/cancelar`);
    const cerrada = await vendedor.put(`/ordenes/${id}`, { items: [] });
    expect(cerrada.status).toBe(409);
    expect(cerrada.datos.error).toBe('Esa orden ya no está pendiente.');
    expect((await vendedor.put('/ordenes/999999', { items: [] })).status).toBe(404);
  });
});

describe('POST /ordenes/:id/cancelar', () => {
  it('cancela la orden pendiente y lo anota', async () => {
    const { vendedor, id } = await ordenNueva([['204', 1]]);
    expect((await vendedor.post(`/ordenes/${id}/cancelar`)).datos).toEqual({ mensaje: 'Orden cancelada' });
    expect(await unaFila('SELECT estado, cerrada_en IS NOT NULL AS cerrada FROM ordenes WHERE id = $1', [id])).toEqual({ estado: 'CANCELADA', cerrada: true });
    expect(await ultimoCambio()).toMatchObject({ antes: 'PENDIENTE', despues: 'CANCELADA' });
    expect((await vendedor.post(`/ordenes/${id}/cancelar`)).status).toBe(409);
  });
});

describe('POST /ordenes/:id/recepcion (Registrar Recepción)', () => {
  it('una recepción parcial suma al stock y la orden sigue pendiente con lo que falta', async () => {
    const { vendedor, id } = await ordenNueva([
      ['203', 5],
      ['204', 3],
    ]);
    const candados = (await articulo('203')).stock;
    const r = await vendedor.post(`/ordenes/${id}/recepcion`, {
      items: [
        { articulo_id: await idArticulo('203'), cantidad: 2 },
        { articulo_id: await idArticulo('204'), cantidad: 0 },
        { articulo_id: await idArticulo('501'), cantidad: 9 },
      ],
    });
    expect(r.datos).toEqual({
      estado: 'PENDIENTE',
      pendientes: [
        { nombre: 'Candado 40 mm', falta: 3 },
        { nombre: 'Cerrojo', falta: 3 },
      ],
      mensaje: 'Recepción registrada',
    });
    expect((await articulo('203')).stock).toBe(candados + 2);
    expect(await ultimoCambio()).toMatchObject({ descripcion: `Registró la recepción de la orden Nº ${id} de ${MAYORISTA}: 2 unidades`, despues: 'PENDIENTE' });
  });

  it('cuando llega todo, la orden queda RECIBIDA', async () => {
    const { vendedor, id } = await ordenNueva([['203', 5]]);
    const r = await vendedor.post(`/ordenes/${id}/recepcion`, { items: [{ articulo_id: await idArticulo('203'), cantidad: 5 }] });
    expect(r.datos).toEqual({ estado: 'RECIBIDA', pendientes: [], mensaje: 'Recepción registrada. La orden quedó RECIBIDA.' });
    expect(await ultimoCambio()).toMatchObject({ despues: 'RECIBIDA' });
  });

  it('"Ya no lo espero" cierra la orden aunque falte algo, con o sin lo que llegó ahora', async () => {
    const { vendedor, id } = await ordenNueva([['203', 5]]);
    const r = await vendedor.post(`/ordenes/${id}/recepcion`, { items: [{ articulo_id: await idArticulo('203'), cantidad: 1 }], cerrar: true });
    expect(r.datos).toEqual({ estado: 'RECIBIDA', pendientes: [], mensaje: 'La orden quedó RECIBIDA.' });
    const { id: otra } = await ordenNueva([['204', 2]]);
    const sinNada = await vendedor.post(`/ordenes/${otra}/recepcion`, { items: [], cerrar: true });
    expect(sinNada.datos.estado).toBe('RECIBIDA');
    expect(await ultimoCambio()).toMatchObject({ descripcion: expect.stringContaining(': 0 unidades') });
  });

  it('si llegó más de lo pedido pregunta antes, y con la confirmación lo suma igual', async () => {
    const { vendedor, id } = await ordenNueva([['203', 5]]);
    const candado = await idArticulo('203');
    const stock = (await articulo('203')).stock;
    const r = await vendedor.post(`/ordenes/${id}/recepcion`, { items: [{ articulo_id: candado, cantidad: 7 }] });
    expect(r.status).toBe(409);
    expect(r.datos).toEqual({ error: 'Llegó más de lo pedido. ¿Está bien?', exceso: [{ nombre: 'Candado 40 mm', pendiente: 5, llego: 7 }] });
    expect((await articulo('203')).stock).toBe(stock);
    const ok = await vendedor.post(`/ordenes/${id}/recepcion`, { items: [{ articulo_id: candado, cantidad: 7 }], confirmar_exceso: true });
    expect(ok.datos.estado).toBe('RECIBIDA');
    expect((await articulo('203')).stock).toBe(stock + 7);
  });

  it('pide qué llegó, y una orden cerrada o inexistente no recibe nada', async () => {
    const { vendedor, id } = await ordenNueva([['203', 5]]);
    const nada = await vendedor.post(`/ordenes/${id}/recepcion`, { items: [{ articulo_id: await idArticulo('203'), cantidad: 0 }] });
    expect(nada.status).toBe(400);
    expect(nada.datos.error).toBe('Ingresá qué llegó.');
    await vendedor.post(`/ordenes/${id}/cancelar`);
    expect((await vendedor.post(`/ordenes/${id}/recepcion`, { items: [], cerrar: true })).status).toBe(409);
    expect((await vendedor.post('/ordenes/999999/recepcion', { items: [] })).status).toBe(404);
  });
});

describe('permisos', () => {
  it('el administrador también maneja órdenes', async () => {
    const admin = await comoAdmin();
    expect((await admin.get('/ordenes')).status).toBe(200);
  });
});
