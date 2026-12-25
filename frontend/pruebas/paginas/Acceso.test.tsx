import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Entrar, NuevaContrasena, Recuperar, Registrarse } from '../../src/paginas/Acceso';
import { apiFalsa, enEspera } from '../ayuda/api-falsa';
import { ADMIN, NEGOCIO, renderizarPagina, ubicacion } from '../ayuda/renderizar';

const SIN_CONEXION =
  'No se pudo conectar con el servidor. Revisá que la computadora que tiene la app esté prendida y probá de nuevo.';

describe('Iniciar Sesión', () => {
  const abrir = (o: Parameters<typeof renderizarPagina>[1] = {}) => renderizarPagina(<Entrar />, { ruta: '/entrar', usuario: null, ...o });
  const boton = () => screen.getByRole('button', { name: 'Iniciar Sesión' });

  it('muestra el negocio y el formulario, con el foco en el mail', async () => {
    abrir();

    expect(await screen.findByRole('heading', { name: 'Iniciar Sesión' })).toBeInTheDocument();
    expect(screen.getByText(NEGOCIO)).toBeInTheDocument();
    expect(screen.getByText('Ventas, stock y trabajos en un solo lugar.')).toBeInTheDocument();
    expect(screen.getByLabelText('Mail')).toHaveFocus();
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password');
    expect(screen.getByText('¿No tenés cuenta? Creala y un administrador te habilita.')).toBeInTheDocument();
  });

  it('pide el mail y la contraseña antes de mandar nada', async () => {
    const { persona } = abrir();
    await screen.findByRole('heading', { name: 'Iniciar Sesión' });

    await persona.click(boton());
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresá el mail y la contraseña.');

    await persona.type(screen.getByLabelText('Mail'), '   ');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12');
    await persona.click(boton());
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresá el mail y la contraseña.');

    await persona.clear(screen.getByLabelText('Contraseña'));
    await persona.type(screen.getByLabelText('Mail'), 'admin@ejemplo.com');
    await persona.click(boton());
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresá el mail y la contraseña.');

    expect(apiFalsa.llamadasA('POST /auth/login')).toHaveLength(0);
  });

  it('el error se borra al corregir el mail o la contraseña', async () => {
    const { persona } = abrir();
    await screen.findByRole('heading', { name: 'Iniciar Sesión' });

    await persona.click(boton());
    await persona.type(screen.getByLabelText('Mail'), 'a');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await persona.click(boton());
    await persona.type(screen.getByLabelText('Contraseña'), 'b');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('entra con el mail y la contraseña y va a Registrar Venta', async () => {
    const { persona } = abrir({ api: { 'POST /auth/login': { datos: { usuario: ADMIN } } } });
    await screen.findByRole('heading', { name: 'Iniciar Sesión' });

    await persona.type(screen.getByLabelText('Mail'), 'admin@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12');
    await persona.click(boton());

    await waitFor(() => expect(ubicacion()).toBe('/venta'));
    expect(apiFalsa.ultima('POST /auth/login').cuerpo).toEqual({ mail: 'admin@ejemplo.com', clave: 'secreta12' });
  });

  it('entra también apretando Enter', async () => {
    const { persona } = abrir({ api: { 'POST /auth/login': { datos: { usuario: ADMIN } } } });
    await screen.findByRole('heading', { name: 'Iniciar Sesión' });

    await persona.type(screen.getByLabelText('Mail'), 'admin@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12{Enter}');

    await waitFor(() => expect(ubicacion()).toBe('/venta'));
  });

  it('después de entrar vuelve a la pantalla que quería abrir', async () => {
    const { persona } = abrir({
      ruta: { pathname: '/entrar', state: { desde: '/ventas?dia=2026-12-20' } },
      api: { 'POST /auth/login': { datos: { usuario: ADMIN } } },
    });
    await screen.findByRole('heading', { name: 'Iniciar Sesión' });

    await persona.type(screen.getByLabelText('Mail'), 'admin@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12');
    await persona.click(boton());

    await waitFor(() => expect(ubicacion()).toBe('/ventas?dia=2026-12-20'));
  });

  it('si venía de la misma pantalla de entrar, va a Registrar Venta', async () => {
    const { persona } = abrir({
      ruta: { pathname: '/entrar', state: { desde: '/entrar' } },
      api: { 'POST /auth/login': { datos: { usuario: ADMIN } } },
    });
    await screen.findByRole('heading', { name: 'Iniciar Sesión' });

    await persona.type(screen.getByLabelText('Mail'), 'admin@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12');
    await persona.click(boton());

    await waitFor(() => expect(ubicacion()).toBe('/venta'));
  });

  it('muestra el error de la API y deja volver a intentar', async () => {
    const { persona } = abrir({
      api: { 'POST /auth/login': { status: 401, datos: { error: 'El mail o la contraseña no son correctos.' } } },
    });
    await screen.findByRole('heading', { name: 'Iniciar Sesión' });

    await persona.type(screen.getByLabelText('Mail'), 'admin@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'mal');
    await persona.click(boton());

    expect(await screen.findByRole('alert')).toHaveTextContent('El mail o la contraseña no son correctos.');
    expect(boton()).toBeEnabled();
    expect(ubicacion()).toBe('/entrar');
    expect(screen.queryByText('Tu sesión se cerró. Volvé a iniciar sesión.')).not.toBeInTheDocument();
  });

  it('avisa si la cuenta todavía no tiene rol', async () => {
    const { persona } = abrir({
      api: {
        'POST /auth/login': {
          status: 403,
          datos: { error: 'Tu cuenta todavía no tiene un rol. Pedile a un administrador que te lo asigne.' },
        },
      },
    });
    await screen.findByRole('heading', { name: 'Iniciar Sesión' });

    await persona.type(screen.getByLabelText('Mail'), 'nuevo@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12');
    await persona.click(boton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Tu cuenta todavía no tiene un rol.');
  });

  it('mientras entra, el botón queda deshabilitado', async () => {
    const espera = enEspera({ datos: { usuario: ADMIN } });
    const { persona } = abrir({ api: { 'POST /auth/login': espera.manejador } });
    await screen.findByRole('heading', { name: 'Iniciar Sesión' });

    await persona.type(screen.getByLabelText('Mail'), 'admin@ejemplo.com');
    await persona.type(screen.getByLabelText('Contraseña'), 'secreta12');
    await persona.click(boton());

    expect(boton()).toBeDisabled();
    espera.soltar();
    await waitFor(() => expect(ubicacion()).toBe('/venta'));
  });

  it('lleva a Recuperar Contraseña', async () => {
    const { persona } = abrir();

    await persona.click(await screen.findByRole('link', { name: 'Recuperar Contraseña' }));

    expect(ubicacion()).toBe('/recuperar');
  });

  it('lleva a Registrarse', async () => {
    const { persona } = abrir();

    await persona.click(await screen.findByRole('link', { name: 'Registrarse' }));

    expect(ubicacion()).toBe('/registrarse');
  });
});

describe('Registrarse', () => {
  const abrir = (api = {}) => renderizarPagina(<Registrarse />, { ruta: '/registrarse', usuario: null, api });
  const boton = () => screen.getByRole('button', { name: 'Registrarse' });

  async function completar(persona: ReturnType<typeof abrir>['persona'], d: { nombre?: string; mail?: string; clave?: string; clave2?: string }) {
    if (d.nombre) await persona.type(screen.getByLabelText('Nombre y apellido'), d.nombre);
    if (d.mail) await persona.type(screen.getByLabelText('Mail'), d.mail);
    if (d.clave) await persona.type(screen.getByLabelText('Contraseña'), d.clave);
    if (d.clave2) await persona.type(screen.getByLabelText('Repetir contraseña'), d.clave2);
  }

  const completo = { nombre: 'Juan Pérez', mail: 'juan@ejemplo.com', clave: 'secreta12', clave2: 'secreta12' };

  it('muestra el formulario con el foco en el nombre', async () => {
    abrir();

    expect(await screen.findByRole('heading', { name: 'Registrarse' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre y apellido')).toHaveFocus();
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Repetir contraseña')).toHaveAttribute('type', 'password');
    expect(screen.getByText('Después, un administrador te asigna un rol y ya podés entrar.')).toBeInTheDocument();
  });

  it.each([
    ['el nombre', { ...completo, nombre: '   ' }],
    ['el mail', { ...completo, mail: '' }],
    ['la contraseña', { ...completo, clave: '' }],
    ['la contraseña repetida', { ...completo, clave2: '' }],
  ])('si falta %s, pide completar todo sin mandar nada', async (_falta, datos) => {
    const { persona } = abrir();
    await screen.findByRole('heading', { name: 'Registrarse' });

    await completar(persona, datos);
    await persona.click(boton());

    expect(screen.getByRole('alert')).toHaveTextContent('Completá todos los datos.');
    expect(apiFalsa.llamadasA('POST /auth/registro')).toHaveLength(0);
  });

  it('crea la cuenta y muestra lo que contesta el servidor', async () => {
    const { persona } = abrir({
      'POST /auth/registro': {
        status: 201,
        datos: { mensaje: 'Cuenta creada. Un administrador te tiene que asignar un rol para que puedas entrar.' },
      },
    });
    await screen.findByRole('heading', { name: 'Registrarse' });

    await completar(persona, completo);
    await persona.click(boton());

    expect(
      await screen.findByText('Cuenta creada. Un administrador te tiene que asignar un rol para que puedas entrar.'),
    ).toHaveAttribute('role', 'status');
    expect(apiFalsa.ultima('POST /auth/registro').cuerpo).toEqual(completo);
    expect(screen.queryByRole('button', { name: 'Registrarse' })).not.toBeInTheDocument();
    await persona.click(screen.getByRole('link', { name: 'Ir a Iniciar Sesión' }));
    expect(ubicacion()).toBe('/entrar');
  });

  it('muestra el error de la API, deja corregir y lo borra al escribir', async () => {
    const { persona } = abrir({ 'POST /auth/registro': { status: 409, datos: { error: 'Ya hay una cuenta con ese mail.' } } });
    await screen.findByRole('heading', { name: 'Registrarse' });

    await completar(persona, completo);
    await persona.click(boton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay una cuenta con ese mail.');
    expect(boton()).toBeEnabled();
    await persona.type(screen.getByLabelText('Mail'), 'x');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Mail')).toHaveValue('juan@ejemplo.comx');
  });

  it('mientras crea la cuenta, el botón queda deshabilitado', async () => {
    const espera = enEspera({ datos: { mensaje: 'Cuenta creada.' } });
    const { persona } = abrir({ 'POST /auth/registro': espera.manejador });
    await screen.findByRole('heading', { name: 'Registrarse' });

    await completar(persona, completo);
    await persona.click(boton());

    expect(boton()).toBeDisabled();
    espera.soltar();
    expect(await screen.findByText('Cuenta creada.')).toBeInTheDocument();
  });

  it('vuelve a Iniciar Sesión', async () => {
    const { persona } = abrir();

    await persona.click(await screen.findByRole('link', { name: 'Volver a Iniciar Sesión' }));

    expect(ubicacion()).toBe('/entrar');
  });
});

describe('Recuperar Contraseña', () => {
  const abrir = (api = {}) => renderizarPagina(<Recuperar />, { ruta: '/recuperar', usuario: null, api });
  const boton = () => screen.getByRole('button', { name: 'Enviar enlace' });

  it('explica qué va a pasar y pone el foco en el mail', async () => {
    abrir();

    expect(await screen.findByRole('heading', { name: 'Recuperar Contraseña' })).toBeInTheDocument();
    expect(screen.getByText('Te mandamos un mail con un enlace para crear una contraseña nueva.')).toBeInTheDocument();
    expect(screen.getByLabelText('Mail')).toHaveFocus();
  });

  it('pide el mail antes de mandar nada', async () => {
    const { persona } = abrir();
    await screen.findByRole('heading', { name: 'Recuperar Contraseña' });

    await persona.click(boton());
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresá el mail.');
    await persona.type(screen.getByLabelText('Mail'), '  ');
    await persona.click(boton());

    expect(screen.getByRole('alert')).toHaveTextContent('Ingresá el mail.');
    expect(apiFalsa.llamadasA('POST /auth/recuperar')).toHaveLength(0);
  });

  it('manda el enlace y muestra lo que contesta el servidor, sin el formulario', async () => {
    const { persona } = abrir({ 'POST /auth/recuperar': { datos: { mensaje: 'Si hay una cuenta con ese mail, te mandamos un enlace.' } } });
    await screen.findByRole('heading', { name: 'Recuperar Contraseña' });

    await persona.type(screen.getByLabelText('Mail'), 'juan@ejemplo.com');
    await persona.click(boton());

    expect(await screen.findByText('Si hay una cuenta con ese mail, te mandamos un enlace.')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /auth/recuperar').cuerpo).toEqual({ mail: 'juan@ejemplo.com' });
    expect(screen.queryByLabelText('Mail')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Iniciar Sesión' })).toBeInTheDocument();
  });

  it('muestra el error de la API y lo borra al escribir', async () => {
    const { persona } = abrir({ 'POST /auth/recuperar': { status: 502, datos: { error: 'No se pudo enviar el mail. Intentá de nuevo.' } } });
    await screen.findByRole('heading', { name: 'Recuperar Contraseña' });

    await persona.type(screen.getByLabelText('Mail'), 'juan@ejemplo.com');
    await persona.click(boton());

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo enviar el mail. Intentá de nuevo.');
    expect(boton()).toBeEnabled();
    await persona.type(screen.getByLabelText('Mail'), 'x');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mientras manda, el botón queda deshabilitado', async () => {
    const espera = enEspera({ datos: { mensaje: 'Listo.' } });
    const { persona } = abrir({ 'POST /auth/recuperar': espera.manejador });
    await screen.findByRole('heading', { name: 'Recuperar Contraseña' });

    await persona.type(screen.getByLabelText('Mail'), 'juan@ejemplo.com');
    await persona.click(boton());

    expect(boton()).toBeDisabled();
    espera.soltar();
    expect(await screen.findByText('Listo.')).toBeInTheDocument();
  });

  it('vuelve a Iniciar Sesión', async () => {
    const { persona } = abrir();

    await persona.click(await screen.findByRole('link', { name: 'Volver a Iniciar Sesión' }));

    expect(ubicacion()).toBe('/entrar');
  });
});

describe('Crear contraseña nueva', () => {
  const abrir = (ruta: string, api = {}) => renderizarPagina(<NuevaContrasena />, { ruta, usuario: null, api });
  const boton = () => screen.getByRole('button', { name: 'Guardar contraseña' });
  const ENLACE_VENCIDO = 'El enlace ya no sirve. Pedí uno nuevo.';

  it('sin el código del enlace, avisa que no sirve y ofrece pedir otro', async () => {
    const { persona } = abrir('/nueva-contrasena');

    expect(await screen.findByRole('heading', { name: 'Crear contraseña nueva' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(ENLACE_VENCIDO);
    expect(screen.getByRole('link', { name: 'Volver a Iniciar Sesión' })).toHaveAttribute('href', '/entrar');
    expect(apiFalsa.llamadas.filter((l) => l.camino.startsWith('/auth/recuperar'))).toHaveLength(0);
    await persona.click(screen.getByRole('link', { name: 'Pedir un enlace nuevo' }));
    expect(ubicacion()).toBe('/recuperar');
  });

  it('mientras revisa el enlace muestra que está cargando', async () => {
    abrir('/nueva-contrasena?token=abc123', { 'GET /auth/recuperar/abc123': enEspera().manejador });

    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar contraseña' })).not.toBeInTheDocument();
  });

  it('manda el código del enlace codificado para la dirección', async () => {
    abrir('/nueva-contrasena?token=a%20b%2Fc', { 'GET /auth/recuperar/a%20b%2Fc': { datos: { valido: true } } });

    expect(await screen.findByRole('button', { name: 'Guardar contraseña' })).toBeInTheDocument();
    expect(apiFalsa.llamadasA('GET /auth/recuperar/a%20b%2Fc')).toHaveLength(1);
  });

  it('si el enlace venció o ya se usó, lo avisa', async () => {
    abrir('/nueva-contrasena?token=viejo', { 'GET /auth/recuperar/viejo': { datos: { valido: false } } });

    expect(await screen.findByRole('alert')).toHaveTextContent(ENLACE_VENCIDO);
    expect(screen.getByRole('link', { name: 'Pedir un enlace nuevo' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Contraseña nueva')).not.toBeInTheDocument();
  });

  it('con un enlace válido muestra el formulario con el foco en la contraseña nueva', async () => {
    abrir('/nueva-contrasena?token=abc123', { 'GET /auth/recuperar/abc123': { datos: { valido: true } } });

    expect(await screen.findByText('Llegaste desde el enlace del mail. El enlace sirve una sola vez.')).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña nueva')).toHaveFocus();
    expect(screen.getByLabelText('Repetir contraseña nueva')).toHaveAttribute('type', 'password');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si no puede revisar el enlace, igual deja intentar y muestra el error', async () => {
    abrir('/nueva-contrasena?token=abc123', { 'GET /auth/recuperar/abc123': { red: true } });

    expect(await screen.findByRole('alert')).toHaveTextContent(SIN_CONEXION);
    expect(screen.getByRole('button', { name: 'Guardar contraseña' })).toBeEnabled();
  });

  it('pide las dos contraseñas antes de mandar nada', async () => {
    const { persona } = abrir('/nueva-contrasena?token=abc123', { 'GET /auth/recuperar/abc123': { datos: { valido: true } } });
    await screen.findByLabelText('Contraseña nueva');

    await persona.click(boton());
    expect(screen.getByRole('alert')).toHaveTextContent('Completá las dos contraseñas.');
    await persona.type(screen.getByLabelText('Contraseña nueva'), 'nueva1234');
    await persona.click(boton());

    expect(screen.getByRole('alert')).toHaveTextContent('Completá las dos contraseñas.');
    expect(apiFalsa.llamadasA('POST /auth/nueva-clave')).toHaveLength(0);
  });

  it('el error se borra al escribir cualquiera de las dos contraseñas', async () => {
    const { persona } = abrir('/nueva-contrasena?token=abc123', { 'GET /auth/recuperar/abc123': { datos: { valido: true } } });
    await screen.findByLabelText('Contraseña nueva');

    await persona.click(boton());
    expect(screen.getByRole('alert')).toHaveTextContent('Completá las dos contraseñas.');
    await persona.type(screen.getByLabelText('Contraseña nueva'), 'n');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await persona.click(boton());
    expect(screen.getByRole('alert')).toHaveTextContent('Completá las dos contraseñas.');
    await persona.type(screen.getByLabelText('Repetir contraseña nueva'), 'n');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('guarda la contraseña nueva con el código del enlace y lleva a Iniciar Sesión', async () => {
    const { persona } = abrir('/nueva-contrasena?token=abc123', {
      'GET /auth/recuperar/abc123': { datos: { valido: true } },
      'POST /auth/nueva-clave': { datos: { mensaje: 'Contraseña guardada. Ya podés iniciar sesión.' } },
    });
    await screen.findByLabelText('Contraseña nueva');

    await persona.type(screen.getByLabelText('Contraseña nueva'), 'nueva1234');
    await persona.type(screen.getByLabelText('Repetir contraseña nueva'), 'nueva1234');
    await persona.click(boton());

    expect(await screen.findByText('Contraseña guardada. Ya podés iniciar sesión.')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /auth/nueva-clave').cuerpo).toEqual({ token: 'abc123', clave: 'nueva1234', clave2: 'nueva1234' });
    expect(screen.queryByLabelText('Contraseña nueva')).not.toBeInTheDocument();
    await persona.click(screen.getByRole('link', { name: 'Ir a Iniciar Sesión' }));
    expect(ubicacion()).toBe('/entrar');
  });

  it('si las contraseñas no sirven, muestra el error y deja corregir', async () => {
    const { persona } = abrir('/nueva-contrasena?token=abc123', {
      'GET /auth/recuperar/abc123': { datos: { valido: true } },
      'POST /auth/nueva-clave': { status: 400, datos: { error: 'Las contraseñas no coinciden.' } },
    });
    await screen.findByLabelText('Contraseña nueva');

    await persona.type(screen.getByLabelText('Contraseña nueva'), 'nueva1234');
    await persona.type(screen.getByLabelText('Repetir contraseña nueva'), 'otra12345');
    await persona.click(boton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Las contraseñas no coinciden.');
    expect(boton()).toBeEnabled();
    expect(screen.getByLabelText('Contraseña nueva')).toHaveValue('nueva1234');
    await persona.clear(screen.getByLabelText('Repetir contraseña nueva'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si el enlace venció mientras tanto, pasa a avisar que no sirve', async () => {
    const { persona } = abrir('/nueva-contrasena?token=abc123', {
      'GET /auth/recuperar/abc123': { datos: { valido: true } },
      'POST /auth/nueva-clave': { status: 400, datos: { error: ENLACE_VENCIDO, enlaceVencido: true } },
    });
    await screen.findByLabelText('Contraseña nueva');

    await persona.type(screen.getByLabelText('Contraseña nueva'), 'nueva1234');
    await persona.type(screen.getByLabelText('Repetir contraseña nueva'), 'nueva1234');
    await persona.click(boton());

    expect(await screen.findByRole('link', { name: 'Pedir un enlace nuevo' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(ENLACE_VENCIDO);
    expect(screen.queryByLabelText('Contraseña nueva')).not.toBeInTheDocument();
  });

  it('mientras guarda, el botón queda deshabilitado', async () => {
    const espera = enEspera({ datos: { mensaje: 'Contraseña guardada. Ya podés iniciar sesión.' } });
    const { persona } = abrir('/nueva-contrasena?token=abc123', {
      'GET /auth/recuperar/abc123': { datos: { valido: true } },
      'POST /auth/nueva-clave': espera.manejador,
    });
    await screen.findByLabelText('Contraseña nueva');

    await persona.type(screen.getByLabelText('Contraseña nueva'), 'nueva1234');
    await persona.type(screen.getByLabelText('Repetir contraseña nueva'), 'nueva1234');
    await persona.click(boton());

    expect(boton()).toBeDisabled();
    espera.soltar();
    expect(await screen.findByText('Contraseña guardada. Ya podés iniciar sesión.')).toBeInTheDocument();
  });

  it('vuelve a Iniciar Sesión desde el formulario', async () => {
    const { persona } = abrir('/nueva-contrasena?token=abc123', { 'GET /auth/recuperar/abc123': { datos: { valido: true } } });

    await persona.click(await screen.findByRole('link', { name: 'Volver a Iniciar Sesión' }));

    expect(ubicacion()).toBe('/entrar');
  });
});
