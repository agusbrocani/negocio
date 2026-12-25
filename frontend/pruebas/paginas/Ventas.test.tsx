import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { hoyISO, isoATexto, sumarDias } from '../../src/formato';
import { Ventas } from '../../src/paginas/Ventas';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { avisos } from '../ayuda/datos-ventas';
import { renderizarApp, renderizarPagina, ubicacion, VENDEDOR } from '../ayuda/renderizar';

const HOY = hoyISO();

const VENTA_EFECTIVO = {
  id: 5,
  hora: '10:42',
  total: 11000,
  anulada_en: null,
  motivo_anulacion: null,
  vendio: 'Oscar',
  anulo: null,
  items: [
    { descripcion: 'Llave Yale', cantidad: 2, precio: 4750, no_cargado: false },
    { descripcion: 'Copia de llave', cantidad: 1, precio: 1500, no_cargado: false },
  ],
  pagos: [{ medio: 'Efectivo', monto: 11000 }],
};

const VENTA_DIVIDIDA = {
  id: 6,
  hora: '11:15',
  total: 9500,
  anulada_en: null,
  motivo_anulacion: null,
  vendio: 'Vendedor de ejemplo',
  anulo: null,
  items: [{ descripcion: 'Candado 40 mm', cantidad: 1, precio: 9500, no_cargado: false }],
  pagos: [
    { medio: 'Efectivo', monto: 5000 },
    { medio: 'Tarjeta', monto: 4500 },
  ],
};

const VENTA_ANULADA = {
  id: 7,
  hora: '12:00',
  total: 1500,
  anulada_en: `${HOY}T12:30:00`,
  motivo_anulacion: 'Se cobró dos veces',
  vendio: 'Vendedor de ejemplo',
  anulo: 'Oscar',
  items: [{ descripcion: 'Copia de llave', cantidad: 1, precio: 1500, no_cargado: false }],
  pagos: [{ medio: 'Transferencia', monto: 1500 }],
};

const COBROS = [
  { id: 1, hora: '09:30', medio: 'Transferencia', monto: 5000, trabajo_id: 3, descripcion: 'Cambiar cerradura', cliente: 'Ana Pérez', cobro: 'Oscar' },
  { id: 2, hora: '13:00', medio: 'Efectivo', monto: -2000, trabajo_id: 8, descripcion: 'Abrir auto', cliente: '', cobro: 'Vendedor de ejemplo' },
];

const sinTotales = { Efectivo: 0, Transferencia: 0, Tarjeta: 0, total: 0 };

const DIA_CON_TODO = {
  dia: HOY,
  ventas: [VENTA_ANULADA, VENTA_DIVIDIDA, VENTA_EFECTIVO],
  cobros: COBROS,
  totales: { Efectivo: 16000, Transferencia: 0, Tarjeta: 4500, total: 20500 },
  totalesCobros: { Efectivo: -2000, Transferencia: 5000, Tarjeta: 0, total: 3000 },
};

const DIA_VACIO = { dia: HOY, ventas: [], cobros: [], totales: sinTotales, totalesCobros: sinTotales };

async function abrir(manejador: Manejador = { datos: DIA_CON_TODO }, api: Record<string, Manejador> = {}) {
  const r = renderizarPagina(<Ventas />, { ruta: '/ventas', api: { 'GET /ventas': manejador, ...api } });
  await screen.findByRole('heading', { name: 'Ventas del día' });
  return r;
}

const numeros = () => screen.getByText('Total', { selector: '.rotulo' }).closest('.numeros');
const fila = (texto: string) => screen.getByText(texto).closest('tr') as HTMLElement;
const celdas = (tr: HTMLElement) => within(tr).getAllByRole('cell').map((c) => c.textContent);
const diasPedidos = () => apiFalsa.llamadasA('GET /ventas').map((p) => p.params.get('dia'));
const ventana = () => within(screen.getByRole('dialog'));

async function abrirAnulacion() {
  const r = await abrir();
  await screen.findByText('10:42');
  await r.persona.click(within(fila('10:42')).getByRole('button', { name: 'Anular' }));
  return r;
}

describe('Ventas del día', () => {
  it('mientras carga muestra Cargando… y pide las ventas de hoy', async () => {
    const respuesta = enEspera({ datos: DIA_CON_TODO });
    await abrir(respuesta.manejador);

    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    expect(diasPedidos()).toEqual([HOY]);
    expect(screen.getByLabelText('Día')).toHaveValue(isoATexto(HOY));

    respuesta.soltar();

    expect(await screen.findByText('10:42')).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('muestra lo cobrado en el día por cada medio y el total', async () => {
    await abrir();
    await screen.findByText('10:42');

    expect(numeros()).toHaveTextContent('Efectivo$16.000Transferencia$0Tarjeta$4.500Total$20.500');
  });

  it('lista cada venta con la hora, el detalle, quién vendió, cómo pagó y el total', async () => {
    await abrir();
    await screen.findByText('10:42');

    expect(celdas(fila('10:42'))).toEqual(['10:42', '2 Llave Yale, 1 Copia de llave', 'Oscar', 'Efectivo', '$11.000', 'Anular']);
    // Con varios medios se ve cuánto se pagó con cada uno.
    expect(celdas(fila('11:15'))).toEqual(['11:15', '1 Candado 40 mm', 'Vendedor de ejemplo', 'Efectivo $5.000 · Tarjeta $4.500', '$9.500', 'Anular']);
  });

  it('una venta anulada muestra quién la anuló y por qué, y ya no se puede anular', async () => {
    await abrir();
    await screen.findByText('12:00');
    const anulada = fila('12:00');

    expect(anulada).toHaveClass('anulada');
    expect(within(anulada).getByText('La anuló Oscar: Se cobró dos veces')).toBeInTheDocument();
    expect(within(anulada).getByText('ANULADA')).toBeInTheDocument();
    expect(within(anulada).queryByRole('button', { name: 'Anular' })).not.toBeInTheDocument();
    expect(fila('10:42')).not.toHaveClass('anulada');
  });

  it('muestra aparte lo cobrado en trabajos, con las devoluciones de seña y el enlace a cada trabajo', async () => {
    const { persona } = await abrir();
    await screen.findByText('10:42');

    expect(screen.getByText('Además se cobraron $3.000 en trabajos (están abajo, aparte de las ventas).')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cobros de trabajos · $3.000' })).toBeInTheDocument();
    expect(celdas(fila('09:30'))).toEqual(['09:30', 'Cambiar cerradura · Ana Pérez', 'Oscar', 'Transferencia', '$5.000']);
    const devolucion = fila('13:00');
    expect(celdas(devolucion)).toEqual(['13:00', 'Abrir autoDevolución de seña', 'Vendedor de ejemplo', 'Efectivo', '-$2.000']);
    expect(within(fila('09:30')).queryByText('Devolución de seña')).not.toBeInTheDocument();

    await persona.click(screen.getByRole('link', { name: 'Cambiar cerradura' }));

    expect(ubicacion()).toBe('/trabajos/3');
  });

  it('un día sin ventas ni cobros lo dice y no muestra la sección de trabajos', async () => {
    await abrir({ datos: DIA_VACIO });

    expect(await screen.findByText('No hay ventas este día.')).toBeInTheDocument();
    expect(numeros()).toHaveTextContent('Efectivo$0Transferencia$0Tarjeta$0Total$0');
    expect(screen.queryByText(/Además se cobraron/)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Cobros de trabajos/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('con cobros de trabajos pero sin ventas, muestra los cobros igual', async () => {
    await abrir({ datos: { ...DIA_VACIO, cobros: [COBROS[0]], totalesCobros: { ...sinTotales, Transferencia: 5000, total: 5000 } } });

    expect(await screen.findByText('No hay ventas este día.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cobros de trabajos · $5.000' })).toBeInTheDocument();
    expect(screen.getAllByRole('table')).toHaveLength(1);
  });

  it('cambiar el día trae las ventas de ese día, y si se borra vuelve a hoy', async () => {
    const VIEJO = '2025-03-10';
    await abrir((p) => ({ datos: p.params.get('dia') === VIEJO ? { ...DIA_VACIO, dia: VIEJO } : DIA_CON_TODO }));
    await screen.findByText('10:42');

    fireEvent.change(screen.getByLabelText('Día'), { target: { value: '10/03/2025' } });

    expect(await screen.findByText('No hay ventas este día.')).toBeInTheDocument();
    expect(diasPedidos()).toEqual([HOY, VIEJO]);

    // Un día posterior a hoy no se acepta.
    fireEvent.change(screen.getByLabelText('Día'), { target: { value: isoATexto(sumarDias(HOY, 1)) } });
    expect(screen.getByLabelText('Día')).toHaveAttribute('aria-invalid', 'true');
    expect(diasPedidos()).toEqual([HOY, VIEJO]);

    fireEvent.change(screen.getByLabelText('Día'), { target: { value: '' } });

    expect(await screen.findByText('10:42')).toBeInTheDocument();
    expect(diasPedidos()).toEqual([HOY, VIEJO, HOY]);
  });

  it('si no se pueden traer las ventas muestra el error y deja probar de nuevo', async () => {
    let pedidos = 0;
    const { persona } = await abrir(() =>
      ++pedidos === 1 ? { status: 500, datos: { error: 'No se pudo leer la base de datos.' } } : { datos: DIA_CON_TODO },
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer la base de datos.');
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();

    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    expect(await screen.findByText('10:42')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('anular una venta', () => {
    it('pide el motivo, anula, avisa y vuelve a traer las ventas', async () => {
      const envio = enEspera({ datos: { mensaje: 'Venta anulada' } });
      apiFalsa.usar({ 'POST /ventas/5/anular': envio.manejador });
      const { persona } = await abrirAnulacion();

      expect(screen.getByRole('dialog', { name: '¿Anular la venta de las 10:42?' })).toBeInTheDocument();
      expect(ventana().getByText('2 Llave Yale, 1 Copia de llave.')).toBeInTheDocument();
      expect(ventana().getByText(/Total: \$11\.000/)).toBeInTheDocument();
      expect(ventana().getByText('El stock vuelve y los pagos se descuentan del día. Queda registrado quién la anuló.')).toBeInTheDocument();
      const motivo = ventana().getByLabelText('Motivo');
      expect(motivo).toHaveFocus();

      await persona.click(ventana().getByRole('button', { name: 'Anular Venta' }));
      expect(ventana().getByRole('alert')).toHaveTextContent('Ingresá el motivo.');
      await persona.type(motivo, '   ');
      expect(ventana().queryByRole('alert')).not.toBeInTheDocument();
      await persona.click(ventana().getByRole('button', { name: 'Anular Venta' }));
      expect(ventana().getByRole('alert')).toHaveTextContent('Ingresá el motivo.');
      expect(apiFalsa.llamadasA('POST /ventas/5/anular')).toHaveLength(0);

      await persona.clear(motivo);
      await persona.type(motivo, 'Se equivocó de medio');
      await persona.click(ventana().getByRole('button', { name: 'Anular Venta' }));

      expect(ventana().getByRole('button', { name: 'Anular Venta' })).toBeDisabled();
      expect(apiFalsa.ultima('POST /ventas/5/anular').cuerpo).toEqual({ motivo: 'Se equivocó de medio' });

      envio.soltar();

      expect(await avisos().findByText('Venta anulada')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(diasPedidos()).toEqual([HOY, HOY]));
    });

    it('Enter en el motivo también anula', async () => {
      apiFalsa.usar({ 'POST /ventas/5/anular': { datos: { mensaje: 'Venta anulada' } } });
      const { persona } = await abrirAnulacion();

      await persona.type(ventana().getByLabelText('Motivo'), 'Cliente arrepentido{Enter}');

      expect(await avisos().findByText('Venta anulada')).toBeInTheDocument();
      expect(apiFalsa.llamadasA('POST /ventas/5/anular')).toHaveLength(1);
      expect(apiFalsa.ultima('POST /ventas/5/anular').cuerpo).toEqual({ motivo: 'Cliente arrepentido' });
    });

    it('Enter en el motivo no vuelve a mandar la anulación mientras está en curso', async () => {
      const envio = enEspera({ datos: { mensaje: 'Venta anulada' } });
      apiFalsa.usar({ 'POST /ventas/5/anular': envio.manejador });
      const { persona } = await abrirAnulacion();
      await persona.type(ventana().getByLabelText('Motivo'), 'Cliente arrepentido{Enter}');
      expect(ventana().getByRole('button', { name: 'Anular Venta' })).toBeDisabled();

      await persona.keyboard('{Enter}{Enter}');

      expect(apiFalsa.llamadasA('POST /ventas/5/anular')).toHaveLength(1);
      envio.soltar();
      expect(await avisos().findByText('Venta anulada')).toBeInTheDocument();
      expect(apiFalsa.llamadasA('POST /ventas/5/anular')).toHaveLength(1);
    });

    it('si la API no deja anular, muestra el error en la ventana y deja intentar de nuevo', async () => {
      apiFalsa.usar({ 'POST /ventas/5/anular': { status: 409, datos: { error: 'Esa venta ya está anulada.' } } });
      const { persona } = await abrirAnulacion();

      await persona.type(ventana().getByLabelText('Motivo'), 'Error de carga');
      await persona.click(ventana().getByRole('button', { name: 'Anular Venta' }));

      expect(await ventana().findByRole('alert')).toHaveTextContent('Esa venta ya está anulada.');
      expect(ventana().getByRole('button', { name: 'Anular Venta' })).toBeEnabled();
      expect(diasPedidos()).toEqual([HOY]);

      await persona.type(ventana().getByLabelText('Motivo'), '.');
      expect(ventana().queryByRole('alert')).not.toBeInTheDocument();
    });

    it('No anular o Escape cierran la ventana sin anular, y al volver a abrirla empieza vacía', async () => {
      const { persona } = await abrirAnulacion();
      await persona.click(ventana().getByRole('button', { name: 'Anular Venta' }));
      expect(ventana().getByRole('alert')).toBeInTheDocument();

      await persona.click(ventana().getByRole('button', { name: 'No anular' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await persona.click(within(fila('10:42')).getByRole('button', { name: 'Anular' }));
      expect(ventana().getByLabelText('Motivo')).toHaveValue('');
      expect(ventana().queryByRole('alert')).not.toBeInTheDocument();
      await persona.type(ventana().getByLabelText('Motivo'), 'Me equivoqué');

      await persona.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(apiFalsa.llamadasA('POST /ventas/5/anular')).toHaveLength(0);
    });

    it('el vendedor también ve las ventas del día y puede anular desde la app', async () => {
      const { persona } = renderizarApp({
        ruta: '/ventas',
        usuario: VENDEDOR,
        api: { 'GET /ventas': { datos: DIA_CON_TODO }, 'POST /ventas/6/anular': { datos: { mensaje: 'Venta anulada' } } },
      });
      await screen.findByText('11:15');
      await persona.click(within(fila('11:15')).getByRole('button', { name: 'Anular' }));

      await persona.type(ventana().getByLabelText('Motivo'), 'Pagó con otro medio{Enter}');

      expect(await screen.findByText('Venta anulada')).toBeInTheDocument();
      expect(apiFalsa.ultima('POST /ventas/6/anular').cuerpo).toEqual({ motivo: 'Pagó con otro medio' });
    });
  });
});
