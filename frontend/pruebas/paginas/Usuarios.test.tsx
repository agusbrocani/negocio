import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Usuarios } from '../../src/paginas/Usuarios';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { filaCon, fijarHoy } from '../ayuda/datos-admin';
import { renderizarPagina } from '../ayuda/renderizar';

const ALTA = '2025-03-10T10:00:00';
// Oscar (id 1) es quien tiene la sesión abierta en estas pruebas.
const OSCAR = { id: 1, nombre: 'Oscar', mail: 'admin@ejemplo.com', rol: 'Administrador', activo: true, creado_en: ALTA, mail_confirmado: true };
const LUCIA = { id: 5, nombre: 'Lucía Gómez', mail: 'lucia@ejemplo.com', rol: null, activo: true, creado_en: '2026-12-23T15:00:00', mail_confirmado: true };
const PEDRO = { id: 6, nombre: 'Pedro Ruiz', mail: 'pedro@ejemplo.com', rol: null, activo: true, creado_en: '2026-12-24T08:00:00', mail_confirmado: true };
const VENDEDOR = { id: 2, nombre: 'Vendedor de ejemplo', mail: 'vendedor@ejemplo.com', rol: 'Vendedor', activo: true, creado_en: ALTA, mail_confirmado: true };
const EX_ADMIN = { id: 4, nombre: 'Raúl Ex', mail: 'raul@ejemplo.com', rol: 'Administrador', activo: false, creado_en: ALTA, mail_confirmado: true };
const JULIO = { id: 8, nombre: 'Julio Sin Rol', mail: 'julio@ejemplo.com', rol: null, activo: false, creado_en: ALTA, mail_confirmado: true };
const MARTA = { id: 3, nombre: 'Marta', mail: 'marta@ejemplo.com', rol: 'Administrador', activo: true, creado_en: ALTA, mail_confirmado: true };

const TODOS = [LUCIA, PEDRO, OSCAR, VENDEDOR, EX_ADMIN, JULIO];

function mostrar(lista: Manejador = { datos: TODOS }, api: Record<string, Manejador> = {}) {
  return renderizarPagina(<Usuarios />, { ruta: '/usuarios', api: { 'GET /usuarios': lista, ...api } });
}

// Muestra la pantalla y espera a que lleguen las cuentas.
async function abrir(lista?: Manejador, api?: Record<string, Manejador>) {
  const r = mostrar(lista, api);
  await screen.findByRole('heading', { name: 'Usuarios' });
  return r;
}

// El aviso de una cuenta que espera un rol.
const avisoDe = (nombre: string) => screen.getByLabelText(`Rol para ${nombre}`).closest('div')!;
const ventana = (nombre: string) => screen.getByRole('dialog', { name: nombre });

describe('Usuarios', () => {
  beforeEach(() => fijarHoy());
  afterEach(() => vi.useRealTimers());

  it('muestra las cuentas que esperan un rol, con el mail y cuándo se registraron', async () => {
    await abrir();

    await screen.findByLabelText('Rol para Lucía Gómez');
    expect(avisoDe('Lucía Gómez')).toHaveTextContent('Lucía Gómez espera un rol');
    expect(within(avisoDe('Lucía Gómez')).getByText('lucia@ejemplo.com · se registró ayer')).toBeInTheDocument();
    expect(within(avisoDe('Pedro Ruiz')).getByText('pedro@ejemplo.com · se registró hoy')).toBeInTheDocument();
    expect(screen.getByLabelText('Rol para Lucía Gómez')).toHaveValue('Vendedor');
    // Quien espera un rol no aparece en la tabla.
    expect(screen.queryByRole('cell', { name: 'Lucía Gómez' })).not.toBeInTheDocument();
  });

  it('asigna el rol de vendedor si no se elige otro', async () => {
    const { persona } = await abrir({ datos: TODOS }, { 'POST /usuarios/5/rol': { datos: { mensaje: 'Rol asignado' } } });
    await screen.findByLabelText('Rol para Lucía Gómez');

    apiFalsa.usar({ 'GET /usuarios': { datos: [PEDRO, OSCAR, { ...LUCIA, rol: 'Vendedor' }, VENDEDOR, EX_ADMIN, JULIO] } });
    await persona.click(within(avisoDe('Lucía Gómez')).getByRole('button', { name: 'Asignar Rol' }));

    expect(await screen.findByText('Rol asignado')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /usuarios/5/rol').cuerpo).toEqual({ rol: 'Vendedor' });
    expect(await screen.findByRole('cell', { name: 'Lucía Gómez' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Rol para Lucía Gómez')).not.toBeInTheDocument();
  });

  it('asigna el rol elegido en la lista', async () => {
    const { persona } = await abrir({ datos: TODOS }, { 'POST /usuarios/6/rol': { datos: { mensaje: 'Rol asignado' } } });
    await screen.findByLabelText('Rol para Pedro Ruiz');

    await persona.selectOptions(screen.getByLabelText('Rol para Pedro Ruiz'), 'Administrador');
    expect(screen.getByLabelText('Rol para Lucía Gómez')).toHaveValue('Vendedor');
    await persona.click(within(avisoDe('Pedro Ruiz')).getByRole('button', { name: 'Asignar Rol' }));

    expect(await screen.findByText('Rol asignado')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /usuarios/6/rol').cuerpo).toEqual({ rol: 'Administrador' });
  });

  it('lista las cuentas con su rol y estado, marca la propia y deja reactivar las dadas de baja', async () => {
    await abrir();

    const yo = filaCon('Oscar (vos)');
    expect(within(yo).getByRole('combobox', { name: 'Rol de Oscar' })).toHaveValue('Administrador');
    expect(within(yo).getByRole('cell', { name: 'Activa' })).toBeInTheDocument();

    const vendedor = filaCon('Vendedor de ejemplo');
    expect(within(vendedor).getByRole('combobox', { name: 'Rol de Vendedor de ejemplo' })).toHaveValue('Vendedor');
    expect(within(vendedor).getByRole('button', { name: 'Dar de baja' })).toBeInTheDocument();

    const exAdmin = filaCon('Raúl Ex');
    expect(within(exAdmin).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(exAdmin).getByRole('cell', { name: 'Administrador' })).toBeInTheDocument();
    expect(within(exAdmin).getByRole('cell', { name: 'De baja' })).toBeInTheDocument();
    expect(within(exAdmin).getByRole('button', { name: 'Reactivar' })).toBeInTheDocument();

    const julio = filaCon('Julio Sin Rol');
    expect(within(julio).getByRole('cell', { name: 'Sin rol' })).toBeInTheDocument();
    expect(within(julio).getByRole('button', { name: 'Reactivar' })).toBeInTheDocument();
  });

  it('una cuenta que todavía no confirmó su mail no espera un rol: va en la tabla, sin rol', async () => {
    const SOFIA = { id: 9, nombre: 'Sofía Nueva', mail: 'sofia@ejemplo.com', rol: null, activo: true, creado_en: '2026-12-24T09:00:00', mail_confirmado: false };
    await abrir({ datos: [LUCIA, OSCAR, SOFIA] });

    const sofia = filaCon('Sofía Nueva');
    expect(within(sofia).getByRole('cell', { name: 'Sin rol' })).toBeInTheDocument();
    expect(within(sofia).getByRole('cell', { name: 'Falta confirmar el mail' })).toBeInTheDocument();
    expect(within(sofia).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(sofia).getByRole('button', { name: 'Dar de baja' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Rol para Sofía Nueva')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Rol para Lucía Gómez')).toBeInTheDocument();
  });

  it('al único administrador no se le puede cambiar el rol ni dar de baja', async () => {
    // Raúl también es administrador, pero está dado de baja: no cuenta.
    await abrir();

    const yo = filaCon('Oscar (vos)');
    expect(within(yo).getByRole('combobox', { name: 'Rol de Oscar' })).toBeDisabled();
    expect(within(yo).getByText('Único administrador')).toBeInTheDocument();
    expect(within(yo).queryByRole('button', { name: 'Dar de baja' })).not.toBeInTheDocument();
  });

  it('con dos administradores deja cambiar el rol de cualquiera, pero no darse de baja a uno mismo', async () => {
    await abrir({ datos: [OSCAR, MARTA, VENDEDOR] });

    const yo = filaCon('Oscar (vos)');
    expect(within(yo).getByRole('combobox', { name: 'Rol de Oscar' })).toBeEnabled();
    expect(within(yo).queryByText('Único administrador')).not.toBeInTheDocument();
    expect(within(yo).queryByRole('button', { name: 'Dar de baja' })).not.toBeInTheDocument();
    expect(within(yo).getByRole('button', { name: 'Editar' })).toBeInTheDocument();

    expect(within(filaCon('Marta')).getByRole('combobox', { name: 'Rol de Marta' })).toBeEnabled();
    expect(within(filaCon('Marta')).getByRole('button', { name: 'Dar de baja' })).toBeInTheDocument();
  });

  it('cambia el rol desde la tabla y vuelve a traer la lista', async () => {
    const { persona } = await abrir({ datos: [OSCAR, MARTA, VENDEDOR] }, { 'POST /usuarios/3/rol': { datos: { mensaje: 'Rol asignado' } } });

    apiFalsa.usar({ 'GET /usuarios': { datos: [OSCAR, { ...MARTA, rol: 'Vendedor' }, VENDEDOR] } });
    await persona.selectOptions(within(filaCon('Marta')).getByRole('combobox', { name: 'Rol de Marta' }), 'Vendedor');

    expect(await screen.findByText('Rol asignado')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /usuarios/3/rol').cuerpo).toEqual({ rol: 'Vendedor' });
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Rol de Marta' })).toHaveValue('Vendedor'));
    expect(within(filaCon('Oscar (vos)')).getByText('Único administrador')).toBeInTheDocument();
  });

  it('si la API no deja cambiar el rol, muestra el error y vuelve a traer la lista', async () => {
    const { persona } = await abrir(
      { datos: [OSCAR, MARTA] },
      { 'POST /usuarios/3/rol': { status: 409, datos: { error: 'Tiene que quedar al menos un administrador.' } } },
    );

    await persona.selectOptions(within(filaCon('Marta')).getByRole('combobox', { name: 'Rol de Marta' }), 'Vendedor');

    expect(await screen.findByText('Tiene que quedar al menos un administrador.')).toHaveClass('mensaje-error');
    await waitFor(() => expect(apiFalsa.llamadasA('GET /usuarios')).toHaveLength(2));
    expect(screen.getByRole('combobox', { name: 'Rol de Marta' })).toHaveValue('Administrador');
  });

  it('no deja hacer otro cambio mientras se guarda uno', async () => {
    const espera = enEspera({ datos: { mensaje: 'Rol asignado' } });
    const { persona } = await abrir({ datos: [LUCIA, PEDRO, OSCAR, MARTA, JULIO] }, { 'POST /usuarios/5/rol': espera.manejador });

    await persona.click(within(avisoDe('Lucía Gómez')).getByRole('button', { name: 'Asignar Rol' }));

    for (const boton of screen.getAllByRole('button', { name: 'Asignar Rol' })) expect(boton).toBeDisabled();
    expect(within(filaCon('Julio Sin Rol')).getByRole('button', { name: 'Reactivar' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Rol de Marta' })).toBeDisabled();
    expect(within(filaCon('Marta')).getByRole('button', { name: 'Dar de baja' })).toBeDisabled();
    for (const boton of screen.getAllByRole('button', { name: 'Editar' })) expect(boton).toBeDisabled();

    espera.soltar();
    expect(await screen.findByText('Rol asignado')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Rol de Marta' })).toBeEnabled());
    expect(within(filaCon('Julio Sin Rol')).getByRole('button', { name: 'Reactivar' })).toBeEnabled();
    expect(within(filaCon('Marta')).getByRole('button', { name: 'Dar de baja' })).toBeEnabled();
    for (const boton of screen.getAllByRole('button', { name: 'Editar' })) expect(boton).toBeEnabled();
  });

  it('mientras se cambia un rol desde la tabla no deja editar ni dar de baja otra cuenta', async () => {
    const espera = enEspera({ datos: { mensaje: 'Rol asignado' } });
    const { persona } = await abrir({ datos: [OSCAR, MARTA, VENDEDOR] }, { 'POST /usuarios/3/rol': espera.manejador });

    await persona.selectOptions(screen.getByRole('combobox', { name: 'Rol de Marta' }), 'Vendedor');
    const vendedor = filaCon('Vendedor de ejemplo');
    await persona.click(within(vendedor).getByRole('button', { name: 'Dar de baja' }));
    await persona.click(within(vendedor).getByRole('button', { name: 'Editar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(vendedor).getByRole('button', { name: 'Dar de baja' })).toBeDisabled();
    expect(within(vendedor).getByRole('button', { name: 'Editar' })).toBeDisabled();

    espera.soltar();
    expect(await screen.findByText('Rol asignado')).toBeInTheDocument();
    await waitFor(() => expect(within(filaCon('Vendedor de ejemplo')).getByRole('button', { name: 'Editar' })).toBeEnabled());
    await persona.click(within(filaCon('Vendedor de ejemplo')).getByRole('button', { name: 'Dar de baja' }));
    expect(screen.getByRole('dialog', { name: '¿Dar de baja a Vendedor de ejemplo?' })).toBeInTheDocument();
  });

  it('da de baja una cuenta después de confirmar', async () => {
    const espera = enEspera({ datos: { mensaje: 'Usuario dado de baja' } });
    const { persona } = await abrir({ datos: TODOS }, { 'POST /usuarios/2/baja': espera.manejador });

    await persona.click(within(filaCon('Vendedor de ejemplo')).getByRole('button', { name: 'Dar de baja' }));
    const v = ventana('¿Dar de baja a Vendedor de ejemplo?');
    expect(within(v).getByText('No va a poder entrar más. Lo que hizo queda registrado. Se puede reactivar.')).toBeInTheDocument();
    expect(apiFalsa.llamadasA('POST /usuarios/2/baja')).toHaveLength(0);

    apiFalsa.usar({ 'GET /usuarios': { datos: [LUCIA, PEDRO, OSCAR, { ...VENDEDOR, activo: false }, EX_ADMIN, JULIO] } });
    await persona.click(within(v).getByRole('button', { name: 'Dar de baja' }));
    expect(within(v).getByRole('button', { name: 'Dar de baja' })).toBeDisabled();
    espera.soltar();

    expect(await screen.findByText('Usuario dado de baja')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await within(filaCon('Vendedor de ejemplo')).findByRole('button', { name: 'Reactivar' })).toBeInTheDocument();
  });

  it('"Volver" cierra la confirmación sin dar de baja', async () => {
    const { persona } = await abrir();

    await persona.click(within(filaCon('Vendedor de ejemplo')).getByRole('button', { name: 'Dar de baja' }));
    await persona.click(within(ventana('¿Dar de baja a Vendedor de ejemplo?')).getByRole('button', { name: 'Volver' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(apiFalsa.llamadas.filter((l) => l.metodo !== 'GET')).toHaveLength(0);
  });

  it('reactiva una cuenta dada de baja', async () => {
    const { persona } = await abrir({ datos: TODOS }, { 'POST /usuarios/8/reactivar': { datos: { mensaje: 'Usuario reactivado' } } });

    await persona.click(within(filaCon('Julio Sin Rol')).getByRole('button', { name: 'Reactivar' }));

    expect(await screen.findByText('Usuario reactivado')).toBeInTheDocument();
    expect(apiFalsa.llamadasA('POST /usuarios/8/reactivar')).toHaveLength(1);
    await waitFor(() => expect(apiFalsa.llamadasA('GET /usuarios')).toHaveLength(2));
  });

  it('edita el nombre y el mail de una cuenta', async () => {
    const espera = enEspera({ datos: { mensaje: 'Usuario guardado' } });
    const { persona } = await abrir({ datos: TODOS }, { 'PUT /usuarios/2': espera.manejador });

    await persona.click(within(filaCon('Vendedor de ejemplo')).getByRole('button', { name: 'Editar' }));
    const v = ventana('Cuenta de Vendedor de ejemplo');
    expect(within(v).getByLabelText('Nombre y apellido')).toHaveValue('Vendedor de ejemplo');
    expect(within(v).getByLabelText('Mail')).toHaveValue('vendedor@ejemplo.com');

    await persona.clear(within(v).getByLabelText('Nombre y apellido'));
    await persona.type(within(v).getByLabelText('Nombre y apellido'), 'Juan Pérez');
    await persona.clear(within(v).getByLabelText('Mail'));
    await persona.type(within(v).getByLabelText('Mail'), 'juan@ejemplo.com');
    apiFalsa.usar({ 'GET /usuarios': { datos: [OSCAR, { ...VENDEDOR, nombre: 'Juan Pérez', mail: 'juan@ejemplo.com' }] } });
    await persona.click(within(v).getByRole('button', { name: 'Guardar' }));
    expect(within(v).getByRole('button', { name: 'Guardar' })).toBeDisabled();
    espera.soltar();

    expect(await screen.findByText('Usuario guardado')).toBeInTheDocument();
    expect(apiFalsa.ultima('PUT /usuarios/2').cuerpo).toEqual({ nombre: 'Juan Pérez', mail: 'juan@ejemplo.com' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: 'juan@ejemplo.com' })).toBeInTheDocument();
  });

  it('muestra el error de la API en la ventana de edición y no lo vuelve a mostrar al abrirla otra vez', async () => {
    const { persona } = await abrir({ datos: TODOS }, { 'PUT /usuarios/2': { status: 409, datos: { error: 'Ya hay una cuenta con ese mail.' } } });

    await persona.click(within(filaCon('Vendedor de ejemplo')).getByRole('button', { name: 'Editar' }));
    await persona.click(within(ventana('Cuenta de Vendedor de ejemplo')).getByRole('button', { name: 'Guardar' }));

    expect(await within(ventana('Cuenta de Vendedor de ejemplo')).findByRole('alert')).toHaveTextContent('Ya hay una cuenta con ese mail.');
    expect(within(ventana('Cuenta de Vendedor de ejemplo')).getByRole('button', { name: 'Guardar' })).toBeEnabled();
    expect(apiFalsa.llamadasA('GET /usuarios')).toHaveLength(1);

    await persona.click(within(ventana('Cuenta de Vendedor de ejemplo')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await persona.click(within(filaCon('Vendedor de ejemplo')).getByRole('button', { name: 'Editar' }));
    expect(within(ventana('Cuenta de Vendedor de ejemplo')).queryByRole('alert')).not.toBeInTheDocument();
    await persona.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('muestra "Cargando…" mientras trae las cuentas', async () => {
    const espera = enEspera({ datos: TODOS });
    mostrar(espera.manejador);

    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByRole('heading', { name: 'Usuarios' })).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('muestra el error si no puede traer las cuentas y las vuelve a pedir con "Probar de nuevo"', async () => {
    const r = mostrar({ status: 403, datos: { error: 'Sólo un administrador puede hacer esto.' } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Sólo un administrador puede hacer esto.');
    expect(screen.queryByRole('heading', { name: 'Usuarios' })).not.toBeInTheDocument();

    apiFalsa.usar({ 'GET /usuarios': { datos: TODOS } });
    await r.persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    expect(await screen.findByRole('heading', { name: 'Usuarios' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
