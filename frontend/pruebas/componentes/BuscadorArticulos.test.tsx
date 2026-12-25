import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BuscadorArticulos } from '../../src/componentes/BuscadorArticulos';
import { Modal } from '../../src/componentes/comunes';
import { apiFalsa, enEspera } from '../ayuda/api-falsa';
import { articulo } from '../ayuda/datos-ventas';

const YALE = articulo({ id: 1, codigo: 'Y-10', nombre: 'Llave Yale', precio: 4750 });
const TRABA = articulo({ id: 2, codigo: null, nombre: 'Traba de puerta', precio: null, stock: 3 });
const CANDADO = articulo({ id: 3, codigo: 'C-40', nombre: 'Candado 40 mm', precio: 12000, stock: null });
const APERTURA = articulo({ id: 4, codigo: 'S-1', nombre: 'Apertura de puerta', tipo: 'Servicio', precio: 15000, stock: null });

function armar(props: Partial<ComponentProps<typeof BuscadorArticulos>> = {}) {
  const alElegir = vi.fn();
  const persona = userEvent.setup();
  render(<BuscadorArticulos etiqueta="Buscar artículo" alElegir={alElegir} {...props} />);
  return { persona, alElegir, campo: screen.getByRole('combobox', { name: 'Buscar artículo' }) };
}

const pedidosDeBusqueda = () => apiFalsa.llamadasA('GET /articulos/buscar');

describe('BuscadorArticulos', () => {
  it('busca mientras se escribe y muestra el código, el nombre y el precio de cada artículo', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE, TRABA] } });
    const { persona, campo } = armar();
    expect(campo).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await persona.type(campo, 'llave yale');

    const opciones = await screen.findAllByRole('option');
    expect(opciones).toHaveLength(2);
    expect(opciones[0]).toHaveTextContent('Y-10 · Llave Yale');
    expect(opciones[0]).toHaveTextContent('$4.750');
    // Sin código se ve sólo el nombre; sin precio, "A definir".
    expect(opciones[1]).toHaveTextContent(/^Traba de puertaA definir$/);
    expect(campo).toHaveAttribute('aria-expanded', 'true');
    const pedido = apiFalsa.ultima('GET /articulos/buscar');
    expect(pedido.params.get('q')).toBe('llave yale');
    expect(pedido.params.get('limite')).toBe('15');
  });

  it('espera a que se deje de teclear antes de buscar, así no consulta con cada letra', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE] } });
    const { campo } = armar();
    // Sin pausa entre teclas, como quien escribe rápido: la demora no llega a vencer entre letra y letra.
    const rapida = userEvent.setup({ delay: null });

    await rapida.type(campo, 'yal');
    expect(pedidosDeBusqueda()).toHaveLength(0);

    expect(await screen.findByRole('option', { name: /Llave Yale/ })).toBeInTheDocument();
    expect(pedidosDeBusqueda()).toHaveLength(1);
    expect(apiFalsa.ultima('GET /articulos/buscar').params.get('q')).toBe('yal');
  });

  it('manda los parámetros extra, filtra los resultados y muestra el detalle y la ayuda que se le pasan', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE, APERTURA, CANDADO] } });
    const { persona, campo } = armar({
      parametros: 'productos=1&proveedor_id=4',
      filtrar: (a) => a.tipo === 'Producto',
      detalle: (a) => (a.stock === null ? 'Sin control de stock' : `Stock ${a.stock}`),
      ayuda: 'Escribí el nombre o el código del proveedor.',
      autoFocus: true,
    });
    expect(campo).toHaveFocus();
    expect(screen.getByText('Escribí el nombre o el código del proveedor.')).toBeInTheDocument();

    await persona.type(campo, 'a');

    const opciones = await screen.findAllByRole('option');
    expect(opciones.map((o) => o.textContent)).toEqual(['Y-10 · Llave YaleStock 10', 'C-40 · Candado 40 mmSin control de stock']);
    const pedido = apiFalsa.ultima('GET /articulos/buscar');
    expect(pedido.params.get('productos')).toBe('1');
    expect(pedido.params.get('proveedor_id')).toBe('4');
  });

  it('avisa cuando no hay artículos con ese nombre o código', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [] } });
    const { persona, campo } = armar();

    await persona.type(campo, 'zzz');

    expect(await screen.findByText('No hay artículos con ese nombre o código.')).toBeInTheDocument();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('al borrar lo escrito la lista se cierra y no vuelve a buscar', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE] } });
    const { persona, campo } = armar();
    await persona.type(campo, 'yale');
    await screen.findByRole('listbox');

    await persona.clear(campo);

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(campo).toHaveAttribute('aria-expanded', 'false');
    // Se espera más que la demora para confirmar que no salió otra búsqueda.
    await new Promise((r) => setTimeout(r, 250));
    expect(pedidosDeBusqueda()).toHaveLength(1);
  });

  it('con las flechas recorre la lista sin pasarse de los extremos y Enter elige el marcado', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE, TRABA, CANDADO] } });
    const { persona, campo, alElegir } = armar();
    await persona.type(campo, 'a');
    const opciones = await screen.findAllByRole('option');
    expect(campo).not.toHaveAttribute('aria-activedescendant');
    const marcada = () => opciones.findIndex((o) => o.getAttribute('aria-selected') === 'true');

    await persona.keyboard('{ArrowDown}');
    expect(marcada()).toBe(0);
    expect(campo).toHaveAttribute('aria-activedescendant', opciones[0]!.id);
    await persona.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(marcada()).toBe(2);
    await persona.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(marcada()).toBe(0);
    await persona.keyboard('{ArrowDown}');
    expect(marcada()).toBe(1);
    expect(opciones[1]).toHaveClass('activa');

    await persona.keyboard('{Enter}');

    expect(alElegir).toHaveBeenCalledTimes(1);
    expect(alElegir).toHaveBeenCalledWith(TRABA);
    expect(campo).toHaveValue('');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('la flecha para arriba sin nada marcado marca el primero', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE, TRABA] } });
    const { persona, campo } = armar();
    await persona.type(campo, 'a');
    const opciones = await screen.findAllByRole('option');

    await persona.keyboard('{ArrowUp}');

    expect(opciones[0]).toHaveAttribute('aria-selected', 'true');
    expect(opciones[1]).toHaveAttribute('aria-selected', 'false');
  });

  it('cuando llegan resultados nuevos se desmarca lo que estaba marcado', async () => {
    apiFalsa.usar({
      'GET /articulos/buscar?q=lla&limite=15': { datos: [YALE, TRABA] },
      'GET /articulos/buscar?q=llav&limite=15': { datos: [YALE] },
    });
    const { persona, campo } = armar();
    await persona.type(campo, 'lla');
    await screen.findAllByRole('option');
    await persona.keyboard('{ArrowDown}');
    expect(campo).toHaveAttribute('aria-activedescendant');

    await persona.type(campo, 'v');

    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
    expect(campo).not.toHaveAttribute('aria-activedescendant');
    expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'false');
  });

  it('Enter con un único resultado lo elige aunque no esté marcado', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [CANDADO] } });
    const { persona, campo, alElegir } = armar();
    await persona.type(campo, 'candado');
    await screen.findByRole('option');

    await persona.keyboard('{Enter}');

    expect(alElegir).toHaveBeenCalledWith(CANDADO);
    expect(campo).toHaveValue('');
  });

  it('Enter con varios resultados elige el que coincide justo con el código', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE, { ...CANDADO, exacto: true }, TRABA] } });
    const { persona, campo, alElegir } = armar();
    await persona.type(campo, 'C-40');
    await screen.findAllByRole('option');

    await persona.keyboard('{Enter}');

    expect(alElegir).toHaveBeenCalledWith({ ...CANDADO, exacto: true });
  });

  it('Enter con varios resultados y ninguno exacto no elige nada y deja la lista abierta', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE, TRABA] } });
    const { persona, campo, alElegir } = armar();
    await persona.type(campo, 'a');
    await screen.findAllByRole('option');

    await persona.keyboard('{Enter}');

    expect(alElegir).not.toHaveBeenCalled();
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(campo).toHaveValue('a');
  });

  it('con la lista cerrada, Enter y las flechas no hacen nada', async () => {
    const { persona, campo, alElegir } = armar();
    await persona.click(campo);

    await persona.keyboard('{ArrowDown}{Enter}');

    expect(alElegir).not.toHaveBeenCalled();
    expect(campo).not.toHaveAttribute('aria-activedescendant');
    expect(pedidosDeBusqueda()).toHaveLength(0);
  });

  it('tocar un artículo de la lista lo elige', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE, CANDADO] } });
    const { persona, campo, alElegir } = armar();
    await persona.type(campo, 'a');

    await persona.click(await screen.findByRole('option', { name: /Candado 40 mm/ }));

    expect(alElegir).toHaveBeenCalledWith(CANDADO);
    expect(campo).toHaveValue('');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('tocar fuera del buscador cierra la lista y tocar adentro no', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE] } });
    const { persona, campo, alElegir } = armar();
    await persona.type(campo, 'yale');
    await screen.findByRole('listbox');

    await persona.click(campo);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await persona.click(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(alElegir).not.toHaveBeenCalled();
    expect(campo).toHaveValue('yale');
  });

  it('Escape cierra la lista sin cerrar la ventana donde está el buscador', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { datos: [YALE] } });
    const cerrarVentana = vi.fn();
    const persona = userEvent.setup();
    render(
      <Modal titulo="Agregar producto" alCerrar={cerrarVentana}>
        <BuscadorArticulos etiqueta="Buscar artículo" alElegir={vi.fn()} />
      </Modal>,
    );
    await persona.type(screen.getByRole('combobox', { name: 'Buscar artículo' }), 'yale');
    await screen.findByRole('listbox');

    await persona.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(cerrarVentana).not.toHaveBeenCalled();

    // Con la lista ya cerrada, Escape sí llega a la ventana.
    await persona.keyboard('{Escape}');
    expect(cerrarVentana).toHaveBeenCalledTimes(1);
  });

  it('muestra el error de la API y lo saca cuando la búsqueda siguiente anda', async () => {
    apiFalsa.usar({
      'GET /articulos/buscar?q=ya&limite=15': { status: 500, datos: { error: 'No se pudo leer la base de datos.' } },
      'GET /articulos/buscar?q=yal&limite=15': { datos: [YALE] },
    });
    const { persona, campo } = armar();

    await persona.type(campo, 'ya');
    expect(await screen.findByText('No se pudo leer la base de datos.')).toBeInTheDocument();

    await persona.type(campo, 'l');
    expect(await screen.findByRole('option', { name: /Llave Yale/ })).toBeInTheDocument();
    expect(screen.queryByText('No se pudo leer la base de datos.')).not.toBeInTheDocument();
  });

  it('sin conexión avisa que no se pudo conectar con el servidor', async () => {
    apiFalsa.usar({ 'GET /articulos/buscar': { red: true } });
    const { persona, campo } = armar();

    await persona.type(campo, 'yale');

    expect(await screen.findByText(/No se pudo conectar con el servidor/)).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('si se sigue escribiendo mientras busca, descarta la búsqueda anterior sin mostrar un error', async () => {
    const lenta = enEspera({ datos: [TRABA] });
    apiFalsa.usar({
      'GET /articulos/buscar?q=ca&limite=15': lenta.manejador,
      'GET /articulos/buscar?q=can&limite=15': { datos: [CANDADO] },
    });
    const { persona, campo } = armar();
    await persona.type(campo, 'ca');
    await waitFor(() => expect(pedidosDeBusqueda()).toHaveLength(1));

    await persona.type(campo, 'n');

    expect(await screen.findByRole('option', { name: /Candado 40 mm/ })).toBeInTheDocument();
    lenta.soltar();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Algo salió mal. Probá de nuevo.')).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Traba de puerta/ })).not.toBeInTheDocument();
  });
});
