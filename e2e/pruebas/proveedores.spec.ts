import { ADMIN, aviso, entrar, expect, fila, test, unico } from './utiles';

test.describe('Proveedores', () => {
  test('crea un proveedor, lo modifica, lo da de baja y lo reactiva', async ({ page }) => {
    const nombre = `Proveedor nuevo ${unico()}`;
    await entrar(page, ADMIN.mail);
    await page.goto('/proveedores');
    await expect(page.getByRole('heading', { name: 'Proveedores' })).toBeVisible();

    await page.getByRole('button', { name: 'Nuevo proveedor' }).click();
    let dialogo = page.getByRole('dialog', { name: 'Nuevo proveedor' });
    await dialogo.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialogo.getByRole('alert')).toHaveText('Ingresá el nombre.');

    await dialogo.getByLabel('Nombre').fill(nombre);
    await dialogo.getByLabel('Cómo se le pide').selectOption('Mail');
    await dialogo.getByLabel('Teléfono', { exact: true }).fill('11 4000-1234');
    await dialogo.getByLabel('Mail', { exact: true }).fill('ventas@proveedor.example');
    await dialogo.getByLabel('Ganancia (%)').fill('-5');
    await dialogo.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialogo.getByRole('alert')).toHaveText('La ganancia no es válida.');
    await dialogo.getByLabel('Ganancia (%)').fill('40');
    await dialogo.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Proveedor guardado')).toBeVisible();
    await expect(dialogo).toHaveCount(0);

    const f = fila(page, nombre);
    // Proveedor, cómo se le pide, teléfono, ganancia, órdenes pendientes.
    await expect(f.getByRole('cell').nth(1)).toHaveText('Mail');
    await expect(f.getByRole('cell').nth(2)).toHaveText('11 4000-1234');
    await expect(f.getByRole('cell').nth(3)).toHaveText('40 %');
    await expect(f.getByRole('cell').nth(4)).toHaveText('—');

    await f.getByRole('button', { name: 'Editar' }).click();
    dialogo = page.getByRole('dialog', { name: nombre });
    await expect(dialogo.getByLabel('Mail', { exact: true })).toHaveValue('ventas@proveedor.example');
    await dialogo.getByLabel('Ganancia (%)').fill('45,5');
    await dialogo.getByLabel('Cómo se le pide').selectOption('Por teléfono');
    await dialogo.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Proveedor guardado')).toBeVisible();
    await expect(f.getByRole('cell').nth(3)).toHaveText('45,5 %');
    await expect(f.getByRole('cell').nth(1)).toHaveText('Por teléfono');

    await f.getByRole('button', { name: 'Editar' }).click();
    await page.getByRole('dialog', { name: nombre }).getByRole('button', { name: 'Dar de baja este proveedor' }).click();
    await expect(aviso(page, 'Proveedor dado de baja')).toBeVisible();
    await expect(f).toContainText('De baja');

    // Un proveedor dado de baja no aparece para hacerle una orden.
    await page.goto('/ordenes/nueva');
    await expect(page.getByLabel('Proveedor')).toBeVisible();
    await expect(page.getByLabel('Proveedor').getByRole('option', { name: nombre })).toHaveCount(0);

    await page.goto('/proveedores');
    await fila(page, nombre).getByRole('button', { name: 'Editar' }).click();
    await page.getByRole('dialog', { name: nombre }).getByRole('button', { name: 'Reactivar este proveedor' }).click();
    await expect(aviso(page, 'Proveedor reactivado')).toBeVisible();
    await expect(fila(page, nombre)).not.toContainText('De baja');
  });

  test('muestra cuántas órdenes pendientes tiene cada proveedor', async ({ page, api }) => {
    const id = unico();
    const nombre = `Proveedor con órdenes ${id}`;
    const proveedorId = await api.crearProveedor({ nombre });
    const articulo = await api.crearArticulo({ nombre: `Artículo pedido ${id}`, stock: 0, minimo: 1, proveedores: [{ proveedor_id: proveedorId, codigo: `OP-${id}` }] });
    await api.crearOrden(proveedorId, [{ articulo_id: articulo, cantidad: 2 }]);
    await api.crearOrden(proveedorId, [{ articulo_id: articulo, cantidad: 1 }]);

    await entrar(page, ADMIN.mail);
    await page.goto('/proveedores');
    await expect(fila(page, nombre).getByRole('cell').nth(4)).toHaveText('2');
  });
});
