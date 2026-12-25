import { type Page } from '@playwright/test';
import { VENDEDOR, aviso, confirmacionDePago, confirmarPago, entrar, escaparRegex, esperarCarga, expect, fechaDMA, fila, hoyISO, numeroUnico, plata, test, unico } from './utiles';

const BUSCADOR = 'Buscar por nombre, código o código de barras';

/** Botón de un artículo en la grilla (lo más vendido o resultados). Su nombre empieza con el del artículo. */
const botonArticulo = (page: Page, nombre: string) => page.getByRole('button', { name: new RegExp(`^${escaparRegex(nombre)}`) });
const panelVenta = (page: Page) => page.getByRole('complementary', { name: 'Venta actual' });
const totalVenta = (page: Page) => panelVenta(page).getByText('Total', { exact: true }).locator('..');

async function buscar(page: Page, texto: string) {
  await page.getByLabel(BUSCADOR).fill(texto);
  await expect(page.getByRole('heading', { name: `Resultados para “${texto}”` })).toBeVisible();
}

test.describe('Registrar Venta', () => {
  test.beforeEach(async ({ page }) => {
    await entrar(page, VENDEDOR.mail);
  });

  test('agrega con un botón de lo más vendido, suma, quita y cobra en efectivo: el stock se descuenta', async ({ page, api }) => {
    const id = unico();
    const conBoton = `Cerradura con botón ${id}`;
    const otro = `Candado para quitar ${id}`;
    const idConBoton = await api.crearArticulo({ nombre: conBoton, precio: 1500, stock: 10, boton: true });
    const idOtro = await api.crearArticulo({ nombre: otro, precio: 2000, stock: 5 });

    await page.goto('/venta');
    await expect(page.getByRole('heading', { name: 'Lo más vendido' })).toBeVisible();
    await botonArticulo(page, conBoton).click();

    const panel = panelVenta(page);
    await expect(panel.getByText(conBoton)).toBeVisible();
    await expect(totalVenta(page)).toContainText('$1.500');

    // Tocar el mismo botón otra vez suma uno; también con el botón +.
    await botonArticulo(page, conBoton).click();
    await expect(panel.getByLabel('Cantidad')).toHaveText('2');
    await panel.getByRole('button', { name: `Uno más de ${conBoton}` }).click();
    await expect(panel.getByLabel('Cantidad')).toHaveText('3');
    await panel.getByRole('button', { name: `Uno menos de ${conBoton}` }).click();
    await expect(panel.getByLabel('Cantidad')).toHaveText('2');
    await expect(totalVenta(page)).toContainText('$3.000');

    await buscar(page, otro);
    await botonArticulo(page, otro).click();
    await expect(panel.getByText(otro)).toBeVisible();
    await expect(totalVenta(page)).toContainText('$5.000');

    await panel.getByText(otro).locator('..').getByRole('button', { name: 'Quitar' }).click();
    await expect(panel.getByText(otro)).toHaveCount(0);
    await expect(totalVenta(page)).toContainText('$3.000');

    // Antes de cobrar pide confirmar, con el medio y el monto. Con Volver no se cobra nada.
    await panel.getByRole('button', { name: 'Efectivo', exact: true }).click();
    await expect(confirmacionDePago(page)).toContainText('Efectivo');
    await expect(confirmacionDePago(page)).toContainText('$3.000');
    await confirmacionDePago(page).getByRole('button', { name: 'Volver', exact: true }).click();
    await expect(confirmacionDePago(page)).toHaveCount(0);
    await expect(totalVenta(page)).toContainText('$3.000');

    await panel.getByRole('button', { name: 'Efectivo', exact: true }).click();
    await confirmarPago(page);
    await expect(aviso(page, 'Venta registrada: $3.000 · Efectivo')).toBeVisible();
    await expect(panel.getByText('Tocá un botón o buscá un artículo para empezar.')).toBeVisible();

    expect(await api.stock(idConBoton)).toBe(8);
    expect(await api.stock(idOtro)).toBe(5);
  });

  test('agrega con el código de barras o el código y Enter, como un lector de códigos de barras', async ({ page, api }) => {
    const id = unico();
    const nombre = `Cilindro con código ${id}`;
    const barras = numeroUnico();
    const codigo = `C${numeroUnico()}`;
    const idArticulo = await api.crearArticulo({ nombre, codigo, codigo_barras: barras, precio: 4200, stock: 7 });

    await page.goto('/venta');
    const campo = page.getByLabel(BUSCADOR);
    await expect(campo).toBeFocused();

    // El lector escribe el código de una vez y manda Enter.
    await campo.fill(barras);
    await campo.press('Enter');
    const panel = panelVenta(page);
    await expect(panel.getByText(nombre)).toBeVisible();
    await expect(campo).toHaveValue('');
    await expect(campo).toBeFocused();

    await campo.fill(codigo.toLowerCase());
    await campo.press('Enter');
    await expect(panel.getByLabel('Cantidad')).toHaveText('2');
    await expect(totalVenta(page)).toContainText('$8.400');

    await panel.getByRole('button', { name: 'Tarjeta', exact: true }).click();
    await confirmarPago(page);
    await expect(aviso(page, 'Venta registrada: $8.400 · Tarjeta')).toBeVisible();
    expect(await api.stock(idArticulo)).toBe(5);
  });

  test('vende un ítem que no está cargado ingresando su precio', async ({ page }) => {
    const descripcion = `Cosa rara sin cargar ${unico()}`;
    await page.goto('/venta');

    await buscar(page, descripcion);
    await expect(page.getByText(`No hay ningún artículo con “${descripcion}”. Apretá Enter para venderlo igual.`)).toBeVisible();
    await page.getByLabel(BUSCADOR).press('Enter');

    await expect(page.getByRole('heading', { name: 'No está cargado. Ingresá el precio para venderlo igual' })).toBeVisible();
    await expect(page.getByLabel('Descripción')).toHaveValue(descripcion);
    const precio = page.getByLabel('Precio', { exact: true });
    await expect(precio).toBeFocused();

    await page.getByRole('button', { name: 'Agregar a la venta' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ingresá un precio mayor que cero.');
    await precio.fill('2.500');
    await page.getByRole('button', { name: 'Agregar a la venta' }).click();

    const panel = panelVenta(page);
    await expect(panel.getByText(descripcion)).toBeVisible();
    await expect(panel.getByText('Ítem no cargado')).toBeVisible();
    await expect(totalVenta(page)).toContainText('$2.500');

    await panel.getByRole('button', { name: 'Transferencia', exact: true }).click();
    await confirmarPago(page);
    await expect(aviso(page, 'Venta registrada: $2.500 · Transferencia')).toBeVisible();
  });

  test('pide el precio de un artículo con precio "A definir"', async ({ page, api }) => {
    const id = unico();
    const servicio = `Apertura especial ${id}`;
    const producto = `Repuesto sin precio ${id}`;
    await api.crearArticulo({ nombre: servicio, tipo: 'Servicio', precio: null });
    const idProducto = await api.crearArticulo({ nombre: producto, precio: null, stock: 4 });

    await page.goto('/venta');
    await buscar(page, servicio);
    await expect(botonArticulo(page, servicio)).toContainText('A definir');
    await botonArticulo(page, servicio).click();
    await expect(page.getByRole('heading', { name: `Ingresá el precio de este trabajo: ${servicio}` })).toBeVisible();
    const precio = page.getByLabel('Precio', { exact: true });
    await precio.fill('0');
    await precio.press('Enter');
    await expect(page.getByRole('alert')).toHaveText('Ingresá un precio mayor que cero.');
    await precio.fill('18000');
    await precio.press('Enter');

    const panel = panelVenta(page);
    await expect(panel.getByText(servicio)).toBeVisible();

    // Con Escape se cancela el pedido de precio.
    await buscar(page, producto);
    await botonArticulo(page, producto).click();
    await expect(page.getByRole('heading', { name: `${producto} no tiene precio. Ingresá el precio para venderlo` })).toBeVisible();
    await page.getByLabel('Precio', { exact: true }).press('Escape');
    await expect(page.getByRole('heading', { name: `${producto} no tiene precio. Ingresá el precio para venderlo` })).toHaveCount(0);

    await buscar(page, producto);
    await botonArticulo(page, producto).click();
    await page.getByLabel('Precio', { exact: true }).fill('3500');
    await page.getByRole('button', { name: 'Agregar a la venta' }).click();
    await expect(panel.getByText(producto)).toBeVisible();
    await expect(totalVenta(page)).toContainText('$21.500');

    await panel.getByRole('button', { name: 'Efectivo', exact: true }).click();
    await confirmarPago(page);
    await expect(aviso(page, 'Venta registrada: $21.500 · Efectivo')).toBeVisible();
    expect(await api.stock(idProducto)).toBe(3);
  });

  test('cobra con el pago dividido entre dos medios y la venta figura en Ventas del día', async ({ page, api }) => {
    const nombre = `Cerrojo para dividir ${unico()}`;
    const idArticulo = await api.crearArticulo({ nombre, precio: 5000, stock: 3 });

    await page.goto('/venta');
    await buscar(page, nombre);
    await botonArticulo(page, nombre).click();

    const panel = panelVenta(page);
    await panel.getByRole('button', { name: 'Dividir pago' }).click();
    const cobrar = panel.getByRole('button', { name: 'Cobrar', exact: true });
    await expect(cobrar).toBeDisabled();

    await panel.getByLabel('Efectivo').fill('2000');
    await expect(panel.getByText('Falta $3.000')).toBeVisible();
    // Al elegir Tarjeta con el mouse propone lo que falta, seleccionado: lo que se escribe lo reemplaza.
    await panel.getByLabel('Tarjeta').click();
    await expect(panel.getByLabel('Tarjeta')).toHaveValue('3000');
    await expect(panel.getByText('Completo')).toBeVisible();
    await page.keyboard.type('4000');
    await expect(panel.getByLabel('Tarjeta')).toHaveValue('4000');
    await expect(panel.getByText('Sobra $1.000')).toBeVisible();
    await expect(cobrar).toBeDisabled();
    await panel.getByLabel('Tarjeta').fill('abc');
    await expect(panel.getByText('Hay un monto que no es válido.')).toBeVisible();
    await panel.getByLabel('Tarjeta').fill('3000');
    await expect(panel.getByText('Completo')).toBeVisible();

    await cobrar.click();
    await confirmarPago(page);
    await expect(aviso(page, 'Venta registrada: $5.000 · Efectivo y Tarjeta')).toBeVisible();
    expect(await api.stock(idArticulo)).toBe(2);

    await page.getByRole('link', { name: 'Ventas del día' }).click();
    await expect(page.getByRole('heading', { name: 'Ventas del día' })).toBeVisible();
    const venta = fila(page, `1 ${nombre}`);
    await expect(venta).toContainText(VENDEDOR.nombre);
    await expect(venta).toContainText('Efectivo $2.000 · Tarjeta $3.000');
    await expect(venta).toContainText('$5.000');
  });

  test('no deja cobrar si un precio cambiado no es válido y avisa el precio de lista', async ({ page, api }) => {
    const nombre = `Pila con precio cambiado ${unico()}`;
    await api.crearArticulo({ nombre, precio: 3000, stock: 1 });

    await page.goto('/venta');
    await buscar(page, nombre);
    await botonArticulo(page, nombre).click();

    const panel = panelVenta(page);
    const precio = panel.getByLabel(`Precio de ${nombre}`);
    await precio.fill('0');
    await expect(panel.getByText('Revisá los precios: cada ítem tiene que tener un precio mayor que cero.')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Efectivo', exact: true })).toBeDisabled();

    await precio.fill('2800');
    await expect(panel.getByText('Precio de lista: $3.000')).toBeVisible();
    // Vende más de lo que hay: se vende igual, con la nota.
    await panel.getByRole('button', { name: `Uno más de ${nombre}` }).click();
    await expect(panel.getByText('Figura sin stock')).toBeVisible();
    await expect(totalVenta(page)).toContainText('$5.600');

    // Cancelar vacía la venta sin cobrarla.
    await panel.getByRole('button', { name: 'Cancelar' }).click();
    await expect(panel.getByText('Tocá un botón o buscá un artículo para empezar.')).toBeVisible();
  });

  test('la venta a medio armar no se pierde si se recarga la página', async ({ page, api }) => {
    const nombre = `Llave para recargar ${unico()}`;
    await api.crearArticulo({ nombre, precio: 900, stock: 2 });
    await page.goto('/venta');
    await buscar(page, nombre);
    await botonArticulo(page, nombre).click();
    await expect(panelVenta(page).getByText(nombre)).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();
    await expect(panelVenta(page).getByText(nombre)).toBeVisible();
    await expect(totalVenta(page)).toContainText('$900');
  });
});

test.describe('Ventas del día', () => {
  test('anular una venta pide el motivo, la marca ANULADA y devuelve el stock', async ({ page, api }) => {
    const nombre = `Cerradura para anular ${unico()}`;
    const idArticulo = await api.crearArticulo({ nombre, precio: 7000, stock: 10 });
    await api.crearVenta([{ articulo_id: idArticulo, descripcion: nombre, cantidad: 2, precio: 7000 }], 'Transferencia');
    expect(await api.stock(idArticulo)).toBe(8);

    await entrar(page, VENDEDOR.mail);
    await page.goto('/ventas');
    await esperarCarga(page);
    const totalDia = page.getByText('Total', { exact: true }).first().locator('..');
    const totalAntes = await totalDia.innerText();

    const venta = fila(page, `2 ${nombre}`);
    await expect(venta).toContainText('Transferencia');
    await expect(venta).toContainText(plata(14000));
    await venta.getByRole('button', { name: 'Anular' }).click();

    const dialogo = page.getByRole('dialog', { name: /¿Anular la venta de las \d\d:\d\d\?/ });
    await expect(dialogo).toContainText(`2 ${nombre}.`);
    await expect(dialogo).toContainText('Total: $14.000');
    await dialogo.getByRole('button', { name: 'Anular Venta' }).click();
    await expect(dialogo.getByRole('alert')).toHaveText('Ingresá el motivo.');

    await dialogo.getByLabel('Motivo').fill('El cliente se arrepintió');
    await dialogo.getByRole('button', { name: 'Anular Venta' }).click();
    await expect(aviso(page, 'Venta anulada')).toBeVisible();
    await expect(dialogo).toHaveCount(0);

    await expect(venta).toContainText('ANULADA');
    await expect(venta).toContainText(`La anuló ${VENDEDOR.nombre}: El cliente se arrepintió`);
    await expect(venta.getByRole('button', { name: 'Anular' })).toHaveCount(0);
    expect(await api.stock(idArticulo)).toBe(10);

    // Lo anulado deja de sumar en el total del día.
    const antes = Number(totalAntes.replace(/[^\d]/g, ''));
    await expect.poll(async () => Number((await totalDia.innerText()).replace(/[^\d]/g, ''))).toBe(antes - 14000);
  });

  test('se pueden ver las ventas de otro día', async ({ page }) => {
    await entrar(page, VENDEDOR.mail);
    await page.goto('/ventas');
    await esperarCarga(page);
    const ayer = new Date(Date.now() - 86_400_000);
    const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(ayer);
    const dia = page.getByLabel('Día', { exact: true });
    // El día se ve como DD/MM/AAAA, sea cual sea el idioma del navegador.
    await expect(dia).toHaveValue(fechaDMA(hoyISO()));

    // Se elige en el calendario, que no deja ir a días posteriores a hoy.
    await page.getByRole('button', { name: 'Abrir calendario' }).click();
    const calendario = page.getByRole('dialog', { name: 'Calendario: Día' });
    await expect(calendario.getByRole('button', { name: 'Mes siguiente' })).toBeDisabled();
    if (iso.slice(0, 7) !== hoyISO().slice(0, 7)) await calendario.getByRole('button', { name: 'Mes anterior' }).click();
    await calendario.getByRole('button', { name: fechaDMA(iso), exact: true }).click();
    await expect(calendario).toHaveCount(0);
    await expect(dia).toHaveValue(fechaDMA(iso));
    await esperarCarga(page);
    // Los datos de ejemplo tienen ventas todos los días de las últimas dos semanas.
    await expect(page.getByRole('row').nth(1)).toBeVisible();
    await expect(page.getByText('No hay ventas este día.')).toHaveCount(0);
  });
});
