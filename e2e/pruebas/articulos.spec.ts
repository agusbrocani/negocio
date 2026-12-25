import { type Page } from '@playwright/test';
import { ADMIN, VENDEDOR, aviso, entrar, esperarCarga, expect, fila, numeroUnico, test, unico } from './utiles';

async function buscarArticulo(page: Page, texto: string) {
  await page.getByLabel('Buscar artículo o código').fill(texto);
  await expect(fila(page, texto).or(page.getByText('No hay artículos que coincidan.')).first()).toBeVisible();
}

test.describe('Artículos (administrador)', () => {
  test.beforeEach(async ({ page }) => {
    await entrar(page, ADMIN.mail);
  });

  test('crea un producto con su proveedor: el precio se calcula con el costo y la ganancia', async ({ page, api }) => {
    const id = unico();
    const proveedor = `Proveedor del artículo ${id}`;
    const idProveedor = await api.crearProveedor({ nombre: proveedor });
    const nombre = `Cerradura nueva ${id}`;
    const codigo = `N${numeroUnico()}`;

    await page.goto('/articulos');
    await page.getByRole('link', { name: 'Nuevo artículo' }).click();
    await expect(page.getByRole('heading', { name: 'Nuevo artículo' })).toBeVisible();

    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ingresá el nombre.');

    await page.getByLabel('Nombre').fill(nombre);
    await expect(page.getByLabel('Tipo')).toHaveValue('Producto');
    await page.getByLabel('Código corto').fill('501');
    await page.getByLabel('Código de barras').fill(numeroUnico());
    await page.getByLabel('Costo').fill('1000');
    await page.getByLabel('Ganancia (%)').fill('50');
    await expect(page.getByLabel('Precio')).toHaveValue('1500');
    // Si se cambia el precio, se recalcula la ganancia.
    await page.getByLabel('Precio').fill('1600');
    await expect(page.getByLabel('Ganancia (%)')).toHaveValue('60');
    await page.getByLabel('Precio').fill('1500');
    await page.getByLabel('Stock').fill('7');
    await page.getByLabel('Mínimo').fill('2');
    await page.getByRole('button', { name: 'Agregar proveedor' }).click();
    await page.getByLabel('Proveedor').selectOption({ label: proveedor });
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ingresá el código de cada proveedor.');
    await page.getByLabel('Su código').fill(`SU-${id}`);

    // El código corto 501 ya es de un artículo de ejemplo.
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ese código ya es de otro artículo: Llave virgen doble paleta.');
    await page.getByLabel('Código corto').fill(codigo);
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(aviso(page, 'Artículo guardado')).toBeVisible();
    await expect(page).toHaveURL(/\/articulos$/);
    await buscarArticulo(page, codigo);
    const f = fila(page, nombre);
    // Código, artículo, stock, mínimo, costo, ganancia, precio.
    await expect(f.getByRole('cell').nth(0)).toHaveText(codigo);
    await expect(f.getByRole('cell').nth(2)).toHaveText('7');
    await expect(f.getByRole('cell').nth(3)).toHaveText('2');
    await expect(f.getByRole('cell').nth(4)).toHaveText('$1.000');
    await expect(f.getByRole('cell').nth(5)).toHaveText('$500');
    await expect(f.getByRole('cell').nth(6)).toHaveText('$1.500');

    await f.getByRole('button', { name: 'Editar' }).click();
    await expect(page.getByRole('heading', { name: nombre })).toBeVisible();
    await expect(page.getByLabel('Proveedor')).toHaveValue(String(idProveedor));
    await expect(page.getByLabel('Su código')).toHaveValue(`SU-${id}`);
  });

  test('crea un servicio sin precio, que queda "A definir"', async ({ page }) => {
    const nombre = `Servicio de prueba ${unico()}`;
    await page.goto('/articulos/nuevo');
    await page.getByLabel('Nombre').fill(nombre);
    await page.getByLabel('Tipo').selectOption('Servicio');
    await expect(page.getByLabel('Stock')).toHaveCount(0);
    await expect(page.getByLabel('Mínimo')).toHaveCount(0);
    await expect(page.getByText('Descuenta de otro artículo')).toHaveCount(0);
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Artículo guardado. El precio se pide en cada venta.')).toBeVisible();

    await page.getByLabel('Mostrar').selectOption('servicios');
    await buscarArticulo(page, nombre);
    const f = fila(page, nombre);
    await expect(f.getByRole('cell').nth(2)).toHaveText('Servicio');
    await expect(f.getByRole('cell').nth(6)).toHaveText('A definir');
  });

  test('una copia de llave descuenta el stock de la llave virgen', async ({ page, api }) => {
    const id = unico();
    const virgen = `Llave virgen de prueba ${id}`;
    const copia = `Copia de prueba ${id}`;
    const idVirgen = await api.crearArticulo({ nombre: virgen, precio: 800, stock: 20, minimo: 5 });

    await page.goto('/articulos/nuevo');
    await page.getByLabel('Nombre').fill(copia);
    await page.getByLabel('Precio').fill('2500');
    await page.getByRole('button', { name: 'Elegir artículo' }).click();
    await page.getByRole('combobox', { name: 'Buscar la llave virgen' }).fill(virgen);
    await page.getByRole('option', { name: virgen }).click();
    await expect(page.getByText(`Descuenta de ${virgen}: usa su stock y su mínimo.`)).toBeVisible();
    await expect(page.getByLabel('Stock')).toHaveCount(0);
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Artículo guardado')).toBeVisible();

    await buscarArticulo(page, copia);
    await expect(fila(page, copia)).toContainText(`Descuenta de ${virgen}`);
    await expect(fila(page, copia).getByRole('cell').nth(2)).toHaveText('20');

    // Al vender la copia, baja el stock de la llave virgen.
    const copias = await api.get<{ id: number; nombre: string }[]>(`/articulos?q=${encodeURIComponent(copia)}`);
    const idCopia = copias.find((a) => a.nombre === copia)!.id;
    await api.crearVenta([{ articulo_id: idCopia, descripcion: copia, cantidad: 3, precio: 2500 }]);
    expect(await api.stock(idVirgen)).toBe(17);
  });

  test('edita el precio y el cambio queda en el historial de precios', async ({ page, api }) => {
    const nombre = `Candado para editar ${unico()}`;
    await api.crearArticulo({ nombre, costo: 1000, ganancia: 100, precio: 2000, stock: 4 });

    await page.goto('/articulos');
    await buscarArticulo(page, nombre);
    await fila(page, nombre).getByRole('button', { name: 'Editar' }).click();
    await expect(page.getByRole('heading', { name: nombre })).toBeVisible();
    await expect(page.getByLabel('Precio')).toHaveValue('2000');

    await page.getByLabel('Precio').fill('2500');
    await expect(page.getByLabel('Ganancia (%)')).toHaveValue('150');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Artículo guardado')).toBeVisible();

    await buscarArticulo(page, nombre);
    await expect(fila(page, nombre).getByRole('cell').nth(6)).toHaveText('$2.500');
    await expect(fila(page, nombre).getByRole('cell').nth(5)).toHaveText('$1.500');

    await fila(page, nombre).getByRole('button', { name: 'Editar' }).click();
    await expect(page.getByRole('heading', { name: 'Cambios de precio' })).toBeVisible();
    const cambios = page.getByRole('heading', { name: 'Cambios de precio' }).locator('..').getByRole('row');
    // Encabezado, el cambio de recién y el alta.
    await expect(cambios).toHaveCount(3);
    const ultimo = cambios.nth(1);
    // Cuándo, costo antes, costo después, precio antes, precio después, quién.
    await expect(ultimo.getByRole('cell').nth(3)).toHaveText('$2.000');
    await expect(ultimo.getByRole('cell').nth(4)).toHaveText('$2.500');
    await expect(ultimo.getByRole('cell').nth(5)).toHaveText(`${ADMIN.nombre}, a mano`);
    await expect(ultimo.getByRole('cell').nth(0)).toContainText('Hoy, ');
    const alta = cambios.nth(2);
    await expect(alta.getByRole('cell').nth(3)).toHaveText('—');
    await expect(alta.getByRole('cell').nth(4)).toHaveText('$2.000');
  });

  test('da de baja un artículo, deja de venderse, y se reactiva', async ({ page, api }) => {
    const nombre = `Cerrojo para dar de baja ${unico()}`;
    await api.crearArticulo({ nombre, precio: 12000, stock: 2 });

    await page.goto('/articulos');
    await buscarArticulo(page, nombre);
    await fila(page, nombre).getByRole('button', { name: 'Editar' }).click();
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    const dialogo = page.getByRole('dialog', { name: `¿Dar de baja ${nombre}?` });
    await expect(dialogo).toContainText('Deja de aparecer en Registrar Venta y en las búsquedas.');
    await dialogo.getByRole('button', { name: 'Dar de baja' }).click();
    await expect(aviso(page, 'Artículo dado de baja')).toBeVisible();
    await expect(page).toHaveURL(/\/articulos$/);

    await buscarArticulo(page, nombre);
    await expect(page.getByText('No hay artículos que coincidan.')).toBeVisible();

    await page.goto('/venta');
    await page.getByLabel('Buscar por nombre, código o código de barras').fill(nombre);
    await expect(page.getByText(`No hay ningún artículo con “${nombre}”. Apretá Enter para venderlo igual.`)).toBeVisible();

    await page.goto('/articulos');
    await page.getByLabel('Mostrar').selectOption('bajas');
    await buscarArticulo(page, nombre);
    await fila(page, nombre).getByRole('button', { name: 'Editar' }).click();
    await expect(page.getByText('DADO DE BAJA')).toBeVisible();
    await page.getByRole('button', { name: 'Reactivar' }).click();
    await page.getByRole('dialog', { name: `¿Reactivar ${nombre}?` }).getByRole('button', { name: 'Reactivar' }).click();
    await expect(aviso(page, 'Artículo reactivado')).toBeVisible();
    await expect(page.getByText('DADO DE BAJA')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Dar de baja' })).toBeVisible();

    await page.goto('/articulos');
    await buscarArticulo(page, nombre);
    await expect(fila(page, nombre)).toContainText('$12.000');
  });

  test('el filtro Stock bajo muestra los artículos por debajo del mínimo', async ({ page, api }) => {
    const id = unico();
    const bajo = `Pila con poco stock ${id}`;
    const sobrado = `Pila con mucho stock ${id}`;
    await api.crearArticulo({ nombre: bajo, precio: 3000, stock: 1, minimo: 4 });
    await api.crearArticulo({ nombre: sobrado, precio: 3000, stock: 10, minimo: 4 });

    await page.goto('/articulos');
    await buscarArticulo(page, id);
    await expect(fila(page, bajo)).toContainText('Bajo');
    await expect(fila(page, sobrado)).not.toContainText('Bajo');
    await page.getByLabel('Mostrar').selectOption('stock-bajo');
    await esperarCarga(page);
    await expect(fila(page, bajo)).toBeVisible();
    await expect(fila(page, sobrado)).toHaveCount(0);
  });
});

test.describe('Artículos (vendedor)', () => {
  test('el vendedor ve el catálogo sin costos y actualiza un precio, que queda en el historial', async ({ page, api }) => {
    const nombre = `Carcasa para actualizar ${unico()}`;
    await api.crearArticulo({ nombre, costo: 500, ganancia: 100, precio: 1000, stock: 6 });

    await entrar(page, VENDEDOR.mail);
    await page.goto('/articulos');
    await expect(page.getByRole('link', { name: 'Nuevo artículo' })).toHaveCount(0);
    await expect(page.getByLabel('Mostrar')).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Costo' })).toHaveCount(0);
    await buscarArticulo(page, nombre);
    await expect(fila(page, nombre)).toContainText('$1.000');

    await fila(page, nombre).getByRole('button', { name: 'Actualizar Precio' }).click();
    const dialogo = page.getByRole('dialog', { name: `Actualizar Precio · ${nombre}` });
    await expect(dialogo).toContainText('Precio actual: $1.000');
    await dialogo.getByLabel('Precio nuevo').fill('0');
    await dialogo.getByRole('button', { name: 'Guardar precio' }).click();
    await expect(dialogo.getByRole('alert')).toHaveText('Ingresá un precio mayor que cero.');
    await dialogo.getByLabel('Precio nuevo').fill('1.300');
    await dialogo.getByRole('button', { name: 'Guardar precio' }).click();
    await expect(aviso(page, 'Precio actualizado')).toBeVisible();
    await expect(dialogo).toHaveCount(0);
    await expect(fila(page, nombre)).toContainText('$1.300');

    await fila(page, nombre).getByRole('button', { name: 'Actualizar Precio' }).click();
    const otraVez = page.getByRole('dialog', { name: `Actualizar Precio · ${nombre}` });
    await expect(otraVez).toContainText('Precio actual: $1.300');
    await expect(otraVez.getByRole('heading', { name: 'Cambios anteriores' })).toBeVisible();
    const cambio = otraVez.getByRole('row').nth(1);
    await expect(cambio).toContainText('$1.000');
    await expect(cambio).toContainText('$1.300');
    await expect(cambio).toContainText(`${VENDEDOR.nombre}, a mano`);
    await otraVez.getByRole('button', { name: 'Cancelar' }).click();
    await expect(otraVez).toHaveCount(0);

    // El precio nuevo recalcula la ganancia con el costo.
    const a = await api.articulo((await api.get<{ id: number; nombre: string }[]>(`/articulos?q=${encodeURIComponent(nombre)}`)).find((x) => x.nombre === nombre)!.id);
    expect(a.precio).toBe(1300);
    expect(a.ganancia).toBe(160);
  });
});
