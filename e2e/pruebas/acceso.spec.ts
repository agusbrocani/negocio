import { ADMIN, CLAVE_DEMO, VENDEDOR, aviso, entrar, entrarPorPantalla, esperarMail, expect, test, tokenDelMail, unico } from './utiles';

test.describe('Iniciar y cerrar sesión', () => {
  test('muestra un error si faltan datos o si el mail o la contraseña no son correctos', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/entrar$/);
    await expect(page.getByRole('heading', { name: 'Iniciar Sesión' })).toBeVisible();

    await page.getByRole('button', { name: 'Iniciar Sesión' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ingresá el mail y la contraseña.');

    await entrarPorPantalla(page, VENDEDOR.mail, 'otra-clave-mal');
    await expect(page.getByRole('alert')).toHaveText('El mail o la contraseña no son correctos.');

    // Al escribir de nuevo, el error se va.
    await page.getByLabel('Contraseña', { exact: true }).fill(CLAVE_DEMO);
    await expect(page.getByRole('alert')).toHaveCount(0);

    // Una cuenta que todavía no tiene rol tampoco entra.
    await entrarPorPantalla(page, 'nueva@ejemplo.com', CLAVE_DEMO);
    await expect(page.getByRole('alert')).toHaveText('Tu cuenta todavía no tiene un rol. Pedile a un administrador que te lo asigne.');
  });

  test('el botón Mostrar deja ver la contraseña escrita', async ({ page }) => {
    await page.goto('/entrar');
    const clave = page.getByLabel('Contraseña', { exact: true });
    await clave.fill('secreta123');
    await expect(clave).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Mostrar' }).click();
    await expect(clave).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Ocultar' }).click();
    await expect(clave).toHaveAttribute('type', 'password');
  });

  test('entra con mail y contraseña y sale con Cerrar Sesión', async ({ page }) => {
    await page.goto('/entrar');
    await entrarPorPantalla(page, VENDEDOR.mail, CLAVE_DEMO);

    await expect(page).toHaveURL(/\/venta$/);
    await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();
    await expect(page.getByText(`${VENDEDOR.nombre} · Vendedor`)).toBeVisible();

    await page.getByRole('button', { name: 'Cerrar Sesión' }).click();
    await expect(page).toHaveURL(/\/entrar$/);
    await expect(page.getByRole('heading', { name: 'Iniciar Sesión' })).toBeVisible();

    // Sin sesión, una pantalla interna manda a Iniciar Sesión.
    await page.goto('/ventas');
    await expect(page).toHaveURL(/\/entrar$/);
  });

  test('después de iniciar sesión vuelve a la pantalla que se quería abrir', async ({ page }) => {
    await page.goto('/trabajos');
    await expect(page).toHaveURL(/\/entrar$/);
    await entrarPorPantalla(page, ADMIN.mail, CLAVE_DEMO);
    await expect(page).toHaveURL(/\/trabajos$/);
    await expect(page.getByRole('heading', { name: 'Trabajos', exact: true })).toBeVisible();
  });

  test('avisa al salir con una venta sin cobrar y, si sale igual, la venta se pierde', async ({ page, api }) => {
    const nombre = `Artículo para salir ${unico()}`;
    await api.crearArticulo({ nombre, precio: 1000, stock: 5 });
    await entrar(page, VENDEDOR.mail);
    await page.goto('/venta');

    await page.getByLabel('Buscar por nombre, código o código de barras').fill(nombre);
    await page.getByRole('button', { name: nombre }).click();
    const panel = page.getByRole('complementary', { name: 'Venta actual' });
    await expect(panel.getByText(nombre)).toBeVisible();

    await page.getByRole('button', { name: 'Cerrar Sesión' }).click();
    const dialogo = page.getByRole('dialog', { name: '¿Cerrar la sesión?' });
    await expect(dialogo).toBeVisible();
    await expect(dialogo).toContainText('Tenés una venta sin cobrar. Si salís, se pierde.');

    await dialogo.getByRole('button', { name: 'Volver a la venta' }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(panel.getByText(nombre)).toBeVisible();

    await page.getByRole('button', { name: 'Cerrar Sesión' }).click();
    await page.getByRole('dialog', { name: '¿Cerrar la sesión?' }).getByRole('button', { name: 'Salir igual' }).click();
    await expect(page.getByRole('heading', { name: 'Iniciar Sesión' })).toBeVisible();

    await entrarPorPantalla(page, VENDEDOR.mail, CLAVE_DEMO);
    await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();
    await expect(panel.getByText('Tocá un botón o buscá un artículo para empezar.')).toBeVisible();
    await expect(panel.getByText(nombre)).toHaveCount(0);
  });
});

test.describe('Registrarse', () => {
  test('valida los datos del formulario', async ({ page }) => {
    await page.goto('/entrar');
    await page.getByRole('link', { name: 'Registrarse' }).click();
    await expect(page.getByRole('heading', { name: 'Registrarse' })).toBeVisible();

    await page.getByRole('button', { name: 'Registrarse' }).click();
    await expect(page.getByRole('alert')).toHaveText('Completá todos los datos.');

    await page.getByLabel('Nombre y apellido').fill('Alguien');
    await page.getByLabel('Mail').fill(ADMIN.mail);
    await page.getByLabel('Contraseña', { exact: true }).fill('clave12345');
    await page.getByLabel('Repetir contraseña').fill('otra12345');
    await page.getByRole('button', { name: 'Registrarse' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ya hay una cuenta con ese mail.');

    await page.getByLabel('Mail').fill(`alguien-${unico()}@ejemplo.com`);
    await page.getByRole('button', { name: 'Registrarse' }).click();
    await expect(page.getByRole('alert')).toHaveText('Las contraseñas no coinciden.');

    await page.getByLabel('Contraseña', { exact: true }).fill('corta');
    await page.getByLabel('Repetir contraseña').fill('corta');
    await page.getByRole('button', { name: 'Registrarse' }).click();
    await expect(page.getByRole('alert')).toHaveText('La contraseña tiene que tener al menos 8 caracteres.');

    await page.getByRole('link', { name: 'Volver a Iniciar Sesión' }).click();
    await expect(page.getByRole('heading', { name: 'Iniciar Sesión' })).toBeVisible();
  });

  test('una cuenta nueva confirma su mail con el enlace y entra cuando un administrador le asigna un rol', async ({ page, request }) => {
    const id = unico();
    const nombre = `Persona Registrada ${id}`;
    const mail = `registro-${id}@ejemplo.com`;
    const clave = 'clave-nueva-123';

    await page.goto('/registrarse');
    await page.getByLabel('Nombre y apellido').fill(nombre);
    await page.getByLabel('Mail').fill(mail);
    await page.getByLabel('Contraseña', { exact: true }).fill(clave);
    await page.getByLabel('Repetir contraseña').fill(clave);
    await page.getByRole('button', { name: 'Registrarse' }).click();
    await expect(page.getByText(`Cuenta creada. Te mandamos un mail a ${mail} con un enlace para confirmarlo.`)).toBeVisible();

    // Sin confirmar el mail no entra. Desde Iniciar Sesión se puede pedir otro enlace.
    await page.getByRole('link', { name: 'Ir a Iniciar Sesión' }).click();
    await entrarPorPantalla(page, mail, clave);
    await expect(page.getByRole('alert')).toHaveText('Todavía no confirmaste tu mail. Abrí el enlace que te mandamos.');
    await page.getByRole('button', { name: 'Mandar el enlace de nuevo' }).click();
    await expect(page.getByText('Si hay una cuenta sin confirmar con ese mail, te mandamos un enlace nuevo.')).toBeVisible();

    const token = await tokenDelMail(request, mail, 'confirmar');
    await page.goto(`/confirmar-mail?token=${token}`);
    await expect(page.getByRole('heading', { name: 'Confirmar mail' })).toBeVisible();
    await expect(page.getByText('Mail confirmado. Un administrador te tiene que asignar un rol para que puedas entrar.')).toBeVisible();
    // Abrir otra vez el enlace no es un error.
    await page.reload();
    await expect(page.getByText('Tu mail ya estaba confirmado. Un administrador te tiene que asignar un rol para que puedas entrar.')).toBeVisible();

    await page.getByRole('link', { name: 'Ir a Iniciar Sesión' }).click();
    await entrarPorPantalla(page, mail, clave);
    await expect(page.getByRole('alert')).toHaveText('Tu cuenta todavía no tiene un rol. Pedile a un administrador que te lo asigne.');

    // El administrador ve el aviso en Usuarios y le asigna un rol.
    await entrarPorPantalla(page, ADMIN.mail, CLAVE_DEMO);
    await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();
    await page.getByRole('link', { name: /^Usuarios/ }).click();
    await expect(page.getByText(`${nombre} espera un rol`)).toBeVisible();
    const rol = page.getByLabel(`Rol para ${nombre}`);
    await rol.selectOption('Vendedor');
    await rol.locator('..').getByRole('button', { name: 'Asignar Rol' }).click();
    await expect(aviso(page, 'Rol asignado')).toBeVisible();
    await expect(page.getByText(`${nombre} espera un rol`)).toHaveCount(0);
    await expect(page.getByLabel(`Rol de ${nombre}`)).toHaveValue('Vendedor');

    await page.getByRole('button', { name: 'Cerrar Sesión' }).click();
    await entrarPorPantalla(page, mail, clave);
    await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();
    await expect(page.getByText(`${nombre} · Vendedor`)).toBeVisible();
  });

  test('un enlace inventado no sirve para confirmar el mail', async ({ page }) => {
    await page.goto('/confirmar-mail?token=esto-no-es-un-token');
    await expect(page.getByRole('alert')).toHaveText('El enlace ya no sirve.');
    await expect(page.getByText('Para que te mandemos otro, iniciá sesión con tu mail y tu contraseña.')).toBeVisible();
    await page.getByRole('link', { name: 'Ir a Iniciar Sesión' }).click();
    await expect(page.getByRole('heading', { name: 'Iniciar Sesión' })).toBeVisible();
  });
});

test.describe('Contraseñas', () => {
  test('recupera la contraseña con el último enlace del mail, avisa del cambio y el enlace usado ya no sirve', async ({ page, api, request }) => {
    const id = unico();
    const mail = `recupera-${id}@ejemplo.com`;
    await api.crearCuentaConRol(`Persona que olvidó ${id}`, mail, 'clave-vieja-123');

    await page.goto('/entrar');
    await page.getByRole('link', { name: 'Recuperar Contraseña' }).click();
    await expect(page.getByRole('heading', { name: 'Recuperar Contraseña' })).toBeVisible();
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ingresá el mail.');
    await page.getByLabel('Mail').fill(mail);
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(page.getByText('Si hay una cuenta con ese mail, te mandamos un enlace.')).toBeVisible();

    const primero = await tokenDelMail(request, mail);

    // Si pide otro enlace, el primero deja de servir.
    await page.goto('/recuperar');
    await page.getByLabel('Mail').fill(mail);
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(page.getByText('Si hay una cuenta con ese mail, te mandamos un enlace.')).toBeVisible();
    let token = primero;
    await expect.poll(async () => (token = await tokenDelMail(request, mail))).not.toBe(primero);
    await page.goto(`/nueva-contrasena?token=${primero}`);
    await expect(page.getByRole('alert')).toHaveText('El enlace ya no sirve. Pedí uno nuevo.');

    await page.goto(`/nueva-contrasena?token=${token}`);
    await expect(page.getByRole('heading', { name: 'Crear contraseña nueva' })).toBeVisible();
    await expect(page.getByText('Llegaste desde el enlace del mail. El enlace sirve una sola vez.')).toBeVisible();

    await page.getByLabel('Contraseña nueva', { exact: true }).fill('clave-recuperada-1');
    await page.getByLabel('Repetir contraseña nueva').fill('no-coincide-1');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByRole('alert')).toHaveText('Las contraseñas no coinciden.');

    await page.getByLabel('Repetir contraseña nueva').fill('clave-recuperada-1');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByText('Contraseña guardada. Ya podés iniciar sesión.')).toBeVisible();
    expect(await esperarMail(request, mail, 'se cambió tu contraseña')).toContain('Se acaba de cambiar la contraseña de tu cuenta.');

    await page.getByRole('link', { name: 'Ir a Iniciar Sesión' }).click();
    await entrarPorPantalla(page, mail, 'clave-vieja-123');
    await expect(page.getByRole('alert')).toHaveText('El mail o la contraseña no son correctos.');
    await entrarPorPantalla(page, mail, 'clave-recuperada-1');
    await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();

    await page.getByRole('button', { name: 'Cerrar Sesión' }).click();
    await expect(page.getByRole('heading', { name: 'Iniciar Sesión' })).toBeVisible();
    await page.goto(`/nueva-contrasena?token=${token}`);
    await expect(page.getByRole('alert')).toHaveText('El enlace ya no sirve. Pedí uno nuevo.');
    await page.getByRole('link', { name: 'Pedir un enlace nuevo' }).click();
    await expect(page.getByRole('heading', { name: 'Recuperar Contraseña' })).toBeVisible();
  });

  test('un enlace inventado no sirve para crear una contraseña', async ({ page }) => {
    await page.goto('/nueva-contrasena?token=esto-no-es-un-token');
    await expect(page.getByRole('alert')).toHaveText('El enlace ya no sirve. Pedí uno nuevo.');
    await page.goto('/nueva-contrasena');
    await expect(page.getByRole('alert')).toHaveText('El enlace ya no sirve. Pedí uno nuevo.');
  });

  test('cambia la contraseña desde Cambiar Contraseña', async ({ page, api }) => {
    const id = unico();
    const mail = `cambia-${id}@ejemplo.com`;
    const nombre = `Persona que cambia ${id}`;
    await api.crearCuentaConRol(nombre, mail, 'clave-inicial-1');

    await page.goto('/entrar');
    await entrarPorPantalla(page, mail, 'clave-inicial-1');
    await page.getByRole('link', { name: 'Cambiar Contraseña' }).click();
    await expect(page.getByRole('heading', { name: 'Cambiar Contraseña' })).toBeVisible();

    const actual = page.getByLabel('Contraseña actual');
    const nueva = page.getByLabel('Contraseña nueva', { exact: true });
    const repetida = page.getByLabel('Repetir contraseña nueva');
    const guardar = page.getByRole('button', { name: 'Guardar contraseña' });

    await guardar.click();
    await expect(page.getByRole('alert')).toHaveText('Completá las tres contraseñas.');

    await actual.fill('no-es-la-actual');
    await nueva.fill('clave-cambiada-1');
    await repetida.fill('clave-cambiada-1');
    await guardar.click();
    await expect(page.getByRole('alert')).toHaveText('La contraseña actual no es correcta.');

    await actual.fill('clave-inicial-1');
    await repetida.fill('otra-distinta-1');
    await guardar.click();
    await expect(page.getByRole('alert')).toHaveText('Las contraseñas no coinciden.');

    await nueva.fill('corta');
    await repetida.fill('corta');
    await guardar.click();
    await expect(page.getByRole('alert')).toHaveText('La contraseña tiene que tener al menos 8 caracteres.');

    await nueva.fill('clave-cambiada-1');
    await repetida.fill('clave-cambiada-1');
    await guardar.click();
    await expect(aviso(page, 'Contraseña guardada')).toBeVisible();
    await expect(actual).toHaveValue('');
    await expect(nueva).toHaveValue('');

    await page.getByRole('button', { name: 'Cerrar Sesión' }).click();
    await entrarPorPantalla(page, mail, 'clave-inicial-1');
    await expect(page.getByRole('alert')).toHaveText('El mail o la contraseña no son correctos.');
    await entrarPorPantalla(page, mail, 'clave-cambiada-1');
    await expect(page.getByRole('heading', { name: 'Registrar Venta' })).toBeVisible();
    await expect(page.getByText(`${nombre} · Vendedor`)).toBeVisible();
  });
});
