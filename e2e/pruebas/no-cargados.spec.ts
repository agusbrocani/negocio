import { type Page } from '@playwright/test';
import { ADMIN, type Api, aviso, entrar, expect, test, unico } from './utiles';

/** Vende por la API algo que no está en el catálogo y devuelve su descripción. */
async function venderNoCargado(api: Api, que: string, cantidad: number, precio: number): Promise<string> {
  const descripcion = `${que} ${unico()}`;
  await api.crearVenta([{ articulo_id: null, descripcion, cantidad, precio }]);
  return descripcion;
}

const tarjeta = (page: Page, descripcion: string) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name: descripcion, exact: true }) });

test.describe('Ítems No Cargados', () => {
  test.beforeEach(async ({ page }) => {
    await entrar(page, ADMIN.mail);
  });

  test('el menú avisa cuántos hay y la lista muestra lo vendido sin estar cargado', async ({ page, api }) => {
    const descripcion = await venderNoCargado(api, 'Manija suelta', 2, 1500);
    await page.goto('/venta');
    await expect(page.getByRole('link', { name: /^Ítems No Cargados \d+ pendientes$/ })).toBeVisible();
    await page.getByRole('link', { name: /^Ítems No Cargados/ }).click();
    await expect(page.getByRole('heading', { name: 'Ítems No Cargados' })).toBeVisible();
    await expect(tarjeta(page, descripcion)).toContainText(`2 a $1.500 · Hoy, `);
    await expect(tarjeta(page, descripcion)).toContainText(ADMIN.nombre);
  });

  test('vincula un ítem a un artículo y se descuenta del stock lo que se vendió', async ({ page, api }) => {
    const descripcion = await venderNoCargado(api, 'Cerradura de portón', 2, 32000);
    const nombre = `Cerradura para portón ${unico()}`;
    const idArticulo = await api.crearArticulo({ nombre, costo: 16000, precio: 32000, stock: 10 });

    await page.goto('/no-cargados');
    await tarjeta(page, descripcion).getByRole('button', { name: 'Vincular a un artículo' }).click();
    const dialogo = page.getByRole('dialog', { name: `Vincular “${descripcion}”` });
    await expect(dialogo.getByRole('button', { name: 'Vincular' })).toBeDisabled();
    await dialogo.getByRole('combobox', { name: 'Buscar artículo' }).fill(nombre);
    await dialogo.getByRole('option', { name: nombre }).click();
    await expect(dialogo.getByText(`${nombre} · $32.000`)).toBeVisible();

    // Se puede cambiar el elegido.
    await dialogo.getByRole('button', { name: 'Cambiar' }).click();
    await dialogo.getByRole('combobox', { name: 'Buscar artículo' }).fill(nombre);
    await expect(dialogo.getByRole('option', { name: nombre })).toBeVisible();
    await dialogo.getByRole('combobox', { name: 'Buscar artículo' }).press('ArrowDown');
    await expect(dialogo.getByRole('option', { name: nombre })).toHaveAttribute('aria-selected', 'true');
    await dialogo.getByRole('combobox', { name: 'Buscar artículo' }).press('Enter');
    await expect(dialogo.getByText(`${nombre} · $32.000`)).toBeVisible();

    await dialogo.getByRole('button', { name: 'Vincular' }).click();
    await expect(aviso(page, 'Ítem regularizado')).toBeVisible();
    await expect(dialogo).toHaveCount(0);
    await expect(tarjeta(page, descripcion)).toHaveCount(0);
    expect(await api.stock(idArticulo)).toBe(8);
  });

  test('crea un artículo a partir de un ítem, con la descripción y el precio ya cargados', async ({ page, api }) => {
    const descripcion = await venderNoCargado(api, 'Funda para llave', 3, 1500);

    await page.goto('/no-cargados');
    await tarjeta(page, descripcion).getByRole('button', { name: 'Crear artículo' }).click();
    const dialogo = page.getByRole('dialog', { name: `Crear artículo con “${descripcion}”` });
    await expect(dialogo.getByLabel('Nombre')).toHaveValue(descripcion);
    await expect(dialogo.getByLabel('Precio')).toHaveValue('1500');
    await expect(dialogo.getByText('Poné lo que queda hoy: lo vendido ya no está.')).toBeVisible();
    await dialogo.getByLabel('Costo').fill('600');
    await dialogo.getByLabel('Stock').fill('9');
    await dialogo.getByRole('button', { name: 'Crear artículo' }).click();
    await expect(aviso(page, 'Ítem regularizado')).toBeVisible();
    await expect(dialogo).toHaveCount(0);
    await expect(tarjeta(page, descripcion)).toHaveCount(0);

    // El artículo quedó en el catálogo con el stock que se puso (lo vendido no se descuenta otra vez).
    await page.goto('/articulos');
    await page.getByLabel('Buscar artículo o código').fill(descripcion);
    const f = page.getByRole('row').filter({ hasText: descripcion });
    await expect(f.getByRole('cell').nth(2)).toHaveText('9');
    await expect(f.getByRole('cell').nth(6)).toHaveText('$1.500');
  });

  test('marca un ítem como algo único, con su costo', async ({ page, api }) => {
    const descripcion = await venderNoCargado(api, 'Cerradura antigua restaurada', 1, 45000);

    await page.goto('/no-cargados');
    await tarjeta(page, descripcion).getByRole('button', { name: 'Fue algo único' }).click();
    const dialogo = page.getByRole('dialog', { name: `“${descripcion}” fue algo único` });
    await dialogo.getByLabel('Costo (opcional)').fill('mucho');
    await dialogo.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialogo.getByRole('alert')).toHaveText('El costo no es válido.');
    await dialogo.getByLabel('Costo (opcional)').fill('20000');
    await dialogo.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Ítem regularizado')).toBeVisible();
    await expect(tarjeta(page, descripcion)).toHaveCount(0);
  });

  test('cerrar la ventana con Escape no regulariza nada', async ({ page, api }) => {
    const descripcion = await venderNoCargado(api, 'Llavero', 1, 800);
    await page.goto('/no-cargados');
    await tarjeta(page, descripcion).getByRole('button', { name: 'Fue algo único' }).click();
    const dialogo = page.getByRole('dialog', { name: `“${descripcion}” fue algo único` });
    await expect(dialogo).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialogo).toHaveCount(0);
    await expect(tarjeta(page, descripcion)).toBeVisible();
    // El foco vuelve al botón que abrió la ventana.
    await expect(tarjeta(page, descripcion).getByRole('button', { name: 'Fue algo único' })).toBeFocused();
  });
});
