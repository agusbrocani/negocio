import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Venta } from '../../src/paginas/Venta';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { articulo, avisos, guardarVenta } from '../ayuda/datos-ventas';
import { renderizarApp, renderizarPagina, VENDEDOR } from '../ayuda/renderizar';

const YALE = articulo({ id: 1, codigo: 'Y-10', nombre: 'Llave Yale', precio: 4750, stock: 10 });
const COPIA = articulo({ id: 2, codigo: 'C-01', nombre: 'Copia de llave', precio: 1500, stock: 0 });
const TRABA = articulo({ id: 3, codigo: 'T-05', nombre: 'Traba de puerta', precio: null, stock: 4 });
const APERTURA = articulo({ id: 4, codigo: 'S-1', nombre: 'Apertura de puerta', tipo: 'Servicio', precio: null, stock: null });
const CANDADO = articulo({ id: 5, codigo: 'C-40', nombre: 'Candado 40 mm', precio: 12000, stock: null });
const BOTONES = [YALE, COPIA, TRABA, APERTURA];

async function abrir(api: Record<string, Manejador> = {}) {
  const r = renderizarPagina(<Venta />, { ruta: '/venta', api: { 'GET /articulos/botones': { datos: BOTONES }, ...api } });
  await screen.findByRole('heading', { name: 'Registrar Venta' });
  return r;
}

// Abre la pantalla y espera a que estén los botones de los más vendidos.
async function abrirConBotones(api: Record<string, Manejador> = {}) {
  const r = await abrir(api);
  await screen.findByRole('button', { name: /^Llave Yale/ });
  return r;
}

const buscador = () => screen.getByRole('searchbox', { name: 'Buscar por nombre, código o código de barras' });
const panel = () => within(screen.getByRole('complementary', { name: 'Venta actual' }));
const botonArticulo = (nombre: string) => screen.getByRole('button', { name: new RegExp(`^${nombre}`) });
const renglon = (descripcion: string) =>
  within(screen.getByRole('button', { name: `Uno más de ${descripcion}` }).closest('.renglon') as HTMLElement);
const precioDe = (descripcion: string) => screen.getByLabelText(`Precio de ${descripcion}`);
const cantidadDe = (descripcion: string) => renglon(descripcion).getByLabelText('Cantidad');
const total = () => screen.getByText('Total').parentElement;
const pedidosDeBusqueda = () => apiFalsa.llamadasA('GET /articulos/buscar');
const formularioPedido = (titulo: RegExp) => within(screen.getByRole('heading', { name: titulo }).closest('form') as HTMLElement);
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Registrar Venta', () => {
  describe('botones de los más vendidos', () => {
    it('muestra los más vendidos con su precio, su código y si no hay stock, y la venta vacía', async () => {
      await abrirConBotones();

      expect(screen.getByRole('heading', { name: 'Lo más vendido' })).toBeInTheDocument();
      const yale = botonArticulo('Llave Yale');
      expect(yale).toHaveTextContent('$4.750');
      expect(yale).toHaveTextContent('Y-10');
      expect(within(yale).queryByText('Sin stock')).not.toBeInTheDocument();
      expect(within(botonArticulo('Copia de llave')).getByText('Sin stock')).toBeInTheDocument();
      expect(botonArticulo('Traba de puerta')).toHaveTextContent('A definir');
      // Un servicio no lleva stock.
      expect(within(botonArticulo('Apertura de puerta')).queryByText('Sin stock')).not.toBeInTheDocument();

      expect(panel().getByText('Tocá un botón o buscá un artículo para empezar.')).toBeInTheDocument();
      expect(total()).toHaveTextContent('Total$0');
      for (const nombre of ['Efectivo', 'Transferencia', 'Tarjeta', 'Dividir pago']) {
        expect(panel().getByRole('button', { name: nombre })).toBeDisabled();
      }
      expect(panel().queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
      expect(buscador()).toHaveFocus();
    });

    it('avisa cómo marcar artículos cuando todavía no hay ninguno con botón', async () => {
      await abrir({ 'GET /articulos/botones': { datos: [] } });

      expect(await screen.findByText(/Todavía no hay artículos con botón/)).toHaveTextContent(
        'Todavía no hay artículos con botón. Marcá “Botón en Registrar Venta” en los artículos que más se venden.',
      );
    });

    it('muestra el error si no se pueden traer los botones, y lo esconde mientras se busca', async () => {
      const { persona } = await abrir({
        'GET /articulos/botones': { status: 500, datos: { error: 'No se pudieron traer los botones.' } },
        'GET /articulos/buscar': { datos: [CANDADO] },
      });
      expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron traer los botones.');

      await persona.type(buscador(), 'candado');

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(await screen.findByRole('button', { name: /^Candado 40 mm/ })).toBeInTheDocument();
    });

    it('tocar un botón agrega el artículo y tocarlo de nuevo suma una unidad', async () => {
      const { persona } = await abrirConBotones();

      await persona.click(botonArticulo('Llave Yale'));
      expect(cantidadDe('Llave Yale')).toHaveTextContent('1');
      expect(precioDe('Llave Yale')).toHaveValue('4750');
      expect(renglon('Llave Yale').getByText('$4.750')).toBeInTheDocument();
      expect(total()).toHaveTextContent('Total$4.750');
      expect(buscador()).toHaveFocus();

      await persona.click(botonArticulo('Llave Yale'));
      expect(cantidadDe('Llave Yale')).toHaveTextContent('2');
      expect(renglon('Llave Yale').getByText('$9.500')).toBeInTheDocument();
      expect(total()).toHaveTextContent('Total$9.500');
      expect(panel().getAllByRole('button', { name: 'Quitar' })).toHaveLength(1);
      expect(panel().getByRole('button', { name: 'Efectivo' })).toBeEnabled();
      expect(panel().getByRole('button', { name: 'Cancelar' })).toBeEnabled();
    });
  });

  describe('búsqueda', () => {
    it('busca mientras se escribe y muestra los resultados en lugar de los más vendidos', async () => {
      const { persona } = await abrirConBotones({ 'GET /articulos/buscar': { datos: [YALE, CANDADO] } });

      await persona.type(buscador(), 'llave');

      expect(screen.getByRole('heading', { name: 'Resultados para “llave”' })).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: /^Candado 40 mm/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Copia de llave/ })).not.toBeInTheDocument();
      const pedido = apiFalsa.ultima('GET /articulos/buscar');
      expect(pedido.params.get('q')).toBe('llave');
      expect(pedido.params.get('limite')).toBe('24');
    });

    it('al borrar la búsqueda vuelven los más vendidos', async () => {
      const { persona } = await abrirConBotones({ 'GET /articulos/buscar': { datos: [CANDADO] } });
      await persona.type(buscador(), 'candado');
      await screen.findByRole('button', { name: /^Candado 40 mm/ });

      await persona.clear(buscador());

      expect(screen.getByRole('heading', { name: 'Lo más vendido' })).toBeInTheDocument();
      expect(botonArticulo('Copia de llave')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Candado 40 mm/ })).not.toBeInTheDocument();
    });

    it('cuando no encuentra nada ofrece venderlo igual con Enter', async () => {
      const { persona } = await abrirConBotones({ 'GET /articulos/buscar': { datos: [] } });

      await persona.type(buscador(), 'llave tetra');

      expect(await screen.findByText('No hay ningún artículo con “llave tetra”. Apretá Enter para venderlo igual.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Llave Yale/ })).not.toBeInTheDocument();
    });

    it('Enter agrega el artículo que coincide justo con lo escrito, aunque haya otros resultados', async () => {
      const { persona } = await abrirConBotones({ 'GET /articulos/buscar': { datos: [YALE, { ...CANDADO, exacto: true }] } });
      await persona.type(buscador(), 'C-40');
      await screen.findByRole('button', { name: /^Candado 40 mm/ });

      await persona.keyboard('{Enter}');

      expect(precioDe('Candado 40 mm')).toHaveValue('12000');
      expect(panel().queryByText('Llave Yale')).not.toBeInTheDocument();
      expect(buscador()).toHaveValue('');
      expect(buscador()).toHaveFocus();
      expect(screen.getByRole('heading', { name: 'Lo más vendido' })).toBeInTheDocument();
      // Ya tenía los resultados: no vuelve a buscar.
      expect(pedidosDeBusqueda()).toHaveLength(1);
    });

    it('Enter con un único resultado lo agrega', async () => {
      const { persona } = await abrirConBotones({ 'GET /articulos/buscar': { datos: [CANDADO] } });
      await persona.type(buscador(), 'candado');
      await screen.findByRole('button', { name: /^Candado 40 mm/ });

      await persona.keyboard('{Enter}');

      expect(cantidadDe('Candado 40 mm')).toHaveTextContent('1');
      expect(buscador()).toHaveValue('');
    });

    it('Enter con varios resultados y ninguno exacto no agrega nada', async () => {
      const { persona } = await abrirConBotones({ 'GET /articulos/buscar': { datos: [YALE, CANDADO] } });
      await persona.type(buscador(), 'ca');
      await screen.findByRole('button', { name: /^Candado 40 mm/ });

      await persona.keyboard('{Enter}');

      expect(panel().getByText('Tocá un botón o buscá un artículo para empezar.')).toBeInTheDocument();
      expect(buscador()).toHaveValue('ca');
      expect(botonArticulo('Candado 40 mm')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /No está cargado/ })).not.toBeInTheDocument();
    });

    it('Enter sin nada escrito no busca ni agrega nada', async () => {
      const { persona } = await abrirConBotones();
      await persona.click(buscador());

      await persona.keyboard('{Enter}');

      await esperar(250);
      expect(pedidosDeBusqueda()).toHaveLength(0);
      expect(panel().getByText('Tocá un botón o buscá un artículo para empezar.')).toBeInTheDocument();
    });

    it('con el lector de códigos de barras, Enter busca en el momento y agrega lo que coincide', async () => {
      await abrirConBotones({
        'GET /articulos/buscar': { datos: [{ ...YALE, codigo_barras: '7790001234567', exacto: true }] },
      });
      // El lector "teclea" el código y el Enter de un tirón, antes de que salga la búsqueda demorada.
      const lector = userEvent.setup({ delay: null });

      await lector.type(buscador(), '7790001234567{Enter}');

      expect(await panel().findByText('Llave Yale')).toBeInTheDocument();
      expect(buscador()).toHaveValue('');
      // Una sola búsqueda: la demorada se descarta al agregar el artículo.
      await esperar(250);
      expect(pedidosDeBusqueda()).toHaveLength(1);
      expect(apiFalsa.ultima('GET /articulos/buscar').params.get('q')).toBe('7790001234567');
    });

    it('si la búsqueda falla mientras se escribe no muestra nada, y al apretar Enter avisa el error', async () => {
      const { persona } = await abrirConBotones({
        'GET /articulos/buscar': { status: 500, datos: { error: 'No se pudo buscar.' } },
      });
      await persona.type(buscador(), 'yale');
      await waitFor(() => expect(pedidosDeBusqueda()).toHaveLength(1));
      await esperar(50);
      expect(screen.queryByText('No se pudo buscar.')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Llave Yale/ })).not.toBeInTheDocument();

      await persona.keyboard('{Enter}');

      expect(await avisos().findByText('No se pudo buscar.')).toHaveClass('mensaje-error');
      expect(pedidosDeBusqueda()).toHaveLength(2);
      expect(panel().getByText('Tocá un botón o buscá un artículo para empezar.')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /No está cargado/ })).not.toBeInTheDocument();
    });

    it('si la búsqueda falló mientras se escribía, Enter vuelve a buscar y agrega lo que encuentra', async () => {
      let pedidos = 0;
      const { persona } = await abrirConBotones({
        'GET /articulos/buscar': () => (++pedidos === 1 ? { red: true } : { datos: [CANDADO] }),
      });
      await persona.type(buscador(), 'candado');
      await waitFor(() => expect(pedidosDeBusqueda()).toHaveLength(1));
      await esperar(50);

      await persona.keyboard('{Enter}');

      expect(await panel().findByText('Candado 40 mm')).toBeInTheDocument();
      expect(pedidosDeBusqueda()).toHaveLength(2);
    });
  });

  describe('ítem no cargado', () => {
    async function pedirNoCargado(texto = 'llave tetra') {
      const r = await abrirConBotones({ 'GET /articulos/buscar': { datos: [] } });
      await r.persona.type(buscador(), texto);
      await screen.findByText(/No hay ningún artículo con/);
      await r.persona.keyboard('{Enter}');
      await screen.findByRole('heading', { name: 'No está cargado. Ingresá el precio para venderlo igual' });
      return r;
    }

    it('Enter sin resultados pide el precio para venderlo como ítem no cargado, con la descripción escrita', async () => {
      const { persona } = await pedirNoCargado();
      const formulario = formularioPedido(/No está cargado/);
      expect(formulario.getByLabelText('Descripción')).toHaveValue('llave tetra');
      expect(formulario.getByLabelText('Precio')).toHaveFocus();

      await persona.type(formulario.getByLabelText('Precio'), '2.500');
      await persona.click(formulario.getByRole('button', { name: 'Agregar a la venta' }));

      expect(renglon('llave tetra').getByText('Ítem no cargado')).toBeInTheDocument();
      expect(precioDe('llave tetra')).toHaveValue('2500');
      expect(total()).toHaveTextContent('Total$2.500');
      expect(screen.queryByRole('heading', { name: /No está cargado/ })).not.toBeInTheDocument();
      expect(buscador()).toHaveValue('');
      expect(buscador()).toHaveFocus();
    });

    it('pide la descripción y un precio mayor que cero antes de agregarlo', async () => {
      const { persona } = await pedirNoCargado();
      const formulario = formularioPedido(/No está cargado/);
      const agregar = formulario.getByRole('button', { name: 'Agregar a la venta' });
      const precio = formulario.getByLabelText('Precio');

      await persona.clear(formulario.getByLabelText('Descripción'));
      await persona.type(precio, '100');
      await persona.click(agregar);
      expect(formulario.getByRole('alert')).toHaveTextContent('Ingresá la descripción.');

      await persona.type(formulario.getByLabelText('Descripción'), 'Llave tetra');
      await persona.clear(precio);
      await persona.click(agregar);
      expect(formulario.getByRole('alert')).toHaveTextContent('Ingresá un precio mayor que cero.');

      // Al corregir el precio, el error se va.
      await persona.type(precio, '0');
      expect(formulario.queryByRole('alert')).not.toBeInTheDocument();
      await persona.click(agregar);
      expect(formulario.getByRole('alert')).toHaveTextContent('Ingresá un precio mayor que cero.');

      await persona.clear(precio);
      await persona.type(precio, 'mucho');
      await persona.click(agregar);
      expect(formulario.getByRole('alert')).toHaveTextContent('Ingresá un precio mayor que cero.');
      expect(panel().getByText('Tocá un botón o buscá un artículo para empezar.')).toBeInTheDocument();
    });

    it('si se sigue escribiendo en el buscador, deja de pedir el precio', async () => {
      const { persona } = await pedirNoCargado();

      await persona.type(buscador(), 's');

      expect(screen.queryByRole('heading', { name: /No está cargado/ })).not.toBeInTheDocument();
      expect(buscador()).toHaveValue('llave tetras');
    });

    it('Escape deja de pedir el precio y vuelve al buscador vacío', async () => {
      const { persona } = await pedirNoCargado();
      await persona.type(formularioPedido(/No está cargado/).getByLabelText('Precio'), '15');

      await persona.keyboard('{Escape}');

      expect(screen.queryByRole('heading', { name: /No está cargado/ })).not.toBeInTheDocument();
      expect(buscador()).toHaveValue('');
      expect(buscador()).toHaveFocus();
      expect(panel().getByText('Tocá un botón o buscá un artículo para empezar.')).toBeInTheDocument();
    });

    it('Cancelar deja de pedir el precio sin agregar nada', async () => {
      const { persona } = await pedirNoCargado();

      await persona.click(formularioPedido(/No está cargado/).getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('heading', { name: /No está cargado/ })).not.toBeInTheDocument();
      expect(buscador()).toHaveValue('');
      expect(panel().getByText('Tocá un botón o buscá un artículo para empezar.')).toBeInTheDocument();
    });
  });

  describe('artículos sin precio', () => {
    it('un producto sin precio pide el precio y se agrega con ese precio', async () => {
      const { persona } = await abrirConBotones();

      await persona.click(botonArticulo('Traba de puerta'));

      const formulario = formularioPedido(/no tiene precio/);
      expect(screen.getByRole('heading', { name: 'Traba de puerta no tiene precio. Ingresá el precio para venderlo' })).toBeInTheDocument();
      expect(formulario.queryByLabelText('Descripción')).not.toBeInTheDocument();
      expect(formulario.getByLabelText('Precio')).toHaveFocus();

      await persona.keyboard('3200{Enter}');

      expect(precioDe('Traba de puerta')).toHaveValue('3200');
      // No tenía precio de lista, así que no hay nada que anotar.
      expect(renglon('Traba de puerta').queryByText(/Precio de lista/)).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /no tiene precio/ })).not.toBeInTheDocument();
    });

    it('un servicio sin precio pide el precio del trabajo y no se cierra si se escribe en el buscador', async () => {
      const { persona } = await abrirConBotones({
        'GET /articulos/buscar': { datos: [CANDADO] },
        'POST /ventas': { status: 201, datos: { mensaje: 'Venta registrada: $15.000 · Efectivo' } },
      });

      await persona.click(botonArticulo('Apertura de puerta'));
      expect(screen.getByRole('heading', { name: 'Ingresá el precio de este trabajo: Apertura de puerta' })).toBeInTheDocument();

      await persona.type(buscador(), 'c');
      const formulario = formularioPedido(/precio de este trabajo/);
      await persona.type(formulario.getByLabelText('Precio'), '0{Enter}');
      expect(formulario.getByRole('alert')).toHaveTextContent('Ingresá un precio mayor que cero.');

      await persona.clear(formulario.getByLabelText('Precio'));
      await persona.type(formulario.getByLabelText('Precio'), '15000{Enter}');
      expect(precioDe('Apertura de puerta')).toHaveValue('15000');
      expect(buscador()).toHaveValue('');

      await persona.click(panel().getByRole('button', { name: 'Efectivo' }));
      await persona.click(panel().getByRole('button', { name: 'Confirmar' }));
      await avisos().findByText('Venta registrada: $15.000 · Efectivo');
      expect(apiFalsa.ultima('POST /ventas').cuerpo).toEqual({
        items: [{ articulo_id: 4, descripcion: 'Apertura de puerta', cantidad: 1, precio: 15000 }],
        pagos: [{ medio: 'Efectivo', monto: 15000 }],
      });
    });
  });

  describe('renglones de la venta', () => {
    it('suma y resta unidades sin bajar de una', async () => {
      const { persona } = await abrirConBotones();
      await persona.click(botonArticulo('Llave Yale'));
      const menos = screen.getByRole('button', { name: 'Uno menos de Llave Yale' });
      expect(menos).toBeDisabled();

      await persona.click(screen.getByRole('button', { name: 'Uno más de Llave Yale' }));
      await persona.click(screen.getByRole('button', { name: 'Uno más de Llave Yale' }));
      expect(cantidadDe('Llave Yale')).toHaveTextContent('3');
      expect(total()).toHaveTextContent('Total$14.250');
      expect(menos).toBeEnabled();

      await persona.click(menos);
      await persona.click(menos);
      expect(cantidadDe('Llave Yale')).toHaveTextContent('1');
      expect(menos).toBeDisabled();
      expect(total()).toHaveTextContent('Total$4.750');
    });

    it('Quitar saca sólo ese renglón', async () => {
      const { persona } = await abrirConBotones();
      await persona.click(botonArticulo('Llave Yale'));
      await persona.click(botonArticulo('Copia de llave'));
      expect(total()).toHaveTextContent('Total$6.250');

      await persona.click(renglon('Llave Yale').getByRole('button', { name: 'Quitar' }));

      expect(panel().queryByText('Llave Yale')).not.toBeInTheDocument();
      expect(panel().getByText('Copia de llave')).toBeInTheDocument();
      expect(total()).toHaveTextContent('Total$1.500');
    });

    it('cambiar el precio recalcula el total y anota el precio de lista', async () => {
      const { persona } = await abrirConBotones();
      await persona.click(botonArticulo('Llave Yale'));
      expect(renglon('Llave Yale').queryByText(/Precio de lista/)).not.toBeInTheDocument();

      await persona.clear(precioDe('Llave Yale'));
      await persona.type(precioDe('Llave Yale'), '5000');

      expect(renglon('Llave Yale').getByText('Precio de lista: $4.750')).toBeInTheDocument();
      expect(renglon('Llave Yale').getByText('$5.000')).toBeInTheDocument();
      expect(total()).toHaveTextContent('Total$5.000');

      await persona.clear(precioDe('Llave Yale'));
      await persona.type(precioDe('Llave Yale'), '4.750');
      expect(renglon('Llave Yale').queryByText(/Precio de lista/)).not.toBeInTheDocument();
    });

    it('un precio vacío o en cero marca el renglón y no deja cobrar', async () => {
      const { persona } = await abrirConBotones();
      await persona.click(botonArticulo('Llave Yale'));
      expect(precioDe('Llave Yale')).toHaveAttribute('aria-invalid', 'false');

      await persona.clear(precioDe('Llave Yale'));

      expect(precioDe('Llave Yale')).toHaveAttribute('aria-invalid', 'true');
      expect(renglon('Llave Yale').getByText('—')).toBeInTheDocument();
      expect(screen.getByText('Revisá los precios: cada ítem tiene que tener un precio mayor que cero.')).toBeInTheDocument();
      expect(panel().getByRole('button', { name: 'Efectivo' })).toBeDisabled();
      expect(panel().getByRole('button', { name: 'Dividir pago' })).toBeDisabled();

      await persona.type(precioDe('Llave Yale'), '0');
      expect(precioDe('Llave Yale')).toHaveAttribute('aria-invalid', 'true');
      expect(panel().getByRole('button', { name: 'Efectivo' })).toBeDisabled();

      await persona.type(precioDe('Llave Yale'), '1');
      expect(screen.queryByText(/Revisá los precios/)).not.toBeInTheDocument();
      expect(panel().getByRole('button', { name: 'Efectivo' })).toBeEnabled();
    });

    it('avisa cuando se venden más unidades de las que figuran en stock', async () => {
      const { persona } = await abrirConBotones();

      await persona.click(botonArticulo('Copia de llave'));

      expect(renglon('Copia de llave').getByText('Figura sin stock')).toBeInTheDocument();
    });

    it('la venta a medio armar sigue ahí al recargar la página, con las notas de cada renglón', async () => {
      guardarVenta([
        { clave: 'a', articulo_id: 5, descripcion: 'Candado 40 mm', cantidad: 1, precioTexto: '12000', precioLista: 12000, stock: 1 },
        { clave: 'b', articulo_id: 4, descripcion: 'Apertura de puerta', cantidad: 3, precioTexto: '15000', precioLista: null, stock: null, tipo: 'Servicio' },
      ]);
      const { persona } = await abrirConBotones();
      expect(renglon('Candado 40 mm').queryByText('Figura sin stock')).not.toBeInTheDocument();
      expect(total()).toHaveTextContent('Total$57.000');

      await persona.click(screen.getByRole('button', { name: 'Uno más de Candado 40 mm' }));
      expect(renglon('Candado 40 mm').getByText('Figura sin stock')).toBeInTheDocument();

      await persona.clear(precioDe('Candado 40 mm'));
      await persona.type(precioDe('Candado 40 mm'), '11000');
      expect(renglon('Candado 40 mm').getByText('Figura sin stock · Precio de lista: $12.000')).toBeInTheDocument();
      // Un servicio no tiene stock: nunca figura sin stock.
      expect(renglon('Apertura de puerta').queryByText(/Figura sin stock/)).not.toBeInTheDocument();
    });

    it('Cancelar vacía la venta', async () => {
      const { persona } = await abrirConBotones();
      await persona.click(botonArticulo('Llave Yale'));
      await persona.click(botonArticulo('Copia de llave'));

      await persona.click(panel().getByRole('button', { name: 'Cancelar' }));

      expect(panel().getByText('Tocá un botón o buscá un artículo para empezar.')).toBeInTheDocument();
      expect(total()).toHaveTextContent('Total$0');
      expect(panel().queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    });
  });

  describe('cobro', () => {
    it('cobra con un medio: manda los ítems y el pago, avisa y deja la venta vacía', async () => {
      guardarVenta([
        { articulo_id: 1, descripcion: 'Llave Yale', cantidad: 2, precioTexto: '4750', precioLista: 4750 },
        { articulo_id: null, descripcion: 'Llave tetra', cantidad: 1, precioTexto: '2.500,50', precioLista: null, stock: null, tipo: null },
      ]);
      const envio = enEspera({ status: 201, datos: { id: 9, total: 12000.5, mensaje: 'Venta registrada: $12.001 · Tarjeta' } });
      const { persona } = await abrirConBotones({ 'POST /ventas': envio.manejador });
      expect(total()).toHaveTextContent('Total$12.001');

      await persona.click(panel().getByRole('button', { name: 'Tarjeta' }));
      await persona.click(panel().getByRole('button', { name: 'Confirmar' }));

      // Mientras se registra no se puede cobrar de nuevo ni cancelar.
      expect(panel().getByRole('button', { name: 'Efectivo' })).toBeDisabled();
      expect(panel().getByRole('button', { name: 'Cancelar' })).toBeDisabled();
      expect(apiFalsa.ultima('POST /ventas').cuerpo).toEqual({
        items: [
          { articulo_id: 1, descripcion: 'Llave Yale', cantidad: 2, precio: 4750 },
          { articulo_id: null, descripcion: 'Llave tetra', cantidad: 1, precio: 2500.5 },
        ],
        pagos: [{ medio: 'Tarjeta', monto: 12000.5 }],
      });

      envio.soltar();

      expect(await avisos().findByText('Venta registrada: $12.001 · Tarjeta')).not.toHaveClass('mensaje-error');
      expect(panel().getByText('Tocá un botón o buscá un artículo para empezar.')).toBeInTheDocument();
      expect(total()).toHaveTextContent('Total$0');
      expect(buscador()).toHaveFocus();
      // Vuelve a traer los botones: el stock pudo cambiar.
      await waitFor(() => expect(apiFalsa.llamadasA('GET /articulos/botones')).toHaveLength(2));
      expect(sessionStorage.getItem('venta-actual')).toBe('[]');
    });

    it('con pago dividido muestra cuánto falta o sobra, cobra cuando está completo y después vuelve a un solo medio', async () => {
      guardarVenta([{ articulo_id: 1, descripcion: 'Llave Yale', cantidad: 2 }]);
      const { persona } = await abrirConBotones({
        'POST /ventas': { status: 201, datos: { mensaje: 'Venta registrada: $9.500 · Efectivo y Transferencia' } },
      });

      await persona.click(panel().getByRole('button', { name: 'Dividir pago' }));
      await persona.type(panel().getByLabelText('Efectivo'), '5000');
      expect(panel().getByText('Falta $4.500')).toBeInTheDocument();
      // Al elegir Transferencia se propone lo que falta.
      await persona.click(panel().getByLabelText('Transferencia'));
      expect(panel().getByLabelText('Transferencia')).toHaveValue('4500');
      await persona.clear(panel().getByLabelText('Transferencia'));
      await persona.type(panel().getByLabelText('Transferencia'), '5000');
      expect(panel().getByText('Sobra $500')).toBeInTheDocument();
      expect(panel().getByRole('button', { name: 'Cobrar' })).toBeDisabled();
      await persona.clear(panel().getByLabelText('Transferencia'));
      await persona.type(panel().getByLabelText('Transferencia'), '4500');
      expect(panel().getByText('Completo')).toBeInTheDocument();

      await persona.click(panel().getByRole('button', { name: 'Cobrar' }));
      await persona.click(panel().getByRole('button', { name: 'Confirmar' }));

      await avisos().findByText('Venta registrada: $9.500 · Efectivo y Transferencia');
      expect(apiFalsa.ultima('POST /ventas').cuerpo).toEqual({
        items: [{ articulo_id: 1, descripcion: 'Llave Yale', cantidad: 2, precio: 4750 }],
        pagos: [
          { medio: 'Efectivo', monto: 5000 },
          { medio: 'Transferencia', monto: 4500 },
        ],
      });
      expect(panel().getByRole('button', { name: 'Dividir pago' })).toBeDisabled();
      expect(panel().queryByLabelText('Efectivo')).not.toBeInTheDocument();
      expect(panel().queryByRole('button', { name: 'Volver a un solo medio' })).not.toBeInTheDocument();
    });

    it('Cancelar también reinicia el cobro dividido: la venta siguiente arranca con un solo medio y sin montos', async () => {
      const { persona } = await abrirConBotones();
      await persona.click(botonArticulo('Llave Yale'));
      await persona.click(panel().getByRole('button', { name: 'Dividir pago' }));
      await persona.type(panel().getByLabelText('Efectivo'), '5000');
      expect(panel().getByText('Sobra $250')).toBeInTheDocument();

      await persona.click(panel().getByRole('button', { name: 'Cancelar' }));

      expect(panel().queryByLabelText('Efectivo')).not.toBeInTheDocument();
      expect(panel().queryByText(/Sobra/)).not.toBeInTheDocument();
      expect(panel().getByRole('button', { name: 'Dividir pago' })).toBeDisabled();

      await persona.click(botonArticulo('Llave Yale'));
      await persona.click(panel().getByRole('button', { name: 'Dividir pago' }));
      expect(panel().getByLabelText('Efectivo')).toHaveValue('');
      expect(panel().getByText('Falta $4.750')).toBeInTheDocument();
    });

    it('si la API rechaza la venta avisa el error y la venta queda como estaba', async () => {
      guardarVenta([{ articulo_id: 1, descripcion: 'Llave Yale', cantidad: 1 }]);
      const { persona } = await abrirConBotones({
        'POST /ventas': { status: 409, datos: { error: 'Llave Yale ya no está a la venta. Quitalo y volvé a buscarlo.' } },
      });

      await persona.click(panel().getByRole('button', { name: 'Efectivo' }));
      await persona.click(panel().getByRole('button', { name: 'Confirmar' }));

      expect(await avisos().findByText('Llave Yale ya no está a la venta. Quitalo y volvé a buscarlo.')).toHaveClass(
        'mensaje-error',
      );
      expect(cantidadDe('Llave Yale')).toHaveTextContent('1');
      expect(panel().getByRole('button', { name: 'Efectivo' })).toBeEnabled();
      expect(panel().getByRole('button', { name: 'Cancelar' })).toBeEnabled();
      expect(apiFalsa.llamadasA('GET /articulos/botones')).toHaveLength(1);
    });

    it('el vendedor también registra ventas desde la app', async () => {
      const { persona } = renderizarApp({
        ruta: '/venta',
        usuario: VENDEDOR,
        api: {
          'GET /articulos/botones': { datos: BOTONES },
          'POST /ventas': { status: 201, datos: { mensaje: 'Venta registrada: $4.750 · Efectivo' } },
        },
      });
      await persona.click(await screen.findByRole('button', { name: /^Llave Yale/ }));

      await persona.click(panel().getByRole('button', { name: 'Efectivo' }));
      await persona.click(panel().getByRole('button', { name: 'Confirmar' }));

      expect(await screen.findByText('Venta registrada: $4.750 · Efectivo')).toBeInTheDocument();
      expect(apiFalsa.ultima('POST /ventas').cuerpo).toEqual({
        items: [{ articulo_id: 1, descripcion: 'Llave Yale', cantidad: 1, precio: 4750 }],
        pagos: [{ medio: 'Efectivo', monto: 4750 }],
      });
    });
  });
});
