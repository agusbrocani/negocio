import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { hoyISO, sumarDias } from '../../src/formato';
import { Trabajos } from '../../src/paginas/Trabajos';
import type { Trabajo } from '../../src/tipos';
import { enEspera, type Manejador } from '../ayuda/api-falsa';
import { trabajo } from '../ayuda/datos-ventas';
import { renderizarApp, renderizarPagina, ubicacion, VENDEDOR } from '../ayuda/renderizar';

const HOY = hoyISO();

async function abrir(manejador: Manejador) {
  const r = renderizarPagina(<Trabajos />, { ruta: '/trabajos', api: { 'GET /trabajos': manejador } });
  await screen.findByRole('heading', { name: 'Trabajos' });
  return r;
}

async function abrirCon(lista: Trabajo[]) {
  const r = await abrir({ datos: lista });
  await screen.findByRole('region', { name: 'Pendiente' });
  return r;
}

const columna = (estado: string) => within(screen.getByRole('region', { name: estado }));
// La ficha de un trabajo, buscada por lo que hay que hacer.
const ficha = (descripcion: string) => within(screen.getByRole('link', { name: descripcion }).closest('article') as HTMLElement);
const datosDe = (descripcion: string) =>
  Array.from((screen.getByRole('link', { name: descripcion }).closest('article') as HTMLElement).querySelectorAll('.dato')).map(
    (d) => d.textContent,
  );

describe('Trabajos', () => {
  it('mientras carga muestra Cargando… y después una columna por estado con la cantidad de trabajos', async () => {
    const respuesta = enEspera({
      datos: [
        trabajo({ id: 1, descripcion: 'Cambiar cerradura', estado: 'Pendiente' }),
        trabajo({ id: 2, descripcion: 'Abrir auto', estado: 'Pendiente' }),
        trabajo({ id: 3, descripcion: 'Copiar llaves', estado: 'Listo', tipo: 'En el local' }),
        // Los cancelados no van en ninguna columna.
        trabajo({ id: 4, descripcion: 'Trabajo cancelado', estado: 'Cancelado' }),
      ],
    });
    await abrir(respuesta.manejador);
    expect(screen.getByText('Cargando…')).toBeInTheDocument();

    respuesta.soltar();

    await screen.findByRole('region', { name: 'Pendiente' });
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
    const titulos = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titulos).toEqual(['Pendiente', 'En curso', 'Listo', 'Entregado']);
    expect(columna('Pendiente').getByText('2')).toBeInTheDocument();
    expect(columna('Pendiente').getAllByRole('article')).toHaveLength(2);
    expect(columna('En curso').getByText('0')).toBeInTheDocument();
    expect(columna('En curso').getByText('Nada por ahora.')).toBeInTheDocument();
    expect(columna('Listo').getByRole('link', { name: 'Copiar llaves' })).toBeInTheDocument();
    expect(columna('Entregado').getByText('Nada por ahora.')).toBeInTheDocument();
    expect(screen.queryByText('Trabajo cancelado')).not.toBeInTheDocument();
  });

  it('cada ficha muestra el cliente, dónde se hace, cuándo y quién se ocupa', async () => {
    await abrirCon([
      trabajo({ id: 1, descripcion: 'Cambiar cerradura', cliente: 'Ana Pérez', direccion: 'Mitre 123', dia: HOY, hora: '15:00', responsable: 'Agustín', responsable_id: 3 }),
      trabajo({ id: 2, descripcion: 'Abrir auto', cliente: '', direccion: '', dia: sumarDias(HOY, 1), hora: null }),
      trabajo({ id: 3, descripcion: 'Copiar llaves', tipo: 'En el local', dia: null, hora: '10:00', responsable: 'Vendedor', responsable_id: 2 }),
    ]);

    expect(ficha('Cambiar cerradura').getByText('Ana Pérez')).toBeInTheDocument();
    expect(datosDe('Cambiar cerradura')).toEqual(['Mitre 123', 'Hoy, 15:00', 'Va Agustín']);
    // Sin dirección cargada dice "A domicilio"; sin cliente no se muestra nada.
    expect(datosDe('Abrir auto')).toEqual(['A domicilio', 'Mañana', 'Sin asignar']);
    expect(ficha('Abrir auto').queryByText('Ana Pérez')).not.toBeInTheDocument();
    expect(datosDe('Copiar llaves')).toEqual(['En el local', 'Sin día, 10:00', 'La hace Vendedor']);
  });

  it('dice quién se ocupa según el estado y el tipo de trabajo', async () => {
    const r = { responsable: 'Agustín', responsable_id: 3 };
    await abrirCon([
      trabajo({ id: 1, descripcion: 'Pendiente en el local', estado: 'Pendiente', tipo: 'En el local', ...r }),
      trabajo({ id: 2, descripcion: 'En curso a domicilio', estado: 'En curso', tipo: 'A domicilio', ...r }),
      trabajo({ id: 3, descripcion: 'Listo a domicilio', estado: 'Listo', tipo: 'A domicilio', ...r }),
      trabajo({ id: 4, descripcion: 'Entregado a domicilio', estado: 'Entregado', tipo: 'A domicilio', ...r }),
      trabajo({ id: 5, descripcion: 'Entregado en el local', estado: 'Entregado', tipo: 'En el local', ...r }),
    ]);

    expect(datosDe('Pendiente en el local')[2]).toBe('La hace Agustín');
    expect(datosDe('En curso a domicilio')[2]).toBe('La hace Agustín');
    expect(datosDe('Listo a domicilio')[2]).toBe('La hizo Agustín');
    expect(datosDe('Entregado a domicilio')[2]).toBe('Fue Agustín');
    expect(datosDe('Entregado en el local')[2]).toBe('La hizo Agustín');
  });

  it('dice cuándo se entregó o cuándo lo retiran según el estado', async () => {
    await abrirCon([
      trabajo({ id: 1, descripcion: 'Entregado hoy', estado: 'Entregado', entregado_en: new Date().toISOString(), dia: '2025-03-10' }),
      trabajo({ id: 2, descripcion: 'Entregado sin fecha', estado: 'Entregado', entregado_en: null, dia: '2025-03-10', hora: '09:00' }),
      trabajo({ id: 3, descripcion: 'Listo para hoy', estado: 'Listo', tipo: 'En el local', dia: HOY, hora: '18:00' }),
      trabajo({ id: 4, descripcion: 'Listo sin día', estado: 'Listo', tipo: 'En el local', dia: null }),
      trabajo({ id: 5, descripcion: 'Listo a domicilio', estado: 'Listo', tipo: 'A domicilio', dia: null }),
    ]);

    expect(datosDe('Entregado hoy')[1]).toBe('Entregado hoy');
    expect(datosDe('Entregado sin fecha')[1]).toBe('10/03/2025, 09:00');
    expect(datosDe('Listo para hoy')[1]).toBe('Retira hoy, 18:00');
    expect(datosDe('Listo sin día')[1]).toBe('Listo para retirar');
    expect(datosDe('Listo a domicilio')[1]).toBe('Sin día');
  });

  it('muestra lo que debe cada trabajo con el botón para cobrarlo, o si está pagado o sin presupuesto', async () => {
    const { persona } = await abrirCon([
      trabajo({ id: 1, descripcion: 'Debe plata', presupuesto: 10000, pagado: 2500, saldo: 7500 }),
      trabajo({ id: 2, descripcion: 'Pagado', presupuesto: 10000, pagado: 10000, saldo: 0 }),
      trabajo({ id: 3, descripcion: 'Sin presupuesto', presupuesto: null, saldo: null }),
    ]);

    expect(ficha('Debe plata').getByText('Debe $7.500')).toBeInTheDocument();
    expect(ficha('Pagado').getByText('Pagado', { selector: '.etiqueta' })).toBeInTheDocument();
    expect(ficha('Pagado').queryByRole('link', { name: 'Cobrar' })).not.toBeInTheDocument();
    expect(ficha('Sin presupuesto').getByText('Sin presupuesto', { selector: '.nota' })).toBeInTheDocument();
    expect(ficha('Sin presupuesto').queryByRole('link', { name: 'Cobrar' })).not.toBeInTheDocument();

    await persona.click(ficha('Debe plata').getByRole('link', { name: 'Cobrar' }));

    expect(ubicacion()).toBe('/pagos?trabajo=1');
  });

  it('tocar un trabajo abre su ficha para editarlo', async () => {
    const { persona } = await abrirCon([trabajo({ id: 7, descripcion: 'Cambiar cerradura' })]);

    await persona.click(screen.getByRole('link', { name: 'Cambiar cerradura' }));

    expect(ubicacion()).toBe('/trabajos/7');
  });

  it('lleva a crear un trabajo nuevo y a Registrar Pago', async () => {
    const { persona } = await abrirCon([]);
    expect(screen.getByRole('link', { name: 'Registrar Pago' })).toHaveAttribute('href', '/pagos');

    await persona.click(screen.getByRole('link', { name: 'Nuevo trabajo' }));

    expect(ubicacion()).toBe('/trabajos/nuevo');
  });

  it('si no se pueden traer los trabajos muestra el error y deja probar de nuevo', async () => {
    let pedidos = 0;
    const { persona } = await abrir(() =>
      ++pedidos === 1 ? { status: 503, texto: '<html>Bad gateway</html>' } : { datos: [trabajo({ descripcion: 'Cambiar cerradura' })] },
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo conectar con el servidor/);
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();

    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    expect(await screen.findByRole('link', { name: 'Cambiar cerradura' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('el vendedor también ve el tablero de trabajos desde la app', async () => {
    renderizarApp({ ruta: '/trabajos', usuario: VENDEDOR, api: { 'GET /trabajos': { datos: [trabajo({ descripcion: 'Cambiar cerradura' })] } } });

    expect(await screen.findByRole('link', { name: 'Cambiar cerradura' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nuevo trabajo' })).toBeInTheDocument();
  });
});
