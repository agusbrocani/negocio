import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RegistrarPago } from '../../src/paginas/RegistrarPago';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { avisos, trabajo } from '../ayuda/datos-ventas';
import { renderizarApp, renderizarPagina, ubicacion, VENDEDOR } from '../ayuda/renderizar';

const CERRADURA = trabajo({ id: 3, descripcion: 'Cambiar cerradura', cliente: 'Ana Pérez', presupuesto: 15000, pagado: 5000, saldo: 10000 });
const AUTO = trabajo({ id: 8, descripcion: 'Abrir auto', cliente: '', presupuesto: 8000.5, pagado: 0, saldo: 8000.5 });

async function abrir(ruta = '/pagos', api: Record<string, Manejador> = {}) {
  const r = renderizarPagina(<RegistrarPago />, {
    ruta,
    api: { 'GET /trabajos/con-saldo': { datos: [CERRADURA, AUTO] }, ...api },
  });
  await screen.findByRole('heading', { name: 'Registrar Pago' });
  return r;
}

// Abre la pantalla con los trabajos cargados y elige uno de la lista.
async function elegir(descripcion: string, api: Record<string, Manejador> = {}) {
  const r = await abrir('/pagos', api);
  await r.persona.click(await screen.findByRole('button', { name: new RegExp(`^${descripcion}`) }));
  return r;
}

const opcion = (descripcion: string) => screen.getByRole('button', { name: new RegExp(`^${descripcion}`) });
const monto = () => screen.getByLabelText(/^Monto a cobrar/);
const numeros = () => screen.getByText('Ya pagó').closest('.numeros');
const boton = (nombre: string) => screen.getByRole('button', { name: nombre });
const pedidosDeLista = () => apiFalsa.llamadasA('GET /trabajos/con-saldo');

describe('Registrar Pago', () => {
  it('mientras carga muestra Cargando… y después los trabajos con saldo para elegir', async () => {
    const respuesta = enEspera({ datos: [CERRADURA, AUTO] });
    await abrir('/pagos', { 'GET /trabajos/con-saldo': respuesta.manejador });
    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Trabajos' })).toHaveAttribute('href', '/trabajos');

    respuesta.soltar();

    expect(await screen.findByRole('heading', { name: 'Trabajos con saldo' })).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
    expect(opcion('Cambiar cerradura')).toHaveTextContent('Ana Pérez');
    expect(opcion('Cambiar cerradura')).toHaveTextContent('$10.000');
    expect(opcion('Abrir auto')).toHaveTextContent('Sin cliente');
    expect(opcion('Abrir auto')).toHaveTextContent('$8.001');
    expect(opcion('Cambiar cerradura')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Elegí un trabajo de la lista para cobrarlo.')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Monto a cobrar/)).not.toBeInTheDocument();
  });

  it('sin trabajos con saldo lo dice', async () => {
    await abrir('/pagos', { 'GET /trabajos/con-saldo': { datos: [] } });

    expect(await screen.findByText('No hay trabajos con saldo pendiente.')).toBeInTheDocument();
  });

  it('si no se pueden traer los trabajos muestra el error y deja probar de nuevo', async () => {
    let pedidos = 0;
    const { persona } = await abrir('/pagos', {
      'GET /trabajos/con-saldo': () => (++pedidos === 1 ? { red: true } : { datos: [CERRADURA] }),
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo conectar con el servidor/);
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();

    await persona.click(boton('Probar de nuevo'));

    expect(await screen.findByRole('button', { name: /^Cambiar cerradura/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('elegir un trabajo lo marca, lo deja en la dirección y propone cobrar todo el saldo', async () => {
    const { persona } = await elegir('Cambiar cerradura');

    expect(ubicacion()).toBe('/pagos?trabajo=3');
    expect(opcion('Cambiar cerradura')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'Cambiar cerradura · Ana Pérez' })).toBeInTheDocument();
    expect(numeros()).toHaveTextContent('Presupuesto$15.000Ya pagó$5.000Saldo$10.000');
    expect(monto()).toHaveValue('10000');
    expect(monto()).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByText('Si deja una seña, poné ese monto.')).toBeInTheDocument();
    expect(boton('Efectivo')).toBeEnabled();

    await persona.click(opcion('Abrir auto'));

    expect(ubicacion()).toBe('/pagos?trabajo=8');
    expect(screen.getByRole('heading', { name: 'Abrir auto' })).toBeInTheDocument();
    expect(monto()).toHaveValue('8000,5');
    expect(opcion('Cambiar cerradura')).toHaveAttribute('aria-pressed', 'false');
    expect(opcion('Abrir auto')).toHaveAttribute('aria-pressed', 'true');
  });

  it('llegando con el trabajo en la dirección ya aparece elegido', async () => {
    await abrir('/pagos?trabajo=8');

    expect(await screen.findByRole('heading', { name: 'Abrir auto' })).toBeInTheDocument();
    expect(monto()).toHaveValue('8000,5');
  });

  it('si el trabajo de la dirección ya no tiene saldo, pide elegir uno', async () => {
    await abrir('/pagos?trabajo=99');

    expect(await screen.findByText('Elegí un trabajo de la lista para cobrarlo.')).toBeInTheDocument();
    expect(opcion('Cambiar cerradura')).toHaveAttribute('aria-pressed', 'false');
  });

  it('el monto tiene que ser mayor que cero y no pasarse del saldo', async () => {
    const { persona } = await elegir('Cambiar cerradura');

    await persona.clear(monto());
    expect(monto()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/Ingresá un monto|mayor que el saldo/)).not.toBeInTheDocument();
    expect(boton('Efectivo')).toBeDisabled();

    await persona.type(monto(), '0');
    expect(screen.getByText('Ingresá un monto mayor que cero.')).toBeInTheDocument();
    expect(boton('Efectivo')).toBeDisabled();

    await persona.clear(monto());
    await persona.type(monto(), 'diez mil');
    expect(screen.getByText('Ingresá un monto mayor que cero.')).toBeInTheDocument();

    await persona.clear(monto());
    await persona.type(monto(), '10.001');
    expect(screen.getByText('El monto es mayor que el saldo ($10.000).')).toBeInTheDocument();
    expect(monto()).toHaveAttribute('aria-invalid', 'true');
    expect(boton('Dividir pago')).toBeDisabled();

    await persona.clear(monto());
    await persona.type(monto(), '4000');
    expect(screen.queryByText(/Ingresá un monto|mayor que el saldo/)).not.toBeInTheDocument();
    expect(monto()).toHaveAttribute('aria-invalid', 'false');
    expect(boton('Efectivo')).toBeEnabled();
  });

  it('cobra todo el saldo con un medio, avisa y saca el trabajo de la lista', async () => {
    const envio = enEspera({ datos: { saldo: 0, mensaje: 'Pago registrado: $10.000 · Efectivo. Saldo: $0' } });
    const { persona } = await elegir('Cambiar cerradura', { 'POST /trabajos/3/pagos': envio.manejador });
    apiFalsa.usar({ 'GET /trabajos/con-saldo': { datos: [AUTO] } });

    await persona.click(boton('Efectivo'));
    await persona.click(boton('Confirmar'));

    // Mientras se registra no se puede cobrar de nuevo.
    expect(boton('Efectivo')).toBeDisabled();
    expect(boton('Dividir pago')).toBeDisabled();
    expect(apiFalsa.ultima('POST /trabajos/3/pagos').cuerpo).toEqual({ pagos: [{ medio: 'Efectivo', monto: 10000 }] });

    envio.soltar();

    expect(await avisos().findByText('Pago registrado: $10.000 · Efectivo. Saldo: $0')).toBeInTheDocument();
    expect(ubicacion()).toBe('/pagos');
    expect(await screen.findByText('Elegí un trabajo de la lista para cobrarlo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Cambiar cerradura/ })).not.toBeInTheDocument();
    expect(pedidosDeLista()).toHaveLength(2);
  });

  it('una seña deja el trabajo elegido y propone cobrar el saldo nuevo', async () => {
    const { persona } = await elegir('Cambiar cerradura', {
      'POST /trabajos/3/pagos': { datos: { saldo: 6000, mensaje: 'Pago registrado: $4.000 · Transferencia. Saldo: $6.000' } },
    });
    apiFalsa.usar({ 'GET /trabajos/con-saldo': { datos: [{ ...CERRADURA, pagado: 9000, saldo: 6000 }, AUTO] } });
    await persona.clear(monto());
    await persona.type(monto(), '4000');

    await persona.click(boton('Transferencia'));
    await persona.click(boton('Confirmar'));

    expect(await avisos().findByText('Pago registrado: $4.000 · Transferencia. Saldo: $6.000')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /trabajos/3/pagos').cuerpo).toEqual({ pagos: [{ medio: 'Transferencia', monto: 4000 }] });
    expect(await screen.findByDisplayValue('6000')).toBe(monto());
    expect(ubicacion()).toBe('/pagos?trabajo=3');
    expect(numeros()).toHaveTextContent('Presupuesto$15.000Ya pagó$9.000Saldo$6.000');
  });

  it('con pago dividido reparte el monto a cobrar entre los medios', async () => {
    const { persona } = await elegir('Cambiar cerradura', {
      'POST /trabajos/3/pagos': { datos: { saldo: 2000, mensaje: 'Pago registrado: $8.000 · Efectivo y Tarjeta. Saldo: $2.000' } },
    });
    apiFalsa.usar({ 'GET /trabajos/con-saldo': { datos: [{ ...CERRADURA, pagado: 13000, saldo: 2000 }, AUTO] } });

    await persona.click(boton('Dividir pago'));
    await persona.type(screen.getByLabelText('Efectivo'), '6000');
    // Al elegir Tarjeta se propone lo que falta del monto a cobrar.
    await persona.click(screen.getByLabelText('Tarjeta'));
    expect(screen.getByLabelText('Tarjeta')).toHaveValue('4000');
    expect(screen.getByText('Completo')).toBeInTheDocument();
    // Si se baja el monto a cobrar, el reparto ya no cierra.
    await persona.clear(monto());
    await persona.type(monto(), '8000');
    expect(screen.getByText('Sobra $2.000')).toBeInTheDocument();
    await persona.clear(screen.getByLabelText('Tarjeta'));
    await persona.type(screen.getByLabelText('Tarjeta'), '2000');

    await persona.click(boton('Cobrar'));
    await persona.click(boton('Confirmar'));

    expect(await avisos().findByText('Pago registrado: $8.000 · Efectivo y Tarjeta. Saldo: $2.000')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /trabajos/3/pagos').cuerpo).toEqual({
      pagos: [
        { medio: 'Efectivo', monto: 6000 },
        { medio: 'Tarjeta', monto: 2000 },
      ],
    });
    // Después de cobrar vuelve a un solo medio, con el saldo nuevo.
    expect(await screen.findByDisplayValue('2000')).toBe(monto());
    expect(boton('Dividir pago')).toBeEnabled();
    expect(screen.queryByLabelText('Efectivo')).not.toBeInTheDocument();
  });

  it('en el pago dividido, si se borra el monto a cobrar avisa que no hay nada para cobrar en lugar de decir Completo', async () => {
    const { persona } = await elegir('Cambiar cerradura');
    await persona.click(boton('Dividir pago'));
    expect(screen.getByText('Falta $10.000')).toBeInTheDocument();

    await persona.clear(monto());

    expect(screen.getByText('No hay nada para cobrar.')).toBeInTheDocument();
    expect(screen.queryByText('Completo')).not.toBeInTheDocument();
    expect(boton('Cobrar')).toBeDisabled();
  });

  it('si la API rechaza el pago muestra el error, que se va al cambiar el monto o el trabajo', async () => {
    const { persona } = await elegir('Cambiar cerradura', {
      'POST /trabajos/3/pagos': { status: 409, datos: { error: 'Ese trabajo está cancelado.' } },
    });

    await persona.click(boton('Tarjeta'));
    await persona.click(boton('Confirmar'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ese trabajo está cancelado.');
    expect(boton('Tarjeta')).toBeEnabled();
    expect(ubicacion()).toBe('/pagos?trabajo=3');
    expect(pedidosDeLista()).toHaveLength(1);

    await persona.type(monto(), '0');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await persona.clear(monto());
    await persona.type(monto(), '100');
    await persona.click(boton('Tarjeta'));
    await persona.click(boton('Confirmar'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ese trabajo está cancelado.');
    await persona.click(opcion('Abrir auto'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('el vendedor también puede registrar pagos desde la app', async () => {
    const { persona } = renderizarApp({
      ruta: '/pagos?trabajo=8',
      usuario: VENDEDOR,
      api: {
        'GET /trabajos/con-saldo': { datos: [CERRADURA, AUTO] },
        'POST /trabajos/8/pagos': { datos: { saldo: 0, mensaje: 'Pago registrado: $8.001 · Efectivo. Saldo: $0' } },
      },
    });
    await screen.findByRole('heading', { name: 'Abrir auto' });

    await persona.click(boton('Efectivo'));
    await persona.click(boton('Confirmar'));

    expect(await screen.findByText('Pago registrado: $8.001 · Efectivo. Saldo: $0')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /trabajos/8/pagos').cuerpo).toEqual({ pagos: [{ medio: 'Efectivo', monto: 8000.5 }] });
  });
});
