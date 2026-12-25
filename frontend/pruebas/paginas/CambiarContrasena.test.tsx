import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CambiarContrasena } from '../../src/paginas/CambiarContrasena';
import type { Usuario } from '../../src/tipos';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { ADMIN, renderizarPagina, VENDEDOR } from '../ayuda/renderizar';

const abrir = (api: Record<string, Manejador> = {}, usuario: Usuario = ADMIN) =>
  renderizarPagina(<CambiarContrasena />, { ruta: '/cambiar-contrasena', usuario, api });

const boton = () => screen.getByRole('button', { name: 'Guardar contraseña' });

async function completar(persona: ReturnType<typeof abrir>['persona'], d: { actual?: string; nueva?: string; nueva2?: string }) {
  if (d.actual) await persona.type(screen.getByLabelText('Contraseña actual'), d.actual);
  if (d.nueva) await persona.type(screen.getByLabelText('Contraseña nueva'), d.nueva);
  if (d.nueva2) await persona.type(screen.getByLabelText('Repetir contraseña nueva'), d.nueva2);
}

const completo = { actual: 'vieja1234', nueva: 'nueva1234', nueva2: 'nueva1234' };

describe('Cambiar Contraseña', () => {
  it('muestra los tres campos ocultos, con el foco en la contraseña actual, y explica las reglas', async () => {
    abrir();

    expect(await screen.findByRole('heading', { name: 'Cambiar Contraseña' })).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña actual')).toHaveFocus();
    expect(screen.getByLabelText('Contraseña actual')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByLabelText('Contraseña nueva')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Repetir contraseña nueva')).toHaveAttribute('autocomplete', 'new-password');
    expect(
      screen.getByText('Tiene que tener al menos 8 caracteres. Las sesiones abiertas en otras computadoras se cierran.'),
    ).toBeInTheDocument();
  });

  it.each([
    ['la contraseña actual', { ...completo, actual: '' }],
    ['la contraseña nueva', { ...completo, nueva: '' }],
    ['la contraseña repetida', { ...completo, nueva2: '' }],
  ])('si falta %s, pide las tres sin mandar nada', async (_falta, datos) => {
    const { persona } = abrir();
    await screen.findByRole('heading', { name: 'Cambiar Contraseña' });

    await completar(persona, datos);
    await persona.click(boton());

    expect(screen.getByRole('alert')).toHaveTextContent('Completá las tres contraseñas.');
    expect(apiFalsa.llamadasA('POST /auth/cambiar-clave')).toHaveLength(0);
  });

  it('guarda la contraseña, avisa y deja los campos vacíos', async () => {
    const { persona } = abrir({ 'POST /auth/cambiar-clave': { datos: { mensaje: 'Contraseña guardada' } } });
    await screen.findByRole('heading', { name: 'Cambiar Contraseña' });

    await completar(persona, completo);
    await persona.click(boton());

    expect(await screen.findByText('Contraseña guardada')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /auth/cambiar-clave').cuerpo).toEqual(completo);
    expect(screen.getByLabelText('Contraseña actual')).toHaveValue('');
    expect(screen.getByLabelText('Contraseña nueva')).toHaveValue('');
    expect(screen.getByLabelText('Repetir contraseña nueva')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('el vendedor también puede cambiar su contraseña', async () => {
    const { persona } = abrir({ 'POST /auth/cambiar-clave': { datos: { mensaje: 'Contraseña guardada' } } }, VENDEDOR);
    await screen.findByRole('heading', { name: 'Cambiar Contraseña' });

    await completar(persona, completo);
    await persona.click(boton());

    expect(await screen.findByText('Contraseña guardada')).toBeInTheDocument();
  });

  it('muestra el error de la API sin borrar lo escrito, y lo saca al corregir', async () => {
    const { persona } = abrir({ 'POST /auth/cambiar-clave': { status: 400, datos: { error: 'La contraseña actual no es correcta.' } } });
    await screen.findByRole('heading', { name: 'Cambiar Contraseña' });

    await completar(persona, completo);
    await persona.click(boton());

    expect(await screen.findByRole('alert')).toHaveTextContent('La contraseña actual no es correcta.');
    expect(boton()).toBeEnabled();
    expect(screen.getByLabelText('Contraseña nueva')).toHaveValue('nueva1234');
    await persona.type(screen.getByLabelText('Contraseña actual'), '5');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña actual')).toHaveValue('vieja12345');
  });

  it('mientras guarda, el botón queda deshabilitado', async () => {
    const espera = enEspera({ datos: { mensaje: 'Contraseña guardada' } });
    const { persona } = abrir({ 'POST /auth/cambiar-clave': espera.manejador });
    await screen.findByRole('heading', { name: 'Cambiar Contraseña' });

    await completar(persona, completo);
    await persona.click(boton());

    expect(boton()).toBeDisabled();
    espera.soltar();
    expect(await screen.findByText('Contraseña guardada')).toBeInTheDocument();
    expect(boton()).toBeEnabled();
  });
});
