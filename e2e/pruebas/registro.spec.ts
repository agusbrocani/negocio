import { ADMIN, VENDEDOR, entrar, esperarCarga, expect, fila, test, unico } from './utiles';

test.describe('Registro de Cambios', () => {
  test('filtra los cambios por tipo y por persona', async ({ page, api, apiVendedor }) => {
    const id = unico();
    const proveedor = `Proveedor del registro ${id}`;
    const articulo = `Artículo del registro ${id}`;
    // Un cambio del admin (tipo Proveedores) y otro del vendedor (tipo Precios).
    await api.crearProveedor({ nombre: proveedor });
    const idArticulo = await api.crearArticulo({ nombre: articulo, precio: 1000 });
    await apiVendedor.put(`/articulos/${idArticulo}/precio`, { precio: 1100 });

    const delAdmin = `Creó el proveedor: ${proveedor}`;
    const delVendedor = `Actualizó el precio: ${articulo}`;
    const alta = `Creó el artículo: ${articulo}`;

    await entrar(page, ADMIN.mail);
    await page.goto('/registro');
    await expect(page.getByRole('heading', { name: 'Registro de Cambios' })).toBeVisible();
    await esperarCarga(page);
    await expect(fila(page, delAdmin)).toContainText(ADMIN.nombre);
    const cambioPrecio = fila(page, delVendedor);
    // Cuándo, quién, qué hizo, antes, después.
    await expect(cambioPrecio.getByRole('cell')).toHaveText([/^Hoy, \d\d:\d\d$/, VENDEDOR.nombre, delVendedor, '$1.000', '$1.100']);

    const que = page.getByLabel(/^Qué/);
    const quien = page.getByLabel(/^Quién/);

    await que.selectOption('Proveedores');
    await expect(fila(page, delVendedor)).toHaveCount(0);
    await expect(fila(page, delAdmin)).toBeVisible();

    await que.selectOption('');
    await quien.selectOption({ label: VENDEDOR.nombre });
    await expect(fila(page, delAdmin)).toHaveCount(0);
    await expect(fila(page, alta)).toHaveCount(0);
    await expect(fila(page, delVendedor)).toBeVisible();

    await que.selectOption('Precios');
    await expect(fila(page, delVendedor)).toBeVisible();
    await que.selectOption('Roles');
    await expect(fila(page, delVendedor)).toHaveCount(0);

    await quien.selectOption({ label: ADMIN.nombre });
    await que.selectOption('Artículos');
    await expect(fila(page, alta)).toBeVisible();
    await expect(fila(page, delVendedor)).toHaveCount(0);
    await expect(fila(page, delAdmin)).toHaveCount(0);
  });

  test('anota cada inicio de sesión, con la fecha y quién entró', async ({ page }) => {
    await entrar(page, ADMIN.mail);
    await page.goto('/registro');
    await esperarCarga(page);
    await page.getByLabel(/^Qué/).selectOption('Inicios de sesión');
    await page.getByLabel(/^Quién/).selectOption({ label: ADMIN.nombre });

    // Quedan sólo los inicios de sesión (además de la fila de títulos).
    await expect(page.getByRole('row').filter({ hasNotText: 'Inició sesión' })).toHaveCount(1);
    await expect(fila(page, 'Inició sesión').first().getByRole('cell')).toHaveText([/^Hoy, \d\d:\d\d$/, ADMIN.nombre, 'Inició sesión', '', '']);
  });

  test('sin cambios en las fechas elegidas lo dice', async ({ page }) => {
    await entrar(page, ADMIN.mail);
    await page.goto('/registro');
    await esperarCarga(page);
    // Antes de que existieran los datos de ejemplo no hay cambios.
    await page.getByLabel('Desde', { exact: true }).fill('01/01/2020');
    await page.getByLabel('Hasta', { exact: true }).fill('31/01/2020');
    await expect(page.getByText('No hay cambios con esos filtros.')).toBeVisible();
  });
});
