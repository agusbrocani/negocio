import { describe, expect, it } from 'vitest';
import { articulo, comoAdmin, comoVendedor, idArticulo, sql, ultimoCambio, unaFila, usarApi } from './ayuda/api.js';

usarApi();

const hoy = async () => (await unaFila<{ d: string }>("SELECT to_char(current_date, 'YYYY-MM-DD') AS d")).d;

describe('POST /ventas (Registrar Venta)', () => {
  it('registra la venta, descuenta el stock y guarda el costo y el precio de lista de ese momento', async () => {
    const vendedor = await comoVendedor();
    const cilindro = await idArticulo('202');
    const stockAntes = (await articulo('202')).stock;
    const r = await vendedor.post('/ventas', {
      items: [{ articulo_id: cilindro, descripcion: 'Cilindro', cantidad: 2, precio: 15000 }],
      pagos: [{ medio: 'Efectivo', monto: 30000 }],
    });
    expect(r.status).toBe(201);
    expect(r.datos).toEqual({ id: expect.any(Number), total: 30000, mensaje: 'Venta registrada: $30.000 · Efectivo' });
    expect((await articulo('202')).stock).toBe(stockAntes - 2);
    expect(await sql('SELECT articulo_id, descripcion, cantidad, precio, precio_lista, costo, stock_articulo_id, no_cargado FROM venta_items WHERE venta_id = $1', [r.datos.id])).toEqual([
      { articulo_id: cilindro, descripcion: 'Cilindro', cantidad: 2, precio: 15000, precio_lista: 15000, costo: 7500, stock_articulo_id: cilindro, no_cargado: false },
    ]);
  });

  it('una copia descuenta de su llave virgen y un servicio no descuenta nada', async () => {
    const vendedor = await comoVendedor();
    const virgen = (await articulo('501')).stock;
    await vendedor.post('/ventas', {
      items: [
        { articulo_id: await idArticulo('101'), descripcion: 'Copia', cantidad: 3, precio: 3500 },
        { articulo_id: await idArticulo('403'), descripcion: 'Apertura', cantidad: 1, precio: 40000 },
      ],
      pagos: [{ medio: 'Transferencia', monto: 50500 }],
    });
    expect((await articulo('501')).stock).toBe(virgen - 3);
  });

  it('la descripción guardada es el nombre del artículo, aunque llegue otra', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.post('/ventas', {
      items: [{ articulo_id: await idArticulo('302'), descripcion: 'pila', cantidad: 1, precio: 3000 }],
      pagos: [{ medio: 'Tarjeta', monto: 3000 }],
    });
    expect((await unaFila('SELECT descripcion FROM venta_items WHERE venta_id = $1', [r.datos.id])).descripcion).toBe('Pila para control');
  });

  it('un ítem no cargado se vende igual y queda pendiente de regularizar', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.post('/ventas', {
      items: [{ articulo_id: null, descripcion: '  Cerradura antigua  ', cantidad: 1, precio: 12000 }],
      pagos: [{ medio: 'Efectivo', monto: 12000 }],
    });
    expect(await unaFila('SELECT articulo_id, descripcion, no_cargado, costo FROM venta_items WHERE venta_id = $1', [r.datos.id])).toEqual({
      articulo_id: null,
      descripcion: 'Cerradura antigua',
      no_cargado: true,
      costo: null,
    });
  });

  it('con pago dividido junta los medios en el mensaje', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.post('/ventas', {
      items: [{ articulo_id: await idArticulo('201'), descripcion: 'Cerradura', cantidad: 1, precio: 28000 }],
      pagos: [
        { medio: 'Efectivo', monto: 10000 },
        { medio: 'Tarjeta', monto: 8000 },
        { medio: 'Efectivo', monto: 10000 },
      ],
    });
    expect(r.datos.mensaje).toBe('Venta registrada: $28.000 · Efectivo y Tarjeta');
    expect(await sql('SELECT medio, monto FROM pagos WHERE venta_id = $1 ORDER BY id', [r.datos.id])).toHaveLength(3);
  });

  it('si se cambió el precio de lista en la venta, queda anotado; si se vende a precio de lista, no', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.post('/ventas', {
      items: [{ articulo_id: await idArticulo('302'), descripcion: 'Pila', cantidad: 2, precio: 2500 }],
      pagos: [{ medio: 'Efectivo', monto: 5000 }],
    });
    expect(await ultimoCambio()).toMatchObject({
      tipo: 'Precios',
      descripcion: 'Cambió el precio en una venta: Pila para control',
      antes: '$3.000',
      despues: '$2.500',
      entidad: 'venta',
      entidad_id: r.datos.id,
    });
    const ultimo = await ultimoCambio();
    // Un servicio sin precio de lista no tiene nada que comparar.
    await vendedor.post('/ventas', {
      items: [{ articulo_id: await idArticulo('402'), descripcion: 'Reparación', cantidad: 1, precio: 20000 }],
      pagos: [{ medio: 'Efectivo', monto: 20000 }],
    });
    expect((await ultimoCambio()).id).toBe(ultimo.id);
  });

  it.each([
    [{ items: [] }, 'Agregá al menos un ítem a la venta.'],
    [{ items: [{ articulo_id: null, descripcion: ' ', cantidad: 1, precio: 10 }] }, 'Falta la descripción de un ítem.'],
    [{ items: [{ articulo_id: null, descripcion: 'x'.repeat(201), cantidad: 1, precio: 10 }] }, 'La descripción es muy larga.'],
    [{ items: [{ articulo_id: null, descripcion: 'x', cantidad: 1.5, precio: 10 }] }, 'La cantidad tiene que ser un número entero.'],
    [{ items: [{ articulo_id: null, descripcion: 'x', cantidad: 0, precio: 10 }] }, 'La cantidad tiene que ser mayor que cero.'],
    [{ items: [{ articulo_id: null, descripcion: 'x', cantidad: 1, precio: 0 }] }, 'Cada ítem tiene que tener un precio mayor que cero.'],
    [{ pagos: [] }, 'Elegí cómo paga.'],
    [{ pagos: [{ medio: 'Efectivo', monto: 9 }] }, 'Los montos tienen que completar el total.'],
    [{ pagos: [{ medio: 'Efectivo', monto: 11 }] }, 'Los montos tienen que completar el total.'],
  ])('valida la venta (%j)', async (cambios, error) => {
    const vendedor = await comoVendedor();
    const r = await vendedor.post('/ventas', {
      items: [{ articulo_id: null, descripcion: 'Algo', cantidad: 1, precio: 10 }],
      pagos: [{ medio: 'Efectivo', monto: 10 }],
      ...cambios,
    });
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe(error);
  });

  it('acepta centavos que suman bien aunque la cuenta tenga decimales sueltos', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.post('/ventas', {
      items: [{ articulo_id: null, descripcion: 'Tornillos', cantidad: 3, precio: 0.1 }],
      pagos: [
        { medio: 'Efectivo', monto: 0.1 },
        { medio: 'Efectivo', monto: 0.2 },
      ],
    });
    expect(r.status).toBe(201);
    expect(r.datos.total).toBe(0.3);
  });

  it('un artículo dado de baja o que no existe no se puede vender y no se guarda nada', async () => {
    const vendedor = await comoVendedor();
    const id = await idArticulo('204');
    await sql('UPDATE articulos SET activo = FALSE WHERE id = $1', [id]);
    const antes = (await unaFila<{ n: number }>('SELECT COUNT(*) AS n FROM ventas')).n;
    for (const articulo_id of [id, 999999]) {
      const r = await vendedor.post('/ventas', {
        items: [
          { articulo_id: null, descripcion: 'Algo', cantidad: 1, precio: 10 },
          { articulo_id, descripcion: 'Cerrojo', cantidad: 1, precio: 12000 },
        ],
        pagos: [{ medio: 'Efectivo', monto: 12010 }],
      });
      expect(r.status).toBe(409);
      expect(r.datos.error).toBe('Cerrojo ya no está a la venta. Quitalo y volvé a buscarlo.');
    }
    expect((await unaFila<{ n: number }>('SELECT COUNT(*) AS n FROM ventas')).n).toBe(antes);
    await sql('UPDATE articulos SET activo = TRUE WHERE id = $1', [id]);
  });
});

describe('GET /ventas (Ventas del día)', () => {
  it('muestra las ventas del día con sus ítems y pagos, y los totales por medio sin las anuladas', async () => {
    const admin = await comoAdmin();
    const dia = '2020-03-02';
    const [v1, v2] = await sql<{ id: number }>(
      `INSERT INTO ventas (usuario_id, total, fecha) VALUES
         ((SELECT id FROM usuarios WHERE mail = 'vendedor@ejemplo.com'), 5000, '${dia} 10:15-03'),
         ((SELECT id FROM usuarios WHERE mail = 'vendedor@ejemplo.com'), 2000, '${dia} 11:00-03') RETURNING id`,
    );
    await sql("INSERT INTO venta_items (venta_id, descripcion, cantidad, precio, no_cargado) VALUES ($1, 'Funda', 2, 2500, TRUE), ($2, 'Llavero', 1, 2000, TRUE)", [
      v1!.id,
      v2!.id,
    ]);
    await sql(
      `INSERT INTO pagos (venta_id, medio, monto, usuario_id, fecha) VALUES
         ($1, 'Efectivo', 3000, 1, '${dia} 10:15-03'), ($1, 'Tarjeta', 2000, 1, '${dia} 10:15-03'), ($2, 'Efectivo', 2000, 1, '${dia} 11:00-03')`,
      [v1!.id, v2!.id],
    );
    await admin.post(`/ventas/${v2!.id}/anular`, { motivo: 'Se equivocó' });
    // Un cobro de un trabajo ese día va aparte.
    const t = await unaFila<{ id: number }>("SELECT id FROM trabajos WHERE descripcion = 'Llave codificada'");
    await sql(`INSERT INTO pagos (trabajo_id, medio, monto, usuario_id, fecha) VALUES ($1, 'Transferencia', 7000, 1, '${dia} 12:30-03')`, [t.id]);

    const r = await admin.get(`/ventas?dia=${dia}`);
    expect(r.datos.dia).toBe(dia);
    expect(r.datos.ventas.map((v: { hora: string }) => v.hora)).toEqual(['11:00', '10:15']);
    expect(r.datos.ventas[1]).toMatchObject({
      total: 5000,
      vendio: 'Vendedor de ejemplo',
      anulada_en: null,
      items: [{ descripcion: 'Funda', cantidad: 2, precio: 2500, no_cargado: true }],
      pagos: [
        { medio: 'Efectivo', monto: 3000 },
        { medio: 'Tarjeta', monto: 2000 },
      ],
    });
    expect(r.datos.ventas[0]).toMatchObject({ anulo: 'Oscar', motivo_anulacion: 'Se equivocó' });
    expect(r.datos.totales).toEqual({ Efectivo: 3000, Transferencia: 0, Tarjeta: 2000, total: 5000 });
    expect(r.datos.cobros).toEqual([
      { id: expect.any(Number), hora: '12:30', medio: 'Transferencia', monto: 7000, trabajo_id: t.id, descripcion: 'Llave codificada', cliente: 'Taller Norte', cobro: 'Oscar' },
    ]);
    expect(r.datos.totalesCobros).toEqual({ Efectivo: 0, Transferencia: 7000, Tarjeta: 0, total: 7000 });
  });

  it('sin día muestra el de hoy; un día sin ventas viene vacío', async () => {
    const vendedor = await comoVendedor();
    expect((await vendedor.get('/ventas')).datos.dia).toBe(await hoy());
    const r = await vendedor.get('/ventas?dia=2001-01-01');
    expect(r.datos).toEqual({
      dia: '2001-01-01',
      ventas: [],
      cobros: [],
      totales: { Efectivo: 0, Transferencia: 0, Tarjeta: 0, total: 0 },
      totalesCobros: { Efectivo: 0, Transferencia: 0, Tarjeta: 0, total: 0 },
    });
  });

  it('un día mal escrito da error', async () => {
    const r = await (await comoVendedor()).get('/ventas?dia=24-12-2026');
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe('La fecha no es válida.');
  });
});

describe('POST /ventas/:id/anular', () => {
  it('anula la venta, devuelve el stock y lo anota con el motivo', async () => {
    const vendedor = await comoVendedor();
    const stock = (await articulo('502')).stock;
    const { datos } = await vendedor.post('/ventas', {
      items: [
        { articulo_id: await idArticulo('102'), descripcion: 'Copia yale', cantidad: 2, precio: 2500 },
        { articulo_id: null, descripcion: 'Algo suelto', cantidad: 1, precio: 100 },
      ],
      pagos: [{ medio: 'Efectivo', monto: 5100 }],
    });
    expect((await articulo('502')).stock).toBe(stock - 2);
    const r = await vendedor.post(`/ventas/${datos.id}/anular`, { motivo: '  El cliente se arrepintió ' });
    expect(r.datos).toEqual({ mensaje: 'Venta anulada' });
    expect((await articulo('502')).stock).toBe(stock);
    expect(await unaFila('SELECT motivo_anulacion, anulada_en IS NOT NULL AS anulada FROM ventas WHERE id = $1', [datos.id])).toEqual({
      motivo_anulacion: 'El cliente se arrepintió',
      anulada: true,
    });
    expect(await ultimoCambio()).toMatchObject({
      tipo: 'Ventas anuladas',
      descripcion: expect.stringMatching(/^Anuló la venta del \d\d\/\d\d \d\d:\d\d: El cliente se arrepintió$/),
      antes: '$5.100',
      despues: 'Anulada',
    });
  });

  it('pide el motivo, no anula dos veces y avisa si la venta no existe', async () => {
    const vendedor = await comoVendedor();
    const { datos } = await vendedor.post('/ventas', {
      items: [{ articulo_id: null, descripcion: 'Algo', cantidad: 1, precio: 10 }],
      pagos: [{ medio: 'Efectivo', monto: 10 }],
    });
    const sinMotivo = await vendedor.post(`/ventas/${datos.id}/anular`, { motivo: ' ' });
    expect(sinMotivo.status).toBe(400);
    expect(sinMotivo.datos.error).toBe('Ingresá el motivo.');
    expect((await vendedor.crudo('POST', `/ventas/${datos.id}/anular`, { cuerpo: '' })).status).toBe(400);
    await vendedor.post(`/ventas/${datos.id}/anular`, { motivo: 'Error' });
    const otraVez = await vendedor.post(`/ventas/${datos.id}/anular`, { motivo: 'Error' });
    expect(otraVez.status).toBe(409);
    expect(otraVez.datos.error).toBe('Esa venta ya está anulada.');
    const no = await vendedor.post('/ventas/999999/anular', { motivo: 'x' });
    expect(no.status).toBe(404);
    expect(no.datos.error).toBe('Esa venta no existe.');
  });
});
