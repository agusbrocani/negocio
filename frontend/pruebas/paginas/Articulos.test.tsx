import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Articulos } from '../../src/paginas/Articulos';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { articulo, cambioPrecio } from '../ayuda/datos-articulos';
import { ADMIN, renderizarPagina, ubicacion, VENDEDOR } from '../ayuda/renderizar';
import type { Usuario } from '../../src/tipos';

const LLAVE = articulo({ id: 10, codigo: 'Y1', nombre: 'Llave Yale', stock: 8, minimo: 2, costo: 1000, precio: 1500 });
const COPIA = articulo({
  id: 11,
  codigo: null,
  nombre: 'Copia Yale',
  descuenta_de_id: 10,
  descuenta_de_nombre: 'Llave Yale',
  stock: 1,
  minimo: 3,
  costo: null,
  precio: 2000,
});
const SERVICIO = articulo({ id: 12, codigo: 'AP', nombre: 'Apertura de puerta', tipo: 'Servicio', stock: null, minimo: null, costo: null, precio: null });
const DE_BAJA = articulo({ id: 13, codigo: 'C9', nombre: 'Candado viejo', activo: false, stock: null, minimo: 0, costo: 500, precio: null });

function mostrar(usuario: Usuario, api: Record<string, Manejador> = {}) {
  return renderizarPagina(<Articulos />, { ruta: '/articulos', usuario, api: { 'GET /articulos': { datos: [LLAVE] }, ...api } });
}

// El texto de cada celda de las filas de la tabla, sin la fila de títulos.
const filas = (contenedor: HTMLElement = document.body) =>
  within(contenedor)
    .getAllByRole('row')
    .slice(1)
    .map((f) => within(f).getAllByRole('cell').map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()));

const titulos = () => screen.getAllByRole('columnheader').map((c) => c.textContent);

describe('Artículos', () => {
  it('mientras trae la lista muestra que está cargando', async () => {
    const espera = enEspera({ datos: [LLAVE] });
    mostrar(ADMIN, { 'GET /articulos': espera.manejador });
    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByRole('cell', { name: 'Llave Yale' })).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('si no puede traer la lista muestra el error y deja probar de nuevo', async () => {
    const { persona } = mostrar(ADMIN, { 'GET /articulos': { status: 500, datos: { error: 'No se pudo leer la base de datos.' } } });
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer la base de datos.');
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();

    apiFalsa.usar({ 'GET /articulos': { datos: [LLAVE] } });
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));
    expect(await screen.findByRole('cell', { name: 'Llave Yale' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('avisa cuando no hay artículos que coincidan', async () => {
    mostrar(ADMIN, { 'GET /articulos': { datos: [] } });
    expect(await screen.findByText('No hay artículos que coincidan.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('busca por nombre o código mientras se escribe, sin los espacios de más', async () => {
    const { persona } = mostrar(VENDEDOR, { 'GET /articulos?q=yale&filtro=todos': { datos: [COPIA] } });
    await screen.findByRole('cell', { name: 'Llave Yale' });
    expect(apiFalsa.ultima('GET /articulos').ruta).toBe('/articulos?q=&filtro=todos');

    await persona.type(screen.getByLabelText('Buscar artículo o código'), '  yale ');
    expect(await screen.findByRole('cell', { name: /^Copia Yale/ })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'Llave Yale' })).not.toBeInTheDocument();
    expect(apiFalsa.ultima('GET /articulos').ruta).toBe('/articulos?q=yale&filtro=todos');
  });

  describe('administrador', () => {
    it('ve costo, ganancia y precio de cada artículo, y cuáles tienen stock bajo o están dados de baja', async () => {
      mostrar(ADMIN, { 'GET /articulos': { datos: [LLAVE, COPIA, SERVICIO, DE_BAJA] } });
      await screen.findByRole('cell', { name: 'Llave Yale' });
      expect(titulos()).toEqual(['Código', 'Artículo', 'Stock', 'Mínimo', 'Costo', 'Ganancia', 'Precio', 'Acciones']);
      expect(filas()).toEqual([
        ['Y1', 'Llave Yale', '8', '2', '$1.000', '$500', '$1.500', 'Editar'],
        ['—', 'Copia YaleDescuenta de Llave Yale', '1 Bajo', '3', '', '', '$2.000', 'Editar'],
        ['AP', 'Apertura de puerta', 'Servicio', '', '', '', 'A definir', 'Editar'],
        ['C9', 'Candado viejo', '0', '0', '$500', '', 'A definir', 'Editar'],
      ]);
      const filasTabla = screen.getAllByRole('row');
      expect(filasTabla[4]).toHaveClass('de-baja');
      expect(filasTabla[1]).not.toHaveClass('de-baja');
      expect(screen.queryByRole('button', { name: 'Actualizar Precio' })).not.toBeInTheDocument();
    });

    it('no marca stock bajo si el mínimo es cero o si está justo en el mínimo', async () => {
      mostrar(ADMIN, {
        'GET /articulos': { datos: [articulo({ id: 1, nombre: 'Sin mínimo', stock: 0, minimo: 0 }), articulo({ id: 2, nombre: 'Justo', stock: 2, minimo: 2 })] },
      });
      await screen.findByRole('cell', { name: 'Sin mínimo' });
      expect(screen.queryByText('Bajo')).not.toBeInTheDocument();
    });

    it('filtra por stock bajo, servicios o dados de baja', async () => {
      const { persona } = mostrar(ADMIN, {
        'GET /articulos?q=&filtro=stock-bajo': { datos: [COPIA] },
        'GET /articulos?q=&filtro=bajas': { datos: [DE_BAJA] },
      });
      await screen.findByRole('cell', { name: 'Llave Yale' });
      const mostrarSelect = screen.getByLabelText('Mostrar');
      expect(within(mostrarSelect).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todos', 'Stock bajo', 'Servicios', 'Dados de baja']);

      await persona.selectOptions(mostrarSelect, 'Stock bajo');
      expect(await screen.findByRole('cell', { name: /Copia Yale/ })).toBeInTheDocument();
      expect(apiFalsa.ultima('GET /articulos').ruta).toBe('/articulos?q=&filtro=stock-bajo');

      await persona.selectOptions(mostrarSelect, 'Dados de baja');
      expect(await screen.findByRole('cell', { name: 'Candado viejo' })).toBeInTheDocument();
    });

    it('Editar abre la ficha del artículo', async () => {
      const { persona } = mostrar(ADMIN);
      await screen.findByRole('cell', { name: 'Llave Yale' });
      await persona.click(screen.getByRole('button', { name: 'Editar' }));
      expect(ubicacion()).toBe('/articulos/10');
    });

    it('puede crear un artículo nuevo', async () => {
      const { persona } = mostrar(ADMIN);
      await persona.click(await screen.findByRole('link', { name: 'Nuevo artículo' }));
      expect(ubicacion()).toBe('/articulos/nuevo');
    });

    it('puede ir a importar una lista de precios', async () => {
      const { persona } = mostrar(ADMIN);
      await persona.click(await screen.findByRole('link', { name: 'Importar Lista de Precios' }));
      expect(ubicacion()).toBe('/lista-precios');
    });
  });

  describe('vendedor', () => {
    it('ve sólo código, artículo, stock y precio, sin filtros ni botones para crear o importar', async () => {
      const PRODUCTO_SIN_PRECIO = articulo({ id: 14, codigo: 'Y2', nombre: 'Llave Yale doble paleta', precio: null, stock: 0, minimo: 1 });
      const SERVICIO_CON_PRECIO = articulo({ id: 15, codigo: 'CP', nombre: 'Copia de llave', tipo: 'Servicio', stock: null, minimo: null, precio: 3000 });
      mostrar(VENDEDOR, { 'GET /articulos': { datos: [LLAVE, SERVICIO, PRODUCTO_SIN_PRECIO, SERVICIO_CON_PRECIO] } });
      await screen.findByRole('cell', { name: 'Llave Yale' });

      expect(titulos()).toEqual(['Código', 'Artículo', 'Stock', 'Precio', 'Acciones']);
      expect(filas()).toEqual([
        ['Y1', 'Llave Yale', '8', '$1.500', 'Actualizar Precio'],
        ['AP', 'Apertura de puerta', 'Servicio', 'A definir', ''],
        ['Y2', 'Llave Yale doble paleta', '0 Bajo', 'A definir', 'Actualizar Precio'],
        ['CP', 'Copia de llave', 'Servicio', '$3.000', 'Actualizar Precio'],
      ]);
      expect(screen.queryByLabelText('Mostrar')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Nuevo artículo' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Importar Lista de Precios' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
      expect(apiFalsa.ultima('GET /articulos').ruta).toBe('/articulos?q=&filtro=todos');
    });

    describe('Actualizar Precio', () => {
      async function abrir(api: Record<string, Manejador> = {}, art = LLAVE) {
        const r = mostrar(VENDEDOR, { 'GET /articulos': { datos: [art] }, [`GET /articulos/${art.id}/precios`]: { datos: [] }, ...api });
        await r.persona.click(await screen.findByRole('button', { name: 'Actualizar Precio' }));
        const dialogo = screen.getByRole('dialog', { name: `Actualizar Precio · ${art.nombre}` });
        return { ...r, dialogo, campoPrecio: within(dialogo).getByLabelText('Precio nuevo') };
      }

      it('muestra el precio actual y los últimos cinco cambios', async () => {
        const historial = [
          cambioPrecio({ precio_antes: 1200, precio_despues: 1500, quien: 'Oscar', origen: 'a mano' }),
          cambioPrecio({ precio_antes: null, precio_despues: 1200, quien: null, origen: 'importación' }),
          cambioPrecio({ precio_antes: 1100, precio_despues: null }),
          cambioPrecio(),
          cambioPrecio(),
          cambioPrecio({ quien: 'Sexto cambio' }),
        ];
        const { dialogo } = await abrir({ 'GET /articulos/10/precios': { datos: historial } });
        expect(within(dialogo).getByText(/^Precio actual:/)).toHaveTextContent('Precio actual: $1.500');
        expect(await within(dialogo).findByRole('heading', { name: 'Cambios anteriores' })).toBeInTheDocument();
        expect(filas(dialogo)).toEqual([
          ['10/03/2025, 15:30', '$1.200', '$1.500', 'Oscar, a mano'],
          ['10/03/2025, 15:30', '—', '$1.200', '—, importación'],
          ['10/03/2025, 15:30', '$1.100', 'A definir', 'Oscar, a mano'],
          ['10/03/2025, 15:30', '$1.200', '$1.500', 'Oscar, a mano'],
          ['10/03/2025, 15:30', '$1.200', '$1.500', 'Oscar, a mano'],
        ]);
        expect(within(dialogo).queryByText(/Sexto cambio/)).not.toBeInTheDocument();
      });

      it('sin cambios anteriores no muestra el historial', async () => {
        const { dialogo } = await abrir({}, articulo({ id: 14, nombre: 'Llave sin precio', precio: null }));
        expect(within(dialogo).getByText(/^Precio actual:/)).toHaveTextContent('Precio actual: A definir');
        await waitFor(() => expect(apiFalsa.llamadasA('GET /articulos/14/precios')).toHaveLength(1));
        expect(within(dialogo).queryByText('Cambios anteriores')).not.toBeInTheDocument();
      });

      it('guarda el precio nuevo con Enter, avisa, cierra la ventana y vuelve a traer la lista', async () => {
        const { persona, campoPrecio } = await abrir({ 'PUT /articulos/10/precio': { datos: { mensaje: 'Precio actualizado' } } });
        expect(campoPrecio).toHaveFocus();
        await persona.type(campoPrecio, '1.800');
        expect(apiFalsa.llamadasA('PUT /articulos/10/precio')).toHaveLength(0);
        await persona.keyboard('{Enter}');

        expect(await screen.findByText('Precio actualizado')).not.toHaveClass('mensaje-error');
        expect(apiFalsa.ultima('PUT /articulos/10/precio').cuerpo).toEqual({ precio: 1800 });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        await waitFor(() => expect(apiFalsa.llamadasA('GET /articulos')).toHaveLength(2));
      });

      it('guarda con el botón Guardar precio', async () => {
        const { persona, campoPrecio, dialogo } = await abrir({ 'PUT /articulos/10/precio': { datos: { mensaje: 'Precio actualizado' } } });
        await persona.type(campoPrecio, '1750,50');
        await persona.click(within(dialogo).getByRole('button', { name: 'Guardar precio' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(apiFalsa.ultima('PUT /articulos/10/precio').cuerpo).toEqual({ precio: 1750.5 });
      });

      it.each([
        ['vacío', ''],
        ['en cero', '0'],
        ['que no es un número', 'mil'],
      ])('no deja guardar un precio %s', async (_caso, texto) => {
        const { persona, campoPrecio, dialogo } = await abrir();
        if (texto) await persona.type(campoPrecio, texto);
        await persona.click(within(dialogo).getByRole('button', { name: 'Guardar precio' }));
        expect(within(dialogo).getByRole('alert')).toHaveTextContent('Ingresá un precio mayor que cero.');
        expect(apiFalsa.llamadasA('PUT /articulos/10/precio')).toHaveLength(0);
      });

      it('el aviso de error se va al escribir otro precio', async () => {
        const { persona, campoPrecio, dialogo } = await abrir();
        await persona.keyboard('{Enter}');
        expect(within(dialogo).getByRole('alert')).toBeInTheDocument();
        await persona.type(campoPrecio, '5');
        expect(within(dialogo).queryByRole('alert')).not.toBeInTheDocument();
      });

      it('muestra el error de la API y deja volver a intentar', async () => {
        const { persona, campoPrecio, dialogo } = await abrir({ 'PUT /articulos/10/precio': { status: 404, datos: { error: 'Ese artículo no existe.' } } });
        await persona.type(campoPrecio, '1800');
        await persona.click(within(dialogo).getByRole('button', { name: 'Guardar precio' }));
        expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Ese artículo no existe.');
        expect(within(dialogo).getByRole('button', { name: 'Guardar precio' })).toBeEnabled();
        expect(apiFalsa.llamadasA('GET /articulos')).toHaveLength(1);
      });

      it('mientras guarda no deja volver a apretar Guardar precio', async () => {
        const espera = enEspera({ datos: { mensaje: 'Precio actualizado' } });
        const { persona, campoPrecio, dialogo } = await abrir({ 'PUT /articulos/10/precio': espera.manejador });
        await persona.type(campoPrecio, '1800');
        await persona.click(within(dialogo).getByRole('button', { name: 'Guardar precio' }));
        expect(within(dialogo).getByRole('button', { name: 'Guardar precio' })).toBeDisabled();
        espera.soltar();
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      });

      it('Cancelar cierra la ventana sin guardar', async () => {
        const { persona, campoPrecio, dialogo } = await abrir();
        await persona.type(campoPrecio, '1800');
        await persona.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(apiFalsa.llamadasA('PUT /articulos/10/precio')).toHaveLength(0);
      });

      it('Escape también cierra la ventana', async () => {
        const { persona } = await abrir();
        await persona.keyboard('{Escape}');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });
  });
});
