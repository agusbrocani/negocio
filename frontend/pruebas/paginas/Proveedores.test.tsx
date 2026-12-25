import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Proveedores } from '../../src/paginas/Proveedores';
import type { Proveedor } from '../../src/tipos';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { filaCon, filasDe, proveedor } from '../ayuda/datos-admin';
import { renderizarPagina } from '../ayuda/renderizar';

const YALE = proveedor({
  id: 1,
  nombre: 'Yale',
  forma_pedido: 'WhatsApp',
  telefono: '11 5555-1234',
  mail: 'ventas@yale.com',
  ganancia: 35,
  ordenes_pendientes: 2,
});
const TRABEX = proveedor({ id: 2, nombre: 'Trabex', forma_pedido: 'Mail', telefono: '', mail: 'pedidos@trabex.com', ganancia: 12.5 });
const VIEJO = proveedor({ id: 3, nombre: 'Cerraduras Viejas', forma_pedido: 'Por teléfono', telefono: '4444-0000', activo: false });
const LISTA = [YALE, TRABEX, VIEJO];

async function abrir(lista: Manejador = { datos: LISTA }, api: Record<string, Manejador> = {}) {
  const r = renderizarPagina(<Proveedores />, { ruta: '/proveedores', api: { 'GET /proveedores': lista, ...api } });
  await screen.findByRole('heading', { name: 'Proveedores' });
  return r;
}

const ventana = (nombre: string) => screen.getByRole('dialog', { name: nombre });
const campo = (v: HTMLElement, etiqueta: string | RegExp) => within(v).getByLabelText(etiqueta);

describe('Proveedores', () => {
  it('lista los proveedores con cómo se les pide, el teléfono, la ganancia y las órdenes pendientes', async () => {
    await abrir();

    const tabla = await screen.findByRole('table');
    expect(filasDe(tabla)).toEqual([
      ['Yale', 'WhatsApp', '11 5555-1234', '35 %', '2', 'Editar'],
      ['Trabex', 'Mail', '—', '12,5 %', '—', 'Editar'],
      ['Cerraduras Viejas De baja', 'Por teléfono', '4444-0000', '—', '—', 'Editar'],
    ]);
    expect(within(filaCon(/^Cerraduras Viejas/)).getByText('De baja')).toBeInTheDocument();
  });

  it('muestra "Cargando…" mientras trae los proveedores', async () => {
    const espera = enEspera({ datos: LISTA });
    await abrir(espera.manejador);

    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('avisa cuando todavía no hay proveedores', async () => {
    await abrir({ datos: [] });

    expect(await screen.findByText('Todavía no hay proveedores.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('muestra el error si no puede traer los proveedores y los vuelve a pedir con "Probar de nuevo"', async () => {
    const { persona } = await abrir({ red: true });

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.');
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();

    apiFalsa.usar({ 'GET /proveedores': { datos: LISTA } });
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('crea un proveedor nuevo y entiende la ganancia escrita con coma', async () => {
    const { persona } = await abrir(
      { datos: LISTA },
      { 'POST /proveedores': { status: 201, datos: { id: 4, mensaje: 'Proveedor guardado' } } },
    );
    await screen.findByRole('table');

    await persona.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    const v = ventana('Nuevo proveedor');
    expect(campo(v, 'Nombre')).toHaveFocus();
    expect(campo(v, 'Cómo se le pide')).toHaveValue('WhatsApp');
    expect(within(v).getAllByRole('option').map((o) => o.textContent)).toEqual(['WhatsApp', 'Mail', 'En su app, por código', 'Por teléfono']);
    expect(within(v).queryByRole('button', { name: /Dar de baja|Reactivar/ })).not.toBeInTheDocument();

    await persona.type(campo(v, 'Nombre'), 'Cerrajería Sur');
    await persona.selectOptions(campo(v, 'Cómo se le pide'), 'Por teléfono');
    await persona.type(campo(v, 'Teléfono'), '4444-5555');
    await persona.type(campo(v, 'Mail'), 'sur@ejemplo.com');
    await persona.type(campo(v, /^Ganancia \(%\)/), '12,5');
    await persona.click(within(v).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Proveedor guardado')).toBeInTheDocument();
    expect(apiFalsa.ultima('POST /proveedores').cuerpo).toEqual({
      nombre: 'Cerrajería Sur',
      forma_pedido: 'Por teléfono',
      telefono: '4444-5555',
      mail: 'sur@ejemplo.com',
      ganancia: 12.5,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(apiFalsa.llamadasA('GET /proveedores')).toHaveLength(2));
  });

  it('si la ganancia queda vacía, la manda sin valor', async () => {
    const { persona } = await abrir({ datos: [] }, { 'POST /proveedores': { status: 201, datos: { id: 4, mensaje: 'Proveedor guardado' } } });
    await screen.findByText('Todavía no hay proveedores.');

    await persona.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    const v = ventana('Nuevo proveedor');
    await persona.type(campo(v, 'Nombre'), 'Cerrajería Sur');
    await persona.type(campo(v, /^Ganancia \(%\)/), '   ');
    await persona.click(within(v).getByRole('button', { name: 'Guardar' }));

    await screen.findByText('Proveedor guardado');
    expect(apiFalsa.ultima('POST /proveedores').cuerpo).toEqual({ nombre: 'Cerrajería Sur', forma_pedido: 'WhatsApp', telefono: '', mail: '', ganancia: null });
  });

  it('pide el nombre antes de guardar y saca el aviso apenas se escribe', async () => {
    const { persona } = await abrir();
    await screen.findByRole('table');

    await persona.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    const v = ventana('Nuevo proveedor');
    await persona.type(campo(v, 'Nombre'), '   ');
    await persona.click(within(v).getByRole('button', { name: 'Guardar' }));

    expect(within(v).getByRole('alert')).toHaveTextContent('Ingresá el nombre.');
    await persona.type(campo(v, 'Nombre'), 'Sur');
    expect(within(v).queryByRole('alert')).not.toBeInTheDocument();
    expect(apiFalsa.llamadasA('POST /proveedores')).toHaveLength(0);
  });

  it('no acepta una ganancia que no es un número o que es negativa', async () => {
    const { persona } = await abrir();
    await screen.findByRole('table');

    await persona.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    const v = ventana('Nuevo proveedor');
    await persona.type(campo(v, 'Nombre'), 'Cerrajería Sur');
    await persona.type(campo(v, /^Ganancia \(%\)/), 'treinta');
    await persona.click(within(v).getByRole('button', { name: 'Guardar' }));
    expect(within(v).getByRole('alert')).toHaveTextContent('La ganancia no es válida.');

    await persona.clear(campo(v, /^Ganancia \(%\)/));
    await persona.type(campo(v, /^Ganancia \(%\)/), '-5');
    await persona.click(within(v).getByRole('button', { name: 'Guardar' }));
    expect(within(v).getByRole('alert')).toHaveTextContent('La ganancia no es válida.');

    expect(apiFalsa.llamadasA('POST /proveedores')).toHaveLength(0);
  });

  it('edita un proveedor con sus datos ya cargados y lo guarda', async () => {
    const { persona } = await abrir({ datos: LISTA }, { 'PUT /proveedores/2': { datos: { mensaje: 'Proveedor guardado' } } });

    await persona.click(within(filaCon('Trabex')).getByRole('button', { name: 'Editar' }));
    const v = ventana('Trabex');
    expect(campo(v, 'Nombre')).toHaveValue('Trabex');
    expect(campo(v, 'Cómo se le pide')).toHaveValue('Mail');
    expect(campo(v, 'Teléfono')).toHaveValue('');
    expect(campo(v, 'Mail')).toHaveValue('pedidos@trabex.com');
    expect(campo(v, /^Ganancia \(%\)/)).toHaveValue('12,5');

    await persona.clear(campo(v, 'Nombre'));
    expect(screen.getByRole('dialog', { name: 'Proveedor' })).toBe(v);
    await persona.type(campo(v, 'Nombre'), 'Trabex SA');
    expect(screen.getByRole('dialog', { name: 'Trabex SA' })).toBe(v);
    await persona.type(campo(v, 'Teléfono'), '11 4000-1000');
    await persona.click(within(v).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Proveedor guardado')).toBeInTheDocument();
    expect(apiFalsa.ultima('PUT /proveedores/2').cuerpo).toEqual({
      nombre: 'Trabex SA',
      forma_pedido: 'Mail',
      telefono: '11 4000-1000',
      mail: 'pedidos@trabex.com',
      ganancia: 12.5,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(apiFalsa.llamadasA('GET /proveedores')).toHaveLength(2));
  });

  it('muestra el error de la API sin cerrar la ventana y no deja guardar dos veces', async () => {
    const espera = enEspera();
    const { persona } = await abrir({ datos: LISTA }, { 'POST /proveedores': espera.manejador });
    await screen.findByRole('table');

    await persona.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    const v = ventana('Nuevo proveedor');
    await persona.type(campo(v, 'Nombre'), 'Cerrajería Sur');
    await persona.click(within(v).getByRole('button', { name: 'Guardar' }));
    expect(within(v).getByRole('button', { name: 'Guardar' })).toBeDisabled();

    espera.soltar({ status: 400, datos: { error: 'Elegí cómo se le pide.' } });

    expect(await within(v).findByRole('alert')).toHaveTextContent('Elegí cómo se le pide.');
    expect(within(v).getByRole('button', { name: 'Guardar' })).toBeEnabled();
    expect(ventana('Nuevo proveedor')).toBeInTheDocument();
    expect(apiFalsa.llamadasA('POST /proveedores')).toHaveLength(1);
    expect(apiFalsa.llamadasA('GET /proveedores')).toHaveLength(1);
  });

  it('da de baja un proveedor activo desde su ventana', async () => {
    const espera = enEspera({ datos: { mensaje: 'Proveedor dado de baja' } });
    const { persona } = await abrir({ datos: LISTA }, { 'POST /proveedores/1/baja': espera.manejador });

    await persona.click(within(filaCon('Yale')).getByRole('button', { name: 'Editar' }));
    const v = ventana('Yale');
    expect(within(v).queryByRole('button', { name: 'Reactivar este proveedor' })).not.toBeInTheDocument();
    await persona.click(within(v).getByRole('button', { name: 'Dar de baja este proveedor' }));
    expect(within(v).getByRole('button', { name: 'Dar de baja este proveedor' })).toBeDisabled();
    expect(within(v).getByRole('button', { name: 'Guardar' })).toBeDisabled();
    espera.soltar();

    expect(await screen.findByText('Proveedor dado de baja')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(apiFalsa.llamadasA('GET /proveedores')).toHaveLength(2));
  });

  it('reactiva un proveedor dado de baja desde su ventana', async () => {
    const reactivado: Proveedor = { ...VIEJO, activo: true };
    const { persona } = await abrir({ datos: LISTA }, { 'POST /proveedores/3/reactivar': { datos: { mensaje: 'Proveedor reactivado' } } });

    await persona.click(within(filaCon(/^Cerraduras Viejas/)).getByRole('button', { name: 'Editar' }));
    apiFalsa.usar({ 'GET /proveedores': { datos: [YALE, TRABEX, reactivado] } });
    await persona.click(within(ventana('Cerraduras Viejas')).getByRole('button', { name: 'Reactivar este proveedor' }));

    expect(await screen.findByText('Proveedor reactivado')).toBeInTheDocument();
    expect(apiFalsa.llamadasA('POST /proveedores/3/reactivar')).toHaveLength(1);
    await waitFor(() => expect(within(filaCon('Cerraduras Viejas')).queryByText('De baja')).not.toBeInTheDocument());
  });

  it('cierra la ventana sin guardar con "Cancelar" o con Escape', async () => {
    const { persona } = await abrir();

    await persona.click(within(filaCon('Yale')).getByRole('button', { name: 'Editar' }));
    await persona.type(campo(ventana('Yale'), 'Teléfono'), '9');
    await persona.click(within(ventana('Yale')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await persona.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    expect(ventana('Nuevo proveedor')).toBeInTheDocument();
    await persona.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    expect(apiFalsa.llamadas.filter((l) => l.metodo !== 'GET')).toHaveLength(0);
  });

  it('si la ventana se cierra en el mismo instante en que se escribe, no vuelve a aparecer a medias', async () => {
    const { persona } = await abrir();

    await persona.click(within(filaCon('Yale')).getByRole('button', { name: 'Editar' }));
    const telefono = campo(ventana('Yale'), 'Teléfono');
    // Las dos cosas pasan antes de que la pantalla se vuelva a dibujar: el cambio llega con la ventana ya cerrada.
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' });
      fireEvent.change(telefono, { target: { value: '11 5555-9999' } });
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(apiFalsa.llamadas.filter((l) => l.metodo !== 'GET')).toHaveLength(0);
  });

  it('al volver a abrir la ventana ya no muestra el error anterior', async () => {
    const { persona } = await abrir();
    await screen.findByRole('table');

    await persona.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    await persona.click(within(ventana('Nuevo proveedor')).getByRole('button', { name: 'Guardar' }));
    expect(within(ventana('Nuevo proveedor')).getByRole('alert')).toHaveTextContent('Ingresá el nombre.');
    await persona.keyboard('{Escape}');

    await persona.click(within(filaCon('Yale')).getByRole('button', { name: 'Editar' }));
    expect(within(ventana('Yale')).queryByRole('alert')).not.toBeInTheDocument();
  });
});
