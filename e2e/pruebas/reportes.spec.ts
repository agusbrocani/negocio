import { type Page } from '@playwright/test';
import { ADMIN, entrar, esperarCarga, expect, fechaCorta, fechaDMA, hoyISO, leerPlata, test, unico } from './utiles';

/** El número grande de un recuadro de Reportes: Ventas, Ganancia o Vendido sin costo cargado. */
const numero = (page: Page, rotulo: string) => page.getByText(rotulo, { exact: true }).first().locator('..');

async function leerNumero(page: Page, rotulo: string): Promise<number> {
  return leerPlata((await numero(page, rotulo).innerText()).replace(rotulo, ''));
}

test.describe('Reportes', () => {
  test.beforeEach(async ({ page }) => {
    await entrar(page, ADMIN.mail);
  });

  test('cambia de período y muestra las ventas por día como gráfico o como tabla', async ({ page }) => {
    await page.goto('/reportes');
    await expect(page.getByRole('heading', { name: 'Reportes' })).toBeVisible();
    const periodo = page.getByLabel('Período');
    await expect(periodo).toHaveValue('semana');
    await esperarCarga(page);
    await expect(numero(page, 'Ventas')).toBeVisible();

    await periodo.selectOption('hoy');
    await expect(page.getByText(fechaCorta(hoyISO()), { exact: true })).toBeVisible();
    // Un solo día: en lugar del gráfico por día se ve el reparto por medio de pago.
    await expect(page.getByRole('heading', { name: 'Por medio de pago' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ventas por día' })).toHaveCount(0);

    await periodo.selectOption('30');
    await expect(page.getByText(new RegExp(`^Del \\d\\d/\\d\\d al ${fechaCorta(hoyISO())}$`))).toBeVisible();
    const grafico = page.getByRole('figure').filter({ has: page.getByRole('heading', { name: 'Ventas por día' }) });
    await expect(grafico).toBeVisible();
    await expect(grafico.getByRole('img')).toHaveCount(30);
    await expect(page.getByRole('heading', { name: 'Lo más vendido' })).toBeVisible();

    await grafico.getByRole('button', { name: 'Ver como tabla' }).click();
    const tabla = grafico.getByRole('table');
    await expect(tabla.getByRole('columnheader', { name: 'Día' })).toBeVisible();
    // Encabezado y una fila por día.
    await expect(tabla.getByRole('row')).toHaveCount(31);
    await expect(grafico.getByRole('button', { name: 'Ver gráfico' })).toHaveAttribute('aria-pressed', 'true');
    await grafico.getByRole('button', { name: 'Ver gráfico' }).click();
    await expect(grafico.getByRole('table')).toHaveCount(0);
    await expect(grafico.getByRole('img')).toHaveCount(30);

    await periodo.selectOption('mes');
    await expect(page.getByText(new RegExp(`(^Del 01/\\d\\d al ${fechaCorta(hoyISO())}$)|(^01/\\d\\d$)`))).toBeVisible();

    await periodo.selectOption('elegir');
    await page.getByLabel('Desde', { exact: true }).fill(fechaDMA(hoyISO()));
    const ayer = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(Date.now() - 86_400_000));
    await page.getByLabel('Hasta', { exact: true }).fill(fechaDMA(ayer));
    await expect(page.getByText('La fecha desde tiene que ser anterior a la fecha hasta.')).toBeVisible();
    await page.getByLabel('Hasta', { exact: true }).fill(fechaDMA(hoyISO()));
    await expect(page.getByText('La fecha desde tiene que ser anterior a la fecha hasta.')).toHaveCount(0);
    await expect(numero(page, 'Ventas')).toBeVisible();
  });

  test('una venta nueva suma en las ventas y en la ganancia de hoy', async ({ page, api }) => {
    const nombre = `Artículo para el reporte ${unico()}`;
    const idArticulo = await api.crearArticulo({ nombre, costo: 4000, precio: 10000, stock: 5 });

    await page.goto('/reportes');
    await page.getByLabel('Período').selectOption('hoy');
    await esperarCarga(page);
    await expect(page.getByRole('heading', { name: 'Por medio de pago' })).toBeVisible();
    const ventasAntes = await leerNumero(page, 'Ventas');
    const gananciaAntes = await leerNumero(page, 'Ganancia');

    await api.crearVenta([{ articulo_id: idArticulo, descripcion: nombre, cantidad: 2, precio: 10000 }], 'Tarjeta');

    await page.reload();
    await page.getByLabel('Período').selectOption('hoy');
    await expect.poll(() => leerNumero(page, 'Ventas')).toBe(ventasAntes + 20000);
    expect(await leerNumero(page, 'Ganancia')).toBe(gananciaAntes + 12000);
  });
});
