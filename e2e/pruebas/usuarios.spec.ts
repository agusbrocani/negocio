import { ADMIN, aviso, entrar, expect, fila, test, unico } from './utiles';

test.describe('Usuarios', () => {
  test.beforeEach(async ({ page }) => {
    await entrar(page, ADMIN.mail);
  });

  test('asigna un rol a una cuenta que lo espera y después se lo cambia', async ({ page, api }) => {
    const id = unico();
    const nombre = `Cuenta que espera ${id}`;
    const mail = `espera-${id}@ejemplo.com`;
    await api.crearCuentaSinRol(nombre, mail, 'clave-espera-1');

    await page.goto('/venta');
    await expect(page.getByRole('link', { name: /^Usuarios \d+ pendientes$/ })).toBeVisible();
    await page.goto('/usuarios');
    const espera = page.getByText(`${nombre} espera un rol`);
    await expect(espera).toBeVisible();
    await expect(page.getByText(`${mail} · se registró hoy`)).toBeVisible();

    const rol = page.getByLabel(`Rol para ${nombre}`);
    await expect(rol).toHaveValue('Vendedor');
    await rol.selectOption('Administrador');
    await rol.locator('..').getByRole('button', { name: 'Asignar Rol' }).click();
    await expect(aviso(page, 'Rol asignado')).toBeVisible();
    await expect(espera).toHaveCount(0);

    const f = fila(page, mail);
    await expect(f.getByLabel(`Rol de ${nombre}`)).toHaveValue('Administrador');
    await expect(f).toContainText('Activa');

    // El rol se cambia desde la lista.
    await f.getByLabel(`Rol de ${nombre}`).selectOption('Vendedor');
    await expect(aviso(page, 'Rol asignado')).toBeVisible();
    await expect(f.getByLabel(`Rol de ${nombre}`)).toHaveValue('Vendedor');
  });

  test('una cuenta que no confirmó su mail figura en la lista y todavía no espera un rol', async ({ page, api }) => {
    const id = unico();
    const nombre = `Cuenta sin confirmar ${id}`;
    const mail = `sin-confirmar-${id}@ejemplo.com`;
    await api.registrarCuenta(nombre, mail, 'clave-sin-confirmar-1');

    await page.goto('/usuarios');
    const f = fila(page, mail);
    await expect(f).toContainText('Sin rol');
    await expect(f).toContainText('Falta confirmar el mail');
    await expect(page.getByText(`${nombre} espera un rol`)).toHaveCount(0);

    // Cuando confirma su mail, pasa a esperar un rol.
    await api.confirmarMail(mail);
    await page.reload();
    await expect(page.getByText(`${nombre} espera un rol`)).toBeVisible();
    await expect(fila(page, mail)).toHaveCount(0);
  });

  test('da de baja una cuenta, que ya no puede entrar, y la reactiva', async ({ page, api, request }) => {
    const id = unico();
    const nombre = `Cuenta para dar de baja ${id}`;
    const mail = `baja-${id}@ejemplo.com`;
    const clave = 'clave-baja-123';
    await api.crearCuentaConRol(nombre, mail, clave);

    await page.goto('/usuarios');
    const f = fila(page, mail);
    await f.getByRole('button', { name: 'Dar de baja' }).click();
    const dialogo = page.getByRole('dialog', { name: `¿Dar de baja a ${nombre}?` });
    await expect(dialogo).toContainText('No va a poder entrar más. Lo que hizo queda registrado. Se puede reactivar.');
    await dialogo.getByRole('button', { name: 'Volver' }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(f).toContainText('Activa');

    await f.getByRole('button', { name: 'Dar de baja' }).click();
    await page.getByRole('dialog', { name: `¿Dar de baja a ${nombre}?` }).getByRole('button', { name: 'Dar de baja' }).click();
    await expect(aviso(page, 'Usuario dado de baja')).toBeVisible();
    await expect(f).toContainText('De baja');
    await expect(f.getByLabel(`Rol de ${nombre}`)).toHaveCount(0);

    const sinEntrar = await request.post('/api/auth/login', { data: { mail, clave } });
    expect(sinEntrar.status()).toBe(403);
    expect((await sinEntrar.json()).error).toBe('Tu cuenta está dada de baja. Consultá a un administrador.');

    await f.getByRole('button', { name: 'Reactivar' }).click();
    await expect(aviso(page, 'Usuario reactivado')).toBeVisible();
    await expect(f).toContainText('Activa');
    await expect(f.getByLabel(`Rol de ${nombre}`)).toHaveValue('Vendedor');

    const entra = await request.post('/api/auth/login', { data: { mail, clave } });
    expect(entra.ok()).toBe(true);
  });

  test('modifica el nombre y el mail de una cuenta', async ({ page, api }) => {
    const id = unico();
    const nombre = `Cuenta para editar ${id}`;
    const mail = `editar-${id}@ejemplo.com`;
    await api.crearCuentaConRol(nombre, mail, 'clave-editar-1');

    await page.goto('/usuarios');
    await fila(page, mail).getByRole('button', { name: 'Editar' }).click();
    const dialogo = page.getByRole('dialog', { name: `Cuenta de ${nombre}` });
    await dialogo.getByLabel('Mail').fill(ADMIN.mail);
    await dialogo.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialogo.getByRole('alert')).toHaveText('Ya hay una cuenta con ese mail.');

    const nuevoMail = `editado-${id}@ejemplo.com`;
    await dialogo.getByLabel('Nombre y apellido').fill(`Cuenta editada ${id}`);
    await dialogo.getByLabel('Mail').fill(nuevoMail);
    await dialogo.getByRole('button', { name: 'Guardar' }).click();
    await expect(aviso(page, 'Usuario guardado')).toBeVisible();
    await expect(fila(page, nuevoMail)).toContainText(`Cuenta editada ${id}`);
    await expect(fila(page, mail)).toHaveCount(0);
  });

  test('el administrador no puede darse de baja a sí mismo', async ({ page }) => {
    await page.goto('/usuarios');
    const yo = fila(page, ADMIN.mail);
    await expect(yo).toContainText(`${ADMIN.nombre} (vos)`);
    await expect(yo.getByRole('button', { name: 'Dar de baja' })).toHaveCount(0);
  });
});
