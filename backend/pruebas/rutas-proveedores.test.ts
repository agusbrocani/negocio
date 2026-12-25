import { describe, expect, it } from 'vitest';
import { FORMAS_PEDIDO } from '../src/rutas/proveedores.js';
import { comoAdmin, comoVendedor, idProveedor, MAYORISTA, REPUESTOS, sql, ultimoCambio, unaFila, usarApi } from './ayuda/api.js';

usarApi();

const proveedor = (cambios: Record<string, unknown> = {}) => ({
  nombre: 'Distribuidora Sur',
  forma_pedido: 'Mail',
  telefono: '11 5555-0000',
  mail: 'ventas@sur.example',
  ganancia: 80,
  ...cambios,
});

describe('GET /proveedores', () => {
  it('lista los proveedores, primero los activos, con sus órdenes pendientes', async () => {
    const vendedor = await comoVendedor();
    const r = await vendedor.get('/proveedores');
    expect(r.status).toBe(200);
    const mayorista = r.datos.find((p: { nombre: string }) => p.nombre === MAYORISTA);
    expect(mayorista).toMatchObject({ forma_pedido: 'WhatsApp', activo: true, ordenes_pendientes: 1 });
    expect(r.datos.find((p: { nombre: string }) => p.nombre === REPUESTOS).ordenes_pendientes).toBe(1);
  });

  it('la ganancia de cada proveedor sólo le llega al administrador', async () => {
    const id = await idProveedor(MAYORISTA);
    const vendedor = await comoVendedor();
    for (const p of (await vendedor.get('/proveedores')).datos) expect(p).not.toHaveProperty('ganancia');
    expect((await vendedor.get(`/proveedores/${id}`)).datos).not.toHaveProperty('ganancia');
    const admin = await comoAdmin();
    expect((await admin.get('/proveedores')).datos.find((p: { id: number }) => p.id === id)).toMatchObject({ ganancia: 100 });
    expect((await admin.get(`/proveedores/${id}`)).datos).toMatchObject({ ganancia: 100 });
  });

  it('las columnas recordadas de su lista salen juntas, y nada si están vacías', async () => {
    const vendedor = await comoVendedor();
    const id = await idProveedor(REPUESTOS);
    const columnas = async () => (await vendedor.get(`/proveedores/${id}`)).datos.columnas;
    expect(await columnas()).toBeNull();
    await sql("UPDATE proveedores SET columna_codigo = 'Código', columna_descripcion = 'Detalle', columna_costo = 'Neto' WHERE id = $1", [id]);
    expect(await columnas()).toEqual({ codigo: 'Código', descripcion: 'Detalle', costo: 'Neto' });
    await sql('UPDATE proveedores SET columna_descripcion = NULL, columna_costo = NULL WHERE id = $1', [id]);
    expect(await columnas()).toEqual({ codigo: 'Código', descripcion: null, costo: null });
    await sql("UPDATE proveedores SET columna_codigo = NULL, columna_costo = 'Neto' WHERE id = $1", [id]);
    expect(await columnas()).toEqual({ codigo: null, descripcion: null, costo: 'Neto' });
    await sql('UPDATE proveedores SET columna_costo = NULL WHERE id = $1', [id]);
    expect(await columnas()).toBeNull();
    expect((await vendedor.get('/proveedores')).datos.find((p: { id: number }) => p.id === id).columnas).toBeNull();
  });

  it('muestra uno o avisa que no existe', async () => {
    const vendedor = await comoVendedor();
    const id = await idProveedor(MAYORISTA);
    expect((await vendedor.get(`/proveedores/${id}`)).datos).toMatchObject({ id, nombre: MAYORISTA });
    const no = await vendedor.get('/proveedores/999999');
    expect(no.status).toBe(404);
    expect(no.datos.error).toBe('Ese proveedor no existe.');
  });
});

describe('POST /proveedores', () => {
  it('el administrador crea un proveedor y queda anotado', async () => {
    const admin = await comoAdmin();
    const r = await admin.post('/proveedores', proveedor({ nombre: '  Distribuidora Sur  ' }));
    expect(r.status).toBe(201);
    expect(r.datos).toEqual({ id: expect.any(Number), mensaje: 'Proveedor guardado' });
    expect(await unaFila('SELECT nombre, forma_pedido, telefono, mail, ganancia, activo FROM proveedores WHERE id = $1', [r.datos.id])).toEqual({
      nombre: 'Distribuidora Sur',
      forma_pedido: 'Mail',
      telefono: '11 5555-0000',
      mail: 'ventas@sur.example',
      ganancia: 80,
      activo: true,
    });
    expect(await ultimoCambio()).toMatchObject({ tipo: 'Proveedores', descripcion: 'Creó el proveedor: Distribuidora Sur', entidad_id: r.datos.id });
  });

  it('acepta cada forma de pedido y la ganancia vacía', async () => {
    const admin = await comoAdmin();
    for (const forma of FORMAS_PEDIDO) {
      expect((await admin.post('/proveedores', proveedor({ forma_pedido: forma, ganancia: null }))).status).toBe(201);
    }
  });

  it.each([
    [{ nombre: ' ' }, 'Ingresá el nombre.'],
    [{ nombre: 'x'.repeat(121) }, 'El nombre es muy largo.'],
    [{ forma_pedido: 'Paloma mensajera' }, 'Elegí cómo se le pide.'],
    [{ ganancia: -5 }, 'La ganancia no puede ser negativa.'],
  ])('valida los datos (%j)', async (cambios, error) => {
    const admin = await comoAdmin();
    const r = await admin.post('/proveedores', proveedor(cambios));
    expect(r.status).toBe(400);
    expect(r.datos.error).toBe(error);
  });

  it('el vendedor no puede crear proveedores', async () => {
    expect((await (await comoVendedor()).post('/proveedores', proveedor())).status).toBe(403);
  });
});

describe('PUT /proveedores/:id', () => {
  it('anota la ganancia anterior y la nueva cuando cambia', async () => {
    const admin = await comoAdmin();
    const { datos } = await admin.post('/proveedores', proveedor({ ganancia: null }));
    expect((await admin.put(`/proveedores/${datos.id}`, proveedor({ ganancia: 90 }))).datos).toEqual({ mensaje: 'Proveedor guardado' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Modificó el proveedor: Distribuidora Sur', antes: 'Ganancia - %', despues: 'Ganancia 90 %' });
    await admin.put(`/proveedores/${datos.id}`, proveedor({ ganancia: null }));
    expect(await ultimoCambio()).toMatchObject({ antes: 'Ganancia 90 %', despues: 'Ganancia - %' });
  });

  it('si la ganancia no cambia, no la anota', async () => {
    const admin = await comoAdmin();
    const { datos } = await admin.post('/proveedores', proveedor());
    await admin.put(`/proveedores/${datos.id}`, proveedor({ telefono: '11 1111-1111' }));
    expect(await ultimoCambio()).toMatchObject({ antes: null, despues: null });
    expect((await unaFila('SELECT telefono FROM proveedores WHERE id = $1', [datos.id])).telefono).toBe('11 1111-1111');
  });

  it('un proveedor que no existe da 404 y los datos se validan', async () => {
    const admin = await comoAdmin();
    expect((await admin.put('/proveedores/999999', proveedor())).status).toBe(404);
    expect((await admin.put(`/proveedores/${await idProveedor(MAYORISTA)}`, proveedor({ nombre: '' }))).status).toBe(400);
  });
});

describe('baja y reactivación', () => {
  it('da de baja y reactiva, y lo anota', async () => {
    const admin = await comoAdmin();
    const { datos } = await admin.post('/proveedores', proveedor({ nombre: 'Para dar de baja' }));
    expect((await admin.post(`/proveedores/${datos.id}/baja`)).datos).toEqual({ mensaje: 'Proveedor dado de baja' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Dio de baja el proveedor: Para dar de baja' });
    expect((await unaFila('SELECT activo FROM proveedores WHERE id = $1', [datos.id])).activo).toBe(false);
    expect((await admin.post(`/proveedores/${datos.id}/reactivar`)).datos).toEqual({ mensaje: 'Proveedor reactivado' });
    expect(await ultimoCambio()).toMatchObject({ descripcion: 'Reactivó el proveedor: Para dar de baja' });
  });

  it('un proveedor que no existe da 404', async () => {
    const admin = await comoAdmin();
    expect((await admin.post('/proveedores/999999/baja')).status).toBe(404);
    expect((await admin.post('/proveedores/999999/reactivar')).datos.error).toBe('Ese proveedor no existe.');
  });
});
