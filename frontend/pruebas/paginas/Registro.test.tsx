import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Registro } from '../../src/paginas/Registro';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { filasDe, fijarHoy } from '../ayuda/datos-admin';
import { renderizarPagina } from '../ayuda/renderizar';

const FILTROS = {
  usuarios: [
    { id: 2, nombre: 'Marta' },
    { id: 1, nombre: 'Oscar' },
  ],
  tipos: ['Precios', 'Stock', 'Ítems no cargados'],
};

const CAMBIOS = [
  {
    id: 12,
    fecha: '2026-12-24T09:05:00',
    tipo: 'Precios',
    descripcion: 'Cambió el precio de Llave Yale',
    antes: '$1.000',
    despues: '$1.200',
    quien: 'Oscar',
  },
  { id: 11, fecha: '2026-12-23T18:30:00', tipo: 'Stock', descripcion: 'Ajustó el stock de Candado 40 mm', antes: null, despues: null, quien: null },
];

// Abre la pantalla y espera a que aparezca (antes se trae la sesión).
async function abrir(registro: Manejador = { datos: CAMBIOS }) {
  const r = renderizarPagina(<Registro />, { ruta: '/registro', api: { 'GET /registro/filtros': { datos: FILTROS }, 'GET /registro': registro } });
  await screen.findByRole('heading', { name: 'Registro de Cambios' });
  return r;
}

const ultimoPedido = () => Object.fromEntries(apiFalsa.ultima('GET /registro').params);

describe('Registro de Cambios', () => {
  beforeEach(() => fijarHoy());
  afterEach(() => vi.useRealTimers());

  it('muestra los cambios de los últimos 7 días con cuándo, quién, qué hizo, antes y después', async () => {
    await abrir();

    const tabla = await screen.findByRole('table');
    expect(filasDe(tabla)).toEqual([
      ['Hoy, 09:05', 'Oscar', 'Cambió el precio de Llave Yale', '$1.000', '$1.200'],
      ['Ayer, 18:30', '—', 'Ajustó el stock de Candado 40 mm', '', ''],
    ]);
    expect(ultimoPedido()).toEqual({ desde: '2026-12-18', hasta: '2026-12-24' });
    expect(screen.getByLabelText('Desde')).toHaveValue('18/12/2026');
    expect(screen.getByLabelText('Hasta')).toHaveValue('24/12/2026');
    expect(screen.queryByText(/Se muestran los últimos 500 cambios/)).not.toBeInTheDocument();
  });

  it('filtra por quién y por qué tipo de cambio con las opciones que trae la API', async () => {
    const { persona } = await abrir();
    const quien = screen.getByLabelText('Quién');
    const que = screen.getByLabelText('Qué');
    await screen.findByRole('option', { name: 'Marta' });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Todos', 'Marta', 'Oscar', 'Todo', 'Precios', 'Stock', 'Ítems no cargados']);

    await persona.selectOptions(quien, 'Marta');
    await waitFor(() => expect(ultimoPedido()).toEqual({ usuario_id: '2', desde: '2026-12-18', hasta: '2026-12-24' }));

    await persona.selectOptions(que, 'Ítems no cargados');
    await waitFor(() => expect(ultimoPedido()).toEqual({ usuario_id: '2', tipo: 'Ítems no cargados', desde: '2026-12-18', hasta: '2026-12-24' }));

    await persona.selectOptions(quien, 'Todos');
    await waitFor(() => expect(ultimoPedido()).toEqual({ tipo: 'Ítems no cargados', desde: '2026-12-18', hasta: '2026-12-24' }));
  });

  it('cambia el rango de fechas y no deja elegir una fecha fuera del rango', async () => {
    const { persona } = await abrir();
    const desde = screen.getByLabelText('Desde');
    const hasta = screen.getByLabelText('Hasta');
    await screen.findByRole('table');

    await persona.tripleClick(desde);
    await persona.keyboard('01122026');
    await waitFor(() => expect(ultimoPedido()).toEqual({ desde: '2026-12-01', hasta: '2026-12-24' }));

    await persona.tripleClick(hasta);
    await persona.keyboard('10122026');
    await waitFor(() => expect(ultimoPedido()).toEqual({ desde: '2026-12-01', hasta: '2026-12-10' }));

    // Desde no puede pasar de Hasta, ni Hasta quedar antes de Desde o después de hoy.
    await persona.tripleClick(desde);
    await persona.keyboard('11122026');
    expect(desde).toHaveAttribute('aria-invalid', 'true');
    await persona.tripleClick(hasta);
    await persona.keyboard('30112026');
    expect(hasta).toHaveAttribute('aria-invalid', 'true');
    await persona.tripleClick(hasta);
    await persona.keyboard('25122026');
    expect(hasta).toHaveAttribute('aria-invalid', 'true');
    expect(ultimoPedido()).toEqual({ desde: '2026-12-01', hasta: '2026-12-10' });
    expect(desde).toHaveValue('01/12/2026');
  });

  it('si se borran las fechas pide todo el registro, sin límite de fechas', async () => {
    const { persona } = await abrir();
    const desde = screen.getByLabelText('Desde');
    const hasta = screen.getByLabelText('Hasta');
    await screen.findByRole('table');

    await persona.clear(hasta);
    await waitFor(() => expect(ultimoPedido()).toEqual({ desde: '2026-12-18' }));
    // Sin Hasta, Desde puede llegar hasta hoy.
    await persona.tripleClick(desde);
    await persona.keyboard('24122026');
    await waitFor(() => expect(ultimoPedido()).toEqual({ desde: '2026-12-24' }));

    await persona.clear(desde);
    await waitFor(() => expect(ultimoPedido()).toEqual({}));
  });

  it('avisa cuando no hay cambios con esos filtros', async () => {
    await abrir({ datos: [] });

    expect(await screen.findByText('No hay cambios con esos filtros.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('muestra "Cargando…" mientras trae el registro', async () => {
    const espera = enEspera({ datos: CAMBIOS });
    await abrir(espera.manejador);

    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    espera.soltar();
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('muestra el error si no puede traer el registro y lo vuelve a pedir con "Probar de nuevo"', async () => {
    const { persona } = await abrir({ status: 500, datos: { error: 'Se cortó la base de datos.' } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Se cortó la base de datos.');
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();

    apiFalsa.usar({ 'GET /registro': { datos: CAMBIOS } });
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(apiFalsa.llamadasA('GET /registro')).toHaveLength(2);
  });

  it('con 500 cambios avisa que sólo se muestran los últimos 500', async () => {
    const muchos = Array.from({ length: 500 }, (_, i) => ({ ...CAMBIOS[0]!, id: i + 1, descripcion: `Cambio ${i + 1}` }));
    await abrir({ datos: muchos });

    expect(await screen.findByText('Se muestran los últimos 500 cambios. Acortá las fechas para ver los anteriores.')).toBeInTheDocument();
    expect(screen.getAllByText(/^Cambio \d+$/)).toHaveLength(500);
  });
});
