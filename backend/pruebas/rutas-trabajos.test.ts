import { describe, expect, it, vi } from 'vitest';
import { pool } from '../src/db.js';
import { articulo, comoAdmin, comoVendedor, idArticulo, idUsuario, sql, SIN_ROL, ultimoCambio, unaFila, usarApi, VENDEDOR } from './ayuda/api.js';

usarApi();

const trabajo = (cambios: Record<string, unknown> = {}) => ({
  descripcion: 'Cambio de cilindro',
  tipo: 'A domicilio',
  estado: 'Pendiente',
  responsable_id: null,
  cliente: 'Carla Díaz',
  telefono: '11 4000-0000',
  direccion: 'Corrientes 1234',
  dia: '2030-05-10',
  hora: '09:30',
  presupuesto: 20000,
  productos: [],
  ...cambios,
});

async function crear(cambios: Record<string, unknown> = {}) {
  const vendedor = await comoVendedor();
  const r = await vendedor.post('/trabajos', trabajo(cambios));
  expect(r.status, JSON.stringify(r.datos)).toBe(201);
  return { vendedor, id: r.datos.id as number, r };
}

describe('GET /trabajos (tablero)', () => {
  it('muestra los trabajos abiertos y los entregados hace poco, con lo pagado y el saldo', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.get('/trabajos');
    const cambio = r.datos.find((t: { descripcion: string }) => t.descripcion === 'Cambio de cerradura');
    expect(cambio).toMatchObject({ estado: 'Pendiente', responsable: 'Oscar', hora: '15:00', presupuesto: 30000, pagado: 10000, saldo: 20000 });
    expect(r.datos.map((t: { estado: string }) => t.estado)).toContain('Entregado');
  });

  it('no muestra los cancelados ni los entregados hace más de 14 días', async () => {
    const { vendedor, id } = await crear({ descripcion: 'Viejo entregado' });
    await sql("UPDATE trabajos SET estado = 'Entregado', entregado_en = now() - interval '15 days' WHERE id = $1", [id]);
    const cancelado = await crear({ descripcion: 'Uno cancelado' });
    await vendedor.post(`/trabajos/${cancelado.id}/cancelar`);
    const ids = (await vendedor.get('/trabajos')).datos.map((t: { id: number }) => t.id);
    expect(ids).not.toContain(id);
    expect(ids).not.toContain(cancelado.id);
  });

  it('con-saldo trae sólo los que deben plata', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.get('/trabajos/con-saldo');
    expect(r.datos.length).toBeGreaterThan(0);
    expect(r.datos.every((t: { saldo: number }) => t.saldo > 0)).toBe(true);
    expect(r.datos.map((t: { descripcion: string }) => t.descripcion)).not.toContain('Colocación de cerrojo');
  });
});

describe('GET /trabajos/:id', () => {
  it('muestra el trabajo con sus productos y pagos', async () => {
    const vendedor = await comoVendedor();
    const t = await unaFila<{ id: number }>("SELECT id FROM trabajos WHERE descripcion = 'Cambio de cerradura'");
    const r = await vendedor.get(`/trabajos/${t.id}`);
    expect(r.datos).toMatchObject({
      descripcion: 'Cambio de cerradura',
      cancelado: false,
      productos: [{ articulo_id: await idArticulo('201'), cantidad: 1, nombre: 'Cerradura de embutir', codigo: '201' }],
      pagos: [{ medio: 'Efectivo', monto: 10000, cobro: 'Oscar' }],
    });
  });

  it('un trabajo cancelado se marca como cancelado y uno que no existe da 404', async () => {
    const { vendedor, id } = await crear();
    await vendedor.post(`/trabajos/${id}/cancelar`);
    expect((await vendedor.get(`/trabajos/${id}`)).datos.cancelado).toBe(true);
    const no = await vendedor.get('/trabajos/999999');
    expect(no.status).toBe(404);
    expect(no.datos.error).toBe('Ese trabajo no existe.');
  });
});

describe('POST /trabajos', () => {
  it('crea el trabajo, junta los productos repetidos y lo anota', async () => {
    const cerrojo = await idArticulo('204');
    const { id, r } = await crear({ productos: [{ articulo_id: cerrojo, cantidad: 1 }, { articulo_id: cerrojo, cantidad: 2 }] });
    expect(r.datos.mensaje).toBe('Trabajo guardado');
    expect(await sql('SELECT articulo_id, cantidad FROM trabajo_productos WHERE trabajo_id = $1', [id])).toEqual([{ articulo_id: cerrojo, cantidad: 3 }]);
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Trabajos', descripcion: 'Creó el trabajo: Cambio de cilindro', despues: 'Pendiente' });
  });

  it('con seña la cobra y dice el saldo', async () => {
    const { id, r } = await crear({ sena: [{ medio: 'Efectivo', monto: 5000 }, { medio: 'Transferencia', monto: 3000 }] });
    expect(r.datos.mensaje).toBe('Trabajo guardado. Seña cobrada: $8.000. Saldo: $12.000');
    expect(await sql('SELECT medio, monto FROM pagos WHERE trabajo_id = $1 ORDER BY id', [id])).toEqual([
      { medio: 'Efectivo', monto: 5000 },
      { medio: 'Transferencia', monto: 3000 },
    ]);
  });

  it('con seña y sin presupuesto no hay saldo que decir', async () => {
    const { r } = await crear({ presupuesto: null, sena: [{ medio: 'Efectivo', monto: 5000 }] });
    expect(r.datos.mensaje).toBe('Trabajo guardado. Seña cobrada: $5.000');
  });

  it('uno que se crea ya entregado descuenta el stock de sus productos', async () => {
    const stock = (await articulo('204')).stock;
    const { id } = await crear({ estado: 'Entregado', productos: [{ articulo_id: await idArticulo('204'), cantidad: 2 }] });
    expect((await articulo('204')).stock).toBe(stock - 2);
    expect(await unaFila('SELECT estado, entregado_en IS NOT NULL AS entregado FROM trabajos WHERE id = $1', [id])).toEqual({
      estado: 'Entregado',
      entregado: true,
    });
  });

  it('acepta a cualquier persona activa con rol como responsable', async () => {
    const { id } = await crear({ responsable_id: await idUsuario(VENDEDOR), dia: null, hora: null });
    expect((await unaFila('SELECT responsable_id FROM trabajos WHERE id = $1', [id])).responsable_id).toBe(await idUsuario(VENDEDOR));
  });

  it.each([
    [{ descripcion: ' ' }, 'Ingresá qué hay que hacer.'],
    [{ descripcion: 'x'.repeat(301) }, 'La descripción es muy larga.'],
    [{ cliente: 'x'.repeat(301) }, 'Hay un dato muy largo.'],
    [{ dia: '10/05/2030' }, 'La fecha no es válida.'],
    [{ hora: '9:30' }, 'La hora no es válida.'],
    [{ presupuesto: 0 }, 'El presupuesto tiene que ser mayor que cero.'],
    [{ productos: [{ articulo_id: 1, cantidad: 0 }] }, 'La cantidad tiene que ser mayor que cero.'],
    [{ sena: [{ medio: 'Efectivo', monto: 25000 }] }, 'La seña no puede ser mayor que el presupuesto.'],
  ])('valida los datos (%j)', async (cambios, error) => {
    const r = await (await comoVendedor()).post('/trabajos', trabajo(cambios));
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe(error);
  });

  it('el responsable tiene que ser alguien activo y con rol, y los productos tienen que existir', async () => {
    const vendedor = await comoVendedor();
    const sinRol = await vendedor.post('/trabajos', trabajo({ responsable_id: await idUsuario(SIN_ROL) }));
    expect(sinRol.status).toBe(400);
    expect(sinRol.datos.error).toBe('Elegí quién lo hace.');
    const producto = await vendedor.post('/trabajos', trabajo({ productos: [{ articulo_id: 999999, cantidad: 1 }] }));
    expect(producto.status).toBe(404);
    expect(producto.datos.error).toBe('Uno de los productos no existe.');
  });
});

describe('PUT /trabajos/:id', () => {
  it('cambiar el estado lo anota con el antes y el después; al entregarlo descuenta el stock', async () => {
    const cerrojo = await idArticulo('204');
    const { vendedor, id } = await crear({ productos: [{ articulo_id: cerrojo, cantidad: 1 }] });
    const stock = (await articulo('204')).stock;
    const r = await vendedor.put(`/trabajos/${id}`, trabajo({ estado: 'Entregado', productos: [{ articulo_id: cerrojo, cantidad: 1 }] }));
    expect(r.datos).toEqual({ id, mensaje: 'Trabajo entregado' });
    expect((await articulo('204')).stock).toBe(stock - 1);
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Cambió el estado del trabajo: Cambio de cilindro', antes: 'Pendiente', despues: 'Entregado' });
  });

  it('editar un trabajo entregado reemplaza lo descontado por los productos nuevos y conserva la fecha de entrega', async () => {
    const cerrojo = await idArticulo('204');
    const pila = await idArticulo('302');
    const { vendedor, id } = await crear({ estado: 'Entregado', productos: [{ articulo_id: cerrojo, cantidad: 2 }] });
    const [antes] = await sql('SELECT entregado_en FROM trabajos WHERE id = $1', [id]);
    const cerrojos = (await articulo('204')).stock;
    const pilas = (await articulo('302')).stock;
    const r = await vendedor.put(`/trabajos/${id}`, trabajo({ estado: 'Entregado', productos: [{ articulo_id: pila, cantidad: 1 }] }));
    expect(r.datos.mensaje).toBe('Trabajo entregado');
    expect((await articulo('204')).stock).toBe(cerrojos + 2);
    expect((await articulo('302')).stock).toBe(pilas - 1);
    expect(await sql('SELECT entregado_en FROM trabajos WHERE id = $1', [id])).toEqual([antes]);
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Modificó el trabajo: Cambio de cilindro', antes: null });
  });

  it('si deja de estar entregado, el stock vuelve', async () => {
    const cerrojo = await idArticulo('204');
    const { vendedor, id } = await crear({ estado: 'Entregado', productos: [{ articulo_id: cerrojo, cantidad: 1 }] });
    const stock = (await articulo('204')).stock;
    const r = await vendedor.put(`/trabajos/${id}`, trabajo({ estado: 'Listo', productos: [{ articulo_id: cerrojo, cantidad: 1 }] }));
    expect(r.datos.mensaje).toBe('Trabajo guardado');
    expect((await articulo('204')).stock).toBe(stock + 1);
    expect(await unaFila('SELECT estado, entregado_en FROM trabajos WHERE id = $1', [id])).toEqual({ estado: 'Listo', entregado_en: null });
  });

  it('no se puede editar uno cancelado ni uno que no existe; el responsable se valida', async () => {
    const { vendedor, id } = await crear();
    const mal = await vendedor.put(`/trabajos/${id}`, trabajo({ responsable_id: 999999 }));
    expect(mal.datos.error).toBe('Elegí quién lo hace.');
    await vendedor.post(`/trabajos/${id}/cancelar`);
    const cancelado = await vendedor.put(`/trabajos/${id}`, trabajo());
    expect(cancelado.status).toBe(409);
    expect(cancelado.datos.error).toBe('Ese trabajo está cancelado.');
    expect((await vendedor.put('/trabajos/999999', trabajo())).status).toBe(404);
  });
});

describe('POST /trabajos/:id/cancelar', () => {
  it('cancela, devuelve el stock descontado y anota la seña a devolver por medio de pago', async () => {
    const cerrojo = await idArticulo('204');
    const { vendedor, id } = await crear({
      estado: 'Entregado',
      productos: [{ articulo_id: cerrojo, cantidad: 1 }],
      sena: [
        { medio: 'Efectivo', monto: 4000 },
        { medio: 'Efectivo', monto: 1000 },
        { medio: 'Tarjeta', monto: 2500 },
      ],
    });
    const stock = (await articulo('204')).stock;
    const r = await vendedor.post(`/trabajos/${id}/cancelar`);
    expect(r.datos).toEqual({ devolver: 7500, mensaje: 'Trabajo cancelado. Hay que devolver $7.500 de seña.' });
    expect((await articulo('204')).stock).toBe(stock + 1);
    expect(await sql('SELECT medio, SUM(monto)::float AS total FROM pagos WHERE trabajo_id = $1 GROUP BY medio ORDER BY medio', [id])).toEqual([
      { medio: 'Efectivo', total: 0 },
      { medio: 'Tarjeta', total: 0 },
    ]);
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Canceló el trabajo: Cambio de cilindro', antes: 'Entregado', despues: 'Cancelado, se devolvió $7.500' });
  });

  it('si no estaba entregado, no había descontado el stock: cancelarlo no lo devuelve', async () => {
    const cerrojo = await idArticulo('204');
    const { vendedor, id } = await crear({ estado: 'Listo', productos: [{ articulo_id: cerrojo, cantidad: 3 }] });
    const stock = (await articulo('204')).stock;
    expect((await vendedor.post(`/trabajos/${id}/cancelar`)).status).toBe(200);
    expect((await articulo('204')).stock).toBe(stock);
  });

  it('sin seña, sólo lo cancela', async () => {
    const { vendedor, id } = await crear();
    const r = await vendedor.post(`/trabajos/${id}/cancelar`);
    expect(r.datos).toEqual({ devolver: 0, mensaje: 'Trabajo cancelado' });
    expect(await ultimoCambio()).toMatchObject({ despues: 'Cancelado' });
  });

  it('no se cancela dos veces ni uno que no existe', async () => {
    const { vendedor, id } = await crear();
    await vendedor.post(`/trabajos/${id}/cancelar`);
    const otraVez = await vendedor.post(`/trabajos/${id}/cancelar`);
    expect(otraVez.status).toBe(409);
    expect(otraVez.datos.error).toBe('Ese trabajo ya está cancelado.');
    expect((await vendedor.post('/trabajos/999999/cancelar')).status).toBe(404);
  });
});

describe('POST /trabajos/:id/pagos (Registrar Pago)', () => {
  it('cobra una parte, después el saldo, y no deja cobrar de más', async () => {
    const { vendedor, id } = await crear({ presupuesto: 10000 });
    const parte = await vendedor.post(`/trabajos/${id}/pagos`, { pagos: [{ medio: 'Efectivo', monto: 4000 }] });
    expect(parte.datos).toEqual({ saldo: 6000, mensaje: 'Pago registrado: $4.000 · Efectivo. Saldo: $6.000' });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Trabajos', descripcion: 'Cobró $4.000 del trabajo: Cambio de cilindro' });
    const demas = await vendedor.post(`/trabajos/${id}/pagos`, { pagos: [{ medio: 'Tarjeta', monto: 6001 }] });
    expect(demas.status).toBe(400);
    expect(demas.datos.error).toBe('El monto es mayor que el saldo ($6.000).');
    const resto = await vendedor.post(`/trabajos/${id}/pagos`, {
      pagos: [
        { medio: 'Tarjeta', monto: 3000 },
        { medio: 'Transferencia', monto: 3000 },
      ],
    });
    expect(resto.datos).toEqual({ saldo: 0, mensaje: 'Pago registrado: $6.000 · Tarjeta y Transferencia. Saldo: $0' });
  });

  it('dos cobros al mismo tiempo no pueden pasarse del saldo', async () => {
    const { vendedor, id } = await crear({ presupuesto: 10000 });
    const otro = await comoAdmin();
    // Otra conexión tiene el trabajo bloqueado: los dos cobros llegan y esperan a la vez.
    const bloqueo = await pool.connect();
    try {
      await bloqueo.query('BEGIN');
      await bloqueo.query('SELECT 1 FROM trabajos WHERE id = $1 FOR UPDATE', [id]);
      const cobros = Promise.all([
        vendedor.post(`/trabajos/${id}/pagos`, { pagos: [{ medio: 'Efectivo', monto: 7000 }] }),
        otro.post(`/trabajos/${id}/pagos`, { pagos: [{ medio: 'Efectivo', monto: 7000 }] }),
      ]);
      await vi.waitFor(
        async () => {
          const r = await unaFila<{ n: number }>(
            "SELECT COUNT(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
          );
          expect(r.n).toBe(2);
        },
        { timeout: 5000 },
      );
      await bloqueo.query('COMMIT');
      const [a, b] = await cobros;
      expect([a.status, b.status].sort()).toEqual([200, 400]);
    } finally {
      bloqueo.release();
    }
    expect((await unaFila<{ total: number }>('SELECT SUM(monto) AS total FROM pagos WHERE trabajo_id = $1', [id])).total).toBe(7000);
  });

  it('sin presupuesto se cobra lo que sea y no hay saldo', async () => {
    const { vendedor, id } = await crear({ presupuesto: null });
    const r = await vendedor.post(`/trabajos/${id}/pagos`, { pagos: [{ medio: 'Efectivo', monto: 99999 }] });
    expect(r.datos).toEqual({ saldo: null, mensaje: 'Pago registrado: $99.999 · Efectivo' });
  });

  it('no se cobra un trabajo cancelado ni uno que no existe, y los pagos se validan', async () => {
    const { vendedor, id } = await crear();
    const sinPagos = await vendedor.post(`/trabajos/${id}/pagos`, { pagos: [] });
    expect(sinPagos.datos.error).toBe('Elegí cómo paga.');
    await vendedor.post(`/trabajos/${id}/cancelar`);
    const cancelado = await vendedor.post(`/trabajos/${id}/pagos`, { pagos: [{ medio: 'Efectivo', monto: 1 }] });
    expect(cancelado.status).toBe(409);
    expect(cancelado.datos.error).toBe('Ese trabajo está cancelado.');
    const no = await vendedor.post('/trabajos/999999/pagos', { pagos: [{ medio: 'Efectivo', monto: 1 }] });
    expect(no.status).toBe(404);
    expect(no.datos.error).toBe('Ese trabajo no existe.');
  });
});
