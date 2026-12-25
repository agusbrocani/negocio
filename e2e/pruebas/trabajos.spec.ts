import { type Page } from '@playwright/test';
import { ADMIN, VENDEDOR, aviso, confirmarPago, entrar, esperarCarga, expect, fechaDMA, fila, hoyISO, test, unico } from './utiles';

/** Columna del tablero de Trabajos: Pendiente, En curso, Listo o Entregado. */
const columna = (page: Page, estado: string) => page.getByRole('region', { name: estado, exact: true });
const ficha = (page: Page, estado: string, descripcion: string) => columna(page, estado).getByRole('article').filter({ hasText: descripcion });

test.describe('Trabajos', () => {
  test('crea un trabajo a domicilio con seña y queda en Pendiente con lo que debe', async ({ page }) => {
    const id = unico();
    const descripcion = `Cambiar cerradura de entrada ${id}`;
    await entrar(page, VENDEDOR.mail);
    await page.goto('/trabajos');
    await page.getByRole('link', { name: 'Nuevo trabajo' }).click();
    await expect(page.getByRole('heading', { name: 'Nuevo trabajo' })).toBeVisible();

    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ingresá qué hay que hacer.');

    await page.getByLabel('Qué hay que hacer').fill(descripcion);
    await expect(page.getByLabel('Tipo')).toHaveValue('A domicilio');
    await page.getByLabel('Quién lo hace').selectOption({ label: VENDEDOR.nombre });
    await page.getByLabel('Cliente').fill('Ramona Prueba');
    await page.getByLabel('Teléfono').fill('11 5555-1234');
    await page.getByLabel('Dirección').fill('Belgrano 123');
    await page.getByLabel('Día', { exact: true }).fill(fechaDMA(hoyISO()));
    await page.getByLabel('Hora').fill('16:30');
    await page.getByLabel('Presupuesto').fill('20000');
    await page.getByLabel('Seña (si deja)').fill('25000');
    await page.getByLabel('Medio de la seña').selectOption('Transferencia');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('alert')).toHaveText('La seña no puede ser mayor que el presupuesto.');

    await page.getByLabel('Seña (si deja)').fill('5000');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Trabajo guardado. Seña cobrada: $5.000. Saldo: $15.000')).toBeVisible();
    await expect(page).toHaveURL(/\/trabajos$/);

    const nuevo = ficha(page, 'Pendiente', descripcion);
    await expect(nuevo).toContainText('Ramona Prueba');
    await expect(nuevo).toContainText('Belgrano 123');
    await expect(nuevo).toContainText('Hoy, 16:30');
    await expect(nuevo).toContainText(`Va ${VENDEDOR.nombre}`);
    await expect(nuevo).toContainText('Debe $15.000');
    await expect(nuevo.getByRole('link', { name: 'Cobrar' })).toBeVisible();

    await nuevo.getByRole('link', { name: descripcion }).click();
    await expect(page.getByRole('heading', { name: descripcion })).toBeVisible();
    await expect(page.getByText(/^Seña: \$5\.000 en Transferencia/)).toBeVisible();
    await expect(page.getByText('Saldo: $15.000', { exact: true })).toBeVisible();
  });

  test('mueve el trabajo de estado con el formulario y al entregarlo descuenta los productos del stock', async ({ page, api }) => {
    const id = unico();
    const descripcion = `Reparar cerradura del local ${id}`;
    const producto = `Cilindro para trabajo ${id}`;
    const idProducto = await api.crearArticulo({ nombre: producto, precio: 15000, stock: 10 });
    await api.crearTrabajo({ descripcion, tipo: 'En el local', cliente: 'Taller Prueba' });

    await entrar(page, ADMIN.mail);
    await page.goto('/trabajos');
    await expect(ficha(page, 'Pendiente', descripcion)).toContainText('Sin presupuesto');
    await page.getByRole('link', { name: descripcion }).click();

    await page.getByLabel('Estado').selectOption('En curso');
    await page.getByLabel('Quién lo hace').selectOption({ label: ADMIN.nombre });
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Trabajo guardado')).toBeVisible();
    await expect(ficha(page, 'En curso', descripcion)).toContainText(`La hace ${ADMIN.nombre}`);
    await expect(ficha(page, 'Pendiente', descripcion)).toHaveCount(0);

    await page.getByRole('link', { name: descripcion }).click();
    await page.getByRole('button', { name: 'Agregar producto' }).click();
    await page.getByRole('combobox', { name: 'Buscar producto' }).fill(producto);
    await page.getByRole('option', { name: producto }).click();
    await page.getByLabel(`Cantidad de ${producto}`).fill('2');
    await page.getByLabel('Estado').selectOption('Entregado');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Trabajo entregado')).toBeVisible();
    await expect(ficha(page, 'Entregado', descripcion)).toContainText('Entregado hoy');
    expect(await api.stock(idProducto)).toBe(8);

    // Si deja de estar entregado, los productos vuelven al stock.
    await page.getByRole('link', { name: descripcion }).click();
    await expect(page.getByLabel(`Cantidad de ${producto}`)).toHaveValue('2');
    await page.getByLabel('Estado').selectOption('Listo');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Trabajo guardado')).toBeVisible();
    await expect(ficha(page, 'Listo', descripcion)).toContainText('Listo para retirar');
    expect(await api.stock(idProducto)).toBe(10);
  });

  test('cobra el saldo de un trabajo en Registrar Pago, en dos veces', async ({ page, api }) => {
    const id = unico();
    const descripcion = `Colocar cerrojo ${id}`;
    const idTrabajo = await api.crearTrabajo({
      descripcion,
      cliente: 'Cliente que paga',
      dia: hoyISO(),
      presupuesto: 12000,
      sena: [{ medio: 'Efectivo', monto: 2000 }],
    });

    await entrar(page, VENDEDOR.mail);
    await page.goto('/trabajos');
    await page.getByRole('link', { name: 'Registrar Pago' }).click();
    await expect(page.getByRole('heading', { name: 'Registrar Pago' })).toBeVisible();
    await expect(page.getByText('Elegí un trabajo de la lista para cobrarlo.')).toBeVisible();

    const opcion = page.getByRole('button', { name: descripcion });
    await expect(opcion).toContainText('$10.000');
    await opcion.click();
    await expect(page).toHaveURL(new RegExp(`/pagos\\?trabajo=${idTrabajo}$`));
    await expect(page.getByRole('heading', { name: `${descripcion} · Cliente que paga` })).toBeVisible();
    const monto = page.getByLabel('Monto a cobrar');
    await expect(monto).toHaveValue('10000');

    await monto.fill('20000');
    await expect(page.getByText('El monto es mayor que el saldo ($10.000).')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Efectivo', exact: true })).toBeDisabled();
    await monto.fill('0');
    await expect(page.getByText('Ingresá un monto mayor que cero.')).toBeVisible();

    await monto.fill('4000');
    await page.getByRole('button', { name: 'Efectivo', exact: true }).click();
    await confirmarPago(page);
    await expect(aviso(page, 'Pago registrado: $4.000 · Efectivo. Saldo: $6.000')).toBeVisible();
    await expect(monto).toHaveValue('6000');
    await expect(opcion).toContainText('$6.000');

    // El resto, dividido entre dos medios.
    await page.getByRole('button', { name: 'Dividir pago' }).click();
    await page.getByLabel('Transferencia').fill('1000');
    // Pasando a Tarjeta con el teclado propone lo que falta, seleccionado: lo que se escribe lo reemplaza.
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Tarjeta')).toBeFocused();
    await expect(page.getByLabel('Tarjeta')).toHaveValue('5000');
    await page.keyboard.type('4000');
    await expect(page.getByText('Falta $1.000')).toBeVisible();
    await page.getByLabel('Tarjeta').fill('5000');
    await page.getByRole('button', { name: 'Cobrar', exact: true }).click();
    await confirmarPago(page);
    await expect(aviso(page, 'Pago registrado: $6.000 · Transferencia y Tarjeta. Saldo: $0')).toBeVisible();
    await expect(page.getByText('Elegí un trabajo de la lista para cobrarlo.')).toBeVisible();
    await expect(page.getByRole('button', { name: descripcion })).toHaveCount(0);

    await page.getByRole('link', { name: 'Volver a Trabajos' }).click();
    await expect(ficha(page, 'Pendiente', descripcion)).toContainText('Pagado');

    // Los cobros figuran aparte en Ventas del día.
    await page.goto('/ventas');
    await esperarCarga(page);
    await expect(fila(page, descripcion).filter({ hasText: '$4.000' })).toContainText('Efectivo');
    await expect(fila(page, descripcion).filter({ hasText: '$5.000' })).toContainText('Tarjeta');
  });

  test('desde la ficha del tablero, Cobrar abre Registrar Pago con el trabajo elegido', async ({ page, api }) => {
    const descripcion = `Copia de llaves para retirar ${unico()}`;
    await api.crearTrabajo({ descripcion, estado: 'Listo', presupuesto: 3000 });
    await entrar(page, VENDEDOR.mail);
    await page.goto('/trabajos');
    await ficha(page, 'Listo', descripcion).getByRole('link', { name: 'Cobrar' }).click();
    await expect(page.getByRole('heading', { name: descripcion })).toBeVisible();
    await expect(page.getByRole('button', { name: descripcion })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Monto a cobrar')).toHaveValue('3000');
  });

  test('cancelar un trabajo con seña avisa que hay que devolverla y queda registrada', async ({ page, api }) => {
    const descripcion = `Apertura cancelada ${unico()}`;
    const idTrabajo = await api.crearTrabajo({
      descripcion,
      cliente: 'Cliente que se arrepiente',
      presupuesto: 10000,
      sena: [{ medio: 'Efectivo', monto: 3000 }],
    });

    await entrar(page, ADMIN.mail);
    await page.goto('/trabajos');
    await page.getByRole('link', { name: descripcion }).click();
    await page.getByRole('button', { name: 'Cancelar trabajo' }).click();

    const dialogo = page.getByRole('dialog', { name: '¿Cancelar el trabajo?' });
    await expect(dialogo).toContainText(`${descripcion} · Cliente que se arrepiente`);
    await expect(dialogo).toContainText('Pagó $3.000: hay que devolvérselo y queda registrado.');
    await dialogo.getByRole('button', { name: 'No cancelar' }).click();
    await expect(dialogo).toHaveCount(0);

    await page.getByRole('button', { name: 'Cancelar trabajo' }).click();
    await page.getByRole('dialog', { name: '¿Cancelar el trabajo?' }).getByRole('button', { name: 'Cancelar trabajo' }).click();
    await expect(aviso(page, 'Trabajo cancelado. Hay que devolver $3.000 de seña.')).toBeVisible();
    await expect(page).toHaveURL(/\/trabajos$/);
    await expect(columna(page, 'Pendiente')).toBeVisible();
    await expect(page.getByRole('link', { name: descripcion })).toHaveCount(0);

    await page.goto(`/trabajos/${idTrabajo}`);
    await expect(page.getByText('CANCELADO', { exact: true })).toBeVisible();
    await expect(page.getByText('Este trabajo está cancelado: ya no se puede modificar.')).toBeVisible();
    await expect(page.getByText(/^Devolución: -\$3\.000 en Efectivo/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar' })).toHaveCount(0);
    await expect(page.getByLabel('Qué hay que hacer')).toBeDisabled();

    await page.goto('/ventas');
    await esperarCarga(page);
    const devolucion = fila(page, descripcion).filter({ hasText: 'Devolución de seña' });
    await expect(devolucion).toContainText('-$3.000');
  });

  test('un trabajo para mañana muestra el día en la ficha', async ({ page, api }) => {
    const descripcion = `Visita programada ${unico()}`;
    const manana = new Date(Date.now() + 86_400_000);
    const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(manana);
    await api.crearTrabajo({ descripcion, tipo: 'A domicilio', direccion: 'Mitre 900', dia: iso, hora: '09:15' });
    await entrar(page, VENDEDOR.mail);
    await page.goto('/trabajos');
    const f = ficha(page, 'Pendiente', descripcion);
    await expect(f).toContainText('Mañana, 09:15');
    await expect(f).toContainText('Mitre 900');
    await expect(f).toContainText('Sin asignar');
  });
});
