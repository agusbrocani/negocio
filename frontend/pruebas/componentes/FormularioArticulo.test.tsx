import { screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { articuloVacio, estadoDesde, FormularioArticulo, type DatosArticulo } from '../../src/componentes/FormularioArticulo';
import { apiFalsa } from '../ayuda/api-falsa';
import { articulo, articuloCompleto, proveedor } from '../ayuda/datos-articulos';
import { renderizarPagina } from '../ayuda/renderizar';

const PROVEEDORES = [
  proveedor({ id: 1, nombre: 'Llaves Sur' }),
  proveedor({ id: 2, nombre: 'Cerraduras Norte' }),
  proveedor({ id: 3, nombre: 'Proveedor Viejo', activo: false }),
];

type Props = ComponentProps<typeof FormularioArticulo>;

async function mostrar(props: Partial<Props> = {}) {
  const alGuardar = vi.fn<(d: DatosArticulo) => Promise<void>>().mockResolvedValue(undefined);
  const r = renderizarPagina(<FormularioArticulo inicial={articuloVacio()} alGuardar={alGuardar} {...props} />, {
    api: { 'GET /proveedores': { datos: PROVEEDORES } },
  });
  await screen.findByLabelText('Nombre');
  return { ...r, alGuardar };
}

const campo = (etiqueta: string | RegExp) => screen.getByLabelText(etiqueta) as HTMLInputElement;
const guardar = () => screen.getByRole('button', { name: 'Guardar' });

// Lo que se manda al guardar un producto nuevo con sólo el nombre.
const BASE: DatosArticulo = {
  nombre: 'Llave Yale',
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
};

describe('articuloVacio y estadoDesde', () => {
  it('arma un producto vacío y deja pisar lo que haga falta', () => {
    expect(articuloVacio()).toEqual({
      nombre: '',
      tipo: 'Producto',
      codigo: '',
      codigo_barras: '',
      boton: false,
      costo: '',
      ganancia: '',
      precio: '',
      stock: '0',
      minimo: '0',
      descuenta: null,
      proveedores: [],
    });
    expect(articuloVacio({ nombre: 'Copia Yale', precio: '1500,5' })).toMatchObject({ nombre: 'Copia Yale', precio: '1500,5', stock: '0' });
  });

  it('pasa un artículo de la API a los campos del formulario, con coma decimal y sin nulos', () => {
    const estado = estadoDesde(
      articuloCompleto({
        codigo: null,
        codigo_barras: null,
        boton: true,
        costo: 1000.5,
        ganancia: null,
        precio: 1300,
        stock: 4,
        minimo: 1,
        descuenta_de_id: 7,
        descuenta_de_nombre: 'Llave virgen Yale',
        proveedores: [{ proveedor_id: 2, codigo: 'CN-1', nombre: 'Cerraduras Norte', ganancia: null }],
      }),
    );
    expect(estado).toEqual({
      nombre: 'Llave Yale',
      tipo: 'Producto',
      codigo: '',
      codigo_barras: '',
      boton: true,
      costo: '1000,5',
      ganancia: '',
      precio: '1300',
      stock: '4',
      minimo: '1',
      descuenta: { id: 7, nombre: 'Llave virgen Yale' },
      proveedores: [{ proveedor_id: '2', codigo: 'CN-1' }],
    });
  });

  it('si el artículo del que descuenta no trae nombre, lo deja vacío; si no descuenta de ninguno, no hay base', () => {
    expect(estadoDesde(articuloCompleto({ descuenta_de_id: 7, descuenta_de_nombre: null })).descuenta).toEqual({ id: 7, nombre: '' });
    expect(estadoDesde(articuloCompleto({ codigo: 'Y1', codigo_barras: '779' }))).toMatchObject({ codigo: 'Y1', codigo_barras: '779', descuenta: null });
  });
});

describe('FormularioArticulo', () => {
  it('arranca vacío, con el foco en el nombre y sin proveedores', async () => {
    await mostrar();
    expect(campo('Nombre')).toHaveFocus();
    expect(campo('Nombre')).toHaveValue('');
    expect(campo('Tipo')).toHaveValue('Producto');
    expect(campo('Botón en Registrar Venta')).toHaveValue('No');
    expect(campo(/^Stock/)).toHaveValue('0');
    expect(campo(/^Mínimo/)).toHaveValue('0');
    expect(screen.getByText('Vacío: se pide en cada venta.')).toBeInTheDocument();
    expect(screen.getByText('Si baja de acá, aparece en faltantes.')).toBeInTheDocument();
    expect(screen.getByText('Sin proveedores. Hace falta para pedirlo en una orden y para importar su lista de precios.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elegir artículo' })).toBeInTheDocument();
    expect(guardar()).toBeEnabled();
  });

  it('al modificar un artículo existente no pone el foco en el nombre', async () => {
    await mostrar({ idArticulo: 5, inicial: estadoDesde(articuloCompleto()) });
    expect(campo('Nombre')).toHaveValue('Llave Yale');
    expect(campo('Nombre')).not.toHaveFocus();
  });

  it('muestra los datos de un artículo que ya existe', async () => {
    await mostrar({
      idArticulo: 5,
      inicial: estadoDesde(articuloCompleto({ boton: true, costo: 1000.5, ganancia: 30, precio: 1300, stock: 4, minimo: 1 })),
    });
    expect(campo('Código corto')).toHaveValue('Y1');
    expect(campo('Código de barras')).toHaveValue('7790001112223');
    expect(campo('Botón en Registrar Venta')).toHaveValue('Sí');
    expect(campo('Costo')).toHaveValue('1000,5');
    expect(campo('Ganancia (%)')).toHaveValue('30');
    expect(campo(/^Precio/)).toHaveValue('1300');
    expect(campo(/^Stock/)).toHaveValue('4');
    expect(campo(/^Mínimo/)).toHaveValue('1');
  });

  describe('costo, ganancia y precio', () => {
    it('con el costo y la ganancia calcula el precio redondeado', async () => {
      const { persona } = await mostrar();
      await persona.type(campo('Costo'), '1000');
      await persona.type(campo('Ganancia (%)'), '30');
      expect(campo(/^Precio/)).toHaveValue('1300');

      await persona.clear(campo('Costo'));
      await persona.type(campo('Costo'), '333');
      expect(campo(/^Precio/)).toHaveValue('433');
    });

    it('si se carga primero la ganancia, calcula el precio al poner el costo', async () => {
      const { persona } = await mostrar();
      await persona.type(campo('Ganancia (%)'), '10');
      expect(campo(/^Precio/)).toHaveValue('');
      await persona.type(campo('Costo'), '333');
      expect(campo(/^Precio/)).toHaveValue('366');
    });

    it('al cambiar el precio recalcula la ganancia con dos decimales', async () => {
      const { persona } = await mostrar();
      await persona.type(campo('Costo'), '3000');
      await persona.type(campo(/^Precio/), '4000');
      expect(campo('Ganancia (%)')).toHaveValue('33,33');
      await persona.clear(campo(/^Precio/));
      await persona.type(campo(/^Precio/), '3750');
      expect(campo('Ganancia (%)')).toHaveValue('25');
    });

    it('no recalcula nada sin un costo mayor que cero', async () => {
      const { persona } = await mostrar();
      await persona.type(campo('Ganancia (%)'), '30');
      await persona.type(campo(/^Precio/), '500');
      expect(campo('Ganancia (%)')).toHaveValue('30');

      await persona.type(campo('Costo'), '0');
      expect(campo(/^Precio/)).toHaveValue('500');
      await persona.clear(campo(/^Precio/));
      await persona.type(campo(/^Precio/), '800');
      expect(campo('Ganancia (%)')).toHaveValue('30');

      await persona.clear(campo('Costo'));
      await persona.type(campo('Costo'), 'abc');
      expect(campo(/^Precio/)).toHaveValue('800');
    });

    it('no recalcula con una ganancia que no es un número ni con un precio de cero', async () => {
      const { persona } = await mostrar();
      await persona.type(campo('Costo'), '1000');
      await persona.type(campo('Ganancia (%)'), '20');
      expect(campo(/^Precio/)).toHaveValue('1200');

      await persona.type(campo('Ganancia (%)'), 'x');
      expect(campo('Ganancia (%)')).toHaveValue('20x');
      expect(campo(/^Precio/)).toHaveValue('1200');

      await persona.clear(campo('Ganancia (%)'));
      await persona.type(campo('Ganancia (%)'), '20');
      await persona.clear(campo(/^Precio/));
      expect(campo('Ganancia (%)')).toHaveValue('20');
      await persona.type(campo(/^Precio/), '0');
      expect(campo('Ganancia (%)')).toHaveValue('20');
      await persona.type(campo(/^Precio/), 'abc');
      expect(campo('Ganancia (%)')).toHaveValue('20');
    });
  });

  describe('guardar', () => {
    it('manda los datos de un producto completo, sin espacios de más y sin las filas de proveedor sin elegir', async () => {
      const { persona, alGuardar } = await mostrar();
      await persona.type(campo('Nombre'), 'Llave Yale');
      await persona.type(campo('Código corto'), '  Y1 ');
      await persona.type(campo('Código de barras'), ' 7790001112223 ');
      await persona.selectOptions(campo('Botón en Registrar Venta'), 'Sí');
      await persona.type(campo('Costo'), '1.000');
      await persona.type(campo('Ganancia (%)'), '30');
      await persona.clear(campo(/^Stock/));
      await persona.type(campo(/^Stock/), '5');
      await persona.clear(campo(/^Mínimo/));
      await persona.type(campo(/^Mínimo/), '2');
      await persona.click(screen.getByRole('button', { name: 'Agregar proveedor' }));
      await persona.click(screen.getByRole('button', { name: 'Agregar proveedor' }));
      await screen.findAllByRole('option', { name: 'Llaves Sur' });
      await persona.selectOptions(screen.getAllByLabelText('Proveedor')[0]!, 'Llaves Sur');
      await persona.type(screen.getAllByLabelText('Su código')[0]!, ' LS-1 ');
      await persona.click(guardar());

      expect(alGuardar).toHaveBeenCalledTimes(1);
      expect(alGuardar).toHaveBeenCalledWith({
        nombre: 'Llave Yale',
        tipo: 'Producto',
        codigo: 'Y1',
        codigo_barras: '7790001112223',
        boton: true,
        costo: 1000,
        ganancia: 30,
        precio: 1300,
        stock: 5,
        minimo: 2,
        descuenta_de_id: null,
        proveedores: [{ proveedor_id: 1, codigo: 'LS-1' }],
      });
    });

    it('un producto sin costo ni precio se guarda con esos datos vacíos', async () => {
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale', costo: '  ' }) });
      await persona.click(guardar());
      expect(alGuardar).toHaveBeenCalledWith(BASE);
    });

    it('un servicio se guarda sin stock, sin mínimo y sin artículo del que descuente', async () => {
      const { persona, alGuardar } = await mostrar({
        inicial: articuloVacio({ nombre: 'Apertura de puerta', stock: '7', minimo: '3', descuenta: { id: 9, nombre: 'Llave virgen' } }),
      });
      expect(screen.getByText(/usa su stock y su mínimo/)).toBeInTheDocument();
      await persona.selectOptions(campo('Tipo'), 'Servicio');
      expect(screen.queryByLabelText(/^Stock/)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/^Mínimo/)).not.toBeInTheDocument();
      expect(screen.queryByText('Descuenta de otro artículo')).not.toBeInTheDocument();
      await persona.type(campo(/^Precio/), '25000');
      await persona.click(guardar());
      expect(alGuardar).toHaveBeenCalledWith({ ...BASE, nombre: 'Apertura de puerta', tipo: 'Servicio', precio: 25000 });
    });

    it('vuelve a mostrar el stock al pasar de servicio a producto', async () => {
      const { persona } = await mostrar({ inicial: articuloVacio({ nombre: 'Apertura', tipo: 'Servicio' }) });
      expect(screen.queryByLabelText(/^Stock/)).not.toBeInTheDocument();
      await persona.selectOptions(campo('Tipo'), 'Producto');
      expect(campo(/^Stock/)).toHaveValue('0');
    });

    it('el botón en Registrar Venta se puede apagar', async () => {
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale', boton: true }) });
      expect(campo('Botón en Registrar Venta')).toHaveValue('Sí');
      await persona.selectOptions(campo('Botón en Registrar Venta'), 'No');
      await persona.click(guardar());
      expect(alGuardar).toHaveBeenCalledWith(BASE);
    });

    it.each([
      ['falta el nombre', { nombre: '   ' }, 'Ingresá el nombre.'],
      ['el costo no es un número', { costo: 'abc' }, 'El costo no es válido.'],
      ['el costo es negativo', { costo: '-5' }, 'El costo no es válido.'],
      ['la ganancia no es un número', { ganancia: 'mucha' }, 'La ganancia no es válida.'],
      ['el precio no es un número', { precio: 'caro' }, 'El precio tiene que ser mayor que cero.'],
      ['el precio es cero', { precio: '0' }, 'El precio tiene que ser mayor que cero.'],
      ['el stock no es entero', { stock: '2,5' }, 'El stock tiene que ser un número entero.'],
      ['el mínimo no es un número', { minimo: 'x' }, 'El mínimo tiene que ser un número entero, cero o más.'],
      ['el mínimo es negativo', { minimo: '-1' }, 'El mínimo tiene que ser un número entero, cero o más.'],
      ['un proveedor no tiene su código', { proveedores: [{ proveedor_id: '1', codigo: '  ' }] }, 'Ingresá el código de cada proveedor.'],
    ])('no guarda y avisa cuando %s', async (_caso, cambios, mensaje) => {
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale', ...cambios }) });
      await persona.click(guardar());
      expect(screen.getByRole('alert')).toHaveTextContent(mensaje);
      expect(alGuardar).not.toHaveBeenCalled();
    });

    it('acepta un stock negativo: el que corrige el stock sabe lo que hace', async () => {
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale', stock: '-2' }) });
      await persona.click(guardar());
      expect(alGuardar).toHaveBeenCalledWith({ ...BASE, stock: -2 });
    });

    it('el aviso de error se va apenas se corrige un dato', async () => {
      const { persona } = await mostrar();
      await persona.click(guardar());
      expect(screen.getByRole('alert')).toHaveTextContent('Ingresá el nombre.');
      await persona.type(campo('Nombre'), 'L');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('muestra el error de quien guarda y deja volver a intentar', async () => {
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale' }) });
      alGuardar.mockRejectedValueOnce(new Error('Ya hay un artículo con el código Y1.'));
      await persona.click(guardar());
      expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un artículo con el código Y1.');
      expect(guardar()).toBeEnabled();
      await persona.click(guardar());
      expect(alGuardar).toHaveBeenCalledTimes(2);
    });

    it('al volver a guardar saca el error anterior mientras guarda, y no vuelve si sale bien', async () => {
      let terminar!: () => void;
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale' }) });
      alGuardar
        .mockRejectedValueOnce(new Error('Ya hay un artículo con el código Y1.'))
        .mockImplementationOnce(() => new Promise<void>((r) => (terminar = r)));
      await persona.click(guardar());
      expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un artículo con el código Y1.');

      await persona.click(guardar());
      expect(guardar()).toBeDisabled();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      terminar();
      await waitFor(() => expect(guardar()).toBeEnabled());
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('si al volver a guardar falla otra vez, muestra el error nuevo', async () => {
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale' }) });
      alGuardar.mockRejectedValueOnce(new Error('Ya hay un artículo con el código Y1.')).mockRejectedValueOnce(new Error('No se pudo conectar con el servidor.'));
      await persona.click(guardar());
      expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un artículo con el código Y1.');
      await persona.click(guardar());
      expect(await screen.findByText('No se pudo conectar con el servidor.')).toBeInTheDocument();
      expect(screen.getAllByRole('alert')).toHaveLength(1);
    });

    it('si falla sin un mensaje claro, muestra un error genérico', async () => {
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale' }) });
      alGuardar.mockRejectedValueOnce('se cortó');
      await persona.click(guardar());
      expect(await screen.findByRole('alert')).toHaveTextContent('Algo salió mal. Probá de nuevo.');
    });

    it('mientras guarda, el botón queda deshabilitado', async () => {
      let terminar!: () => void;
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale' }) });
      alGuardar.mockImplementationOnce(() => new Promise<void>((r) => (terminar = r)));
      await persona.click(guardar());
      expect(guardar()).toBeDisabled();
      terminar();
      await waitFor(() => expect(guardar()).toBeEnabled());
    });
  });

  it('usa el texto del botón, la nota del stock y las acciones que le pasan', async () => {
    await mostrar({
      textoGuardar: 'Crear artículo',
      notaStock: 'Poné lo que queda hoy: lo vendido ya no está.',
      acciones: <button type="button">Volver</button>,
    });
    expect(screen.getByRole('button', { name: 'Crear artículo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver' })).toBeInTheDocument();
    expect(campo('StockPoné lo que queda hoy: lo vendido ya no está.')).toHaveValue('0');
  });

  describe('Descuenta de otro artículo', () => {
    it('busca sólo productos, sin el mismo artículo, y al elegir la llave virgen oculta el stock propio', async () => {
      const { persona, alGuardar } = await mostrar({ idArticulo: 5, inicial: estadoDesde(articuloCompleto({ nombre: 'Copia Yale' })) });
      apiFalsa.usar({
        'GET /articulos/buscar': {
          datos: [
            articulo({ id: 5, nombre: 'Copia Yale', stock: 3 }),
            articulo({ id: 7, codigo: 'V1', nombre: 'Llave virgen Yale', stock: 12 }),
            articulo({ id: 8, codigo: null, nombre: 'Llave virgen Trabex', stock: null }),
          ],
        },
      });
      await persona.click(screen.getByRole('button', { name: 'Elegir artículo' }));
      const buscador = screen.getByRole('combobox', { name: 'Buscar la llave virgen' });
      expect(buscador).toHaveFocus();
      await persona.type(buscador, 'virgen');

      const opciones = within(await screen.findByRole('listbox')).getAllByRole('option');
      expect(opciones.map((o) => o.textContent)).toEqual(['V1 · Llave virgen YaleStock 12', 'Llave virgen TrabexStock 0']);
      const pedido = apiFalsa.ultima('GET /articulos/buscar');
      expect(pedido.params.get('q')).toBe('virgen');
      expect(pedido.params.get('productos')).toBe('1');

      await persona.click(opciones[0]!);
      expect(screen.getByText(/usa su stock y su mínimo/)).toHaveTextContent('Descuenta de Llave virgen Yale: usa su stock y su mínimo.');
      expect(screen.queryByLabelText(/^Stock/)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/^Mínimo/)).not.toBeInTheDocument();
      expect(screen.queryByRole('combobox', { name: 'Buscar la llave virgen' })).not.toBeInTheDocument();

      await persona.click(guardar());
      expect(alGuardar).toHaveBeenCalledWith(expect.objectContaining({ nombre: 'Copia Yale', descuenta_de_id: 7, stock: 0, minimo: 0 }));
    });

    it('al quitar la llave virgen vuelve a pedir el stock y el mínimo propios', async () => {
      const { persona, alGuardar } = await mostrar({
        inicial: articuloVacio({ nombre: 'Copia Yale', stock: '4', minimo: '1', descuenta: { id: 7, nombre: 'Llave virgen Yale' } }),
      });
      expect(screen.queryByLabelText(/^Stock/)).not.toBeInTheDocument();
      await persona.click(screen.getByRole('button', { name: 'Quitar' }));
      expect(screen.getByRole('button', { name: 'Elegir artículo' })).toBeInTheDocument();
      expect(screen.getByText('Para copias: qué llave virgen gasta.')).toBeInTheDocument();
      expect(campo(/^Stock/)).toHaveValue('4');
      await persona.click(guardar());
      expect(alGuardar).toHaveBeenCalledWith({ ...BASE, nombre: 'Copia Yale', stock: 4, minimo: 1 });
    });
  });

  describe('Proveedores', () => {
    it('ofrece sólo los proveedores activos y agrega, cambia y quita filas', async () => {
      const { persona, alGuardar } = await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale' }) });
      await persona.click(screen.getByRole('button', { name: 'Agregar proveedor' }));
      expect(screen.queryByText(/^Sin proveedores/)).not.toBeInTheDocument();
      await screen.findByRole('option', { name: 'Llaves Sur' });
      const select = screen.getByLabelText('Proveedor');
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Elegí', 'Llaves Sur', 'Cerraduras Norte']);

      await persona.selectOptions(select, 'Cerraduras Norte');
      await persona.type(screen.getByLabelText('Su código'), 'CN-9');
      await persona.click(screen.getByRole('button', { name: 'Agregar proveedor' }));
      await persona.selectOptions(screen.getAllByLabelText('Proveedor')[1]!, 'Llaves Sur');
      await persona.type(screen.getAllByLabelText('Su código')[1]!, 'LS-4');

      await persona.click(screen.getAllByRole('button', { name: 'Quitar' })[0]!);
      expect(screen.getAllByLabelText('Proveedor')).toHaveLength(1);
      expect(screen.getByLabelText('Proveedor')).toHaveValue('1');
      expect(screen.getByLabelText('Su código')).toHaveValue('LS-4');

      await persona.click(guardar());
      expect(alGuardar).toHaveBeenCalledWith({ ...BASE, proveedores: [{ proveedor_id: 1, codigo: 'LS-4' }] });

      await persona.click(screen.getByRole('button', { name: 'Quitar' }));
      expect(screen.getByText(/^Sin proveedores/)).toBeInTheDocument();
    });

    it('un proveedor dado de baja sigue apareciendo en la fila que ya lo tiene', async () => {
      await mostrar({ inicial: articuloVacio({ nombre: 'Llave Yale', proveedores: [{ proveedor_id: '3', codigo: 'PV-1' }] }) });
      await screen.findByRole('option', { name: 'Proveedor Viejo' });
      const select = screen.getByLabelText('Proveedor');
      expect(select).toHaveValue('3');
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Elegí', 'Llaves Sur', 'Cerraduras Norte', 'Proveedor Viejo']);
      expect(screen.getByLabelText('Su código')).toHaveValue('PV-1');
    });
  });
});
