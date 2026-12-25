import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Articulo } from '../../src/paginas/Articulo';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { articuloCompleto, cambioPrecio, proveedor } from '../ayuda/datos-articulos';
import { renderizarPagina, ubicacion } from '../ayuda/renderizar';

const PROVEEDORES = { 'GET /proveedores': { datos: [proveedor()] } };

function nuevo(api: Record<string, Manejador> = {}) {
  return renderizarPagina(<Articulo />, { ruta: '/articulos/nuevo', api: { ...PROVEEDORES, ...api } });
}

function existente(api: Record<string, Manejador> = {}) {
  return renderizarPagina(<Articulo />, {
    ruta: '/articulos/5',
    patron: '/articulos/:id',
    api: { ...PROVEEDORES, 'GET /articulos/5': { datos: articuloCompleto() }, 'GET /articulos/5/precios': { datos: [] }, ...api },
  });
}

const campo = (etiqueta: string | RegExp) => screen.getByLabelText(etiqueta) as HTMLInputElement;

describe('Nuevo artículo', () => {
  it('muestra el formulario vacío, sin historial ni botón para dar de baja', async () => {
    nuevo();
    expect(await screen.findByRole('heading', { name: 'Nuevo artículo' })).toBeInTheDocument();
    expect(campo('Nombre')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Dar de baja' })).not.toBeInTheDocument();
    expect(screen.queryByText('Cambios de precio')).not.toBeInTheDocument();
    await waitFor(() => expect(apiFalsa.llamadas.map((l) => `${l.metodo} ${l.ruta}`)).toEqual(['GET /auth/yo', 'GET /proveedores']));
  });

  it('crea el artículo, avisa con el mensaje de la API y vuelve a la lista', async () => {
    const { persona } = nuevo({ 'POST /articulos': { status: 201, datos: { id: 30, mensaje: 'Artículo guardado. El precio se pide en cada venta.' } } });
    await persona.type(await screen.findByLabelText('Nombre'), 'Llave Trabex');
    await persona.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Artículo guardado. El precio se pide en cada venta.')).toBeInTheDocument();
    expect(ubicacion()).toBe('/articulos');
    expect(apiFalsa.ultima('POST /articulos').cuerpo).toEqual({
      nombre: 'Llave Trabex',
      tipo: 'Producto',
      codigo: null,
      codigo_barras: null,
      boton: false,
      costo: null,
      ganancia: null,
      precio: null,
      stock: 0,
      minimo: 0,
      descuenta_de_id: null,
      proveedores: [],
    });
  });

  it('si no se puede crear, muestra el error de la API en el formulario y se queda', async () => {
    const { persona } = nuevo({ 'POST /articulos': { status: 400, datos: { error: 'Ya hay un artículo con el código Y1.' } } });
    await persona.type(await screen.findByLabelText('Nombre'), 'Llave Trabex');
    await persona.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un artículo con el código Y1.');
    expect(ubicacion()).toBe('/articulos/nuevo');
  });

  it('Cancelar vuelve a la lista sin guardar', async () => {
    const { persona } = nuevo();
    await persona.click(await screen.findByRole('link', { name: 'Cancelar' }));
    expect(ubicacion()).toBe('/articulos');
  });
});

describe('Modificar artículo', () => {
  it('mientras trae el artículo muestra que está cargando', async () => {
    const espera = enEspera({ datos: articuloCompleto() });
    existente({ 'GET /articulos/5': espera.manejador });
    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByRole('heading', { name: 'Llave Yale' })).toBeInTheDocument();
  });

  it('si no puede traer el artículo muestra el error y deja probar de nuevo', async () => {
    const { persona } = existente({ 'GET /articulos/5': { status: 404, datos: { error: 'Ese artículo no existe.' } } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Ese artículo no existe.');
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument();

    apiFalsa.usar({ 'GET /articulos/5': { datos: articuloCompleto() } });
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));
    expect(await screen.findByRole('heading', { name: 'Llave Yale' })).toBeInTheDocument();
  });

  it('muestra el artículo cargado en el formulario', async () => {
    existente({
      'GET /articulos/5': {
        datos: articuloCompleto({ costo: 1000, ganancia: 50, precio: 1500, proveedores: [{ proveedor_id: 1, codigo: 'LS-5', nombre: 'Llaves Sur', ganancia: 40 }] }),
      },
    });
    expect(await screen.findByRole('heading', { name: 'Llave Yale' })).toBeInTheDocument();
    expect(screen.queryByText('DADO DE BAJA')).not.toBeInTheDocument();
    expect(campo('Nombre')).toHaveValue('Llave Yale');
    expect(campo('Nombre')).not.toHaveFocus();
    expect(campo('Costo')).toHaveValue('1000');
    expect(campo(/^Precio/)).toHaveValue('1500');
    expect(screen.getByLabelText('Su código')).toHaveValue('LS-5');
    expect(screen.getByRole('button', { name: 'Dar de baja' })).toHaveClass('btn-peligro');
  });

  it('muestra los cambios de precio con lo que faltaba como raya', async () => {
    existente({
      'GET /articulos/5/precios': {
        datos: [
          cambioPrecio({ costo_antes: 800, costo_despues: 1000, precio_antes: 1200, precio_despues: 1500, quien: 'Oscar', origen: 'a mano' }),
          cambioPrecio({ costo_antes: null, costo_despues: null, precio_antes: null, precio_despues: null, quien: null, origen: 'importación' }),
        ],
      },
    });
    const seccion = (await screen.findByRole('heading', { name: 'Cambios de precio' })).closest('section')!;
    const filas = within(seccion)
      .getAllByRole('row')
      .slice(1)
      .map((f) => within(f).getAllByRole('cell').map((c) => c.textContent));
    expect(filas).toEqual([
      ['10/03/2025, 15:30', '$800', '$1.000', '$1.200', '$1.500', 'Oscar, a mano'],
      ['10/03/2025, 15:30', '—', '—', '—', 'A definir', '—, importación'],
    ]);
  });

  it('sin cambios de precio no muestra el historial', async () => {
    existente();
    await screen.findByRole('heading', { name: 'Llave Yale' });
    await waitFor(() => expect(apiFalsa.llamadasA('GET /articulos/5/precios')).toHaveLength(1));
    expect(screen.queryByText('Cambios de precio')).not.toBeInTheDocument();
  });

  it('guarda los cambios, avisa y vuelve a la lista', async () => {
    const { persona } = existente({ 'PUT /articulos/5': { datos: { id: 5, mensaje: 'Artículo guardado' } } });
    await screen.findByRole('heading', { name: 'Llave Yale' });
    await persona.clear(campo(/^Precio/));
    await persona.type(campo(/^Precio/), '2000');
    await persona.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Artículo guardado')).toBeInTheDocument();
    expect(ubicacion()).toBe('/articulos');
    expect(apiFalsa.ultima('PUT /articulos/5').cuerpo).toEqual({
      nombre: 'Llave Yale',
      tipo: 'Producto',
      codigo: 'Y1',
      codigo_barras: '7790001112223',
      boton: false,
      costo: 1000,
      ganancia: 100,
      precio: 2000,
      stock: 8,
      minimo: 2,
      descuenta_de_id: null,
      proveedores: [],
    });
  });

  it('si no se pueden guardar los cambios, muestra el error y se queda', async () => {
    const { persona } = existente({ 'PUT /articulos/5': { status: 400, datos: { error: 'Para descontar, elegí un producto que tenga su propio stock.' } } });
    await screen.findByRole('heading', { name: 'Llave Yale' });
    await persona.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Para descontar, elegí un producto que tenga su propio stock.');
    expect(ubicacion()).toBe('/articulos/5');
  });

  describe('dar de baja y reactivar', () => {
    it('pide confirmación y Volver no hace nada', async () => {
      const { persona } = existente();
      await persona.click(await screen.findByRole('button', { name: 'Dar de baja' }));
      const dialogo = screen.getByRole('dialog', { name: '¿Dar de baja Llave Yale?' });
      expect(dialogo).toHaveTextContent('Deja de aparecer en Registrar Venta y en las búsquedas. Las ventas que ya tuvo no cambian. Se puede reactivar.');
      expect(within(dialogo).getByRole('button', { name: 'Volver' })).toHaveFocus();
      await persona.click(within(dialogo).getByRole('button', { name: 'Volver' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(apiFalsa.llamadasA('POST /articulos/5/baja')).toHaveLength(0);
    });

    it('al dar de baja avisa y vuelve a la lista', async () => {
      const { persona } = existente({ 'POST /articulos/5/baja': { datos: { mensaje: 'Artículo dado de baja' } } });
      await persona.click(await screen.findByRole('button', { name: 'Dar de baja' }));
      await persona.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Dar de baja' }));
      expect(await screen.findByText('Artículo dado de baja')).toBeInTheDocument();
      expect(ubicacion()).toBe('/articulos');
    });

    it('un artículo dado de baja se marca y se puede reactivar sin salir de la ficha', async () => {
      const { persona } = existente({
        'GET /articulos/5': { datos: articuloCompleto({ activo: false }) },
        'POST /articulos/5/reactivar': { datos: { mensaje: 'Artículo reactivado' } },
      });
      expect(await screen.findByText('DADO DE BAJA')).toBeInTheDocument();
      const reactivar = screen.getByRole('button', { name: 'Reactivar' });
      expect(reactivar).not.toHaveClass('btn-peligro');
      await persona.click(reactivar);

      const dialogo = screen.getByRole('dialog', { name: '¿Reactivar Llave Yale?' });
      expect(dialogo).toHaveTextContent('Vuelve a aparecer en Registrar Venta y en las búsquedas.');
      apiFalsa.usar({ 'GET /articulos/5': { datos: articuloCompleto({ activo: true }) } });
      await persona.click(within(dialogo).getByRole('button', { name: 'Reactivar' }));

      expect(await screen.findByText('Artículo reactivado')).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: 'Dar de baja' })).toBeInTheDocument();
      expect(screen.queryByText('DADO DE BAJA')).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(apiFalsa.llamadasA('GET /articulos/5')).toHaveLength(2);
      expect(ubicacion()).toBe('/articulos/5');
    });

    it('si no se puede dar de baja, avisa el error y se queda en la ficha', async () => {
      const { persona } = existente({ 'POST /articulos/5/baja': { status: 404, datos: { error: 'Ese artículo no existe.' } } });
      await persona.click(await screen.findByRole('button', { name: 'Dar de baja' }));
      await persona.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Dar de baja' }));
      expect(await screen.findByText('Ese artículo no existe.')).toHaveClass('mensaje-error');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(ubicacion()).toBe('/articulos/5');
    });
  });
});
