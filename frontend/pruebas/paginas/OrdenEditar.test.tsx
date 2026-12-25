import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { OrdenEditar } from '../../src/paginas/OrdenEditar';
import { apiFalsa, enEspera, type Manejador, type PedidoFalso, type RespuestaFalsa } from '../ayuda/api-falsa';
import { articulo, faltante, itemOrden, ordenDetalle, proveedor } from '../ayuda/datos-articulos';
import { renderizarPagina, ubicacion } from '../ayuda/renderizar';

const PROVEEDORES = [
  proveedor({ id: 3, nombre: 'Proveedor Viejo', activo: false }),
  proveedor({ id: 1, nombre: 'Llaves Sur' }),
  proveedor({ id: 2, nombre: 'Cerraduras Norte' }),
];
const YALE = faltante({ articulo_id: 10, nombre: 'Llave Yale', codigo: 'LS-10', stock: 1, minimo: 5, ya_pedido: 2, costo: 1000, sugerida: 7 });
const CANDADO = faltante({ articulo_id: 11, nombre: 'Candado 40', codigo: '', stock: 0, minimo: 2, ya_pedido: 0, costo: null, sugerida: 4 });
const CERRADURA = faltante({ articulo_id: 12, nombre: 'Cerradura Prive', codigo: 'CN-1', stock: 0, minimo: 1, ya_pedido: 0, costo: 15000, sugerida: 2 });

// El total estimado lo calcula la API con el costo de cada artículo (la pantalla no recibe los costos). Acá se
// simula con una tabla: en una orden nueva el candado no tiene costo; en la orden 7 se pidió a $3.000.
const totalCon =
  (costos: Record<number, number | null>) =>
  (p: PedidoFalso): RespuestaFalsa => {
    const { items } = p.cuerpo as { items: { articulo_id: number; cantidad: number }[] };
    return {
      datos: {
        total: items.reduce((t, i) => t + i.cantidad * (costos[i.articulo_id] ?? 0), 0),
        sin_costo: items.some((i) => costos[i.articulo_id] == null),
      },
    };
  };
const TOTAL_NUEVA = totalCon({ 10: 1000, 11: null, 12: 15000, 20: 800, 21: 500, 22: null });
const TOTAL_ORDEN_7 = totalCon({ 10: 1000, 11: 3000 });
const itemsDelTotal = () => (apiFalsa.ultima('POST /ordenes/total-estimado').cuerpo as { items: unknown[] }).items;

// jsdom no tiene document.execCommand: se simula el portapapeles y se guarda lo que se copió.
let copiar: Mock<(comando: string) => boolean>;
let copiado: string | undefined;
beforeEach(() => {
  copiado = undefined;
  copiar = vi.fn((_comando: string) => {
    copiado = document.querySelector('textarea')?.value;
    return true;
  });
  Object.defineProperty(document, 'execCommand', { value: copiar, configurable: true, writable: true });
});
afterEach(() => {
  Reflect.deleteProperty(document, 'execCommand');
});

function nueva(api: Record<string, Manejador> = {}) {
  return renderizarPagina(<OrdenEditar />, {
    ruta: '/ordenes/nueva',
    api: {
      'GET /proveedores': { datos: PROVEEDORES },
      'GET /ordenes/faltantes?proveedor_id=1': { datos: [YALE, CANDADO] },
      'GET /ordenes/faltantes?proveedor_id=2': { datos: [CERRADURA] },
      'POST /ordenes/total-estimado': TOTAL_NUEVA,
      ...api,
    },
  });
}

function editar(api: Record<string, Manejador> = {}) {
  return renderizarPagina(<OrdenEditar />, {
    ruta: '/ordenes/7/editar',
    patron: '/ordenes/:id/editar',
    api: {
      'GET /ordenes/7': {
        datos: ordenDetalle({
          id: 7,
          proveedor_id: 3,
          proveedor: 'Llaves Sur',
          items: [
            itemOrden({ articulo_id: 10, nombre: 'Llave Yale', codigo: 'LS-10', pedida: 10, recibida: 4, costo: 1000, stock: 5, minimo: 5 }),
            itemOrden({ articulo_id: 11, nombre: 'Candado 40', codigo: 'LS-11', pedida: 2, recibida: 0, costo: 3000, stock: 0, minimo: 2 }),
          ],
        }),
      },
      'POST /ordenes/total-estimado': TOTAL_ORDEN_7,
      ...api,
    },
  });
}

const cantidad = (nombre: string) => screen.getByLabelText(`Cantidad a pedir de ${nombre}`);
const pedido = () => screen.getByRole('heading', { name: 'Pedido para mandar' }).closest('.tarjeta') as HTMLElement;
const textoPedido = () => pedido().querySelector('pre')!.textContent;
const guardar = () => screen.getByRole('button', { name: 'Guardar orden' });
const filas = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((f) => within(f).getAllByRole('cell').map((c) => c.querySelector('input')?.value ?? c.textContent));

async function cambiarCantidad(persona: ReturnType<typeof nueva>['persona'], nombre: string, valor: string) {
  await persona.clear(cantidad(nombre));
  if (valor) await persona.type(cantidad(nombre), valor);
}

describe('Nueva orden de compra', () => {
  it('mientras trae los proveedores muestra que está cargando', async () => {
    const espera = enEspera({ datos: PROVEEDORES });
    nueva({ 'GET /proveedores': espera.manejador });
    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByRole('heading', { name: 'Nueva orden de compra' })).toBeInTheDocument();
  });

  it('si no puede traer los proveedores muestra el error y deja probar de nuevo', async () => {
    const { persona } = nueva({ 'GET /proveedores': { status: 500, datos: { error: 'No se pudo leer la base de datos.' } } });
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer la base de datos.');
    apiFalsa.usar({ 'GET /proveedores': { datos: PROVEEDORES } });
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));
    expect(await screen.findByLabelText('Cantidad a pedir de Llave Yale')).toBeInTheDocument();
  });

  it('sin proveedores activos pide cargar uno primero', async () => {
    nueva({ 'GET /proveedores': { datos: [proveedor({ id: 3, nombre: 'Proveedor Viejo', activo: false })] } });
    expect(await screen.findByText('Primero hay que cargar un proveedor.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Nueva orden de compra' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar orden' })).not.toBeInTheDocument();
    expect(apiFalsa.llamadasA('GET /ordenes/faltantes')).toHaveLength(0);
  });

  it('elige el primer proveedor activo y carga sus faltantes con la cantidad sugerida', async () => {
    const espera = enEspera({ datos: [YALE, CANDADO] });
    nueva({ 'GET /ordenes/faltantes?proveedor_id=1': espera.manejador });
    expect(await screen.findByText('Buscando lo que falta…')).toBeInTheDocument();
    const select = screen.getByLabelText('Proveedor');
    expect(select).toHaveValue('1');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Llaves Sur', 'Cerraduras Norte']);
    expect(screen.queryByText('A este proveedor no le falta pedir nada. Podés agregar artículos igual.')).not.toBeInTheDocument();

    espera.soltar();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    expect(screen.queryByText('Buscando lo que falta…')).not.toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Artículo', 'Código', 'Stock', 'Mínimo', 'Ya pedido', 'Pedir', 'Quitar']);
    expect(filas()).toEqual([
      ['Llave Yale', 'LS-10', '1', '5', '2', '7', 'Quitar'],
      ['Candado 40', '—', '0', '2', '0', '4', 'Quitar'],
    ]);
    expect(textoPedido()).toBe('Hola, te paso un pedido de Cerrajería Oscar:\nLS-10 × 7\nCandado 40 × 4');
    await waitFor(() => expect(pedido()).toHaveTextContent('Total estimado $7.000 · sin contar los artículos que no tienen costo cargado'));
    expect(itemsDelTotal()).toEqual([
      { articulo_id: 10, cantidad: 7 },
      { articulo_id: 11, cantidad: 4 },
    ]);
  });

  it('cuando al proveedor no le falta nada, lo avisa y no muestra pedido', async () => {
    nueva({ 'GET /ordenes/faltantes?proveedor_id=1': { datos: [] } });
    expect(await screen.findByText('A este proveedor no le falta pedir nada. Podés agregar artículos igual.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pedido para mandar' })).not.toBeInTheDocument();
  });

  it('al cambiar de proveedor descarta lo cargado, borra el aviso de error y trae sus faltantes', async () => {
    const { persona } = nueva();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await cambiarCantidad(persona, 'Llave Yale', 'x');
    await persona.click(guardar());
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await persona.selectOptions(screen.getByLabelText('Proveedor'), 'Cerraduras Norte');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(await screen.findByLabelText('Cantidad a pedir de Cerradura Prive')).toHaveValue('2');
    expect(screen.queryByLabelText('Cantidad a pedir de Llave Yale')).not.toBeInTheDocument();
    expect(textoPedido()).toBe('Hola, te paso un pedido de Cerrajería Oscar:\nCN-1 × 2');
    await waitFor(() => expect(pedido()).toHaveTextContent('Total estimado $30.000'));
    expect(pedido()).not.toHaveTextContent('sin contar');
  });

  it('mientras busca lo que le falta al proveedor nuevo no muestra nada del anterior', async () => {
    const SIN_NADA = 'A este proveedor no le falta pedir nada. Podés agregar artículos igual.';
    const faltanCerraduras = enEspera({ datos: [CERRADURA] });
    const faltanLlaves = enEspera({ datos: [] });
    const { persona } = nueva({
      'GET /ordenes/faltantes?proveedor_id=1': { datos: [] },
      'GET /ordenes/faltantes?proveedor_id=2': faltanCerraduras.manejador,
    });
    expect(await screen.findByText(SIN_NADA)).toBeInTheDocument();

    await persona.selectOptions(screen.getByLabelText('Proveedor'), 'Cerraduras Norte');
    expect(screen.getByText('Buscando lo que falta…')).toBeInTheDocument();
    expect(screen.queryByText(SIN_NADA)).not.toBeInTheDocument();
    faltanCerraduras.soltar();
    expect(await screen.findByLabelText('Cantidad a pedir de Cerradura Prive')).toBeInTheDocument();

    apiFalsa.usar({ 'GET /ordenes/faltantes?proveedor_id=1': faltanLlaves.manejador });
    await persona.selectOptions(screen.getByLabelText('Proveedor'), 'Llaves Sur');
    expect(screen.getByText('Buscando lo que falta…')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(SIN_NADA)).not.toBeInTheDocument();
    faltanLlaves.soltar();
    expect(await screen.findByText(SIN_NADA)).toBeInTheDocument();
    expect(screen.queryByText('Buscando lo que falta…')).not.toBeInTheDocument();
  });

  it('al cambiar de proveedor cierra la búsqueda de artículos, que era del anterior', async () => {
    const { persona } = nueva();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await persona.click(screen.getByRole('button', { name: 'Agregar otro artículo' }));
    expect(screen.getByRole('combobox', { name: 'Buscar artículo para agregar' })).toBeInTheDocument();
    await persona.selectOptions(screen.getByLabelText('Proveedor'), 'Cerraduras Norte');
    expect(screen.queryByRole('combobox', { name: 'Buscar artículo para agregar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar otro artículo' })).toBeInTheDocument();
  });

  describe('lo agregado a mano mientras llegan los faltantes', () => {
    const TRABEX = articulo({ id: 20, nombre: 'Llave Trabex', codigo: 'T1', codigo_proveedor: 'LS-20', stock: 3, minimo: 2, costo: 800 });
    const YALE_A_MANO = articulo({ id: 10, nombre: 'Llave Yale', codigo: 'Y1', codigo_proveedor: 'LS-10', stock: 1, minimo: 5, costo: 1000 });

    async function agregar(persona: ReturnType<typeof nueva>['persona'], nombre: string) {
      await persona.click(screen.getByRole('button', { name: 'Agregar otro artículo' }));
      await persona.type(screen.getByRole('combobox', { name: 'Buscar artículo para agregar' }), 'llave');
      await persona.click(await within(await screen.findByRole('listbox')).findByRole('option', { name: new RegExp(nombre) }));
    }

    it('se conserva con la cantidad que se puso, y un artículo que también falta no se repite', async () => {
      const faltan = enEspera({ datos: [YALE, CANDADO] });
      const { persona } = nueva({
        'GET /ordenes/faltantes?proveedor_id=1': faltan.manejador,
        'GET /articulos/buscar': { datos: [YALE_A_MANO, TRABEX] },
      });
      expect(await screen.findByText('Buscando lo que falta…')).toBeInTheDocument();
      await agregar(persona, 'Llave Trabex');
      await agregar(persona, 'Llave Yale');
      await cambiarCantidad(persona, 'Llave Yale', '3');
      expect(filas()).toEqual([
        ['Llave Trabex', 'LS-20', '3', '2', '—', '1', 'Quitar'],
        ['Llave Yale', 'LS-10', '1', '5', '—', '3', 'Quitar'],
      ]);

      faltan.soltar();
      await waitFor(() => expect(screen.queryByText('Buscando lo que falta…')).not.toBeInTheDocument());
      expect(filas()).toEqual([
        ['Llave Yale', 'LS-10', '1', '5', '2', '3', 'Quitar'],
        ['Candado 40', '—', '0', '2', '0', '4', 'Quitar'],
        ['Llave Trabex', 'LS-20', '3', '2', '—', '1', 'Quitar'],
      ]);
      expect(textoPedido()).toBe('Hola, te paso un pedido de Cerrajería Oscar:\nLS-10 × 3\nCandado 40 × 4\nLS-20 × 1');
    });

    it('también después de cambiar de proveedor, sin lo que se había cargado para el anterior', async () => {
      const faltanCerraduras = enEspera({ datos: [CERRADURA] });
      const { persona } = nueva({
        'GET /ordenes/faltantes?proveedor_id=2': faltanCerraduras.manejador,
        'GET /articulos/buscar': { datos: [TRABEX] },
      });
      await screen.findByLabelText('Cantidad a pedir de Llave Yale');
      await persona.selectOptions(screen.getByLabelText('Proveedor'), 'Cerraduras Norte');
      await agregar(persona, 'Llave Trabex');
      expect(apiFalsa.ultima('GET /articulos/buscar').params.get('proveedor_id')).toBe('2');

      faltanCerraduras.soltar();
      await waitFor(() => expect(screen.queryByText('Buscando lo que falta…')).not.toBeInTheDocument());
      expect(filas()).toEqual([
        ['Cerradura Prive', 'CN-1', '0', '1', '0', '2', 'Quitar'],
        ['Llave Trabex', 'LS-20', '3', '2', '—', '1', 'Quitar'],
      ]);
    });

    it('si los faltantes llegan vacíos, queda lo agregado y no dice que no falta nada', async () => {
      const faltan = enEspera({ datos: [] });
      const { persona } = nueva({
        'GET /ordenes/faltantes?proveedor_id=1': faltan.manejador,
        'GET /articulos/buscar': { datos: [TRABEX] },
      });
      expect(await screen.findByText('Buscando lo que falta…')).toBeInTheDocument();
      await agregar(persona, 'Llave Trabex');
      faltan.soltar();
      await waitFor(() => expect(screen.queryByText('Buscando lo que falta…')).not.toBeInTheDocument());
      expect(filas()).toEqual([['Llave Trabex', 'LS-20', '3', '2', '—', '1', 'Quitar']]);
      expect(screen.queryByText(/no le falta pedir nada/)).not.toBeInTheDocument();

      await persona.click(screen.getByRole('button', { name: 'Quitar' }));
      expect(screen.getByText('A este proveedor no le falta pedir nada. Podés agregar artículos igual.')).toBeInTheDocument();
    });
  });

  it('si no puede calcular el total, deja el último que calculó', async () => {
    const { persona } = nueva();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await waitFor(() => expect(pedido()).toHaveTextContent('Total estimado $7.000'));

    apiFalsa.usar({ 'POST /ordenes/total-estimado': { status: 500, datos: { error: 'No se pudo leer la base de datos.' } } });
    await cambiarCantidad(persona, 'Llave Yale', '3');
    await waitFor(() => expect(apiFalsa.llamadasA('POST /ordenes/total-estimado')).toHaveLength(2));
    await act(() => new Promise((r) => setTimeout(r, 50)));

    expect(pedido()).toHaveTextContent('Total estimado $7.000');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si el pedido cambia mientras calcula el total, el total viejo no pisa al nuevo', async () => {
    const primero = enEspera({ datos: { total: 99999, sin_costo: false } });
    let llamadas = 0;
    const { persona } = nueva({ 'POST /ordenes/total-estimado': (p) => (++llamadas === 1 ? primero.manejador() : TOTAL_NUEVA(p)) });
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await waitFor(() => expect(llamadas).toBe(1));

    await cambiarCantidad(persona, 'Llave Yale', '3');
    await waitFor(() => expect(pedido()).toHaveTextContent('Total estimado $3.000'));
    primero.soltar();
    await act(() => new Promise((r) => setTimeout(r, 50)));

    expect(pedido()).toHaveTextContent('Total estimado $3.000');
  });

  it('al cambiar las cantidades o quitar artículos se actualizan el pedido y el total', async () => {
    const { persona } = nueva();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await cambiarCantidad(persona, 'Llave Yale', '3');
    expect(textoPedido()).toBe('Hola, te paso un pedido de Cerrajería Oscar:\nLS-10 × 3\nCandado 40 × 4');
    await waitFor(() => expect(pedido()).toHaveTextContent('Total estimado $3.000 · sin contar'));

    await cambiarCantidad(persona, 'Candado 40', '0');
    expect(textoPedido()).toBe('Hola, te paso un pedido de Cerrajería Oscar:\nLS-10 × 3');
    // Lo que va en cero no se manda a calcular.
    await waitFor(() => expect(pedido()).not.toHaveTextContent('sin contar'));
    expect(pedido()).toHaveTextContent('Total estimado $3.000');
    expect(itemsDelTotal()).toEqual([{ articulo_id: 10, cantidad: 3 }]);

    await persona.click(within(screen.getAllByRole('row')[1]!).getByRole('button', { name: 'Quitar' }));
    expect(screen.queryByLabelText('Cantidad a pedir de Llave Yale')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pedido para mandar' })).not.toBeInTheDocument();
  });

  it('marca la cantidad que no es un número entero y no deja guardar', async () => {
    const { persona } = nueva();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    expect(cantidad('Llave Yale')).toHaveAttribute('aria-invalid', 'false');
    await cambiarCantidad(persona, 'Llave Yale', '2,5');
    expect(cantidad('Llave Yale')).toHaveAttribute('aria-invalid', 'true');
    expect(textoPedido()).toBe('Hola, te paso un pedido de Cerrajería Oscar:\nCandado 40 × 4');

    await persona.click(guardar());
    expect(screen.getByRole('alert')).toHaveTextContent('Revisá las cantidades: tienen que ser números enteros.');
    expect(apiFalsa.llamadasA('POST /ordenes')).toHaveLength(0);

    await cambiarCantidad(persona, 'Llave Yale', '2');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(cantidad('Llave Yale')).toHaveAttribute('aria-invalid', 'false');
  });

  it('tampoco deja guardar una cantidad negativa', async () => {
    const { persona } = nueva();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await cambiarCantidad(persona, 'Llave Yale', '-1');
    await persona.click(guardar());
    expect(screen.getByRole('alert')).toHaveTextContent('Revisá las cantidades: tienen que ser números enteros.');
    expect(apiFalsa.llamadasA('POST /ordenes')).toHaveLength(0);
  });

  it('no deja guardar una orden sin nada para pedir', async () => {
    const { persona } = nueva();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await cambiarCantidad(persona, 'Llave Yale', '0');
    await cambiarCantidad(persona, 'Candado 40', '0');
    await persona.click(guardar());
    expect(screen.getByRole('alert')).toHaveTextContent('Agregá al menos un artículo.');
    expect(apiFalsa.llamadasA('POST /ordenes')).toHaveLength(0);
  });

  it('guarda la orden con todas las filas, avisa y vuelve a la lista', async () => {
    const { persona } = nueva({ 'POST /ordenes': { status: 201, datos: { id: 12, mensaje: 'Orden guardada' } } });
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await cambiarCantidad(persona, 'Candado 40', '0');
    await persona.click(guardar());

    expect(await screen.findByText('Orden guardada')).toBeInTheDocument();
    expect(ubicacion()).toBe('/ordenes');
    expect(apiFalsa.ultima('POST /ordenes').cuerpo).toEqual({
      proveedor_id: 1,
      items: [
        { articulo_id: 10, cantidad: 7 },
        { articulo_id: 11, cantidad: 0 },
      ],
    });
  });

  it('si no se puede guardar, muestra el error y deja volver a intentar', async () => {
    const { persona } = nueva({ 'POST /ordenes': { status: 400, datos: { error: 'Ese artículo no es de este proveedor.' } } });
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await persona.click(guardar());
    expect(await screen.findByRole('alert')).toHaveTextContent('Ese artículo no es de este proveedor.');
    expect(guardar()).toBeEnabled();
    expect(ubicacion()).toBe('/ordenes/nueva');
  });

  it('mientras guarda no deja volver a apretar Guardar orden', async () => {
    const espera = enEspera({ datos: { id: 12, mensaje: 'Orden guardada' } });
    const { persona } = nueva({ 'POST /ordenes': espera.manejador });
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await persona.click(guardar());
    expect(guardar()).toBeDisabled();
    espera.soltar();
    await waitFor(() => expect(ubicacion()).toBe('/ordenes'));
  });

  it('Cancelar vuelve a la lista y una orden nueva no se puede cancelar', async () => {
    const { persona } = nueva();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    expect(screen.getByText('Queda PENDIENTE hasta que llegue la mercadería.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar orden' })).not.toBeInTheDocument();
    await persona.click(screen.getByRole('link', { name: 'Cancelar' }));
    expect(ubicacion()).toBe('/ordenes');
  });

  describe('Agregar otro artículo', () => {
    const RESULTADOS = [
      articulo({ id: 10, nombre: 'Llave Yale', codigo: 'Y1', codigo_proveedor: 'LS-10' }),
      articulo({ id: 20, nombre: 'Llave Trabex', codigo: 'T1', codigo_proveedor: 'LS-20', stock: 3, minimo: 2, costo: 800 }),
      articulo({ id: 21, nombre: 'Llave Acytra', codigo: 'A1', codigo_proveedor: null, stock: 4, minimo: null, costo: 500 }),
      articulo({ id: 22, nombre: 'Llave sin código', codigo: null, stock: null, minimo: null, costo: undefined }),
    ];

    async function buscar(persona: ReturnType<typeof nueva>['persona']) {
      await persona.click(screen.getByRole('button', { name: 'Agregar otro artículo' }));
      const buscador = screen.getByRole('combobox', { name: 'Buscar artículo para agregar' });
      expect(buscador).toHaveFocus();
      await persona.type(buscador, 'llave');
      return within(await screen.findByRole('listbox')).getAllByRole('option');
    }

    it('busca productos del proveedor, sin los que ya están, con su código o su stock', async () => {
      const { persona } = nueva({ 'GET /articulos/buscar': { datos: RESULTADOS } });
      await screen.findByLabelText('Cantidad a pedir de Llave Yale');
      const opciones = await buscar(persona);
      expect(opciones.map((o) => o.textContent)).toEqual([
        'T1 · Llave TrabexSu código: LS-20',
        'A1 · Llave AcytraStock 4',
        'Llave sin códigoStock 0',
      ]);
      const pedidoBusqueda = apiFalsa.ultima('GET /articulos/buscar');
      expect(pedidoBusqueda.params.get('productos')).toBe('1');
      expect(pedidoBusqueda.params.get('proveedor_id')).toBe('1');
    });

    it('agrega el artículo elegido con cantidad 1 y el código del proveedor, o el propio si no tiene', async () => {
      const { persona } = nueva({ 'GET /articulos/buscar': { datos: RESULTADOS } });
      await screen.findByLabelText('Cantidad a pedir de Llave Yale');
      await cambiarCantidad(persona, 'Candado 40', '0');

      await persona.click((await buscar(persona))[0]!);
      expect(screen.queryByRole('combobox', { name: 'Buscar artículo para agregar' })).not.toBeInTheDocument();
      await persona.click((await buscar(persona))[1]!);
      await persona.click((await buscar(persona))[0]!);

      expect(filas()).toEqual([
        ['Llave Yale', 'LS-10', '1', '5', '2', '7', 'Quitar'],
        ['Candado 40', '—', '0', '2', '0', '0', 'Quitar'],
        ['Llave Trabex', 'LS-20', '3', '2', '—', '1', 'Quitar'],
        ['Llave sin código', '—', '—', '—', '—', '1', 'Quitar'],
        ['Llave Acytra', 'A1', '4', '—', '—', '1', 'Quitar'],
      ]);
      expect(textoPedido()).toBe('Hola, te paso un pedido de Cerrajería Oscar:\nLS-10 × 7\nLS-20 × 1\nLlave sin código × 1\nA1 × 1');
      // Lo agregado a mano también entra en el total.
      await waitFor(() => expect(pedido()).toHaveTextContent('Total estimado $8.300 · sin contar los artículos que no tienen costo cargado'));
    });
  });

  describe('Copiar pedido', () => {
    it('copia el texto del pedido para pegarlo en el mensaje al proveedor', async () => {
      const { persona } = nueva();
      await screen.findByLabelText('Cantidad a pedir de Llave Yale');
      await persona.click(screen.getByRole('button', { name: 'Copiar pedido' }));
      expect(copiar).toHaveBeenCalledWith('copy');
      expect(copiado).toBe('Hola, te paso un pedido de Cerrajería Oscar:\nLS-10 × 7\nCandado 40 × 4');
      expect(await screen.findByText('Pedido copiado. Pegalo en el mensaje al proveedor.')).not.toHaveClass('mensaje-error');
      expect(document.querySelector('textarea')).toBeNull();
    });

    it('si el navegador no deja copiar, avisa que hay que copiarlo a mano', async () => {
      copiar.mockReturnValue(false);
      const { persona } = nueva();
      await screen.findByLabelText('Cantidad a pedir de Llave Yale');
      await persona.click(screen.getByRole('button', { name: 'Copiar pedido' }));
      expect(await screen.findByText('No se pudo copiar. Seleccioná el texto y copialo a mano.')).toHaveClass('mensaje-error');
    });
  });
});

describe('Modificar orden de compra', () => {
  it('mientras trae la orden muestra que está cargando', async () => {
    const espera = enEspera({ datos: ordenDetalle() });
    editar({ 'GET /ordenes/7': espera.manejador });
    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByRole('heading', { name: 'Orden Nº 7 · Llaves Sur' })).toBeInTheDocument();
  });

  it('si no puede traer la orden muestra el error y deja probar de nuevo', async () => {
    const { persona } = editar({ 'GET /ordenes/7': { status: 404, datos: { error: 'Esa orden no existe.' } } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Esa orden no existe.');
    apiFalsa.usar({ 'GET /ordenes/7': { datos: ordenDetalle() } });
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));
    expect(await screen.findByRole('heading', { name: 'Orden Nº 7 · Llaves Sur' })).toBeInTheDocument();
  });

  it.each(['RECIBIDA', 'CANCELADA'] as const)('una orden %s no se puede modificar y ofrece verla', async (estado) => {
    const { persona } = editar({ 'GET /ordenes/7': { datos: ordenDetalle({ estado }) } });
    expect(await screen.findByText(/Esta orden ya no está pendiente: no se puede modificar\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar orden' })).not.toBeInTheDocument();
    await persona.click(screen.getByRole('link', { name: 'Ver la orden' }));
    expect(ubicacion()).toBe('/ordenes/7');
  });

  it('carga lo pedido en la orden con lo que ya se recibió, sin elegir proveedor', async () => {
    editar();
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    expect(screen.getByRole('heading', { name: 'Orden Nº 7 · Llaves Sur' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Proveedor')).not.toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Artículo', 'Código', 'Stock', 'Mínimo', 'Ya recibido', 'Pedir', 'Quitar']);
    expect(filas()).toEqual([
      ['Llave Yale', 'LS-10', '5', '5', '4', '10', 'Quitar'],
      ['Candado 40', 'LS-11', '0', '2', '0', '2', 'Quitar'],
    ]);
    await waitFor(() => expect(pedido()).toHaveTextContent('Total estimado $16.000'));
    expect(apiFalsa.llamadasA('GET /proveedores')).toHaveLength(0);
    expect(apiFalsa.llamadasA('GET /ordenes/faltantes')).toHaveLength(0);
  });

  it('busca artículos para agregar del proveedor de la orden', async () => {
    const { persona } = editar({ 'GET /articulos/buscar': { datos: [] } });
    await screen.findByRole('heading', { name: 'Orden Nº 7 · Llaves Sur' });
    await persona.click(screen.getByRole('button', { name: 'Agregar otro artículo' }));
    await persona.type(screen.getByRole('combobox', { name: 'Buscar artículo para agregar' }), 'llave');
    expect(await screen.findByText('No hay artículos con ese nombre o código.')).toBeInTheDocument();
    expect(apiFalsa.ultima('GET /articulos/buscar').params.get('proveedor_id')).toBe('3');
  });

  it('guarda los cambios, avisa y vuelve a la lista', async () => {
    const { persona } = editar({ 'PUT /ordenes/7': { datos: { id: 7, mensaje: 'Orden guardada' } } });
    await screen.findByLabelText('Cantidad a pedir de Llave Yale');
    await cambiarCantidad(persona, 'Llave Yale', '12');
    await persona.click(guardar());

    expect(await screen.findByText('Orden guardada')).toBeInTheDocument();
    expect(ubicacion()).toBe('/ordenes');
    expect(apiFalsa.ultima('PUT /ordenes/7').cuerpo).toEqual({
      items: [
        { articulo_id: 10, cantidad: 12 },
        { articulo_id: 11, cantidad: 2 },
      ],
    });
  });

  describe('Cancelar orden', () => {
    it('pide confirmación y No cancelar no hace nada', async () => {
      const { persona } = editar();
      await persona.click(await screen.findByRole('button', { name: 'Cancelar orden' }));
      const dialogo = screen.getByRole('dialog', { name: '¿Cancelar la orden Nº 7?' });
      expect(dialogo).toHaveTextContent('Lo que ya llegó queda en el stock. Lo que faltaba deja de figurar como pedido.');
      await persona.click(within(dialogo).getByRole('button', { name: 'No cancelar' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(apiFalsa.llamadasA('POST /ordenes/7/cancelar')).toHaveLength(0);
    });

    it('cancela la orden, avisa y vuelve a la lista', async () => {
      const { persona } = editar({ 'POST /ordenes/7/cancelar': { datos: { mensaje: 'Orden cancelada' } } });
      await persona.click(await screen.findByRole('button', { name: 'Cancelar orden' }));
      await persona.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar orden' }));
      expect(await screen.findByText('Orden cancelada')).toBeInTheDocument();
      expect(ubicacion()).toBe('/ordenes');
    });

    it('si no se puede cancelar, avisa el error y se queda', async () => {
      const { persona } = editar({ 'POST /ordenes/7/cancelar': { status: 400, datos: { error: 'Esa orden ya no está pendiente.' } } });
      await persona.click(await screen.findByRole('button', { name: 'Cancelar orden' }));
      await persona.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar orden' }));
      expect(await screen.findByText('Esa orden ya no está pendiente.')).toHaveClass('mensaje-error');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(ubicacion()).toBe('/ordenes/7/editar');
    });
  });
});
