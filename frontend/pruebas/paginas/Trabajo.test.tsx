import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Trabajo } from '../../src/paginas/Trabajo';
import type { TrabajoDetalle } from '../../src/tipos';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { articulo, avisos, trabajoDetalle } from '../ayuda/datos-ventas';
import { renderizarApp, renderizarPagina, ubicacion, VENDEDOR } from '../ayuda/renderizar';

const USUARIOS = [
  { id: 1, nombre: 'Oscar' },
  { id: 2, nombre: 'Vendedor de ejemplo' },
  { id: 3, nombre: 'Agustín' },
];

const CILINDRO = articulo({ id: 20, codigo: 'CI-1', nombre: 'Cilindro', stock: 3 });
const CANDADO = articulo({ id: 21, codigo: 'C-40', nombre: 'Candado 40 mm', stock: null });
const APERTURA = articulo({ id: 22, codigo: 'S-1', nombre: 'Apertura de puerta', tipo: 'Servicio', stock: null });

const PAGO_SENA = { id: 1, fecha: '2025-03-10T13:05:00', medio: 'Transferencia' as const, monto: 5000, cobro: 'Oscar' };

const TRABAJO_5 = trabajoDetalle({
  id: 5,
  descripcion: 'Cambiar cerradura',
  tipo: 'A domicilio',
  estado: 'En curso',
  responsable_id: 3,
  responsable: 'Agustín',
  cliente: 'Ana Pérez',
  telefono: '11 5555-1234',
  direccion: 'Mitre 123',
  dia: '2026-12-28',
  hora: '10:30',
  presupuesto: 15000.5,
  pagado: 5000,
  saldo: 10000.5,
  productos: [{ articulo_id: 20, cantidad: 2, nombre: 'Cilindro', codigo: 'CI-1' }],
  pagos: [PAGO_SENA],
});

async function abrirNuevo(api: Record<string, Manejador> = {}) {
  const r = renderizarPagina(<Trabajo />, {
    ruta: '/trabajos/nuevo',
    api: { 'GET /usuarios/activos': { datos: USUARIOS }, 'GET /articulos/buscar': { datos: [CILINDRO, APERTURA, CANDADO] }, ...api },
  });
  await screen.findByRole('heading', { name: 'Nuevo trabajo' });
  await screen.findByRole('option', { name: 'Agustín' });
  return r;
}

async function abrirTrabajo(t: TrabajoDetalle, api: Record<string, Manejador> = {}) {
  const r = renderizarPagina(<Trabajo />, {
    ruta: `/trabajos/${t.id}`,
    patron: '/trabajos/:id',
    api: { 'GET /usuarios/activos': { datos: USUARIOS }, [`GET /trabajos/${t.id}`]: { datos: t }, ...api },
  });
  await screen.findByRole('heading', { level: 1, name: t.descripcion });
  return r;
}

const campo = (rotulo: string) => screen.getByLabelText(rotulo);
const guardar = () => screen.getByRole('button', { name: 'Guardar' });
const error = () => screen.getByRole('alert');
const pagos = () =>
  Array.from((screen.getByRole('heading', { name: 'Pagos' }).parentElement as HTMLElement).querySelectorAll('p')).map((p) => p.textContent);
const filaProducto = (nombre: string) => within(screen.getByLabelText(`Cantidad de ${nombre}`).parentElement as HTMLElement);
const ventana = () => within(screen.getByRole('dialog'));

async function agregarProducto(persona: UserEvent, busqueda: string, nombre: RegExp) {
  await persona.click(screen.getByRole('button', { name: 'Agregar producto' }));
  await persona.type(screen.getByRole('combobox', { name: 'Buscar producto' }), busqueda);
  await persona.click(within(await screen.findByRole('listbox')).getByRole('option', { name: nombre }));
}

describe('Trabajo', () => {
  describe('nuevo', () => {
    it('arranca vacío, a domicilio y pendiente, con la seña y sin pagos', async () => {
      await abrirNuevo();

      expect(campo('Qué hay que hacer')).toHaveFocus();
      expect(campo('Tipo')).toHaveValue('A domicilio');
      expect(campo('Estado')).toHaveValue('Pendiente');
      expect(campo('Quién lo hace')).toHaveValue('');
      expect(within(campo('Quién lo hace')).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Sin asignar',
        'Oscar',
        'Vendedor de ejemplo',
        'Agustín',
      ]);
      expect(campo('Dirección')).toHaveValue('');
      expect(campo('Seña (si deja)')).toHaveValue('');
      expect(campo('Medio de la seña')).toHaveValue('Efectivo');
      expect(screen.getByText('Se descuentan del stock cuando se entrega el trabajo.')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Pagos' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cancelar trabajo' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', '/trabajos');
      expect(guardar()).toBeEnabled();
    });

    it('guarda el trabajo con todos sus datos, los productos y la seña, avisa y vuelve a Trabajos', async () => {
      const { persona } = await abrirNuevo({
        'POST /trabajos': { status: 201, datos: { id: 12, mensaje: 'Trabajo guardado. Seña cobrada: $5.000. Saldo: $10.000' } },
      });

      await persona.type(campo('Qué hay que hacer'), 'Cambiar cerradura de la puerta');
      await persona.selectOptions(campo('Estado'), 'En curso');
      await persona.selectOptions(campo('Quién lo hace'), 'Agustín');
      await persona.type(campo('Cliente'), 'Ana Pérez');
      await persona.type(campo('Teléfono'), '11 5555-1234');
      await persona.type(campo('Dirección'), 'Mitre 123');
      await persona.type(campo('Día'), '2026-12-28');
      await persona.type(campo('Hora'), '10:30');
      await persona.type(campo('Presupuesto'), '15.000');
      await agregarProducto(persona, 'cil', /Cilindro/);
      await persona.type(campo('Seña (si deja)'), '5000');
      await persona.selectOptions(campo('Medio de la seña'), 'Transferencia');

      await persona.click(guardar());

      expect(await avisos().findByText('Trabajo guardado. Seña cobrada: $5.000. Saldo: $10.000')).toBeInTheDocument();
      expect(ubicacion()).toBe('/trabajos');
      expect(apiFalsa.ultima('POST /trabajos').cuerpo).toEqual({
        descripcion: 'Cambiar cerradura de la puerta',
        tipo: 'A domicilio',
        estado: 'En curso',
        responsable_id: 3,
        cliente: 'Ana Pérez',
        telefono: '11 5555-1234',
        direccion: 'Mitre 123',
        dia: '2026-12-28',
        hora: '10:30',
        presupuesto: 15000,
        productos: [{ articulo_id: 20, cantidad: 1 }],
        sena: [{ medio: 'Transferencia', monto: 5000 }],
      });
    });

    it('con sólo lo que hay que hacer manda lo demás vacío y sin seña, y no deja guardar dos veces', async () => {
      const envio = enEspera({ status: 201, datos: { id: 13, mensaje: 'Trabajo guardado' } });
      const { persona } = await abrirNuevo({ 'POST /trabajos': envio.manejador });
      await persona.type(campo('Qué hay que hacer'), 'Abrir auto');

      await persona.click(guardar());

      expect(guardar()).toBeDisabled();
      const cuerpo = apiFalsa.ultima('POST /trabajos').cuerpo;
      expect(cuerpo).toEqual({
        descripcion: 'Abrir auto',
        tipo: 'A domicilio',
        estado: 'Pendiente',
        responsable_id: null,
        cliente: '',
        telefono: '',
        direccion: '',
        dia: null,
        hora: null,
        presupuesto: null,
        productos: [],
      });
      expect(cuerpo).not.toHaveProperty('sena');

      envio.soltar();

      expect(await avisos().findByText('Trabajo guardado')).toBeInTheDocument();
      expect(ubicacion()).toBe('/trabajos');
    });

    it('en el local no pide la dirección y no la manda aunque se haya escrito', async () => {
      const { persona } = await abrirNuevo({ 'POST /trabajos': { status: 201, datos: { mensaje: 'Trabajo guardado' } } });
      await persona.type(campo('Qué hay que hacer'), 'Copiar llaves');
      await persona.type(campo('Dirección'), 'Mitre 123');

      await persona.selectOptions(campo('Tipo'), 'En el local');

      expect(screen.queryByLabelText('Dirección')).not.toBeInTheDocument();
      await persona.click(guardar());
      await avisos().findByText('Trabajo guardado');
      expect(apiFalsa.ultima('POST /trabajos').cuerpo).toMatchObject({ tipo: 'En el local', direccion: '' });
    });

    it('avisa qué dato falta o no es válido antes de guardar, y el aviso se va al corregir', async () => {
      const { persona } = await abrirNuevo();

      await persona.click(guardar());
      expect(error()).toHaveTextContent('Ingresá qué hay que hacer.');
      await persona.type(campo('Qué hay que hacer'), '   ');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await persona.click(guardar());
      expect(error()).toHaveTextContent('Ingresá qué hay que hacer.');
      await persona.type(campo('Qué hay que hacer'), 'Cambiar cerradura');

      await persona.type(campo('Presupuesto'), 'mucho');
      await persona.click(guardar());
      expect(error()).toHaveTextContent('El presupuesto no es válido.');
      await persona.clear(campo('Presupuesto'));
      await persona.type(campo('Presupuesto'), '0');
      await persona.click(guardar());
      expect(error()).toHaveTextContent('El presupuesto no es válido.');
      await persona.clear(campo('Presupuesto'));

      await persona.type(campo('Seña (si deja)'), 'algo');
      await persona.click(guardar());
      expect(error()).toHaveTextContent('La seña no es válida.');
      await persona.clear(campo('Seña (si deja)'));
      await persona.type(campo('Seña (si deja)'), '-500');
      await persona.click(guardar());
      expect(error()).toHaveTextContent('La seña no es válida.');
      await persona.clear(campo('Seña (si deja)'));

      await agregarProducto(persona, 'cil', /Cilindro/);
      await persona.clear(campo('Cantidad de Cilindro'));
      await persona.type(campo('Cantidad de Cilindro'), '0');
      await persona.click(guardar());
      expect(error()).toHaveTextContent('La cantidad de Cilindro no es válida.');
      await persona.clear(campo('Cantidad de Cilindro'));
      await persona.type(campo('Cantidad de Cilindro'), '1,5');
      await persona.click(guardar());
      expect(error()).toHaveTextContent('La cantidad de Cilindro no es válida.');

      expect(apiFalsa.llamadasA('POST /trabajos')).toHaveLength(0);
    });

    it('muestra el error de la API si no se puede guardar y deja intentar de nuevo', async () => {
      const { persona } = await abrirNuevo({ 'POST /trabajos': { status: 400, datos: { error: 'La hora no es válida.' } } });
      await persona.type(campo('Qué hay que hacer'), 'Cambiar cerradura');

      await persona.click(guardar());

      expect(await screen.findByRole('alert')).toHaveTextContent('La hora no es válida.');
      expect(guardar()).toBeEnabled();
      expect(ubicacion()).toBe('/trabajos/nuevo');
    });

    it('agrega productos con el buscador: sólo productos, con su stock, y sumando si ya estaba', async () => {
      const { persona } = await abrirNuevo({ 'POST /trabajos': { status: 201, datos: { mensaje: 'Trabajo guardado' } } });
      await persona.type(campo('Qué hay que hacer'), 'Cambiar cerradura');

      await persona.click(screen.getByRole('button', { name: 'Agregar producto' }));
      expect(screen.queryByRole('button', { name: 'Agregar producto' })).not.toBeInTheDocument();
      const buscador = screen.getByRole('combobox', { name: 'Buscar producto' });
      expect(buscador).toHaveFocus();
      await persona.type(buscador, 'c');
      const opciones = within(await screen.findByRole('listbox')).getAllByRole('option');
      // Los servicios no se ofrecen; sin control de stock no se muestra nada al lado.
      expect(opciones.map((o) => o.textContent)).toEqual(['CI-1 · CilindroStock 3', 'C-40 · Candado 40 mm']);
      await persona.click(opciones[0]!);

      expect(campo('Cantidad de Cilindro')).toHaveValue('1');
      expect(screen.queryByRole('combobox', { name: 'Buscar producto' })).not.toBeInTheDocument();

      await agregarProducto(persona, 'cil', /Cilindro/);
      expect(campo('Cantidad de Cilindro')).toHaveValue('2');
      expect(screen.getAllByLabelText(/^Cantidad de/)).toHaveLength(1);

      // Si la cantidad escrita no es un número, al volver a agregarlo queda en uno.
      await persona.clear(campo('Cantidad de Cilindro'));
      await persona.type(campo('Cantidad de Cilindro'), 'x');
      await agregarProducto(persona, 'cil', /Cilindro/);
      expect(campo('Cantidad de Cilindro')).toHaveValue('1');

      await agregarProducto(persona, 'can', /Candado 40 mm/);
      expect(screen.getAllByLabelText(/^Cantidad de/)).toHaveLength(2);
      expect(campo('Cantidad de Candado 40 mm')).toHaveValue('1');

      // Con varios productos, sumar o cambiar uno no toca los demás.
      await agregarProducto(persona, 'cil', /Cilindro/);
      expect(campo('Cantidad de Cilindro')).toHaveValue('2');
      expect(campo('Cantidad de Candado 40 mm')).toHaveValue('1');
      await persona.clear(campo('Cantidad de Candado 40 mm'));
      await persona.type(campo('Cantidad de Candado 40 mm'), '3');
      expect(campo('Cantidad de Cilindro')).toHaveValue('2');

      await persona.click(filaProducto('Cilindro').getByRole('button', { name: 'Quitar' }));
      expect(screen.queryByLabelText('Cantidad de Cilindro')).not.toBeInTheDocument();
      expect(campo('Cantidad de Candado 40 mm')).toHaveValue('3');

      await persona.click(guardar());

      await avisos().findByText('Trabajo guardado');
      expect(apiFalsa.ultima('POST /trabajos').cuerpo).toMatchObject({ productos: [{ articulo_id: 21, cantidad: 3 }] });
    });

    it('el vendedor también puede crear trabajos desde la app', async () => {
      const { persona } = renderizarApp({
        ruta: '/trabajos/nuevo',
        usuario: VENDEDOR,
        api: {
          'GET /usuarios/activos': { datos: USUARIOS },
          'POST /trabajos': { status: 201, datos: { mensaje: 'Trabajo guardado' } },
          'GET /trabajos': { datos: [] },
        },
      });
      await persona.type(await screen.findByLabelText('Qué hay que hacer'), 'Abrir auto');

      await persona.click(guardar());

      expect(await screen.findByText('Trabajo guardado')).toBeInTheDocument();
      expect(apiFalsa.ultima('POST /trabajos').cuerpo).toMatchObject({ descripcion: 'Abrir auto' });
    });
  });

  describe('existente', () => {
    it('mientras carga muestra Cargando… y después el formulario con los datos del trabajo, sin la seña', async () => {
      const respuesta = enEspera({ datos: TRABAJO_5 });
      renderizarPagina(<Trabajo />, {
        ruta: '/trabajos/5',
        patron: '/trabajos/:id',
        api: { 'GET /usuarios/activos': { datos: USUARIOS }, 'GET /trabajos/5': respuesta.manejador },
      });
      expect(await screen.findByText('Cargando…')).toBeInTheDocument();

      respuesta.soltar();

      expect(await screen.findByRole('heading', { level: 1, name: 'Cambiar cerradura' })).toBeInTheDocument();
      expect(campo('Tipo')).toHaveValue('A domicilio');
      expect(campo('Estado')).toHaveValue('En curso');
      expect(campo('Quién lo hace')).toHaveValue('3');
      expect(campo('Qué hay que hacer')).toHaveValue('Cambiar cerradura');
      expect(campo('Cliente')).toHaveValue('Ana Pérez');
      expect(campo('Teléfono')).toHaveValue('11 5555-1234');
      expect(campo('Dirección')).toHaveValue('Mitre 123');
      expect(campo('Día')).toHaveValue('2026-12-28');
      expect(campo('Hora')).toHaveValue('10:30');
      expect(campo('Presupuesto')).toHaveValue('15000,5');
      expect(campo('Cantidad de Cilindro')).toHaveValue('2');
      expect(screen.queryByLabelText('Seña (si deja)')).not.toBeInTheDocument();
      expect(screen.queryByText('CANCELADO')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancelar trabajo' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', '/trabajos');
    });

    it('muestra los pagos, el saldo y el enlace para cobrar lo que falta', async () => {
      const { persona } = await abrirTrabajo(TRABAJO_5);

      expect(pagos()).toEqual(['Seña: $5.000 en Transferencia · 10/03/2025, 13:05 · Oscar']);
      expect(screen.getByText('Saldo: $10.001')).toBeInTheDocument();

      await persona.click(screen.getByRole('link', { name: 'Registrar Pago' }));

      expect(ubicacion()).toBe('/pagos?trabajo=5');
    });

    it('distingue la seña de los pagos siguientes y, pagado del todo, no ofrece cobrar', async () => {
      await abrirTrabajo(
        trabajoDetalle({
          id: 8,
          presupuesto: 10000,
          pagado: 10000,
          saldo: 0,
          pagos: [PAGO_SENA, { id: 2, fecha: '2025-03-12T09:00:00', medio: 'Efectivo', monto: 5000, cobro: 'Vendedor de ejemplo' }],
        }),
      );

      expect(pagos()).toEqual([
        'Seña: $5.000 en Transferencia · 10/03/2025, 13:05 · Oscar',
        'Pago: $5.000 en Efectivo · 12/03/2025, 09:00 · Vendedor de ejemplo',
      ]);
      expect(screen.getByText('Saldo: $0')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Registrar Pago' })).not.toBeInTheDocument();
    });

    it('un pago que cubre todo el presupuesto no es una seña', async () => {
      await abrirTrabajo(trabajoDetalle({ id: 8, presupuesto: 5000, pagado: 5000, saldo: 0, pagos: [PAGO_SENA] }));

      expect(pagos()).toEqual(['Pago: $5.000 en Transferencia · 10/03/2025, 13:05 · Oscar']);
    });

    it('sin presupuesto no hay saldo, y un pago no se toma como seña', async () => {
      await abrirTrabajo(trabajoDetalle({ id: 8, presupuesto: null, pagado: 5000, saldo: null, pagos: [PAGO_SENA] }));

      expect(campo('Presupuesto')).toHaveValue('');
      expect(pagos()).toEqual(['Pago: $5.000 en Transferencia · 10/03/2025, 13:05 · Oscar']);
      expect(screen.queryByText(/Saldo:/)).not.toBeInTheDocument();
    });

    it('sin pagos dice que todavía no pagó nada', async () => {
      await abrirTrabajo(trabajoDetalle({ id: 8, pagos: [], pagado: 0, saldo: 10000 }));

      expect(pagos()).toEqual(['Todavía no pagó nada.']);
      expect(screen.getByText('Saldo: $10.000')).toBeInTheDocument();
    });

    it('si quien lo hacía ya no está activo, igual aparece elegido', async () => {
      await abrirTrabajo(trabajoDetalle({ id: 8, responsable_id: 9, responsable: 'Juan' }));

      expect(campo('Quién lo hace')).toHaveValue('9');
      expect(within(campo('Quién lo hace')).getByRole('option', { name: 'Juan', selected: true })).toBeInTheDocument();
    });

    it('guarda los cambios con PUT, sin seña, avisa y vuelve a Trabajos', async () => {
      const { persona } = await abrirTrabajo(TRABAJO_5, { 'PUT /trabajos/5': { datos: { id: 5, mensaje: 'Trabajo entregado' } } });

      await persona.selectOptions(campo('Estado'), 'Entregado');
      await persona.click(guardar());

      expect(await avisos().findByText('Trabajo entregado')).toBeInTheDocument();
      expect(ubicacion()).toBe('/trabajos');
      const cuerpo = apiFalsa.ultima('PUT /trabajos/5').cuerpo;
      expect(cuerpo).toEqual({
        descripcion: 'Cambiar cerradura',
        tipo: 'A domicilio',
        estado: 'Entregado',
        responsable_id: 3,
        cliente: 'Ana Pérez',
        telefono: '11 5555-1234',
        direccion: 'Mitre 123',
        dia: '2026-12-28',
        hora: '10:30',
        presupuesto: 15000.5,
        productos: [{ articulo_id: 20, cantidad: 2 }],
      });
      expect(cuerpo).not.toHaveProperty('sena');
    });

    it('un trabajo cancelado se ve pero ya no se puede modificar', async () => {
      await abrirTrabajo(
        trabajoDetalle({
          id: 6,
          estado: 'Cancelado',
          cancelado: true,
          presupuesto: 10000,
          pagado: 0,
          saldo: 10000,
          pagos: [PAGO_SENA, { ...PAGO_SENA, id: 2, monto: -5000 }],
        }),
      );

      expect(screen.getByText('CANCELADO')).toBeInTheDocument();
      expect(screen.getByText('Este trabajo está cancelado: ya no se puede modificar.')).toBeInTheDocument();
      expect(campo('Qué hay que hacer')).toBeDisabled();
      expect(campo('Estado')).toBeDisabled();
      expect(campo('Estado')).toHaveValue('Pendiente');
      expect(screen.getByRole('button', { name: 'Agregar producto' })).toBeDisabled();
      expect(pagos()).toEqual([
        'Seña: $5.000 en Transferencia · 10/03/2025, 13:05 · Oscar',
        'Devolución: -$5.000 en Transferencia · 10/03/2025, 13:05 · Oscar',
      ]);
      expect(screen.queryByText(/Saldo:/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cancelar trabajo' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/trabajos');
    });

    it('si no se puede traer el trabajo muestra el error y deja probar de nuevo', async () => {
      let pedidos = 0;
      const { persona } = renderizarPagina(<Trabajo />, {
        ruta: '/trabajos/5',
        patron: '/trabajos/:id',
        api: {
          'GET /usuarios/activos': { datos: USUARIOS },
          'GET /trabajos/5': () => (++pedidos === 1 ? { status: 404, datos: { error: 'Ese trabajo no existe.' } } : { datos: TRABAJO_5 }),
        },
      });

      expect(await screen.findByRole('alert')).toHaveTextContent('Ese trabajo no existe.');
      expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();

      await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

      expect(await screen.findByRole('heading', { level: 1, name: 'Cambiar cerradura' })).toBeInTheDocument();
    });
  });

  describe('cancelar el trabajo', () => {
    it('avisa que hay que devolver lo pagado y que los productos vuelven al stock, cancela y vuelve a Trabajos', async () => {
      const entregado = { ...TRABAJO_5, estado: 'Entregado' as const };
      const { persona } = await abrirTrabajo(entregado, {
        'POST /trabajos/5/cancelar': { datos: { devolver: 5000, mensaje: 'Trabajo cancelado. Hay que devolver $5.000 de seña.' } },
      });

      await persona.click(screen.getByRole('button', { name: 'Cancelar trabajo' }));

      expect(screen.getByRole('dialog', { name: '¿Cancelar el trabajo?' })).toBeInTheDocument();
      expect(ventana().getByText('Cambiar cerradura · Ana Pérez')).toBeInTheDocument();
      expect(ventana().getByText('Pagó $5.000: hay que devolvérselo y queda registrado.')).toBeInTheDocument();
      expect(ventana().getByText('Los productos que se usaron vuelven al stock.')).toBeInTheDocument();
      expect(ventana().getByRole('button', { name: 'No cancelar' })).toHaveFocus();

      await persona.click(ventana().getByRole('button', { name: 'Cancelar trabajo' }));

      expect(await avisos().findByText('Trabajo cancelado. Hay que devolver $5.000 de seña.')).toBeInTheDocument();
      expect(ubicacion()).toBe('/trabajos');
      expect(apiFalsa.llamadasA('POST /trabajos/5/cancelar')).toHaveLength(1);
    });

    it('sin pagos ni productos entregados sólo pregunta, y No cancelar cierra sin cancelar', async () => {
      const { persona } = await abrirTrabajo(trabajoDetalle({ id: 8, descripcion: 'Abrir auto', cliente: '', estado: 'Pendiente', pagado: 0 }));

      await persona.click(screen.getByRole('button', { name: 'Cancelar trabajo' }));

      expect(ventana().getByText('Abrir auto')).toBeInTheDocument();
      expect(ventana().queryByText(/Pagó/)).not.toBeInTheDocument();
      expect(ventana().queryByText(/vuelven al stock/)).not.toBeInTheDocument();

      await persona.click(ventana().getByRole('button', { name: 'No cancelar' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(apiFalsa.llamadasA('POST /trabajos/8/cancelar')).toHaveLength(0);
    });

    it('si la API no deja cancelar, cierra la pregunta, avisa el error y se queda en el trabajo', async () => {
      const { persona } = await abrirTrabajo(TRABAJO_5, {
        'POST /trabajos/5/cancelar': { status: 409, datos: { error: 'Ese trabajo ya está cancelado.' } },
      });
      await persona.click(screen.getByRole('button', { name: 'Cancelar trabajo' }));

      await persona.click(ventana().getByRole('button', { name: 'Cancelar trabajo' }));

      expect(await avisos().findByText('Ese trabajo ya está cancelado.')).toHaveClass('mensaje-error');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(ubicacion()).toBe('/trabajos/5');
      expect(guardar()).toBeEnabled();
    });
  });
});
