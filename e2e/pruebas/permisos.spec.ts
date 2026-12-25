import { ADMIN, VENDEDOR, entrar, expect, test } from './utiles';

const DE_ADMIN = ['Ítems No Cargados', 'Lista de Precios', 'Proveedores', 'Reportes', 'Usuarios', 'Registro de Cambios'];
const COMUNES = ['Registrar Venta', 'Ventas del día', 'Trabajos', 'Órdenes de Compra', 'Artículos'];

test.describe('Permisos', () => {
  test('el vendedor no ve las opciones de administrador en el menú', async ({ page }) => {
    await entrar(page, VENDEDOR.mail);
    await page.goto('/venta');
    const principal = page.getByRole('navigation', { name: 'Principal' });
    for (const texto of COMUNES) await expect(principal.getByRole('link', { name: texto })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Administración' })).toHaveCount(0);
    for (const texto of DE_ADMIN) await expect(page.getByRole('link', { name: new RegExp(`^${texto}`) })).toHaveCount(0);
  });

  test('el administrador ve también las opciones de administración', async ({ page }) => {
    await entrar(page, ADMIN.mail);
    await page.goto('/venta');
    const admin = page.getByRole('navigation', { name: 'Administración' });
    for (const texto of DE_ADMIN) await expect(admin.getByRole('link', { name: new RegExp(`^${texto}`) })).toBeVisible();
    await expect(page.getByText(`${ADMIN.nombre} · Administrador`)).toBeVisible();
  });

  for (const ruta of ['/no-cargados', '/lista-precios', '/proveedores', '/reportes', '/usuarios', '/registro', '/articulos/nuevo']) {
    test(`el vendedor que entra a ${ruta} por la dirección ve que es sólo para administradores`, async ({ page }) => {
      await entrar(page, VENDEDOR.mail);
      await page.goto(ruta);
      await expect(page.getByText('Esta pantalla es sólo para administradores.')).toBeVisible();
      await page.getByRole('link', { name: 'Ir a Registrar Venta' }).click();
      await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();
    });
  }

  test('una pantalla que no existe lo avisa y ofrece volver a Registrar Venta', async ({ page }) => {
    await entrar(page, VENDEDOR.mail);
    await page.goto('/esta-pantalla-no-existe');
    await expect(page.getByText('Esta pantalla no existe.')).toBeVisible();
    await page.getByRole('link', { name: 'Ir a Registrar Venta' }).click();
    await expect(page).toHaveURL(/\/venta$/);
  });

  test('sin conexión con el servidor muestra "No se pudo conectar" y "Probar de nuevo" vuelve a intentar', async ({ page }) => {
    await entrar(page, VENDEDOR.mail);
    let intentos = 0;
    await page.route('**/api/auth/yo', async (ruta) => {
      intentos += 1;
      await ruta.abort('failed');
    });
    await page.goto('/venta');
    await expect(page.getByRole('heading', { name: 'No se pudo conectar' })).toBeVisible();
    await expect(page.getByText('La app no responde.')).toBeVisible();

    // Sigue sin conexión: vuelve a probar y sigue avisando.
    const antes = intentos;
    await page.getByRole('button', { name: 'Probar de nuevo' }).click();
    await expect.poll(() => intentos).toBeGreaterThan(antes);
    await expect(page.getByRole('heading', { name: 'No se pudo conectar' })).toBeVisible();

    // Vuelve la conexión.
    await page.unroute('**/api/auth/yo');
    await page.getByRole('button', { name: 'Probar de nuevo' }).click();
    await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();
  });

  test('si la sesión se cierra en el servidor, la app lo avisa y vuelve a Iniciar Sesión', async ({ page }) => {
    await entrar(page, VENDEDOR.mail);
    await page.goto('/trabajos');
    await expect(page.getByRole('heading', { name: 'Trabajos', exact: true })).toBeVisible();
    await page.context().clearCookies();
    await page.getByRole('link', { name: 'Órdenes de Compra' }).click();
    await expect(page.getByText('Tu sesión se cerró. Volvé a iniciar sesión.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Iniciar Sesión' })).toBeVisible();
  });
});
