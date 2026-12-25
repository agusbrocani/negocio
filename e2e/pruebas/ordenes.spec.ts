import { type Page } from '@playwright/test';
import { ADMIN, NEGOCIO, VENDEDOR, type Api, aviso, entrar, expect, fila, test, unico } from './utiles';

interface Escenario {
  proveedor: string;
  proveedorId: number;
  // Dos artículos por debajo del mínimo y uno con stock de sobra, todos de este proveedor.
  x: { id: number; nombre: string; codigo: string };
  y: { id: number; nombre: string; codigo: string };
  z: { id: number; nombre: string; codigo: string };
}

/** Un proveedor nuevo con sus artículos, para que las cantidades sugeridas no dependan de otras pruebas. */
async function prepararProveedor(api: Api): Promise<Escenario> {
  const id = unico();
  const proveedor = `Proveedor de órdenes ${id}`;
  const proveedorId = await api.crearProveedor({ nombre: proveedor, forma_pedido: 'WhatsApp' });
  const articulo = async (letra: string, costo: number, stock: number, minimo: number) => {
    const nombre = `Artículo ${letra} de orden ${id}`;
    const codigo = `P${letra}-${id}`;
    const idArticulo = await api.crearArticulo({
      nombre,
      costo,
      ganancia: 100,
      precio: costo * 2,
      stock,
      minimo,
      proveedores: [{ proveedor_id: proveedorId, codigo }],
    });
    return { id: idArticulo, nombre, codigo };
  };
  return {
    proveedor,
    proveedorId,
    x: await articulo('X', 1000, 2, 5),
    y: await articulo('Y', 500, 0, 3),
    z: await articulo('Z', 2000, 10, 2),
  };
}

/** Abre Registrar Recepción de la orden desde la lista de Órdenes de Compra. */
async function abrirRecepcion(page: Page, e: Escenario, idOrden: number) {
  await page.goto('/ordenes');
  await fila(page, e.proveedor).getByRole('button', { name: 'Registrar recepción' }).click();
  await expect(page.getByRole('heading', { name: `Orden Nº ${idOrden} · ${e.proveedor}` })).toBeVisible();
  await expect(page.getByText('PENDIENTE', { exact: true })).toBeVisible();
}

test.describe('Órdenes de Compra', () => {
  test('crea una orden con los faltantes sugeridos del proveedor y arma el pedido para mandar', async ({ page, api }) => {
    const e = await prepararProveedor(api);
    await entrar(page, ADMIN.mail);
    await page.goto('/ordenes');
    await expect(page.getByText(/artículos? (está|están) por debajo del mínimo/)).toBeVisible();
    await page.getByRole('link', { name: 'Nueva orden' }).click();
    await expect(page.getByRole('heading', { name: 'Nueva orden de compra' })).toBeVisible();

    await page.getByLabel('Proveedor').selectOption(String(e.proveedorId));
    // Sugerida: reponer hasta el doble del mínimo. X: 2 × 5 − 2 = 8. Y: 2 × 3 − 0 = 6. Z tiene stock de sobra.
    await expect(page.getByLabel(`Cantidad a pedir de ${e.x.nombre}`)).toHaveValue('8');
    await expect(page.getByLabel(`Cantidad a pedir de ${e.y.nombre}`)).toHaveValue('6');
    await expect(fila(page, e.z.nombre)).toHaveCount(0);
    const filaX = fila(page, e.x.nombre);
    await expect(filaX).toContainText(e.x.codigo);

    await page.getByLabel(`Cantidad a pedir de ${e.y.nombre}`).fill('4');
    await page.getByRole('button', { name: 'Agregar otro artículo' }).click();
    await page.getByRole('combobox', { name: 'Buscar artículo para agregar' }).fill(e.z.nombre);
    await page.getByRole('option', { name: e.z.nombre }).click();
    await expect(page.getByLabel(`Cantidad a pedir de ${e.z.nombre}`)).toHaveValue('1');

    await expect(page.getByRole('heading', { name: 'Pedido para mandar' })).toBeVisible();
    const pedido = page.getByText(`Hola, te paso un pedido de ${NEGOCIO}:`);
    await expect(pedido).toContainText(`${e.x.codigo} × 8`);
    await expect(pedido).toContainText(`${e.y.codigo} × 4`);
    await expect(pedido).toContainText(`${e.z.codigo} × 1`);
    // 8 × $1.000 + 4 × $500 + 1 × $2.000
    await expect(page.getByText('Total estimado $12.000')).toBeVisible();

    await page.getByRole('button', { name: 'Copiar pedido' }).click();
    await expect(aviso(page, 'Pedido copiado. Pegalo en el mensaje al proveedor.')).toBeVisible();

    // Lo que se quita deja de estar en el pedido.
    await filaX.getByRole('button', { name: 'Quitar' }).click();
    await expect(pedido).not.toContainText(e.x.codigo);
    await expect(page.getByText('Total estimado $4.000')).toBeVisible();
    await page.getByLabel(`Cantidad a pedir de ${e.y.nombre}`).fill('dos');
    await page.getByRole('button', { name: 'Guardar orden' }).click();
    await expect(page.getByRole('alert')).toHaveText('Revisá las cantidades: tienen que ser números enteros.');
    await page.getByLabel(`Cantidad a pedir de ${e.y.nombre}`).fill('4');

    await page.getByRole('button', { name: 'Guardar orden' }).click();
    await expect(aviso(page, 'Orden guardada')).toBeVisible();
    await expect(page).toHaveURL(/\/ordenes$/);
    const orden = fila(page, e.proveedor);
    await expect(orden).toContainText('PENDIENTE');
    await expect(orden).toContainText(ADMIN.nombre);
    await expect(orden).toContainText('2 artículos');
    await expect(orden).toContainText('$4.000');
  });

  test('con la sesión del vendedor, el total estimado suma el costo de un artículo agregado a mano', async ({ page, api }) => {
    const e = await prepararProveedor(api);
    await entrar(page, VENDEDOR.mail);
    await page.goto('/ordenes/nueva');
    await page.getByLabel('Proveedor').selectOption(String(e.proveedorId));
    await expect(page.getByLabel(`Cantidad a pedir de ${e.x.nombre}`)).toHaveValue('8');
    // 8 × $1.000 + 6 × $500
    await expect(page.getByText('Total estimado $11.000')).toBeVisible();

    await page.getByRole('button', { name: 'Agregar otro artículo' }).click();
    await page.getByRole('combobox', { name: 'Buscar artículo para agregar' }).fill(e.z.nombre);
    await page.getByRole('option', { name: e.z.nombre }).click();
    await expect(page.getByLabel(`Cantidad a pedir de ${e.z.nombre}`)).toHaveValue('1');

    // Z tiene costo ($2.000): 8 × $1.000 + 6 × $500 + 1 × $2.000.
    await expect(page.getByText('Total estimado $13.000')).toBeVisible();
    await expect(page.getByText('sin contar los artículos que no tienen costo cargado')).toHaveCount(0);

    await page.getByRole('button', { name: 'Guardar orden' }).click();
    await expect(aviso(page, 'Orden guardada')).toBeVisible();
    const orden = fila(page, e.proveedor);
    await expect(orden).toContainText(VENDEDOR.nombre);
    await expect(orden).toContainText('$13.000');
  });

  test('una recepción parcial suma al stock y la orden sigue pendiente', async ({ page, api }) => {
    const e = await prepararProveedor(api);
    const idOrden = await api.crearOrden(e.proveedorId, [
      { articulo_id: e.x.id, cantidad: 8 },
      { articulo_id: e.y.id, cantidad: 4 },
    ]);
    await entrar(page, VENDEDOR.mail);
    await abrirRecepcion(page, e, idOrden);

    await page.getByRole('button', { name: 'Registrar recepción' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ingresá qué llegó.');

    await page.getByLabel(`Llegó ahora de ${e.x.nombre}`).fill('5');
    // Columnas: artículo, código, pedido, ya recibido, llegó ahora, sigue pendiente.
    await expect(fila(page, e.x.nombre).getByRole('cell').nth(5)).toHaveText('3');
    await page.getByRole('button', { name: 'Registrar recepción' }).click();
    await expect(aviso(page, 'Recepción registrada')).toBeVisible();

    await expect(fila(page, e.x.nombre).getByRole('cell').nth(3)).toHaveText('5');
    await expect(page.getByLabel(`Llegó ahora de ${e.x.nombre}`)).toHaveValue('');
    await expect(page.getByText('PENDIENTE', { exact: true })).toBeVisible();
    expect(await api.stock(e.x.id)).toBe(7);
    expect(await api.stock(e.y.id)).toBe(0);

    await page.goto('/ordenes');
    await expect(fila(page, e.proveedor)).toContainText('2 artículos');
  });

  test('avisa cuando llega más de lo pedido y lo registra al confirmar', async ({ page, api }) => {
    const e = await prepararProveedor(api);
    const idOrden = await api.crearOrden(e.proveedorId, [{ articulo_id: e.x.id, cantidad: 2 }]);
    await entrar(page, ADMIN.mail);
    await abrirRecepcion(page, e, idOrden);

    await page.getByLabel(`Llegó ahora de ${e.x.nombre}`).fill('5');
    await page.getByRole('button', { name: 'Registrar recepción' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Llegó más de lo pedido. ¿Está bien?' });
    await expect(dialogo).toContainText(`${e.x.nombre}: faltaban 2 y llegaron 5`);
    await dialogo.getByRole('button', { name: 'Corregir' }).click();
    await expect(dialogo).toHaveCount(0);
    expect(await api.stock(e.x.id)).toBe(2);

    await page.getByRole('button', { name: 'Registrar recepción' }).click();
    await page.getByRole('dialog', { name: 'Llegó más de lo pedido. ¿Está bien?' }).getByRole('button', { name: 'Sí, registrar' }).click();
    await expect(aviso(page, 'Recepción registrada. La orden quedó RECIBIDA.')).toBeVisible();
    await expect(page).toHaveURL(/\/ordenes$/);
    await expect(fila(page, e.proveedor)).toContainText('RECIBIDA');
    expect(await api.stock(e.x.id)).toBe(7);
  });

  test('"Llegó todo" recibe lo que faltaba y cierra la orden', async ({ page, api }) => {
    const e = await prepararProveedor(api);
    const idOrden = await api.crearOrden(e.proveedorId, [
      { articulo_id: e.x.id, cantidad: 3 },
      { articulo_id: e.y.id, cantidad: 2 },
    ]);
    await entrar(page, VENDEDOR.mail);
    await abrirRecepcion(page, e, idOrden);

    await page.getByRole('button', { name: 'Llegó todo' }).click();
    await expect(aviso(page, 'Recepción registrada. La orden quedó RECIBIDA.')).toBeVisible();
    await expect(page).toHaveURL(/\/ordenes$/);
    const orden = fila(page, e.proveedor);
    await expect(orden).toContainText('RECIBIDA');
    expect(await api.stock(e.x.id)).toBe(5);
    expect(await api.stock(e.y.id)).toBe(2);

    await orden.getByRole('link', { name: 'Ver' }).click();
    await expect(page.getByRole('heading', { name: `Orden Nº ${idOrden} · ${e.proveedor}` })).toBeVisible();
    await expect(page.getByText('RECIBIDA', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Registrar recepción' })).toHaveCount(0);
    await expect(fila(page, e.x.nombre).getByRole('cell').nth(3)).toHaveText('3');
  });

  test('"Ya no lo espero" cierra la orden con lo que llegó y lo que falta deja de figurar como pedido', async ({ page, api }) => {
    const e = await prepararProveedor(api);
    const idOrden = await api.crearOrden(e.proveedorId, [
      { articulo_id: e.x.id, cantidad: 4 },
      { articulo_id: e.y.id, cantidad: 2 },
    ]);
    await entrar(page, VENDEDOR.mail);
    await abrirRecepcion(page, e, idOrden);

    await page.getByLabel(`Llegó ahora de ${e.x.nombre}`).fill('1');
    await page.getByRole('button', { name: 'Ya no lo espero' }).click();
    const dialogo = page.getByRole('dialog', { name: '¿Cerrar la orden sin esperar lo que falta?' });
    await dialogo.getByRole('button', { name: 'Seguir esperando' }).click();
    await expect(dialogo).toHaveCount(0);

    await page.getByRole('button', { name: 'Ya no lo espero' }).click();
    await page.getByRole('dialog', { name: '¿Cerrar la orden sin esperar lo que falta?' }).getByRole('button', { name: 'Cerrar la orden' }).click();
    await expect(aviso(page, 'La orden quedó RECIBIDA.')).toBeVisible();
    await expect(page).toHaveURL(/\/ordenes$/);
    await expect(fila(page, e.proveedor)).toContainText('RECIBIDA');
    expect(await api.stock(e.x.id)).toBe(3);
    expect(await api.stock(e.y.id)).toBe(0);

    // Como lo que faltaba ya no está pedido, vuelve a aparecer en los faltantes del proveedor.
    await page.getByRole('link', { name: 'Nueva orden' }).click();
    await page.getByLabel('Proveedor').selectOption(String(e.proveedorId));
    await expect(page.getByLabel(`Cantidad a pedir de ${e.y.nombre}`)).toHaveValue('6');
    await expect(page.getByLabel(`Cantidad a pedir de ${e.x.nombre}`)).toHaveValue('7');
  });

  test('modifica una orden pendiente y después la cancela', async ({ page, api }) => {
    const e = await prepararProveedor(api);
    const idOrden = await api.crearOrden(e.proveedorId, [{ articulo_id: e.x.id, cantidad: 3 }]);
    await entrar(page, VENDEDOR.mail);
    await abrirRecepcion(page, e, idOrden);

    await page.getByRole('link', { name: 'Modificar la orden' }).click();
    await expect(page.getByRole('heading', { name: `Orden Nº ${idOrden} · ${e.proveedor}` })).toBeVisible();
    await expect(page.getByLabel(`Cantidad a pedir de ${e.x.nombre}`)).toHaveValue('3');
    await page.getByLabel(`Cantidad a pedir de ${e.x.nombre}`).fill('6');
    await page.getByRole('button', { name: 'Guardar orden' }).click();
    await expect(aviso(page, 'Orden guardada')).toBeVisible();
    await expect(fila(page, e.proveedor)).toContainText('$6.000');

    await page.goto(`/ordenes/${idOrden}/editar`);
    await page.getByRole('button', { name: 'Cancelar orden' }).click();
    const dialogo = page.getByRole('dialog', { name: `¿Cancelar la orden Nº ${idOrden}?` });
    await expect(dialogo).toContainText('Lo que ya llegó queda en el stock. Lo que faltaba deja de figurar como pedido.');
    await dialogo.getByRole('button', { name: 'Cancelar orden' }).click();
    await expect(aviso(page, 'Orden cancelada')).toBeVisible();
    await expect(fila(page, e.proveedor)).toContainText('CANCELADA');

    // Una orden cancelada ya no se puede modificar.
    await page.goto(`/ordenes/${idOrden}/editar`);
    await expect(page.getByText('Esta orden ya no está pendiente: no se puede modificar.')).toBeVisible();
  });
});
