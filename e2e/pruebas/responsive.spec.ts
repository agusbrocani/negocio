import { ADMIN, entrar, esperarCarga, expect, test } from './utiles';

const PANTALLAS = [
  '/venta',
  '/ventas',
  '/trabajos',
  '/trabajos/nuevo',
  '/pagos',
  '/ordenes',
  '/ordenes/nueva',
  '/articulos',
  '/articulos/nuevo',
  '/no-cargados',
  '/lista-precios',
  '/proveedores',
  '/reportes',
  '/usuarios',
  '/registro',
  '/cambiar-contrasena',
];

test.describe('Pantallas de distintos anchos', () => {
  test('a 820 px el menú pasa a un botón "Menú" que abre un panel', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1000 });
    await entrar(page, ADMIN.mail);
    await page.goto('/venta');
    await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();

    const boton = page.getByRole('button', { name: 'Menú' });
    const menu = page.getByRole('navigation', { name: 'Principal' });
    await expect(boton).toBeVisible();
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).not.toBeInViewport();

    await boton.click();
    await expect(boton).toHaveAttribute('aria-expanded', 'true');
    await expect(menu).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Cerrar Sesión' })).toBeInViewport();

    // Al elegir una pantalla, el panel se cierra.
    await menu.getByRole('link', { name: 'Trabajos' }).click();
    await expect(page.getByRole('heading', { name: 'Trabajos', exact: true })).toBeVisible();
    await expect(boton).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).not.toBeInViewport();

    // Tocando fuera del panel también se cierra.
    await boton.click();
    await expect(menu).toBeInViewport();
    await page.mouse.click(810, 500);
    await expect(menu).not.toBeInViewport();
  });

  test('a 1366 px el menú se ve siempre, sin botón "Menú"', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await entrar(page, ADMIN.mail);
    await page.goto('/venta');
    await expect(page.getByRole('navigation', { name: 'Principal' })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Menú' })).toBeHidden();
  });

  for (const ancho of [1024, 1366]) {
    test(`a ${ancho} px las pantallas principales no se desplazan de costado`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 768 });
      await entrar(page, ADMIN.mail);
      const conDesplazamiento: string[] = [];
      for (const ruta of PANTALLAS) {
        await page.goto(ruta);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await esperarCarga(page);
        const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (sobra > 0) conDesplazamiento.push(`${ruta} (${sobra} px de más)`);
      }
      expect(conDesplazamiento, 'Pantallas con desplazamiento horizontal').toEqual([]);
    });
  }

  test('a 1366×768 "Cerrar Sesión" se ve sin desplazar el menú', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    // El administrador tiene el menú más largo, con los avisos de pendientes.
    await entrar(page, ADMIN.mail);
    await page.goto('/venta');
    await expect(page.getByRole('navigation', { name: 'Administración' })).toBeVisible();
    const salir = page.getByRole('button', { name: 'Cerrar Sesión' });
    await expect(salir).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'Cambiar Contraseña' })).toBeInViewport({ ratio: 1 });
    const caja = await salir.boundingBox();
    expect(caja).not.toBeNull();
    expect(caja!.y + caja!.height).toBeLessThanOrEqual(768);
    const menu = page.getByRole('navigation', { name: 'Principal' }).locator('..');
    const desplazado = await menu.evaluate((m) => m.scrollTop);
    expect(desplazado).toBe(0);
  });
});
