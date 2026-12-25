import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { api } from '../src/api';
import { ProveedorAvisos } from '../src/avisos';
import { ProveedorSesion, useSesion, useUsuario } from '../src/sesion';
import type { Usuario } from '../src/tipos';
import { apiFalsa, enEspera, type RespuestaFalsa } from './ayuda/api-falsa';
import { ADMIN, NEGOCIO, VENDEDOR } from './ayuda/renderizar';

const yo = (usuario: Usuario | null, negocio = NEGOCIO): RespuestaFalsa => ({ datos: { usuario, negocio } });

// Da tiempo a que lleguen las respuestas que se soltaron, para comprobar que no cambiaron nada.
const esperarUnPoco = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));

// Para las pruebas que esperan un error al dibujar: que React y jsdom no lo vuelquen en la consola.
function silenciarErrores() {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const evitar = (e: ErrorEvent) => e.preventDefault();
  window.addEventListener('error', evitar);
  onTestFinished(() => window.removeEventListener('error', evitar));
}

// Muestra la sesión como la usan las pantallas.
function Vista() {
  const s = useSesion();
  return (
    <div>
      <p>Estado: {s.estado}</p>
      <p>Negocio: {s.negocio}</p>
      <p>Usuario: {s.usuario ? `${s.usuario.nombre} (${s.usuario.rol})` : 'nadie'}</p>
      <p>{s.esAdmin ? 'Es administrador' : 'No es administrador'}</p>
      <button type="button" onClick={() => s.entrar(VENDEDOR)}>
        Entrar como vendedor
      </button>
      <button type="button" onClick={() => void s.salir()}>
        Salir
      </button>
      <button type="button" onClick={s.reintentar}>
        Reintentar
      </button>
      <button type="button" onClick={() => void api.get('/ventas').catch(() => undefined)}>
        Pedir ventas
      </button>
    </div>
  );
}

function renderizar() {
  const persona = userEvent.setup();
  render(
    <ProveedorAvisos>
      <ProveedorSesion>
        <Vista />
      </ProveedorSesion>
    </ProveedorAvisos>,
  );
  return persona;
}

describe('ProveedorSesion', () => {
  it('pregunta quién tiene la sesión y queda cargando hasta saberlo', async () => {
    const espera = enEspera(yo(ADMIN));
    apiFalsa.usar({ 'GET /auth/yo': espera.manejador });

    renderizar();

    expect(screen.getByText('Estado: cargando')).toBeInTheDocument();
    expect(screen.getByText('Usuario: nadie')).toBeInTheDocument();
    expect(document.title).toBe('Cerrajería');
    espera.soltar();
    expect(await screen.findByText('Estado: listo')).toBeInTheDocument();
    expect(screen.getByText('Usuario: Oscar (Administrador)')).toBeInTheDocument();
  });

  it('usa el nombre del negocio que manda el servidor, también en el título de la pestaña', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(null, 'Cerrajería Don Pepe') });

    renderizar();

    expect(await screen.findByText('Negocio: Cerrajería Don Pepe')).toBeInTheDocument();
    expect(document.title).toBe('Cerrajería Don Pepe');
  });

  it('el administrador tiene permisos de administrador', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(ADMIN) });

    renderizar();

    expect(await screen.findByText('Es administrador')).toBeInTheDocument();
  });

  it('el vendedor no tiene permisos de administrador', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(VENDEDOR) });

    renderizar();

    expect(await screen.findByText('Usuario: Vendedor de ejemplo (Vendedor)')).toBeInTheDocument();
    expect(screen.getByText('No es administrador')).toBeInTheDocument();
  });

  it('sin sesión abierta queda listo y sin usuario', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(null) });

    renderizar();

    expect(await screen.findByText('Estado: listo')).toBeInTheDocument();
    expect(screen.getByText('Usuario: nadie')).toBeInTheDocument();
    expect(screen.getByText('No es administrador')).toBeInTheDocument();
  });

  it('si no hay conexión lo avisa, y al reintentar vuelve a preguntar', async () => {
    const segunda = enEspera(yo(ADMIN));
    let vuelta = 0;
    apiFalsa.usar({ 'GET /auth/yo': () => (++vuelta === 1 ? { red: true } : segunda.manejador()) });
    const persona = renderizar();

    expect(await screen.findByText('Estado: sin-conexion')).toBeInTheDocument();
    await persona.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(screen.getByText('Estado: cargando')).toBeInTheDocument();
    segunda.soltar();
    expect(await screen.findByText('Estado: listo')).toBeInTheDocument();
    expect(screen.getByText('Usuario: Oscar (Administrador)')).toBeInTheDocument();
    expect(apiFalsa.llamadasA('GET /auth/yo')).toHaveLength(2);
  });

  it('al reintentar, la respuesta vieja que llega tarde no pisa a la nueva', async () => {
    const primera = enEspera(yo(ADMIN));
    const segunda = enEspera(yo(VENDEDOR));
    let vuelta = 0;
    apiFalsa.usar({ 'GET /auth/yo': () => (++vuelta === 1 ? primera.manejador() : segunda.manejador()) });
    const persona = renderizar();

    await persona.click(screen.getByRole('button', { name: 'Reintentar' }));
    segunda.soltar();
    expect(await screen.findByText('Usuario: Vendedor de ejemplo (Vendedor)')).toBeInTheDocument();
    primera.soltar();

    await waitFor(() => expect(apiFalsa.llamadasA('GET /auth/yo')).toHaveLength(2));
    await esperarUnPoco();
    expect(screen.getByText('Usuario: Vendedor de ejemplo (Vendedor)')).toBeInTheDocument();
    expect(screen.getByText('Estado: listo')).toBeInTheDocument();
  });

  it('al reintentar, un error viejo que llega tarde no muestra "sin conexión"', async () => {
    const primera = enEspera({ red: true });
    let vuelta = 0;
    apiFalsa.usar({ 'GET /auth/yo': () => (++vuelta === 1 ? primera.manejador() : yo(VENDEDOR)) });
    const persona = renderizar();

    await persona.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Estado: listo')).toBeInTheDocument();
    primera.soltar();

    await esperarUnPoco();
    expect(screen.getByText('Estado: listo')).toBeInTheDocument();
  });

  it('entrar deja la sesión abierta con ese usuario', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(null) });
    const persona = renderizar();
    await screen.findByText('Estado: listo');

    await persona.click(screen.getByRole('button', { name: 'Entrar como vendedor' }));

    expect(screen.getByText('Usuario: Vendedor de ejemplo (Vendedor)')).toBeInTheDocument();
  });

  it('salir avisa al servidor y cierra la sesión', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(ADMIN), 'POST /auth/logout': { datos: { ok: true } } });
    const persona = renderizar();
    await screen.findByText('Usuario: Oscar (Administrador)');

    await persona.click(screen.getByRole('button', { name: 'Salir' }));

    expect(await screen.findByText('Usuario: nadie')).toBeInTheDocument();
    expect(apiFalsa.llamadasA('POST /auth/logout')).toHaveLength(1);
  });

  it('aunque el servidor no conteste al salir, en esta computadora la sesión se cierra igual', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(ADMIN), 'POST /auth/logout': { red: true } });
    const persona = renderizar();
    await screen.findByText('Usuario: Oscar (Administrador)');

    await persona.click(screen.getByRole('button', { name: 'Salir' }));

    expect(await screen.findByText('Usuario: nadie')).toBeInTheDocument();
  });

  it('si el servidor dice que la sesión venció, la cierra y avisa que hay que volver a entrar', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(ADMIN), 'GET /ventas': { status: 401, datos: { error: 'Iniciá sesión.' } } });
    const persona = renderizar();
    await screen.findByText('Usuario: Oscar (Administrador)');

    await persona.click(screen.getByRole('button', { name: 'Pedir ventas' }));

    expect(await screen.findByText('Usuario: nadie')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Tu sesión se cerró. Volvé a iniciar sesión.');
  });

  it('si ya no había sesión, un 401 no muestra el aviso de sesión cerrada', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(null), 'GET /ventas': { status: 401, datos: { error: 'Iniciá sesión.' } } });
    const persona = renderizar();
    await screen.findByText('Estado: listo');

    await persona.click(screen.getByRole('button', { name: 'Pedir ventas' }));

    await waitFor(() => expect(apiFalsa.llamadasA('GET /ventas')).toHaveLength(1));
    await esperarUnPoco();
    expect(screen.getByText('Usuario: nadie')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('dos 401 seguidos muestran el aviso una sola vez', async () => {
    apiFalsa.usar({ 'GET /auth/yo': yo(ADMIN), 'GET /ventas': { status: 401, datos: { error: 'Iniciá sesión.' } } });
    const persona = renderizar();
    await screen.findByText('Usuario: Oscar (Administrador)');

    await persona.dblClick(screen.getByRole('button', { name: 'Pedir ventas' }));

    expect(await screen.findByText('Usuario: nadie')).toBeInTheDocument();
    await waitFor(() => expect(apiFalsa.llamadasA('GET /ventas')).toHaveLength(2));
    await esperarUnPoco();
    expect(screen.getAllByText('Tu sesión se cerró. Volvé a iniciar sesión.')).toHaveLength(1);
  });
});

describe('useSesion y useUsuario', () => {
  const conSesion = ({ children }: { children: ReactNode }) => (
    <ProveedorAvisos>
      <ProveedorSesion>{children}</ProveedorSesion>
    </ProveedorAvisos>
  );

  it('useSesion fuera del proveedor es un error de programación', () => {
    silenciarErrores();

    expect(() => renderHook(() => useSesion())).toThrow('useSesion fuera de ProveedorSesion');
  });

  it('useUsuario devuelve el usuario de la sesión', async () => {
    function Saludo() {
      const u = useUsuario();
      return <p>Hola, {u.nombre}</p>;
    }
    function SoloConSesion() {
      return useSesion().usuario ? <Saludo /> : null;
    }
    apiFalsa.usar({ 'GET /auth/yo': yo(VENDEDOR) });

    render(<SoloConSesion />, { wrapper: conSesion });

    expect(await screen.findByText('Hola, Vendedor de ejemplo')).toBeInTheDocument();
  });

  it('useUsuario sin sesión es un error de programación', async () => {
    silenciarErrores();
    apiFalsa.usar({ 'GET /auth/yo': enEspera().manejador });

    expect(() => renderHook(() => useUsuario(), { wrapper: conSesion })).toThrow('Sin sesión');
  });
});
