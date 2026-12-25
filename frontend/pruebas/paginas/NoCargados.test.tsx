import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NoCargados } from '../../src/paginas/NoCargados';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { articulo, itemNoCargado, proveedor } from '../ayuda/datos-articulos';
import { renderizarPagina } from '../ayuda/renderizar';

const CANDADO = itemNoCargado({ id: 21, descripcion: 'Llave de candado chino', cantidad: 2, precio: 1500.5, vendio: 'Vendedor de ejemplo' });
const CONTROL = itemNoCargado({ id: 22, descripcion: 'Control de portón', cantidad: 1, precio: 18000, fecha: '2025-04-02T09:05:00', vendio: 'Oscar' });

function mostrar(api: Record<string, Manejador> = {}) {
  return renderizarPagina(<NoCargados />, { ruta: '/no-cargados', api: { 'GET /no-cargados': { datos: [CANDADO, CONTROL] }, ...api } });
}

// Abre la acción de un ítem: 'Vincular a un artículo', 'Crear artículo' o 'Fue algo único'.
async function abrir(r: ReturnType<typeof mostrar>, accion: string, item = CANDADO) {
  const tarjeta = (await screen.findByRole('heading', { name: item.descripcion })).closest('article')!;
  await r.persona.click(within(tarjeta).getByRole('button', { name: accion }));
  return screen.getByRole('dialog');
}

describe('Ítems No Cargados', () => {
  it('mientras trae los ítems muestra que está cargando', async () => {
    const espera = enEspera({ datos: [CANDADO] });
    mostrar({ 'GET /no-cargados': espera.manejador });
    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByRole('heading', { name: CANDADO.descripcion })).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('si no puede traer los ítems muestra el error y deja probar de nuevo', async () => {
    const { persona } = mostrar({ 'GET /no-cargados': { status: 503, texto: '<html>Bad gateway</html>' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.');
    apiFalsa.usar({ 'GET /no-cargados': { datos: [CANDADO] } });
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));
    expect(await screen.findByRole('heading', { name: CANDADO.descripcion })).toBeInTheDocument();
  });

  it('avisa cuando no hay nada para regularizar', async () => {
    mostrar({ 'GET /no-cargados': { datos: [] } });
    expect(await screen.findByText('No hay ítems para regularizar.')).toBeInTheDocument();
  });

  it('muestra cada ítem con lo que se vendió, cuándo y quién', async () => {
    mostrar();
    await screen.findByRole('heading', { name: CANDADO.descripcion });
    expect(screen.getByRole('heading', { name: 'Ítems No Cargados' })).toBeInTheDocument();
    expect(screen.getByText('Se vendieron sin estar en el catálogo. Lo que elijas no cambia lo que se cobró.')).toBeInTheDocument();
    const tarjetas = screen.getAllByRole('article');
    expect(tarjetas).toHaveLength(2);
    expect(tarjetas[0]).toHaveTextContent('Llave de candado chino2 a $1.501 · 10/03/2025, 15:30 · Vendedor de ejemplo');
    expect(tarjetas[1]).toHaveTextContent('Control de portón1 a $18.000 · 02/04/2025, 09:05 · Oscar');
    for (const t of tarjetas) {
      expect(within(t).getAllByRole('button').map((b) => b.textContent)).toEqual(['Vincular a un artículo', 'Crear artículo', 'Fue algo único']);
    }
  });

  describe('Vincular a un artículo', () => {
    const CANDADO_40 = articulo({ id: 40, codigo: 'CC40', nombre: 'Candado chino 40mm', precio: 2500 });
    const BUSQUEDA = { 'GET /articulos/buscar': { datos: [CANDADO_40] } };

    async function elegir(r: ReturnType<typeof mostrar>) {
      const dialogo = await abrir(r, 'Vincular a un artículo');
      await r.persona.type(within(dialogo).getByRole('combobox', { name: 'Buscar artículo' }), 'candado');
      await r.persona.click(await within(dialogo).findByRole('option', { name: /Candado chino 40mm/ }));
      return dialogo;
    }

    it('pide elegir el artículo antes de vincular', async () => {
      const r = mostrar();
      const dialogo = await abrir(r, 'Vincular a un artículo');
      expect(dialogo).toHaveAccessibleName('Vincular “Llave de candado chino”');
      expect(dialogo).toHaveTextContent('Elegí el artículo que se vendió. Se descuenta del stock lo que se vendió y la venta toma su costo.');
      expect(within(dialogo).getByRole('combobox', { name: 'Buscar artículo' })).toHaveFocus();
      expect(within(dialogo).getByRole('button', { name: 'Vincular' })).toBeDisabled();
    });

    it('al elegir muestra el artículo y deja cambiarlo', async () => {
      const r = mostrar(BUSQUEDA);
      const dialogo = await elegir(r);
      expect(dialogo).toHaveTextContent('Candado chino 40mm · $2.500');
      expect(within(dialogo).queryByRole('combobox')).not.toBeInTheDocument();
      expect(within(dialogo).getByRole('button', { name: 'Vincular' })).toBeEnabled();

      await r.persona.click(within(dialogo).getByRole('button', { name: 'Cambiar' }));
      expect(within(dialogo).getByRole('combobox', { name: 'Buscar artículo' })).toBeInTheDocument();
      expect(within(dialogo).getByRole('button', { name: 'Vincular' })).toBeDisabled();
    });

    it('vincula, avisa, cierra la ventana y vuelve a traer la lista', async () => {
      const r = mostrar({ ...BUSQUEDA, 'POST /no-cargados/21/vincular': { datos: { mensaje: 'Ítem regularizado' } } });
      const dialogo = await elegir(r);
      apiFalsa.usar({ 'GET /no-cargados': { datos: [CONTROL] } });
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Vincular' }));

      expect(await screen.findByText('Ítem regularizado')).toBeInTheDocument();
      expect(apiFalsa.ultima('POST /no-cargados/21/vincular').cuerpo).toEqual({ articulo_id: 40 });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('heading', { name: CANDADO.descripcion })).not.toBeInTheDocument());
      expect(screen.getByRole('heading', { name: CONTROL.descripcion })).toBeInTheDocument();
    });

    it('si no se puede vincular, muestra el error en la ventana y deja volver a intentar', async () => {
      const r = mostrar({ ...BUSQUEDA, 'POST /no-cargados/21/vincular': { status: 404, datos: { error: 'Ese ítem ya se regularizó.' } } });
      const dialogo = await elegir(r);
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Vincular' }));
      expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Ese ítem ya se regularizó.');
      expect(within(dialogo).getByRole('button', { name: 'Vincular' })).toBeEnabled();
      expect(apiFalsa.llamadasA('GET /no-cargados')).toHaveLength(1);
    });

    it('mientras vincula no deja volver a apretar Vincular', async () => {
      const espera = enEspera({ datos: { mensaje: 'Ítem regularizado' } });
      const r = mostrar({ ...BUSQUEDA, 'POST /no-cargados/21/vincular': espera.manejador });
      const dialogo = await elegir(r);
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Vincular' }));
      expect(within(dialogo).getByRole('button', { name: 'Vincular' })).toBeDisabled();
      espera.soltar();
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('Cancelar cierra la ventana y al volver a abrirla hay que elegir de nuevo', async () => {
      const r = mostrar(BUSQUEDA);
      const dialogo = await elegir(r);
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      const otra = await abrir(r, 'Vincular a un artículo');
      expect(within(otra).getByRole('combobox', { name: 'Buscar artículo' })).toBeInTheDocument();
      expect(otra).not.toHaveTextContent('Candado chino 40mm');
    });

    it('Escape cierra la ventana sin vincular', async () => {
      const r = mostrar();
      await abrir(r, 'Vincular a un artículo');
      await r.persona.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('Crear artículo', () => {
    const PROVEEDORES = { 'GET /proveedores': { datos: [proveedor()] } };

    it('abre el formulario con el nombre y el precio de lo vendido', async () => {
      const r = mostrar(PROVEEDORES);
      const dialogo = await abrir(r, 'Crear artículo');
      expect(dialogo).toHaveAccessibleName('Crear artículo con “Llave de candado chino”');
      expect(within(dialogo).getByLabelText('Nombre')).toHaveValue('Llave de candado chino');
      expect(within(dialogo).getByLabelText(/^Precio/)).toHaveValue('1500,5');
      expect(within(dialogo).getByText('Poné lo que queda hoy: lo vendido ya no está.')).toBeInTheDocument();
      expect(within(dialogo).getByRole('button', { name: 'Crear artículo' })).toBeInTheDocument();
    });

    it('crea el artículo, avisa, cierra la ventana y vuelve a traer la lista', async () => {
      const r = mostrar({ ...PROVEEDORES, 'POST /no-cargados/21/crear': { datos: { mensaje: 'Ítem regularizado' } } });
      const dialogo = await abrir(r, 'Crear artículo');
      await r.persona.clear(within(dialogo).getByLabelText(/^Stock/));
      await r.persona.type(within(dialogo).getByLabelText(/^Stock/), '3');
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Crear artículo' }));

      expect(await screen.findByText('Ítem regularizado')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(apiFalsa.ultima('POST /no-cargados/21/crear').cuerpo).toEqual({
        nombre: 'Llave de candado chino',
        tipo: 'Producto',
        codigo: null,
        codigo_barras: null,
        boton: false,
        costo: null,
        ganancia: null,
        precio: 1500.5,
        stock: 3,
        minimo: 0,
        descuenta_de_id: null,
        proveedores: [],
      });
      await waitFor(() => expect(apiFalsa.llamadasA('GET /no-cargados')).toHaveLength(2));
    });

    it('si no se puede crear, muestra el error en el formulario', async () => {
      const r = mostrar({ ...PROVEEDORES, 'POST /no-cargados/21/crear': { status: 400, datos: { error: 'Ya hay un artículo con ese código de barras.' } } });
      const dialogo = await abrir(r, 'Crear artículo');
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Crear artículo' }));
      expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Ya hay un artículo con ese código de barras.');
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('Cancelar cierra la ventana sin crear nada', async () => {
      const r = mostrar(PROVEEDORES);
      const dialogo = await abrir(r, 'Crear artículo');
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(apiFalsa.llamadasA('POST /no-cargados/21/crear')).toHaveLength(0);
    });

    it('Escape cierra la ventana sin crear nada', async () => {
      const r = mostrar(PROVEEDORES);
      await abrir(r, 'Crear artículo');
      await r.persona.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('Fue algo único', () => {
    const campoCosto = (dialogo: HTMLElement) => within(dialogo).getByLabelText(/^Costo \(opcional\)/);

    it('explica que no se crea ningún artículo y que el costo es opcional', async () => {
      const r = mostrar();
      const dialogo = await abrir(r, 'Fue algo único', CONTROL);
      expect(dialogo).toHaveAccessibleName('“Control de portón” fue algo único');
      expect(dialogo).toHaveTextContent('No se crea ningún artículo. Si sabés cuánto te costó, ponelo para que la ganancia dé bien.');
      expect(within(dialogo).getByText('Si lo dejás vacío, queda como vendido sin costo.')).toBeInTheDocument();
      expect(campoCosto(dialogo)).toHaveFocus();
    });

    it.each([
      ['sin costo', '', null],
      ['con el costo que se cargó', '1.200', 1200],
      ['con un costo de cero', '0', 0],
    ])('lo marca %s, avisa y vuelve a traer la lista', async (_caso, texto, costo) => {
      const r = mostrar({ 'POST /no-cargados/21/unico': { datos: { mensaje: 'Ítem regularizado' } } });
      const dialogo = await abrir(r, 'Fue algo único');
      if (texto) await r.persona.type(campoCosto(dialogo), texto);
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Guardar' }));

      expect(await screen.findByText('Ítem regularizado')).toBeInTheDocument();
      expect(apiFalsa.ultima('POST /no-cargados/21/unico').cuerpo).toEqual({ costo });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(apiFalsa.llamadasA('GET /no-cargados')).toHaveLength(2));
    });

    it.each([
      ['no es un número', 'barato'],
      ['es negativo', '-50'],
    ])('no deja guardar si el costo %s', async (_caso, texto) => {
      const r = mostrar();
      const dialogo = await abrir(r, 'Fue algo único');
      await r.persona.type(campoCosto(dialogo), texto);
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
      expect(within(dialogo).getByRole('alert')).toHaveTextContent('El costo no es válido.');
      expect(apiFalsa.llamadasA('POST /no-cargados/21/unico')).toHaveLength(0);

      await r.persona.type(campoCosto(dialogo), '0');
      expect(within(dialogo).queryByRole('alert')).not.toBeInTheDocument();
    });

    it('si la API rechaza el cambio, muestra el error y deja volver a intentar', async () => {
      const r = mostrar({ 'POST /no-cargados/21/unico': { status: 404, datos: { error: 'Ese ítem ya se regularizó.' } } });
      const dialogo = await abrir(r, 'Fue algo único');
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
      expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Ese ítem ya se regularizó.');
      expect(within(dialogo).getByRole('button', { name: 'Guardar' })).toBeEnabled();
    });

    it('mientras guarda no deja volver a apretar Guardar', async () => {
      const espera = enEspera({ datos: { mensaje: 'Ítem regularizado' } });
      const r = mostrar({ 'POST /no-cargados/21/unico': espera.manejador });
      const dialogo = await abrir(r, 'Fue algo único');
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
      expect(within(dialogo).getByRole('button', { name: 'Guardar' })).toBeDisabled();
      espera.soltar();
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('Cancelar cierra la ventana y al volver a abrirla el costo y el error están limpios', async () => {
      const r = mostrar();
      const dialogo = await abrir(r, 'Fue algo único');
      await r.persona.type(campoCosto(dialogo), 'x');
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
      expect(within(dialogo).getByRole('alert')).toBeInTheDocument();
      await r.persona.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      const otra = await abrir(r, 'Fue algo único');
      expect(campoCosto(otra)).toHaveValue('');
      expect(within(otra).queryByRole('alert')).not.toBeInTheDocument();
    });

    it('Escape cierra la ventana sin marcar nada', async () => {
      const r = mostrar();
      await abrir(r, 'Fue algo único');
      await r.persona.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
