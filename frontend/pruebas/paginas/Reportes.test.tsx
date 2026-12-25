import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Reportes } from '../../src/paginas/Reportes';
import { apiFalsa, enEspera, type Manejador, type PedidoFalso } from '../ayuda/api-falsa';
import { filasDe, fijarHoy } from '../ayuda/datos-admin';
import { renderizarPagina } from '../ayuda/renderizar';

// Hoy es el jueves 24/12/2026: la semana empieza el lunes 21.
const SEMANA = [
  { dia: '2026-12-21', total: 30000 },
  { dia: '2026-12-22', total: 0 },
  { dia: '2026-12-23', total: 80000 },
  { dia: '2026-12-24', total: 40000 },
];

function reporte(o: Record<string, unknown> = {}) {
  return {
    desde: '2026-12-21',
    hasta: '2026-12-24',
    ventas: 150000,
    ganancia: 61500,
    sinCosto: 0,
    cobrosTrabajos: 0,
    porDia: SEMANA,
    porMedio: { Efectivo: 90000, Transferencia: 50000, Tarjeta: 10000 },
    masVendidos: [],
    ...o,
  };
}

// Días seguidos que terminan hoy, con el total que da la función.
function dias(cantidad: number, total: (i: number) => number) {
  return Array.from({ length: cantidad }, (_, i) => {
    const d = new Date(2026, 11, 24 - (cantidad - 1 - i));
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { dia: iso, total: total(i) };
  });
}

const SEMANA_ACTUAL = 'GET /reportes?desde=2026-12-21&hasta=2026-12-24';

// El reporte para cualquier rango, con las fechas que se pidieron.
const segunFechas: Manejador = (p: PedidoFalso) => ({ datos: reporte({ desde: p.params.get('desde'), hasta: p.params.get('hasta') }) });

async function abrir(api: Record<string, Manejador> = { [SEMANA_ACTUAL]: { datos: reporte() } }) {
  const r = renderizarPagina(<Reportes />, { ruta: '/reportes', api });
  await screen.findByRole('heading', { name: 'Reportes' });
  return r;
}

const fechasPedidas = () => Object.fromEntries(apiFalsa.ultima('GET /reportes').params);
const numero = (rotulo: string) => screen.getByText(rotulo, { selector: '.numero > .rotulo' }).parentElement!;
const columna = (nombre: string) => screen.getByRole('img', { name: nombre });
const marcasDelEje = () => Array.from(document.querySelectorAll('.grafico-tick'), (m) => m.textContent);
const etiquetasDeDias = () => Array.from(document.querySelectorAll('.grafico-eje-x > span'), (e) => e.textContent);
const seccion = (titulo: string) => screen.getByRole('heading', { name: titulo }).closest('section, figure') as HTMLElement;

describe('Reportes', () => {
  beforeEach(() => fijarHoy());
  afterEach(() => vi.useRealTimers());

  describe('período', () => {
    it('arranca con esta semana: pide del lunes a hoy y muestra el rango', async () => {
      await abrir();

      expect(screen.getByLabelText('Período')).toHaveDisplayValue('Esta semana');
      expect(screen.getByText('Del 21/12 al 24/12')).toBeInTheDocument();
      expect(await screen.findByText('$150.000')).toBeInTheDocument();
      expect(apiFalsa.llamadasA('GET /reportes')).toHaveLength(1);
      expect(screen.queryByLabelText('Desde')).not.toBeInTheDocument();
    });

    it('cambia a hoy, a este mes y a los últimos 30 días', async () => {
      const { persona } = await abrir({
        [SEMANA_ACTUAL]: { datos: reporte() },
        'GET /reportes?desde=2026-12-24&hasta=2026-12-24': { datos: reporte({ desde: '2026-12-24', porDia: [{ dia: '2026-12-24', total: 40000 }] }) },
        'GET /reportes?desde=2026-12-01&hasta=2026-12-24': { datos: reporte({ desde: '2026-12-01', porDia: dias(24, () => 1000) }) },
        'GET /reportes?desde=2026-11-25&hasta=2026-12-24': { datos: reporte({ desde: '2026-11-25', porDia: dias(30, () => 1000) }) },
      });
      await screen.findByText('$150.000');
      const periodo = screen.getByLabelText('Período');

      await persona.selectOptions(periodo, 'Hoy');
      expect(screen.getByText('24/12')).toBeInTheDocument();
      await waitFor(() => expect(fechasPedidas()).toEqual({ desde: '2026-12-24', hasta: '2026-12-24' }));

      await persona.selectOptions(periodo, 'Este mes');
      expect(screen.getByText('Del 01/12 al 24/12')).toBeInTheDocument();
      await waitFor(() => expect(fechasPedidas()).toEqual({ desde: '2026-12-01', hasta: '2026-12-24' }));

      await persona.selectOptions(periodo, 'Últimos 30 días');
      expect(screen.getByText('Del 25/11 al 24/12')).toBeInTheDocument();
      await waitFor(() => expect(fechasPedidas()).toEqual({ desde: '2026-11-25', hasta: '2026-12-24' }));
    });

    it('un lunes, "Esta semana" es sólo el día de hoy', async () => {
      fijarHoy(new Date(2026, 11, 21, 9, 0, 0));
      await abrir({ 'GET /reportes?desde=2026-12-21&hasta=2026-12-21': { datos: reporte({ porDia: [{ dia: '2026-12-21', total: 30000 }] }) } });

      expect(screen.getByText('21/12')).toBeInTheDocument();
      expect(await screen.findByText('$150.000')).toBeInTheDocument();
    });

    it('con "Elegir fechas" muestra desde y hasta y pide el rango elegido', async () => {
      const { persona } = await abrir({ [SEMANA_ACTUAL]: { datos: reporte() }, 'GET /reportes': segunFechas });
      await screen.findByText('$150.000');

      await persona.selectOptions(screen.getByLabelText('Período'), 'Elegir fechas');
      const desde = screen.getByLabelText('Desde');
      const hasta = screen.getByLabelText('Hasta');
      expect(desde).toHaveValue('18/12/2026');
      expect(hasta).toHaveValue('24/12/2026');
      expect(screen.queryByText(/^Del /)).not.toBeInTheDocument();
      await waitFor(() => expect(fechasPedidas()).toEqual({ desde: '2026-12-18', hasta: '2026-12-24' }));

      await persona.clear(desde);
      await persona.type(desde, '01122026');
      await waitFor(() => expect(fechasPedidas()).toEqual({ desde: '2026-12-01', hasta: '2026-12-24' }));

      // No se puede elegir una fecha posterior a hoy.
      await persona.tripleClick(hasta);
      await persona.keyboard('25122026');
      expect(hasta).toHaveAttribute('aria-invalid', 'true');
      expect(fechasPedidas()).toEqual({ desde: '2026-12-01', hasta: '2026-12-24' });
    });

    it('si se borran las fechas elegidas, usa el día de hoy', async () => {
      const { persona } = await abrir({ [SEMANA_ACTUAL]: { datos: reporte() }, 'GET /reportes': segunFechas });
      await persona.selectOptions(screen.getByLabelText('Período'), 'Elegir fechas');

      await persona.clear(screen.getByLabelText('Desde'));
      await waitFor(() => expect(fechasPedidas()).toEqual({ desde: '2026-12-24', hasta: '2026-12-24' }));

      await persona.clear(screen.getByLabelText('Hasta'));
      await persona.type(screen.getByLabelText('Desde'), '20122026');
      await waitFor(() => expect(fechasPedidas()).toEqual({ desde: '2026-12-20', hasta: '2026-12-24' }));
    });

    it('avisa si la fecha desde es posterior a la hasta y no pide nada hasta que se corrija', async () => {
      const { persona } = await abrir({ [SEMANA_ACTUAL]: { datos: reporte() }, 'GET /reportes': segunFechas });
      await persona.selectOptions(screen.getByLabelText('Período'), 'Elegir fechas');
      await screen.findByText('$150.000');
      const pedidos = apiFalsa.llamadasA('GET /reportes').length;

      await persona.clear(screen.getByLabelText('Hasta'));
      await persona.type(screen.getByLabelText('Hasta'), '10122026');

      expect(await screen.findByText('La fecha desde tiene que ser anterior a la fecha hasta.')).toBeInTheDocument();
      expect(screen.queryByText('$150.000')).not.toBeInTheDocument();
      expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
      // Con Hasta vacía el rango sigue siendo hasta hoy, y con la fecha inválida no se pide nada.
      expect(apiFalsa.llamadasA('GET /reportes')).toHaveLength(pedidos);

      await persona.clear(screen.getByLabelText('Desde'));
      await persona.type(screen.getByLabelText('Desde'), '01122026');
      await waitFor(() => expect(fechasPedidas()).toEqual({ desde: '2026-12-01', hasta: '2026-12-10' }));
      expect(screen.queryByText('La fecha desde tiene que ser anterior a la fecha hasta.')).not.toBeInTheDocument();
      expect(await screen.findByText('$150.000')).toBeInTheDocument();
    });
  });

  describe('números', () => {
    it('muestra las ventas, la ganancia y lo vendido sin costo, con las aclaraciones', async () => {
      await abrir({ [SEMANA_ACTUAL]: { datos: reporte({ ventas: 170000, ganancia: 61500, sinCosto: 12000, cobrosTrabajos: 20000 }) } });

      expect(await screen.findByText('$170.000')).toBeInTheDocument();
      expect(numero('Ventas')).toHaveTextContent('$170.000');
      expect(numero('Ganancia')).toHaveTextContent('$61.500');
      expect(numero('Vendido sin costo cargado')).toHaveTextContent('$12.000');
      expect(screen.getByText('Incluye $20.000 cobrados en trabajos. Lo vendido sin costo no suma ganancia hasta que lo regularices.')).toBeInTheDocument();
    });

    it('sin cobros de trabajos ni ventas sin costo no muestra aclaraciones', async () => {
      await abrir();

      expect(await screen.findByText('$150.000')).toBeInTheDocument();
      expect(numero('Vendido sin costo cargado')).toHaveTextContent('$0');
      expect(screen.queryByText(/cobrados en trabajos/)).not.toBeInTheDocument();
      expect(screen.queryByText(/no suma ganancia/)).not.toBeInTheDocument();
    });

    it('avisa cuando no hubo ventas en el período', async () => {
      await abrir({
        [SEMANA_ACTUAL]: { datos: reporte({ ventas: 0, ganancia: 0, porDia: SEMANA.map((d) => ({ ...d, total: 0 })), porMedio: { Efectivo: 0, Transferencia: 0, Tarjeta: 0 } }) },
      });

      expect(await screen.findByText('No hubo ventas en este período.')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Ventas por día' })).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Por medio de pago' })).not.toBeInTheDocument();
    });

    it('muestra "Cargando…" mientras trae el reporte', async () => {
      const espera = enEspera({ datos: reporte() });
      await abrir({ [SEMANA_ACTUAL]: espera.manejador });

      expect(screen.getByText('Cargando…')).toBeInTheDocument();
      espera.soltar();
      expect(await screen.findByText('$150.000')).toBeInTheDocument();
      expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
    });

    it('mientras trae otro período, deja a la vista el anterior pero atenuado', async () => {
      const espera = enEspera({ datos: reporte({ ventas: 900000, porDia: dias(24, () => 1000) }) });
      const { persona } = await abrir({ [SEMANA_ACTUAL]: { datos: reporte() }, 'GET /reportes?desde=2026-12-01&hasta=2026-12-24': espera.manejador });
      await screen.findByText('$150.000');
      const contenido = numero('Ventas').closest('.numeros')!.parentElement!;
      expect(contenido).toHaveStyle({ opacity: '1' });

      await persona.selectOptions(screen.getByLabelText('Período'), 'Este mes');

      await waitFor(() => expect(contenido).toHaveStyle({ opacity: '0.5' }));
      expect(screen.getByText('$150.000')).toBeInTheDocument();
      expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
      espera.soltar();
      expect(await screen.findByText('$900.000')).toBeInTheDocument();
      expect(contenido).toHaveStyle({ opacity: '1' });
    });

    it('muestra el error si no puede traer el reporte y lo vuelve a pedir con "Probar de nuevo"', async () => {
      const { persona } = await abrir({ [SEMANA_ACTUAL]: { status: 500, texto: '<html>Bad Gateway</html>' } });

      expect(await screen.findByRole('alert')).toHaveTextContent('Algo salió mal. Probá de nuevo.');
      expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();

      apiFalsa.usar({ [SEMANA_ACTUAL]: { datos: reporte() } });
      await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

      expect(await screen.findByText('$150.000')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('ventas por día', () => {
    it('dibuja una columna por día con el eje en números redondos y marca el día de más ventas', async () => {
      await abrir();

      await screen.findByRole('heading', { name: 'Ventas por día' });
      expect(screen.getAllByRole('img').map((c) => c.getAttribute('aria-label'))).toEqual([
        'Lun 21/12: $30.000',
        'Mar 22/12: $0',
        'Mié 23/12: $80.000',
        'Jue 24/12: $40.000',
      ]);
      expect(marcasDelEje()).toEqual(['$0', '$20 mil', '$40 mil', '$60 mil', '$80 mil']);
      expect(etiquetasDeDias()).toEqual(['Lun', 'Mar', 'Mié', 'Hoy']);
      expect(within(columna('Mié 23/12: $80.000')).getByText('$80.000')).toBeInTheDocument();
      expect(within(columna('Lun 21/12: $30.000')).queryByText('$30.000')).not.toBeInTheDocument();
    });

    it('al pasar el mouse por un día muestra su monto y la fecha, y lo saca al salir del gráfico', async () => {
      const { persona } = await abrir();
      await screen.findByRole('heading', { name: 'Ventas por día' });

      await persona.hover(columna('Lun 21/12: $30.000'));
      expect(within(columna('Lun 21/12: $30.000')).getByText('$30.000')).toBeInTheDocument();
      expect(within(columna('Lun 21/12: $30.000')).getByText('Lun 21/12')).toBeInTheDocument();

      // En el día de más ventas, el globo reemplaza al monto fijo.
      await persona.hover(columna('Mié 23/12: $80.000'));
      expect(within(columna('Mié 23/12: $80.000')).getAllByText('$80.000')).toHaveLength(1);
      expect(within(columna('Mié 23/12: $80.000')).getByText('Mié 23/12')).toBeInTheDocument();
      expect(within(columna('Lun 21/12: $30.000')).queryByText('$30.000')).not.toBeInTheDocument();

      await persona.hover(columna('Jue 24/12: $40.000'));
      expect(within(columna('Jue 24/12: $40.000')).getByText('Hoy')).toBeInTheDocument();

      await persona.unhover(columna('Jue 24/12: $40.000'));
      expect(within(columna('Jue 24/12: $40.000')).queryByText('$40.000')).not.toBeInTheDocument();
      expect(within(columna('Mié 23/12: $80.000')).getByText('$80.000')).toBeInTheDocument();
    });

    it('con el teclado, cada día muestra su monto al tomar el foco y lo saca al perderlo', async () => {
      const { persona } = await abrir({ [SEMANA_ACTUAL]: { datos: reporte({ porDia: dias(5, (i) => (i + 1) * 1000) }) } });
      await screen.findByRole('heading', { name: 'Ventas por día' });

      await persona.tab();
      expect(screen.getByLabelText('Período')).toHaveFocus();
      await persona.tab();
      expect(screen.getByRole('button', { name: 'Ver como tabla' })).toHaveFocus();
      await persona.tab();
      const primero = columna('Dom 20/12: $1.000');
      expect(primero).toHaveFocus();
      expect(within(primero).getByText('Dom 20/12')).toBeInTheDocument();

      await persona.tab();
      await persona.tab();
      const medio = columna('Mar 22/12: $3.000');
      expect(medio).toHaveFocus();
      expect(within(medio).getByText('$3.000')).toBeInTheDocument();
      expect(within(primero).queryByText('Dom 20/12')).not.toBeInTheDocument();

      await persona.click(screen.getByRole('heading', { name: 'Reportes' }));
      expect(within(medio).queryByText('$3.000')).not.toBeInTheDocument();
    });

    it('con más de 10 días pone el número de cada día en el eje y abrevia los millones', async () => {
      await abrir({ [SEMANA_ACTUAL]: { datos: reporte({ porDia: dias(12, (i) => (i === 3 ? 10_000_000 : 1_000_000)) }) } });
      await screen.findByRole('heading', { name: 'Ventas por día' });

      expect(etiquetasDeDias()).toEqual(['13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24']);
      expect(marcasDelEje()).toEqual(['$0', '$2,5 M', '$5 M', '$7,5 M', '$10 M']);
      expect(within(columna('Mié 16/12: $10.000.000')).getByText('$10.000.000')).toBeInTheDocument();
    });

    it('con más de 16 días pone la fecha cada algunos días y el eje en pesos si los montos son chicos', async () => {
      await abrir({ [SEMANA_ACTUAL]: { datos: reporte({ porDia: dias(30, (i) => (i === 29 ? 8000 : 500)) }) } });
      await screen.findByRole('heading', { name: 'Ventas por día' });

      expect(etiquetasDeDias()).toEqual(['25', '', '', '28', '', '', '1', '', '', '4', '', '', '7', '', '', '10', '', '', '13', '', '', '16', '', '', '19', '', '', '22', '', '']);
      expect(marcasDelEje()).toEqual(['$0', '$2.000', '$4.000', '$6.000', '$8.000']);
    });

    it('con un máximo de $30.000 el eje va de $10 mil en $10 mil', async () => {
      await abrir({ [SEMANA_ACTUAL]: { datos: reporte({ porDia: SEMANA.map((d, i) => ({ ...d, total: i === 2 ? 30000 : 9000 })) }) } });
      await screen.findByRole('heading', { name: 'Ventas por día' });

      expect(marcasDelEje()).toEqual(['$0', '$10 mil', '$20 mil', '$30 mil']);
    });

    it('si los días sólo tienen devoluciones, el eje queda en $0 y no marca ningún máximo', async () => {
      await abrir({
        [SEMANA_ACTUAL]: {
          datos: reporte({
            ventas: -5000,
            porDia: [
              { dia: '2026-12-23', total: -5000 },
              { dia: '2026-12-24', total: 0 },
            ],
          }),
        },
      });
      await screen.findByRole('heading', { name: 'Ventas por día' });

      expect(marcasDelEje()).toEqual(['$0']);
      expect(within(columna('Mié 23/12: -$5.000')).queryByText('-$5.000')).not.toBeInTheDocument();
      expect(within(columna('Jue 24/12: $0')).queryByText('$0')).not.toBeInTheDocument();
    });

    it('"Ver como tabla" muestra cada día con su venta y "Ver gráfico" vuelve al gráfico', async () => {
      const { persona } = await abrir();
      await screen.findByRole('heading', { name: 'Ventas por día' });
      const boton = screen.getByRole('button', { name: 'Ver como tabla' });
      expect(boton).toHaveAttribute('aria-pressed', 'false');

      await persona.click(boton);

      expect(boton).toHaveTextContent('Ver gráfico');
      expect(boton).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryAllByRole('img')).toHaveLength(0);
      expect(filasDe(within(seccion('Ventas por día')).getByRole('table'))).toEqual([
        ['Lun 21/12', '$30.000'],
        ['Mar 22/12', '$0'],
        ['Mié 23/12', '$80.000'],
        ['Jue 24/12', '$40.000'],
      ]);

      await persona.click(screen.getByRole('button', { name: 'Ver gráfico' }));
      expect(screen.getAllByRole('img')).toHaveLength(4);
      expect(within(seccion('Ventas por día')).queryByRole('table')).not.toBeInTheDocument();
    });
  });

  describe('medios de pago y lo más vendido', () => {
    it('ordena los medios de pago de mayor a menor y pone $0 en los que no tuvieron cobros', async () => {
      await abrir({ [SEMANA_ACTUAL]: { datos: reporte({ porMedio: { Efectivo: 10000, Transferencia: 90000 } }) } });

      await screen.findByRole('heading', { name: 'Por medio de pago' });
      const medios = within(seccion('Por medio de pago'))
        .getAllByText(/^(Efectivo|Transferencia|Tarjeta)$/)
        .map((m) => m.parentElement!.textContent);
      expect(medios).toEqual(['Transferencia$90.000', 'Efectivo$10.000', 'Tarjeta$0']);
    });

    it('con un solo día muestra los medios de pago sin el gráfico por día', async () => {
      const { persona } = await abrir({
        [SEMANA_ACTUAL]: { datos: reporte() },
        'GET /reportes?desde=2026-12-24&hasta=2026-12-24': { datos: reporte({ desde: '2026-12-24', porDia: [{ dia: '2026-12-24', total: 40000 }] }) },
      });
      await screen.findByRole('heading', { name: 'Ventas por día' });

      await persona.selectOptions(screen.getByLabelText('Período'), 'Hoy');

      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Ventas por día' })).not.toBeInTheDocument());
      expect(screen.getAllByRole('heading', { name: 'Por medio de pago' })).toHaveLength(1);
    });

    it('lista lo más vendido con la cantidad, las ventas y la ganancia, y marca lo no cargado', async () => {
      await abrir({
        [SEMANA_ACTUAL]: {
          datos: reporte({
            masVendidos: [
              { nombre: 'Copia de llave Yale', no_cargado: false, cantidad: 25, ventas: 50000, ganancia: 37500 },
              { nombre: 'Candado chino', no_cargado: true, cantidad: 3, ventas: 9000, ganancia: null },
            ],
          }),
        },
      });

      await screen.findByRole('heading', { name: 'Lo más vendido' });
      expect(filasDe(within(seccion('Lo más vendido')).getByRole('table'))).toEqual([
        ['Copia de llave Yale', '25', '$50.000', '$37.500'],
        ['Candado chino No cargado', '3', '$9.000', 'Sin costo'],
      ]);
    });

    it('sin nada vendido no muestra la tabla de lo más vendido', async () => {
      await abrir();

      await screen.findByText('$150.000');
      expect(screen.queryByRole('heading', { name: 'Lo más vendido' })).not.toBeInTheDocument();
    });
  });
});
