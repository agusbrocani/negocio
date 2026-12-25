import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OrdenRecepcion } from '../../src/paginas/OrdenRecepcion';
import { apiFalsa, enEspera, type Manejador, type PedidoFalso } from '../ayuda/api-falsa';
import { itemOrden, ordenDetalle } from '../ayuda/datos-articulos';
import { renderizarPagina, ubicacion, VENDEDOR } from '../ayuda/renderizar';

const YALE = itemOrden({ articulo_id: 10, nombre: 'Llave Yale', codigo: 'LS-10', pedida: 10, recibida: 4, costo: 1000 });
// Ya llegó de más en una recepción anterior: no sigue pendiente nada.
const CANDADO = itemOrden({ articulo_id: 11, nombre: 'Candado 40', codigo: '', pedida: 2, recibida: 3, costo: null });
const CERRADURA = itemOrden({ articulo_id: 12, nombre: 'Cerradura Prive', codigo: 'CN-1', pedida: 5, recibida: 0, costo: 15000 });
const ORDEN = ordenDetalle({ id: 7, proveedor: 'Llaves Sur', pidio: 'Oscar', creada_en: '2025-03-10T10:00:00', items: [YALE, CANDADO, CERRADURA] });
const EXCESO = { error: 'Llegó más de lo pedido. ¿Está bien?', exceso: [{ nombre: 'Llave Yale', pendiente: 6, llego: 8 }] };

function mostrar(api: Record<string, Manejador> = {}, usuario = undefined as typeof VENDEDOR | undefined) {
  return renderizarPagina(<OrdenRecepcion />, { ruta: '/ordenes/7', patron: '/ordenes/:id', usuario, api: { 'GET /ordenes/7': { datos: ORDEN }, ...api } });
}

const llego = (nombre: string) => screen.getByLabelText(`Llegó ahora de ${nombre}`);
const boton = (nombre: string) => screen.getByRole('button', { name: nombre });
const recepcion = () => apiFalsa.ultima('POST /ordenes/7/recepcion').cuerpo;
const filas = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((f) => within(f).getAllByRole('cell').map((c) => c.querySelector('input')?.value ?? c.textContent));
const siguePendiente = (nombre: string) => within(llego(nombre).closest('tr')!).getAllByRole('cell')[5]!.textContent;

// Con confirmar_exceso contesta bien; sin él, dice que llegó de más.
const conExceso =
  (respuesta = { estado: 'PENDIENTE', mensaje: 'Recepción registrada' }) =>
  (p: PedidoFalso) =>
    (p.cuerpo as { confirmar_exceso: boolean }).confirmar_exceso ? { datos: respuesta } : { status: 409, datos: EXCESO };

async function cargar(persona: ReturnType<typeof mostrar>['persona'], nombre: string, valor: string) {
  await persona.clear(llego(nombre));
  await persona.type(llego(nombre), valor);
}

describe('Registrar recepción de una orden', () => {
  it('mientras trae la orden muestra que está cargando', async () => {
    const espera = enEspera({ datos: ORDEN });
    mostrar({ 'GET /ordenes/7': espera.manejador });
    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByRole('heading', { name: 'Orden Nº 7 · Llaves Sur' })).toBeInTheDocument();
  });

  it('si no puede traer la orden muestra el error y deja probar de nuevo', async () => {
    const { persona } = mostrar({ 'GET /ordenes/7': { status: 404, datos: { error: 'Esa orden no existe.' } } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Esa orden no existe.');
    apiFalsa.usar({ 'GET /ordenes/7': { datos: ORDEN } });
    await persona.click(boton('Probar de nuevo'));
    expect(await screen.findByRole('heading', { name: 'Orden Nº 7 · Llaves Sur' })).toBeInTheDocument();
  });

  it('muestra la orden pendiente con lo que ya llegó y lo que sigue pendiente', async () => {
    mostrar();
    expect(await screen.findByRole('heading', { name: 'Orden Nº 7 · Llaves Sur' })).toBeInTheDocument();
    expect(screen.getByText('PENDIENTE')).toBeInTheDocument();
    expect(screen.getByText(/^La pidió/)).toHaveTextContent(/^La pidió Oscar el 10\/03\/2025$/);
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Artículo',
      'Código',
      'Pedido',
      'Ya recibido',
      'Llegó ahora',
      'Sigue pendiente',
    ]);
    expect(filas()).toEqual([
      ['Llave Yale', 'LS-10', '10', '4', '', '6'],
      ['Candado 40', '—', '2', '3', '', '0'],
      ['Cerradura Prive', 'CN-1', '5', '0', '', '5'],
    ]);
    expect(llego('Llave Yale')).toHaveAttribute('placeholder', '0');
    expect(screen.getByText('Lo que llegó suma al stock. Lo que no trajeron sigue pedido en esta orden.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Volver a Órdenes de Compra' })).not.toBeInTheDocument();
  });

  it('Modificar la orden lleva a editarla', async () => {
    const { persona } = mostrar();
    await persona.click(await screen.findByRole('link', { name: 'Modificar la orden' }));
    expect(ubicacion()).toBe('/ordenes/7/editar');
  });

  it('lo que sigue pendiente se recalcula con lo que llegó', async () => {
    const { persona } = mostrar();
    await screen.findByLabelText('Llegó ahora de Llave Yale');
    await cargar(persona, 'Llave Yale', '2');
    expect(siguePendiente('Llave Yale')).toBe('4');
    await cargar(persona, 'Llave Yale', '8');
    expect(siguePendiente('Llave Yale')).toBe('0');
    expect(llego('Llave Yale')).toHaveAttribute('aria-invalid', 'false');
    await cargar(persona, 'Llave Yale', 'dos');
    expect(llego('Llave Yale')).toHaveAttribute('aria-invalid', 'true');
    expect(siguePendiente('Llave Yale')).toBe('6');
  });

  describe('Registrar recepción', () => {
    it('manda lo que llegó de cada artículo, avisa, vuelve a traer la orden y limpia lo cargado', async () => {
      const { persona } = mostrar({ 'POST /ordenes/7/recepcion': { datos: { estado: 'PENDIENTE', pendientes: [], mensaje: 'Recepción registrada' } } });
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(persona, 'Llave Yale', '2');
      apiFalsa.usar({ 'GET /ordenes/7': { datos: { ...ORDEN, items: [{ ...YALE, recibida: 6 }, CANDADO, CERRADURA] } } });
      await persona.click(boton('Registrar recepción'));

      expect(await screen.findByText('Recepción registrada')).toBeInTheDocument();
      expect(recepcion()).toEqual({
        items: [
          { articulo_id: 10, cantidad: 2 },
          { articulo_id: 11, cantidad: 0 },
          { articulo_id: 12, cantidad: 0 },
        ],
        cerrar: false,
        confirmar_exceso: false,
      });
      await waitFor(() => expect(filas()[0]).toEqual(['Llave Yale', 'LS-10', '10', '6', '', '4']));
      expect(ubicacion()).toBe('/ordenes/7');
    });

    it('si con lo que llegó la orden queda RECIBIDA, vuelve a la lista', async () => {
      const { persona } = mostrar({
        'POST /ordenes/7/recepcion': { datos: { estado: 'RECIBIDA', pendientes: [], mensaje: 'Recepción registrada. La orden quedó RECIBIDA.' } },
      });
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(persona, 'Llave Yale', '6');
      await cargar(persona, 'Cerradura Prive', '5');
      await persona.click(boton('Registrar recepción'));
      expect(await screen.findByText('Recepción registrada. La orden quedó RECIBIDA.')).toBeInTheDocument();
      expect(ubicacion()).toBe('/ordenes');
    });

    it.each([
      ['no se cargó nada', ''],
      ['todo está en cero', '0'],
    ])('no registra si %s', async (_caso, valor) => {
      const { persona } = mostrar();
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      if (valor) await cargar(persona, 'Llave Yale', valor);
      await persona.click(boton('Registrar recepción'));
      expect(screen.getByRole('alert')).toHaveTextContent('Ingresá qué llegó.');
      expect(apiFalsa.llamadasA('POST /ordenes/7/recepcion')).toHaveLength(0);
    });

    it.each([
      ['no son números enteros', '1,5'],
      ['son negativas', '-2'],
    ])('no registra cantidades que %s, y el aviso se va al corregir', async (_caso, valor) => {
      const { persona } = mostrar();
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(persona, 'Llave Yale', valor);
      await persona.click(boton('Registrar recepción'));
      expect(screen.getByRole('alert')).toHaveTextContent('Revisá las cantidades: tienen que ser números enteros.');
      expect(apiFalsa.llamadasA('POST /ordenes/7/recepcion')).toHaveLength(0);
      await cargar(persona, 'Llave Yale', '1');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('si la API rechaza la recepción, muestra el error y deja volver a intentar', async () => {
      const { persona } = mostrar({ 'POST /ordenes/7/recepcion': { status: 400, datos: { error: 'Esa orden ya no está pendiente.' } } });
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(persona, 'Llave Yale', '2');
      await persona.click(boton('Registrar recepción'));
      expect(await screen.findByRole('alert')).toHaveTextContent('Esa orden ya no está pendiente.');
      expect(boton('Registrar recepción')).toBeEnabled();
      expect(llego('Llave Yale')).toHaveValue('2');
    });

    it('un 409 que no es por exceso se muestra como un error común', async () => {
      const { persona } = mostrar({ 'POST /ordenes/7/recepcion': { status: 409, datos: { error: 'Otra persona está registrando esta orden.' } } });
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(persona, 'Llave Yale', '2');
      await persona.click(boton('Registrar recepción'));
      expect(await screen.findByRole('alert')).toHaveTextContent('Otra persona está registrando esta orden.');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('mientras registra no deja apretar ningún botón', async () => {
      const espera = enEspera({ datos: { estado: 'PENDIENTE', mensaje: 'Recepción registrada' } });
      const { persona } = mostrar({ 'POST /ordenes/7/recepcion': espera.manejador });
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(persona, 'Llave Yale', '2');
      await persona.click(boton('Registrar recepción'));
      expect(boton('Registrar recepción')).toBeDisabled();
      expect(boton('Llegó todo')).toBeDisabled();
      expect(boton('Ya no lo espero')).toBeDisabled();
      espera.soltar();
      await waitFor(() => expect(boton('Registrar recepción')).toBeEnabled());
    });
  });

  it('Llegó todo registra lo que faltaba de cada artículo, sin contar lo que ya llegó de más', async () => {
    const { persona } = mostrar({ 'POST /ordenes/7/recepcion': { datos: { estado: 'RECIBIDA', mensaje: 'Recepción registrada. La orden quedó RECIBIDA.' } } });
    await screen.findByLabelText('Llegó ahora de Llave Yale');
    await cargar(persona, 'Llave Yale', '1');
    await persona.click(boton('Llegó todo'));
    expect(await screen.findByText('Recepción registrada. La orden quedó RECIBIDA.')).toBeInTheDocument();
    expect(recepcion()).toEqual({
      items: [
        { articulo_id: 10, cantidad: 6 },
        { articulo_id: 11, cantidad: 0 },
        { articulo_id: 12, cantidad: 5 },
      ],
      cerrar: false,
      confirmar_exceso: false,
    });
    expect(ubicacion()).toBe('/ordenes');
  });

  describe('cuando llegó más de lo pedido', () => {
    async function registrarDeMas(api: Record<string, Manejador>) {
      const r = mostrar(api);
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(r.persona, 'Llave Yale', '8');
      await r.persona.click(boton('Registrar recepción'));
      const dialogo = await screen.findByRole('dialog', { name: 'Llegó más de lo pedido. ¿Está bien?' });
      return { ...r, dialogo };
    }

    it('pregunta si está bien mostrando cuánto faltaba y cuánto llegó', async () => {
      const { dialogo } = await registrarDeMas({ 'POST /ordenes/7/recepcion': conExceso() });
      expect(within(dialogo).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Llave Yale: faltaban 6 y llegaron 8']);
      expect(within(dialogo).getByRole('button', { name: 'Corregir' })).toHaveFocus();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('Sí, registrar vuelve a mandar lo mismo confirmando el exceso', async () => {
      const { persona, dialogo } = await registrarDeMas({ 'POST /ordenes/7/recepcion': conExceso() });
      await persona.click(within(dialogo).getByRole('button', { name: 'Sí, registrar' }));
      expect(await screen.findByText('Recepción registrada')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const pedidos = apiFalsa.llamadasA('POST /ordenes/7/recepcion').map((p) => p.cuerpo);
      expect(pedidos).toEqual([
        { items: [{ articulo_id: 10, cantidad: 8 }, { articulo_id: 11, cantidad: 0 }, { articulo_id: 12, cantidad: 0 }], cerrar: false, confirmar_exceso: false },
        { items: [{ articulo_id: 10, cantidad: 8 }, { articulo_id: 11, cantidad: 0 }, { articulo_id: 12, cantidad: 0 }], cerrar: false, confirmar_exceso: true },
      ]);
    });

    it('mientras registra no deja volver a apretar Sí, registrar', async () => {
      const espera = enEspera({ datos: { estado: 'PENDIENTE', mensaje: 'Recepción registrada' } });
      const { persona, dialogo } = await registrarDeMas({
        'POST /ordenes/7/recepcion': (p) => ((p.cuerpo as { confirmar_exceso: boolean }).confirmar_exceso ? espera.manejador() : { status: 409, datos: EXCESO }),
      });
      await persona.click(within(dialogo).getByRole('button', { name: 'Sí, registrar' }));
      expect(within(dialogo).getByRole('button', { name: 'Sí, registrar' })).toBeDisabled();
      espera.soltar();
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('Corregir cierra la pregunta sin registrar y deja lo cargado para cambiarlo', async () => {
      const { persona, dialogo } = await registrarDeMas({ 'POST /ordenes/7/recepcion': conExceso() });
      await persona.click(within(dialogo).getByRole('button', { name: 'Corregir' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(llego('Llave Yale')).toHaveValue('8');
      expect(apiFalsa.llamadasA('POST /ordenes/7/recepcion')).toHaveLength(1);
    });

    it('Escape también cierra la pregunta', async () => {
      const { persona } = await registrarDeMas({ 'POST /ordenes/7/recepcion': conExceso() });
      await persona.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('Ya no lo espero', () => {
    async function abrir(r: ReturnType<typeof mostrar>) {
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await r.persona.click(boton('Ya no lo espero'));
      return screen.getByRole('dialog', { name: '¿Cerrar la orden sin esperar lo que falta?' });
    }

    it('explica qué pasa al cerrar y Seguir esperando no hace nada', async () => {
      const r = mostrar();
      const dialogo = await abrir(r);
      expect(dialogo).toHaveTextContent(
        'Lo que hayas puesto en “Llegó ahora” suma al stock. Lo que falta deja de figurar como pedido y la orden queda RECIBIDA.',
      );
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Seguir esperando' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(apiFalsa.llamadasA('POST /ordenes/7/recepcion')).toHaveLength(0);
    });

    it('cierra la orden con lo que se cargó, avisa y vuelve a la lista', async () => {
      const r = mostrar({ 'POST /ordenes/7/recepcion': { datos: { estado: 'RECIBIDA', pendientes: [], mensaje: 'La orden quedó RECIBIDA.' } } });
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(r.persona, 'Cerradura Prive', '3');
      const dialogo = await abrir(r);
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Cerrar la orden' }));

      expect(await screen.findByText('La orden quedó RECIBIDA.')).toBeInTheDocument();
      expect(ubicacion()).toBe('/ordenes');
      expect(recepcion()).toEqual({
        items: [
          { articulo_id: 10, cantidad: 0 },
          { articulo_id: 11, cantidad: 0 },
          { articulo_id: 12, cantidad: 3 },
        ],
        cerrar: true,
        confirmar_exceso: false,
      });
    });

    it('con una cantidad mal cargada no cierra y avisa que hay que revisarla', async () => {
      const r = mostrar();
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(r.persona, 'Llave Yale', 'x');
      const dialogo = await abrir(r);
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Cerrar la orden' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('Revisá las cantidades: tienen que ser números enteros.');
      expect(apiFalsa.llamadasA('POST /ordenes/7/recepcion')).toHaveLength(0);
    });

    it('si la API no deja cerrarla, cierra la pregunta y muestra el error', async () => {
      const r = mostrar({ 'POST /ordenes/7/recepcion': { status: 400, datos: { error: 'Esa orden ya no está pendiente.' } } });
      const dialogo = await abrir(r);
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Cerrar la orden' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Esa orden ya no está pendiente.');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(ubicacion()).toBe('/ordenes/7');
    });

    it('si llegó más de lo pedido, deja sólo la pregunta del exceso y al confirmar cierra la orden igual', async () => {
      const r = mostrar({ 'POST /ordenes/7/recepcion': conExceso({ estado: 'RECIBIDA', mensaje: 'La orden quedó RECIBIDA.' }) });
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(r.persona, 'Llave Yale', '8');
      const dialogo = await abrir(r);
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Cerrar la orden' }));

      const exceso = await screen.findByRole('dialog', { name: 'Llegó más de lo pedido. ¿Está bien?' });
      expect(screen.getAllByRole('dialog')).toEqual([exceso]);
      expect(within(exceso).getByRole('button', { name: 'Corregir' })).toHaveFocus();
      await r.persona.click(within(exceso).getByRole('button', { name: 'Sí, registrar' }));
      expect(await screen.findByText('La orden quedó RECIBIDA.')).toBeInTheDocument();
      expect(ubicacion()).toBe('/ordenes');
      expect(recepcion()).toEqual({
        items: [
          { articulo_id: 10, cantidad: 8 },
          { articulo_id: 11, cantidad: 0 },
          { articulo_id: 12, cantidad: 0 },
        ],
        cerrar: true,
        confirmar_exceso: true,
      });
    });

    it('si llegó más de lo pedido, Corregir vuelve al formulario sin ventanas y con lo cargado, para corregir y cerrar', async () => {
      // Como el servidor: con más de lo que faltaba de la Llave Yale (6) y sin confirmar, contesta que llegó de más.
      const r = mostrar({
        'POST /ordenes/7/recepcion': (p) => {
          const cuerpo = p.cuerpo as { items: { articulo_id: number; cantidad: number }[]; confirmar_exceso: boolean };
          const yale = cuerpo.items.find((i) => i.articulo_id === 10)!;
          return yale.cantidad > 6 && !cuerpo.confirmar_exceso
            ? { status: 409, datos: EXCESO }
            : { datos: { estado: 'RECIBIDA', mensaje: 'La orden quedó RECIBIDA.' } };
        },
      });
      await screen.findByLabelText('Llegó ahora de Llave Yale');
      await cargar(r.persona, 'Llave Yale', '8');
      await r.persona.click(within(await abrir(r)).getByRole('button', { name: 'Cerrar la orden' }));
      const exceso = await screen.findByRole('dialog', { name: 'Llegó más de lo pedido. ¿Está bien?' });

      await r.persona.click(within(exceso).getByRole('button', { name: 'Corregir' }));
      expect(screen.queryAllByRole('dialog')).toHaveLength(0);
      expect(llego('Llave Yale')).toHaveValue('8');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(boton('Ya no lo espero')).toBeEnabled();

      await cargar(r.persona, 'Llave Yale', '6');
      await r.persona.click(within(await abrir(r)).getByRole('button', { name: 'Cerrar la orden' }));
      expect(await screen.findByText('La orden quedó RECIBIDA.')).toBeInTheDocument();
      expect(ubicacion()).toBe('/ordenes');
      expect(recepcion()).toEqual({
        items: [
          { articulo_id: 10, cantidad: 6 },
          { articulo_id: 11, cantidad: 0 },
          { articulo_id: 12, cantidad: 0 },
        ],
        cerrar: true,
        confirmar_exceso: false,
      });
    });
  });

  describe('orden cerrada', () => {
    it('el vendedor ve la orden cerrada sin la columna de costo', async () => {
      // La API no le manda los costos al vendedor.
      const sinCostos = ORDEN.items.map(({ costo: _c, ...i }) => i);
      mostrar({ 'GET /ordenes/7': { datos: { ...ORDEN, items: sinCostos, estado: 'RECIBIDA', cerrada_en: '2025-03-12T18:00:00' } } }, VENDEDOR);
      expect(await screen.findByText('RECIBIDA')).toBeInTheDocument();
      expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Artículo', 'Código', 'Pedido', 'Recibido']);
      expect(filas()).toEqual([
        ['Llave Yale', 'LS-10', '10', '4'],
        ['Candado 40', '—', '2', '3'],
        ['Cerradura Prive', 'CN-1', '5', '0'],
      ]);
    });

    it('una orden RECIBIDA sólo se ve, y el administrador ve el costo de cada artículo', async () => {
      const { persona } = mostrar({ 'GET /ordenes/7': { datos: { ...ORDEN, estado: 'RECIBIDA', cerrada_en: '2025-03-12T18:00:00' } } });
      expect(await screen.findByText('RECIBIDA')).toBeInTheDocument();
      expect(screen.getByText(/^La pidió/)).toHaveTextContent('La pidió Oscar el 10/03/2025 · Cerrada el 12/03/2025');
      expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Artículo', 'Código', 'Pedido', 'Recibido', 'Costo']);
      expect(filas()).toEqual([
        ['Llave Yale', 'LS-10', '10', '4', '$1.000'],
        ['Candado 40', '—', '2', '3', '—'],
        ['Cerradura Prive', 'CN-1', '5', '0', '$15.000'],
      ]);
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Modificar la orden' })).not.toBeInTheDocument();

      await persona.click(screen.getByRole('link', { name: 'Volver a Órdenes de Compra' }));
      expect(ubicacion()).toBe('/ordenes');
    });

    it('una orden CANCELADA dice cuándo se canceló', async () => {
      mostrar({ 'GET /ordenes/7': { datos: { ...ORDEN, estado: 'CANCELADA', cerrada_en: '2025-03-11T09:00:00' } } });
      expect(await screen.findByText('CANCELADA')).toBeInTheDocument();
      expect(screen.getByText(/^La pidió/)).toHaveTextContent('La pidió Oscar el 10/03/2025 · Cancelada el 11/03/2025');
    });
  });
});
