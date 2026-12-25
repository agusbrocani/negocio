import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ListaPrecios } from '../../src/paginas/ListaPrecios';
import type { CambioImportado, FilaNoUsada } from '../../src/tipos';
import { apiFalsa, enEspera, type Manejador } from '../ayuda/api-falsa';
import { filasDe, fijarHoy, NULO, proveedor } from '../ayuda/datos-admin';
import { renderizarPagina } from '../ayuda/renderizar';

// Yale recuerda las columnas de su última lista; Trabex todavía no.
const YALE = proveedor({ id: 1, nombre: 'Yale', ganancia: 40, columnas: { codigo: 'Código Yale', descripcion: 'Descripción', costo: 'Precio final' } });
const TRABEX = proveedor({ id: 2, nombre: 'Trabex' });
const VIEJO = proveedor({ id: 3, nombre: 'Cerraduras Viejas', activo: false });
const PROVEEDORES = [YALE, TRABEX, VIEJO];

const COLUMNAS = {
  columnas: ['Artículo', 'Código Yale', 'Descripción', 'Costo', 'Precio final'],
  filas: 12,
  muestra: [
    ['1', 'Y-100', 'Llave Yale 100', '1.000', '1.200'],
    ['2', 'Y-200', 'Cerradura Yale', '20.000', '24.000'],
  ],
};

const LLAVE: CambioImportado = { articulo_id: 1, nombre: 'Llave Yale 100', codigo: 'Y-100', costo_antes: 900, costo_despues: 1200, precio_antes: 1260, precio_despues: 1680 };
const CERRADURA: CambioImportado = {
  articulo_id: 2,
  nombre: 'Cerradura Yale',
  codigo: 'Y-200',
  costo_antes: null,
  costo_despues: 24000,
  precio_antes: null,
  precio_despues: null,
};
const NO_USADA: FilaNoUsada = { fila: 7, codigo: 'Y-999', descripcion: 'Llave rara', motivo: 'No está en el catálogo' };
const ULTIMA = { id: 9, fecha: '2026-12-24T09:30:00', archivo: 'lista-yale.xlsx', cambios: [LLAVE, CERRADURA], no_usados: 1, proveedor: 'Yale', quien: 'Oscar' };

const excel = (nombre = 'lista-yale.xlsx') => new File(['planilla'], nombre, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

function mostrar(api: Record<string, Manejador> = {}) {
  return renderizarPagina(<ListaPrecios />, {
    ruta: '/lista-precios',
    api: { 'GET /proveedores': { datos: PROVEEDORES }, 'GET /importaciones/ultima': NULO, 'POST /importaciones/columnas': { datos: COLUMNAS }, ...api },
  });
}

// Muestra la pantalla y espera a que lleguen los proveedores.
async function abrir(api?: Record<string, Manejador>) {
  const r = mostrar(api);
  await screen.findByRole('heading', { name: 'Importar Lista de Precios' });
  return r;
}

const archivo = () => screen.getByLabelText('Archivo Excel') as HTMLInputElement;

// Cada pedido recibe la siguiente respuesta en espera.
function enOrden(...esperas: ReturnType<typeof enEspera>[]): Manejador {
  let i = 0;
  return () => esperas[i++]!.manejador();
}

// Suelta una respuesta que la pantalla tiene que descartar y le da tiempo a llegar: no hay nada en pantalla para esperar.
async function soltarYEsperar(espera: ReturnType<typeof enEspera>) {
  espera.soltar();
  await act(() => new Promise((r) => setTimeout(r, 50)));
}
const botonImportar = () => screen.getByRole('button', { name: 'Importar Lista de Precios' });
const tarjeta = (titulo: string) => screen.getByRole('heading', { name: titulo }).closest('.tarjeta') as HTMLElement;
const columnasElegidas = () => ({
  codigo: (screen.getByLabelText('Columna del código') as HTMLSelectElement).selectedOptions[0]!.textContent,
  descripcion: (screen.getByLabelText('Columna de la descripción') as HTMLSelectElement).selectedOptions[0]!.textContent,
  costo: (screen.getByLabelText('Columna del costo') as HTMLSelectElement).selectedOptions[0]!.textContent,
});
const formulario = () => Object.fromEntries(apiFalsa.ultima('POST /importaciones').formulario!.entries());

describe('Importar Lista de Precios', () => {
  beforeEach(() => fijarHoy());
  afterEach(() => vi.useRealTimers());

  describe('proveedores', () => {
    it('muestra "Cargando…" mientras trae los proveedores', async () => {
      const espera = enEspera({ datos: PROVEEDORES });
      mostrar({ 'GET /proveedores': espera.manejador });

      expect(await screen.findByText('Cargando…')).toBeInTheDocument();
      espera.soltar();
      expect(await screen.findByRole('heading', { name: 'Importar Lista de Precios' })).toBeInTheDocument();
      expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
    });

    it('muestra el error si no puede traer los proveedores y los vuelve a pedir con "Probar de nuevo"', async () => {
      const { persona } = mostrar({ 'GET /proveedores': { red: true } });

      expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.');
      apiFalsa.usar({ 'GET /proveedores': { datos: PROVEEDORES } });
      await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

      expect(await screen.findByRole('heading', { name: 'Importar Lista de Precios' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('pide cargar un proveedor primero si no hay ninguno activo', async () => {
      await abrir({ 'GET /proveedores': { datos: [VIEJO] } });

      expect(screen.getByText('Primero hay que cargar un proveedor.')).toBeInTheDocument();
      expect(screen.queryByLabelText('Archivo Excel')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Importar Lista de Precios' })).not.toBeInTheDocument();
    });

    it('ofrece sólo los proveedores activos, con su ganancia, y elige el primero', async () => {
      await abrir();

      const select = screen.getByLabelText('Proveedor');
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Yale (ganancia 40 %)', 'Trabex']);
      await waitFor(() => expect(select).toHaveDisplayValue('Yale (ganancia 40 %)'));
      expect(archivo()).toHaveAttribute('accept', '.xlsx,.xls,.ods,.csv');
      expect(botonImportar()).toBeDisabled();
      expect(screen.queryByLabelText('Columna del código')).not.toBeInTheDocument();
    });
  });

  describe('leer el archivo', () => {
    it('lee el archivo, usa las columnas que recuerda el proveedor y muestra las primeras filas', async () => {
      const espera = enEspera({ datos: COLUMNAS });
      const { persona } = await abrir({ 'POST /importaciones/columnas': espera.manejador });
      const elegido = excel();

      await persona.upload(archivo(), elegido);

      expect(screen.getByText('Leyendo el archivo…')).toBeInTheDocument();
      expect(botonImportar()).toBeDisabled();
      expect(apiFalsa.ultima('POST /importaciones/columnas').formulario!.get('archivo')).toBe(elegido);
      espera.soltar();

      expect(await screen.findByLabelText('Columna del código')).toBeInTheDocument();
      expect(screen.queryByText('Leyendo el archivo…')).not.toBeInTheDocument();
      expect(columnasElegidas()).toEqual({ codigo: 'Código Yale', descripcion: 'Descripción', costo: 'Precio final' });
      expect(within(screen.getByLabelText('Columna del código')).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Elegí',
        'Artículo',
        'Código Yale',
        'Descripción',
        'Costo',
        'Precio final',
      ]);
      expect(screen.getByText(/El archivo tiene 12 filas\./)).toBeInTheDocument();
      const muestra = screen.getByRole('table', { name: 'Primeras filas del archivo' });
      expect(within(muestra).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(COLUMNAS.columnas);
      expect(filasDe(muestra)).toEqual(COLUMNAS.muestra);
      expect(botonImportar()).toBeEnabled();
    });

    it('si el proveedor no tiene columnas recordadas, las adivina por el encabezado', async () => {
      const { persona } = await abrir();
      await persona.selectOptions(screen.getByLabelText('Proveedor'), 'Trabex');

      await persona.upload(archivo(), excel());

      await screen.findByLabelText('Columna del código');
      expect(columnasElegidas()).toEqual({ codigo: 'Artículo', descripcion: 'Descripción', costo: 'Costo' });
    });

    it('si las columnas recordadas no están en el archivo, las adivina', async () => {
      const { persona } = await abrir({
        'POST /importaciones/columnas': { datos: { columnas: ['Rubro', 'CÓDIGO', 'Detalle', 'Neto'], filas: 1, muestra: [['Llaves', 'Y-100', 'Llave Yale 100', '1200']] } },
      });

      await persona.upload(archivo(), excel());

      await screen.findByLabelText('Columna del código');
      expect(columnasElegidas()).toEqual({ codigo: 'CÓDIGO', descripcion: 'Detalle', costo: 'Neto' });
      expect(screen.getByText(/El archivo tiene 1 fila\./)).toBeInTheDocument();
    });

    it('si el archivo no tiene filas con datos, no muestra la muestra', async () => {
      const { persona } = await abrir({ 'POST /importaciones/columnas': { datos: { columnas: ['Código', 'Descripción', 'Costo'], filas: 0, muestra: [] } } });

      await persona.upload(archivo(), excel());

      expect(await screen.findByText(/El archivo tiene 0 filas\./)).toBeInTheDocument();
      expect(screen.queryByRole('table', { name: 'Primeras filas del archivo' })).not.toBeInTheDocument();
    });

    it('al cambiar de proveedor vuelve a elegir las columnas según ese proveedor', async () => {
      const { persona } = await abrir();
      await persona.upload(archivo(), excel());
      await screen.findByLabelText('Columna del código');
      expect(columnasElegidas()).toEqual({ codigo: 'Código Yale', descripcion: 'Descripción', costo: 'Precio final' });

      await persona.selectOptions(screen.getByLabelText('Proveedor'), 'Trabex');
      expect(columnasElegidas()).toEqual({ codigo: 'Artículo', descripcion: 'Descripción', costo: 'Costo' });

      await persona.selectOptions(screen.getByLabelText('Proveedor'), 'Yale (ganancia 40 %)');
      expect(columnasElegidas()).toEqual({ codigo: 'Código Yale', descripcion: 'Descripción', costo: 'Precio final' });
    });

    it('muestra el error si el archivo no se puede leer', async () => {
      const { persona } = await abrir({ 'POST /importaciones/columnas': { status: 400, datos: { error: 'No se pudo leer el archivo. Tiene que ser un Excel.' } } });

      await persona.upload(archivo(), excel('fotos.csv'));

      expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer el archivo. Tiene que ser un Excel.');
      expect(screen.queryByText('Leyendo el archivo…')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Columna del código')).not.toBeInTheDocument();
      expect(botonImportar()).toBeDisabled();
    });

    it('al elegir otro archivo saca el error anterior, y al sacarlo saca las columnas sin pedir nada', async () => {
      const { persona } = await abrir({ 'POST /importaciones/columnas': { status: 400, datos: { error: 'No se pudo leer el archivo. Tiene que ser un Excel.' } } });
      await persona.upload(archivo(), excel('fotos.xlsx'));
      await screen.findByRole('alert');

      apiFalsa.usar({ 'POST /importaciones/columnas': { datos: COLUMNAS } });
      await persona.upload(archivo(), excel());
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(await screen.findByLabelText('Columna del código')).toBeInTheDocument();

      await persona.upload(archivo(), []);

      expect(screen.queryByLabelText('Columna del código')).not.toBeInTheDocument();
      expect(screen.queryByText('Leyendo el archivo…')).not.toBeInTheDocument();
      expect(botonImportar()).toBeDisabled();
      expect(apiFalsa.llamadasA('POST /importaciones/columnas')).toHaveLength(2);
    });

    it('si se saca el archivo mientras se lee, descarta las columnas que llegan tarde', async () => {
      const espera = enEspera({ datos: COLUMNAS });
      const { persona } = await abrir({ 'POST /importaciones/columnas': espera.manejador });
      await persona.upload(archivo(), excel());
      expect(screen.getByText('Leyendo el archivo…')).toBeInTheDocument();

      await persona.upload(archivo(), []);
      expect(screen.queryByText('Leyendo el archivo…')).not.toBeInTheDocument();
      await soltarYEsperar(espera);

      expect(screen.queryByLabelText('Columna del código')).not.toBeInTheDocument();
      expect(botonImportar()).toBeDisabled();
    });

    it('si se elige otro archivo mientras se lee, usa sólo las columnas del último aunque las del primero lleguen después', async () => {
      const primero = enEspera({ datos: { columnas: ['Cód', 'Detalle', 'Neto'], filas: 1, muestra: [['V-1', 'Vieja', '10']] } });
      const segundo = enEspera({ datos: COLUMNAS });
      const { persona } = await abrir({ 'POST /importaciones/columnas': enOrden(primero, segundo) });
      await persona.upload(archivo(), excel('lista-vieja.xlsx'));
      await persona.upload(archivo(), excel());

      segundo.soltar();
      expect(await screen.findByText('Llave Yale 100')).toBeInTheDocument();
      await soltarYEsperar(primero);

      expect(screen.queryByText('Vieja')).not.toBeInTheDocument();
      expect(columnasElegidas()).toEqual({ codigo: 'Código Yale', descripcion: 'Descripción', costo: 'Precio final' });
    });

    it('si el primer archivo da error después de elegir otro, no muestra ese error y sigue leyendo el último', async () => {
      const primero = enEspera({ status: 400, datos: { error: 'No se pudo leer el archivo. Tiene que ser un Excel.' } });
      const segundo = enEspera({ datos: COLUMNAS });
      const { persona } = await abrir({ 'POST /importaciones/columnas': enOrden(primero, segundo) });
      await persona.upload(archivo(), excel('fotos.xlsx'));
      await persona.upload(archivo(), excel());

      await soltarYEsperar(primero);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByText('Leyendo el archivo…')).toBeInTheDocument();

      segundo.soltar();
      expect(await screen.findByLabelText('Columna del código')).toBeInTheDocument();
      expect(screen.queryByText('Leyendo el archivo…')).not.toBeInTheDocument();
    });
  });

  describe('importar', () => {
    it('importa con las columnas elegidas y muestra los precios que cambiaron y las filas que no se usaron', async () => {
      const espera = enEspera({ status: 201, datos: { id: 10, cambios: [LLAVE, CERRADURA], noUsados: [NO_USADA], mensaje: 'Lista importada' } });
      const { persona } = await abrir({ 'POST /importaciones': espera.manejador });
      const elegido = excel();
      await persona.upload(archivo(), elegido);
      await screen.findByLabelText('Columna del costo');

      await persona.selectOptions(screen.getByLabelText('Columna del costo'), 'Costo');
      apiFalsa.usar({ 'GET /importaciones/ultima': { datos: { ...ULTIMA, id: 10, fecha: '2026-12-24T12:00:00' } } });
      await persona.click(botonImportar());

      expect(botonImportar()).toBeDisabled();
      const { archivo: enviado, ...columnas } = formulario();
      expect(columnas).toEqual({ proveedor_id: '1', col_codigo: '1', col_descripcion: '2', col_costo: '3' });
      expect(enviado).toBe(elegido);
      espera.soltar();

      expect(await screen.findByText('Lista importada: 2 precios cambiaron')).toBeInTheDocument();
      const resultado = tarjeta('Resultado');
      expect(filasDe(within(resultado).getAllByRole('table')[0]!)).toEqual([
        ['Y-100', 'Llave Yale 100', '$900', '$1.200', '$1.260', '$1.680'],
        ['Y-200', 'Cerradura Yale', '—', '$24.000', 'A definir', 'A definir'],
      ]);
      await persona.click(within(resultado).getByText('1 fila no se usó'));
      expect(filasDe(within(resultado).getAllByRole('table')[1]!)).toEqual([['7', 'Y-999', 'Llave rara', 'No está en el catálogo']]);

      // Queda lista para otra importación.
      expect(archivo()).toHaveValue('');
      expect(screen.queryByLabelText('Columna del código')).not.toBeInTheDocument();
      expect(botonImportar()).toBeDisabled();
      // Se vuelven a traer la última importación (ahora ésta) y los proveedores, que ya recuerdan las columnas.
      expect(await screen.findByText('Hoy, 12:00 · Oscar · Yale · 2 precios cambiaron')).toBeInTheDocument();
      expect(within(tarjeta('Última importación')).queryByRole('table')).not.toBeInTheDocument();
      expect(apiFalsa.llamadasA('GET /proveedores')).toHaveLength(2);
    });

    it('con un solo precio cambiado lo dice en singular', async () => {
      const { persona } = await abrir({ 'POST /importaciones': { status: 201, datos: { id: 10, cambios: [LLAVE], noUsados: [], mensaje: 'Lista importada' } } });
      await persona.upload(archivo(), excel());
      await screen.findByLabelText('Columna del código');

      await persona.click(botonImportar());

      expect(await screen.findByText('Lista importada: 1 precio cambió')).toBeInTheDocument();
      expect(filasDe(within(tarjeta('Resultado')).getByRole('table'))).toEqual([['Y-100', 'Llave Yale 100', '$900', '$1.200', '$1.260', '$1.680']]);
      expect(screen.queryByText(/no se us/)).not.toBeInTheDocument();
    });

    it('si ningún costo cambió, lo aclara', async () => {
      const { persona } = await abrir({ 'POST /importaciones': { status: 201, datos: { id: 10, cambios: [], noUsados: [NO_USADA, { ...NO_USADA, fila: 8 }], mensaje: 'Lista importada' } } });
      await persona.upload(archivo(), excel());
      await screen.findByLabelText('Columna del código');

      await persona.click(botonImportar());

      expect(await screen.findByText('Lista importada: 0 precios cambiaron')).toBeInTheDocument();
      const resultado = tarjeta('Resultado');
      expect(within(resultado).getByText('Ningún precio cambió: los costos eran los mismos.')).toBeInTheDocument();
      expect(within(resultado).getByText('2 filas no se usaron')).toBeInTheDocument();
    });

    it('al elegir otro archivo saca el resultado de la importación anterior', async () => {
      const { persona } = await abrir({ 'POST /importaciones': { status: 201, datos: { id: 10, cambios: [LLAVE], noUsados: [], mensaje: 'Lista importada' } } });
      await persona.upload(archivo(), excel());
      await screen.findByLabelText('Columna del código');
      await persona.click(botonImportar());
      await screen.findByRole('heading', { name: 'Resultado' });

      await persona.upload(archivo(), excel('lista-trabex.xlsx'));

      expect(screen.queryByRole('heading', { name: 'Resultado' })).not.toBeInTheDocument();
      expect(await screen.findByLabelText('Columna del código')).toBeInTheDocument();
    });

    it('si ningún código coincide, muestra el error y las filas que no se usaron', async () => {
      const { persona } = await abrir({
        'POST /importaciones': { status: 400, datos: { error: 'Ningún código coincide. Revisá las columnas.', noUsados: [NO_USADA, { ...NO_USADA, fila: 8, codigo: 'Y-998' }] } },
      });
      await persona.upload(archivo(), excel());
      await screen.findByLabelText('Columna del código');

      await persona.click(botonImportar());

      expect(await screen.findByRole('alert')).toHaveTextContent('Ningún código coincide. Revisá las columnas.');
      await persona.click(screen.getByText('2 filas no se usaron'));
      expect(filasDe(screen.getByText('2 filas no se usaron').closest('details')!)).toEqual([
        ['7', 'Y-999', 'Llave rara', 'No está en el catálogo'],
        ['8', 'Y-998', 'Llave rara', 'No está en el catálogo'],
      ]);
      // Se puede corregir las columnas y probar de nuevo.
      expect(screen.getByLabelText('Columna del código')).toBeInTheDocument();
      expect(botonImportar()).toBeEnabled();
      expect(screen.queryByRole('heading', { name: 'Resultado' })).not.toBeInTheDocument();
    });

    it('muestra el error de la API sin filas no usadas si no las trae, y lo saca al volver a importar', async () => {
      const { persona } = await abrir({ 'POST /importaciones': { status: 404, datos: { error: 'Ese proveedor no existe o está dado de baja.' } } });
      await persona.upload(archivo(), excel());
      await screen.findByLabelText('Columna del código');

      await persona.click(botonImportar());

      expect(await screen.findByRole('alert')).toHaveTextContent('Ese proveedor no existe o está dado de baja.');
      expect(screen.queryByText(/no se us/)).not.toBeInTheDocument();

      apiFalsa.usar({ 'POST /importaciones': enEspera().manejador });
      await persona.click(botonImportar());
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('pide elegir las tres columnas si no las pudo adivinar', async () => {
      const { persona } = await abrir({
        'POST /importaciones': { status: 201, datos: { id: 10, cambios: [], noUsados: [], mensaje: 'Lista importada' } },
        'POST /importaciones/columnas': { datos: { columnas: ['A', 'B', 'C'], filas: 3, muestra: [] } },
      });
      await persona.upload(archivo(), excel());
      await screen.findByLabelText('Columna del código');
      expect(columnasElegidas()).toEqual({ codigo: 'Elegí', descripcion: 'Elegí', costo: 'Elegí' });

      await persona.click(botonImportar());
      expect(screen.getByRole('alert')).toHaveTextContent('Elegí las columnas del código, la descripción y el costo.');

      await persona.selectOptions(screen.getByLabelText('Columna del código'), 'A');
      await persona.selectOptions(screen.getByLabelText('Columna de la descripción'), 'B');
      await persona.click(botonImportar());
      expect(screen.getByRole('alert')).toHaveTextContent('Elegí las columnas del código, la descripción y el costo.');
      expect(apiFalsa.llamadasA('POST /importaciones')).toHaveLength(0);

      await persona.selectOptions(screen.getByLabelText('Columna del costo'), 'C');
      await persona.click(botonImportar());
      expect(await screen.findByText('Lista importada: 0 precios cambiaron')).toBeInTheDocument();
      expect(formulario()).toMatchObject({ col_codigo: '0', col_descripcion: '1', col_costo: '2' });
    });
  });

  describe('última importación', () => {
    it('muestra la última importación con quién la hizo y los precios que cambiaron', async () => {
      await abrir({ 'GET /importaciones/ultima': { datos: ULTIMA } });

      const ultima = await screen.findByRole('heading', { name: 'Última importación' });
      expect(screen.getByText('Hoy, 09:30 · Oscar · Yale · 2 precios cambiaron')).toBeInTheDocument();
      expect(filasDe(within(ultima.closest('.tarjeta') as HTMLElement).getByRole('table'))).toEqual([
        ['Y-100', 'Llave Yale 100', '$900', '$1.200', '$1.260', '$1.680'],
        ['Y-200', 'Cerradura Yale', '—', '$24.000', 'A definir', 'A definir'],
      ]);
    });

    it('deshace la última importación después de confirmar', async () => {
      const espera = enEspera({ datos: { mensaje: 'Importación deshecha' } });
      const { persona } = await abrir({ 'GET /importaciones/ultima': { datos: ULTIMA }, 'POST /importaciones/9/deshacer': espera.manejador });
      await screen.findByRole('heading', { name: 'Última importación' });

      await persona.click(within(tarjeta('Última importación')).getByRole('button', { name: 'Deshacer importación' }));
      const v = screen.getByRole('dialog', { name: '¿Deshacer la última importación?' });
      expect(within(v).getByText('Los 2 artículos que cambiaron con la lista de Yale vuelven al costo y al precio que tenían antes.')).toBeInTheDocument();
      expect(apiFalsa.llamadasA('POST /importaciones/9/deshacer')).toHaveLength(0);

      apiFalsa.usar({ 'GET /importaciones/ultima': NULO });
      await persona.click(within(v).getByRole('button', { name: 'Deshacer importación' }));
      expect(within(v).getByRole('button', { name: 'Deshacer importación' })).toBeDisabled();
      espera.soltar();

      expect(await screen.findByText('Importación deshecha')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Última importación' })).not.toBeInTheDocument());
    });

    it('con un solo artículo la confirmación lo dice en singular, y "Volver" la cierra sin deshacer', async () => {
      const { persona } = await abrir({ 'GET /importaciones/ultima': { datos: { ...ULTIMA, cambios: [LLAVE] } } });
      await screen.findByRole('heading', { name: 'Última importación' });
      expect(screen.getByText('Hoy, 09:30 · Oscar · Yale · 1 precio cambió')).toBeInTheDocument();

      await persona.click(screen.getByRole('button', { name: 'Deshacer importación' }));
      const v = screen.getByRole('dialog', { name: '¿Deshacer la última importación?' });
      expect(within(v).getByText('El artículo que cambió con la lista de Yale vuelve al costo y al precio que tenía antes.')).toBeInTheDocument();
      await persona.click(within(v).getByRole('button', { name: 'Volver' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Última importación' })).toBeInTheDocument();
      expect(apiFalsa.llamadas.filter((l) => l.metodo !== 'GET')).toHaveLength(0);
    });

    it('si no se puede deshacer, avisa el error y cierra la confirmación', async () => {
      const { persona } = await abrir({
        'GET /importaciones/ultima': { datos: ULTIMA },
        'POST /importaciones/9/deshacer': { status: 409, datos: { error: 'Sólo se puede deshacer la última importación.' } },
      });
      await screen.findByRole('heading', { name: 'Última importación' });

      await persona.click(screen.getByRole('button', { name: 'Deshacer importación' }));
      await persona.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deshacer importación' }));

      expect(await screen.findByText('Sólo se puede deshacer la última importación.')).toHaveClass('mensaje-error');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Última importación' })).toBeInTheDocument();
      expect(apiFalsa.llamadasA('GET /importaciones/ultima')).toHaveLength(1);
    });

    it('al deshacer justo después de importar, saca también el resultado', async () => {
      const { persona } = await abrir({
        'POST /importaciones': { status: 201, datos: { id: 10, cambios: [LLAVE], noUsados: [], mensaje: 'Lista importada' } },
        'POST /importaciones/10/deshacer': { datos: { mensaje: 'Importación deshecha' } },
      });
      await persona.upload(archivo(), excel());
      await screen.findByLabelText('Columna del código');
      apiFalsa.usar({ 'GET /importaciones/ultima': { datos: { ...ULTIMA, id: 10, cambios: [LLAVE] } } });
      await persona.click(botonImportar());
      await screen.findByRole('heading', { name: 'Última importación' });
      expect(screen.getByRole('heading', { name: 'Resultado' })).toBeInTheDocument();

      apiFalsa.usar({ 'GET /importaciones/ultima': NULO });
      await persona.click(screen.getByRole('button', { name: 'Deshacer importación' }));
      await persona.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deshacer importación' }));

      expect(await screen.findByText('Importación deshecha')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Resultado' })).not.toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Última importación' })).not.toBeInTheDocument());
    });
  });
});
