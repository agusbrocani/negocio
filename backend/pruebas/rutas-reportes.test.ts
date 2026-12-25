import { beforeAll, describe, expect, it } from 'vitest';
import { TIPOS_CAMBIO } from '../src/auditoria.js';
import { ADMIN, comoAdmin, comoVendedor, idArticulo, idUsuario, sql, unaFila, usarApi, VENDEDOR } from './ayuda/api.js';

usarApi();

// Un período del pasado con movimientos conocidos: así los números no dependen de los datos de ejemplo.
beforeAll(async () => {
  const vendedor = await idUsuario(VENDEDOR);
  const [v1, anulada] = await sql<{ id: number }>(
    `INSERT INTO ventas (usuario_id, total, fecha, anulada_en) VALUES
       ($1, 29000, '2021-06-01 10:00-03', NULL),
       ($1, 5000, '2021-06-02 11:00-03', '2021-06-02 12:00-03') RETURNING id`,
    [vendedor],
  );
  await sql(
    `INSERT INTO venta_items (venta_id, articulo_id, descripcion, cantidad, precio, costo, no_cargado) VALUES
       ($1, $3, 'Cerradura de embutir', 1, 28000, 14000, FALSE),
       ($1, NULL, 'Funda', 1, 1000, NULL, TRUE),
       ($2, $3, 'Cerradura de embutir', 1, 5000, 1000, FALSE)`,
    [v1!.id, anulada!.id, await idArticulo('201')],
  );
  await sql(
    `INSERT INTO pagos (venta_id, medio, monto, usuario_id, fecha) VALUES ($1, 'Efectivo', 29000, $3, '2021-06-01 10:00-03'), ($2, 'Tarjeta', 5000, $3, '2021-06-02 11:00-03')`,
    [v1!.id, anulada!.id, vendedor],
  );
  const t = await unaFila<{ id: number }>(
    `INSERT INTO trabajos (tipo, estado, descripcion, presupuesto, creado_por, entregado_en)
     VALUES ('En el local', 'Entregado', 'Trabajo de junio', 7000, $1, '2021-06-02 15:00-03') RETURNING id`,
    [vendedor],
  );
  // El costo de lo usado en el trabajo se resta de la ganancia; una copia sin costo propio usa el de su llave virgen.
  await sql('INSERT INTO trabajo_productos (trabajo_id, articulo_id, cantidad) VALUES ($1, $2, 1), ($1, $3, 2)', [t.id, await idArticulo('204'), await idArticulo('401')]);
  await sql("INSERT INTO pagos (trabajo_id, medio, monto, usuario_id, fecha) VALUES ($1, 'Transferencia', 7000, $2, '2021-06-02 15:00-03')", [t.id, vendedor]);
});

describe('GET /reportes', () => {
  it('suma ventas y cobros de trabajos, calcula la ganancia y arma los gráficos y la tabla', async () => {
    const admin = await comoAdmin();
    const r = await admin.get('/reportes?desde=2021-06-01&hasta=2021-06-03');
    expect(r.datos).toEqual({
      desde: '2021-06-01',
      hasta: '2021-06-03',
      ventas: 36000,
      ganancia: 28000 - 14000 + 7000 - 6000,
      sinCosto: 1000,
      cobrosTrabajos: 7000,
      porDia: [
        { dia: '2021-06-01', total: 29000 },
        { dia: '2021-06-02', total: 7000 },
        { dia: '2021-06-03', total: 0 },
      ],
      porMedio: { Efectivo: 29000, Transferencia: 7000, Tarjeta: 0 },
      masVendidos: [
        { nombre: 'Cerradura de embutir', no_cargado: false, cantidad: 1, ventas: 28000, ganancia: 14000 },
        { nombre: 'Funda', no_cargado: true, cantidad: 1, ventas: 1000, ganancia: null },
      ],
    });
  });

  it('un período sin movimientos viene en cero', async () => {
    const r = await (await comoAdmin()).get('/reportes?desde=2001-01-01&hasta=2001-01-01');
    expect(r.datos).toMatchObject({ ventas: 0, ganancia: 0, sinCosto: 0, cobrosTrabajos: 0, porDia: [{ dia: '2001-01-01', total: 0 }], masVendidos: [] });
  });

  it.each([
    ['desde=2021-06-01', 'La fecha no es válida.'],
    ['desde=1/6/2021&hasta=2021-06-03', 'La fecha no es válida.'],
    ['desde=2021-02-31&hasta=2021-03-03', 'La fecha no es válida.'],
    ['desde=2021-06-03&hasta=2021-06-01', 'La fecha desde tiene que ser anterior a la fecha hasta.'],
    ['desde=2020-01-01&hasta=2021-01-02', 'Elegí un período de un año como máximo.'],
  ])('valida el período (%s)', async (consulta, error) => {
    const r = await (await comoAdmin()).get(`/reportes?${consulta}`);
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe(error);
  });

  it('un año bisiesto entero se puede pedir', async () => {
    expect((await (await comoAdmin()).get('/reportes?desde=2024-01-01&hasta=2024-12-31')).status).toBe(200);
  });
});

describe('Registro de Cambios', () => {
  it('ofrece filtrar por persona y por tipo de cambio', async () => {
    const r = await (await comoAdmin()).get('/registro/filtros');
    expect(r.datos.tipos).toEqual([...TIPOS_CAMBIO]);
    expect(r.datos.usuarios.map((u: { nombre: string }) => u.nombre)).toEqual(['Oscar', 'Persona nueva', 'Vendedor de ejemplo']);
  });

  it('muestra los cambios más nuevos primero, con quién los hizo', async () => {
    const r = await (await comoAdmin()).get('/registro');
    expect(r.datos.length).toBeGreaterThan(3);
    const fechas = r.datos.map((c: { fecha: string }) => c.fecha);
    expect([...fechas].sort().reverse()).toEqual(fechas);
    expect(r.datos[0]).toEqual({ id: expect.any(Number), fecha: expect.any(String), tipo: expect.any(String), descripcion: expect.any(String), antes: expect.toBeOneOf([null, expect.any(String)]), despues: expect.toBeOneOf([null, expect.any(String)]), quien: expect.any(String) });
  });

  it('filtra por persona, tipo y fechas', async () => {
    const admin = await comoAdmin();
    const oscar = await idUsuario(ADMIN);
    await sql(
      `INSERT INTO registro (fecha, usuario_id, tipo, descripcion) VALUES
         ('2021-03-10 10:00-03', $1, 'Stock', 'Contó llaves'),
         ('2021-03-11 10:00-03', $1, 'Precios', 'Subió precios'),
         ('2021-03-12 10:00-03', $2, 'Stock', 'Contó candados')`,
      [oscar, await idUsuario(VENDEDOR)],
    );
    const pedir = async (q: string) => (await admin.get(`/registro?${q}`)).datos.map((c: { descripcion: string }) => c.descripcion);
    expect(await pedir('desde=2021-03-10&hasta=2021-03-12')).toEqual(['Contó candados', 'Subió precios', 'Contó llaves']);
    expect(await pedir(`desde=2021-03-10&hasta=2021-03-12&usuario_id=${oscar}`)).toEqual(['Subió precios', 'Contó llaves']);
    expect(await pedir('desde=2021-03-10&hasta=2021-03-12&tipo=Stock')).toEqual(['Contó candados', 'Contó llaves']);
    expect(await pedir('desde=2021-03-11&hasta=2021-03-11')).toEqual(['Subió precios']);
    // Una persona que no es un número se ignora.
    expect(await pedir('desde=2021-03-10&hasta=2021-03-10&usuario_id=abc')).toEqual(['Contó llaves']);
    expect(await pedir('desde=2021-03-10&hasta=2021-03-10&usuario_id=0')).toEqual(['Contó llaves']);
  });

  it('una fecha mal escrita da error', async () => {
    const r = await (await comoAdmin()).get('/registro?desde=ayer');
    expect(r.status).toBe(400);
    expect((await (await comoAdmin()).get('/registro?hasta=hoy')).status).toBe(400);
  });
});

describe('GET /resumen (avisos del menú)', () => {
  it('al administrador le dice cuántos ítems no cargados y cuántas cuentas sin rol hay', async () => {
    // Una cuenta que no confirmó su mail todavía no espera un rol.
    await sql("INSERT INTO usuarios (nombre, mail, clave_hash) VALUES ('Sin confirmar', 'sin-confirmar@ejemplo.com', 'x')");
    // Los 3 de los datos de ejemplo y la funda vendida en junio.
    expect((await (await comoAdmin()).get('/resumen')).datos).toEqual({ noCargados: 4, usuariosSinRol: 1 });
  });

  it('al vendedor no le muestra nada', async () => {
    expect((await (await comoVendedor()).get('/resumen')).datos).toEqual({});
  });
});
