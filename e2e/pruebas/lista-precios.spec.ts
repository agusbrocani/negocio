import { fileURLToPath } from 'node:url';
import { ADMIN, aviso, entrar, expect, fila, test, unico } from './utiles';

// Lista de un proveedor con los códigos E2E-LP-001 a E2E-LP-004 y uno que no está en el catálogo.
// Se rehace con: node e2e/archivos/generar-lista-precios.mjs
const LISTA = fileURLToPath(new URL('../archivos/lista-precios-proveedor.xlsx', import.meta.url));

test.describe('Lista de Precios', () => {
  test('importa el Excel de un proveedor nuevo, recalcula los precios y se puede deshacer', async ({ page, api }) => {
    const id = unico();
    const proveedor = `Proveedor con lista ${id}`;
    const proveedorId = await api.crearProveedor({ nombre: proveedor, ganancia: 50 });
    const articulo = (letra: string, codigo: string, d: { costo: number; ganancia: number | null; precio: number | null }) =>
      api.crearArticulo({ nombre: `Artículo ${letra} de la lista ${id}`, stock: 1, ...d, proveedores: [{ proveedor_id: proveedorId, codigo }] });
    // A no tiene ganancia propia: usa la del proveedor (50 %). B usa la suya (100 %). C no tiene precio: sólo cambia el costo.
    const a = await articulo('A', 'E2E-LP-001', { costo: 1000, ganancia: null, precio: 2000 });
    const b = await articulo('B', 'E2E-LP-002', { costo: 500, ganancia: 100, precio: 1000 });
    const c = await articulo('C', 'E2E-LP-003', { costo: 300, ganancia: null, precio: null });
    const d = await articulo('D', 'E2E-LP-004', { costo: 700, ganancia: null, precio: 1400 });

    await entrar(page, ADMIN.mail);
    await page.goto('/articulos');
    await page.getByRole('link', { name: 'Importar Lista de Precios' }).click();
    await expect(page.getByRole('heading', { name: 'Importar Lista de Precios' })).toBeVisible();
    const importar = page.getByRole('button', { name: 'Importar Lista de Precios' });
    await expect(importar).toBeDisabled();

    await page.getByLabel('Proveedor').selectOption(String(proveedorId));
    await expect(page.getByLabel('Proveedor')).toContainText(`${proveedor} (ganancia 50 %)`);
    await page.getByLabel('Archivo Excel').setInputFiles(LISTA);

    // Proveedor nuevo: las columnas se adivinan por el encabezado (la fila de título de arriba no cuenta).
    await expect(page.getByText(/El archivo tiene 5 filas\./)).toBeVisible();
    await expect(page.getByLabel('Columna del código')).toHaveValue('0');
    await expect(page.getByLabel('Columna de la descripción')).toHaveValue('1');
    await expect(page.getByLabel('Columna del costo')).toHaveValue('2');
    const muestra = page.getByRole('table', { name: 'Primeras filas del archivo' });
    await expect(muestra.getByRole('columnheader', { name: 'Precio neto' })).toBeVisible();
    await expect(fila(muestra, 'E2E-LP-001')).toContainText('Cerradura de prueba A');

    await importar.click();
    await expect(aviso(page, 'Lista importada: 3 precios cambiaron')).toBeVisible();

    const resultado = page.getByRole('heading', { name: 'Resultado' }).locator('..');
    // Código, artículo, costo antes, costo ahora, precio antes, precio ahora.
    const celdas = (codigo: string) => fila(resultado, codigo).getByRole('cell');
    await expect(celdas('E2E-LP-001')).toHaveText(['E2E-LP-001', `Artículo A de la lista ${id}`, '$1.000', '$1.200', '$2.000', '$1.800']);
    await expect(celdas('E2E-LP-002')).toHaveText(['E2E-LP-002', `Artículo B de la lista ${id}`, '$500', '$600', '$1.000', '$1.200']);
    await expect(celdas('E2E-LP-003')).toHaveText(['E2E-LP-003', `Artículo C de la lista ${id}`, '$300', '$400', 'A definir', 'A definir']);
    await expect(fila(resultado, 'E2E-LP-004')).toHaveCount(0);

    const noUsadas = resultado.getByText('2 filas no se usaron');
    await noUsadas.click();
    await expect(fila(resultado, 'NO-EXISTE-999')).toContainText('No está en el catálogo');
    await expect(fila(resultado, 'E2E-LP-004')).toContainText('El costo no es válido');

    await expect(page.getByRole('heading', { name: 'Última importación' })).toBeVisible();
    await expect(page.getByText(new RegExp(`Hoy, \\d\\d:\\d\\d · ${ADMIN.nombre} · ${proveedor} · 3 precios cambiaron`))).toBeVisible();

    expect(await api.articulo(a)).toMatchObject({ costo: 1200, precio: 1800 });
    expect(await api.articulo(b)).toMatchObject({ costo: 600, precio: 1200 });
    expect(await api.articulo(c)).toMatchObject({ costo: 400, precio: null });
    expect(await api.articulo(d)).toMatchObject({ costo: 700, precio: 1400 });

    // La app recuerda las columnas del proveedor.
    const guardado = (await api.get<{ id: number; columnas: unknown }[]>('/proveedores')).find((p) => p.id === proveedorId);
    expect(guardado?.columnas).toEqual({ codigo: 'Código', descripcion: 'Descripción', costo: 'Precio neto' });

    await page.getByRole('button', { name: 'Deshacer importación' }).click();
    const dialogo = page.getByRole('dialog', { name: '¿Deshacer la última importación?' });
    await expect(dialogo).toContainText(`Los 3 artículos que cambiaron con la lista de ${proveedor} vuelven al costo y al precio que tenían antes.`);
    await dialogo.getByRole('button', { name: 'Deshacer importación' }).click();
    await expect(aviso(page, 'Importación deshecha')).toBeVisible();
    await expect(page.getByText(`${proveedor} · 3 precios cambiaron`)).toHaveCount(0);

    expect(await api.articulo(a)).toMatchObject({ costo: 1000, precio: 2000 });
    expect(await api.articulo(b)).toMatchObject({ costo: 500, precio: 1000 });
    expect(await api.articulo(c)).toMatchObject({ costo: 300, precio: null });

    // El historial de precios del artículo muestra la importación y la vuelta atrás.
    await page.goto(`/articulos/${a}`);
    const cambios = page.getByRole('heading', { name: 'Cambios de precio' }).locator('..');
    await expect(cambios.getByRole('row').nth(1)).toContainText('al deshacer una importación');
    await expect(cambios.getByRole('row').nth(2)).toContainText('por Excel');
  });

  test('avisa si ningún código del archivo coincide con los artículos del proveedor', async ({ page, api }) => {
    const proveedor = `Proveedor sin coincidencias ${unico()}`;
    const proveedorId = await api.crearProveedor({ nombre: proveedor });

    await entrar(page, ADMIN.mail);
    await page.goto('/lista-precios');
    await page.getByLabel('Proveedor').selectOption(String(proveedorId));
    await page.getByLabel('Archivo Excel').setInputFiles(LISTA);
    await expect(page.getByLabel('Columna del código')).toHaveValue('0');
    await page.getByRole('button', { name: 'Importar Lista de Precios' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ningún código coincide. Revisá las columnas.');
    const noUsadas = page.getByText('5 filas no se usaron');
    await noUsadas.click();
    await expect(fila(noUsadas.locator('..'), 'E2E-LP-001')).toContainText('No está en el catálogo');
  });

  test('avisa si el archivo no es un Excel', async ({ page }) => {
    await entrar(page, ADMIN.mail);
    await page.goto('/lista-precios');
    await page.getByLabel('Archivo Excel').setInputFiles({ name: 'lista.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('esto no es una planilla') });
    await expect(page.getByRole('alert')).toHaveText('No se pudo leer el archivo. Tiene que ser un Excel.');
    await expect(page.getByRole('button', { name: 'Importar Lista de Precios' })).toBeDisabled();
  });
});
