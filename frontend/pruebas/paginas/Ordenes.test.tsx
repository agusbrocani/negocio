import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Ordenes } from '../../src/paginas/Ordenes';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { ordenResumen } from '../ayuda/datos-articulos';
import { renderizarPagina, ubicacion, VENDEDOR } from '../ayuda/renderizar';

const PENDIENTE = ordenResumen({ id: 9, estado: 'PENDIENTE', proveedor: 'Llaves Sur', pidio: 'Oscar', falta_recibir: 3, total_estimado: 25000 });
const PENDIENTE_UNO = ordenResumen({ id: 8, estado: 'PENDIENTE', proveedor: 'Cerraduras Norte', pidio: 'Vendedor de ejemplo', falta_recibir: 1, total_estimado: 4200 });
const PENDIENTE_NADA = ordenResumen({ id: 6, estado: 'PENDIENTE', falta_recibir: 0, total_estimado: 0 });
const RECIBIDA = ordenResumen({ id: 5, estado: 'RECIBIDA', creada_en: '2025-02-01T10:00:00', cerrada_en: '2025-02-03T11:00:00', falta_recibir: 0, total_estimado: 13000 });
const CANCELADA = ordenResumen({ id: 4, estado: 'CANCELADA', creada_en: '2025-01-20T10:00:00', falta_recibir: 2, total_estimado: 800 });

function mostrar(datos: unknown = { ordenes: [PENDIENTE], faltantes: 0 }, api: Record<string, Manejador> = {}) {
  return renderizarPagina(<Ordenes />, { ruta: '/ordenes', api: { 'GET /ordenes': { datos }, ...api } });
}

const filas = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((f) => within(f).getAllByRole('cell').map((c) => c.textContent));

describe('Órdenes de Compra', () => {
  it('mientras trae las órdenes muestra que está cargando', async () => {
    const espera = enEspera({ datos: { ordenes: [], faltantes: 0 } });
    mostrar(undefined, { 'GET /ordenes': espera.manejador });
    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByText('Todavía no hay órdenes de compra.')).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('si no puede traer las órdenes muestra el error y deja probar de nuevo', async () => {
    const { persona } = mostrar(undefined, { 'GET /ordenes': { red: true } });
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.');
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();

    apiFalsa.usar({ 'GET /ordenes': { datos: { ordenes: [PENDIENTE], faltantes: 0 } } });
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));
    expect(await screen.findByRole('link', { name: 'Nº 9' })).toBeInTheDocument();
  });

  it('avisa cuando todavía no hay órdenes, y sin faltantes no muestra el aviso', async () => {
    mostrar({ ordenes: [], faltantes: 0 });
    expect(await screen.findByText('Todavía no hay órdenes de compra.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver faltantes' })).not.toBeInTheDocument();
  });

  it('avisa que un artículo está por debajo del mínimo y lleva a pedirlo', async () => {
    const { persona } = mostrar({ ordenes: [], faltantes: 1 });
    expect(await screen.findByText('1 artículo está por debajo del mínimo y todavía no lo pediste.')).toBeInTheDocument();
    await persona.click(screen.getByRole('link', { name: 'Ver faltantes' }));
    expect(ubicacion()).toBe('/ordenes/nueva');
  });

  it('avisa cuántos artículos están por debajo del mínimo', async () => {
    mostrar({ ordenes: [PENDIENTE], faltantes: 4 });
    expect(await screen.findByText('4 artículos están por debajo del mínimo y todavía no los pediste.')).toBeInTheDocument();
  });

  it('lista las órdenes con lo que falta recibir y el total estimado', async () => {
    mostrar({ ordenes: [PENDIENTE, PENDIENTE_UNO, PENDIENTE_NADA, RECIBIDA, CANCELADA], faltantes: 0 });
    await screen.findByRole('link', { name: 'Nº 9' });
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Orden',
      'Proveedor',
      'Fecha',
      'Pidió',
      'Estado',
      'Falta recibir',
      'Total estimado',
      'Acciones',
    ]);
    expect(filas()).toEqual([
      ['Nº 9', 'Llaves Sur', '10/03/2025', 'Oscar', 'PENDIENTE', '3 artículos', '$25.000', 'Registrar recepción'],
      ['Nº 8', 'Cerraduras Norte', '10/03/2025', 'Vendedor de ejemplo', 'PENDIENTE', '1 artículo', '$4.200', 'Registrar recepción'],
      ['Nº 6', 'Llaves Sur', '10/03/2025', 'Oscar', 'PENDIENTE', 'Nada', '$0', 'Registrar recepción'],
      ['Nº 5', 'Llaves Sur', '01/02/2025', 'Oscar', 'RECIBIDA', '—', '$13.000', 'Ver'],
      ['Nº 4', 'Llaves Sur', '20/01/2025', 'Oscar', 'CANCELADA', '—', '$800', 'Ver'],
    ]);
  });

  it('Registrar recepción abre la orden pendiente', async () => {
    const { persona } = mostrar();
    await persona.click(await screen.findByRole('button', { name: 'Registrar recepción' }));
    expect(ubicacion()).toBe('/ordenes/9');
  });

  it('Ver abre una orden cerrada', async () => {
    const { persona } = mostrar({ ordenes: [RECIBIDA], faltantes: 0 });
    await persona.click(await screen.findByRole('link', { name: 'Ver' }));
    expect(ubicacion()).toBe('/ordenes/5');
  });

  it('el número de orden también la abre', async () => {
    const { persona } = mostrar({ ordenes: [CANCELADA], faltantes: 0 });
    await persona.click(await screen.findByRole('link', { name: 'Nº 4' }));
    expect(ubicacion()).toBe('/ordenes/4');
  });

  it('el vendedor también puede armar una orden nueva', async () => {
    const { persona } = renderizarPagina(<Ordenes />, {
      ruta: '/ordenes',
      usuario: VENDEDOR,
      api: { 'GET /ordenes': { datos: { ordenes: [], faltantes: 0 } } },
    });
    await persona.click(await screen.findByRole('link', { name: 'Nueva orden' }));
    expect(ubicacion()).toBe('/ordenes/nueva');
  });
});
