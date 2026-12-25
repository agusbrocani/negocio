import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorApi } from '../../src/api';
import {
  AvisoError,
  CampoClave,
  Cargando,
  Confirmar,
  ErrorCarga,
  EtiquetaEstado,
  Logo,
  Modal,
  useDemorado,
} from '../../src/componentes/comunes';

describe('Logo', () => {
  it('es decorativo: los lectores de pantalla lo saltean', () => {
    const { container } = render(<Logo />);
    const svg = container.querySelector('svg')!;

    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
  });

  it('mide 120 de ancho por defecto y conserva la proporción', () => {
    const { container } = render(<Logo />);
    const svg = container.querySelector('svg')!;

    expect(svg).toHaveAttribute('width', '120');
    expect(svg).toHaveAttribute('height', String((120 * 170) / 480));
  });

  it('se puede pedir de otro ancho', () => {
    const { container } = render(<Logo ancho={480} />);
    const svg = container.querySelector('svg')!;

    expect(svg).toHaveAttribute('width', '480');
    expect(svg).toHaveAttribute('height', '170');
  });
});

describe('Cargando', () => {
  it('dice "Cargando…" si no se indica otro texto', () => {
    render(<Cargando />);
    expect(screen.getByText('Cargando…')).toBeInTheDocument();
  });

  it('muestra el texto que se le pase', () => {
    render(<Cargando texto="Abriendo…" />);
    expect(screen.getByText('Abriendo…')).toBeInTheDocument();
  });
});

describe('ErrorCarga', () => {
  it('muestra el error como alerta, con el botón para probar de nuevo', async () => {
    const reintentar = vi.fn();
    const persona = userEvent.setup();
    render(<ErrorCarga mensaje="No se pudo conectar con el servidor." reintentar={reintentar} />);

    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.');
    await persona.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    expect(reintentar).toHaveBeenCalledTimes(1);
  });

  it('sin forma de reintentar, no muestra el botón', () => {
    render(<ErrorCarga mensaje="No existe." />);

    expect(screen.getByRole('alert')).toHaveTextContent('No existe.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('AvisoError', () => {
  it('muestra el mensaje como alerta', () => {
    render(<AvisoError mensaje="Ingresá el mail." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresá el mail.');
  });

  it('sin mensaje no muestra nada', () => {
    const { container } = render(<AvisoError mensaje="" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Modal', () => {
  afterEach(() => {
    document.body.style.overflow = '';
  });

  it('es una ventana con el título como nombre', () => {
    render(
      <Modal titulo="Anular venta" alCerrar={() => undefined}>
        <p>¿Seguro?</p>
      </Modal>,
    );

    const ventana = screen.getByRole('dialog', { name: 'Anular venta' });
    expect(ventana).toHaveAttribute('aria-modal', 'true');
    expect(ventana).toHaveTextContent('¿Seguro?');
    expect(ventana).not.toHaveClass('modal-ancho');
  });

  it('puede ser más ancha', () => {
    render(
      <Modal titulo="Historial de precios" alCerrar={() => undefined} ancho>
        <p>Lista</p>
      </Modal>,
    );

    expect(screen.getByRole('dialog')).toHaveClass('modal', 'modal-ancho');
  });

  it('pone el foco en el elemento marcado para eso', () => {
    render(
      <Modal titulo="Precio" alCerrar={() => undefined}>
        <input aria-label="Precio nuevo" />
        <button type="button" data-foco>
          Cancelar
        </button>
      </Modal>,
    );

    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
  });

  it('si no hay uno marcado, pone el foco en el primer campo habilitado y visible', () => {
    render(
      <Modal titulo="Precio" alCerrar={() => undefined}>
        <button type="button">Antes</button>
        <input type="hidden" name="id" value="5" />
        <input aria-label="Deshabilitado" disabled />
        <input aria-label="Precio nuevo" />
      </Modal>,
    );

    expect(screen.getByRole('textbox', { name: 'Precio nuevo' })).toHaveFocus();
  });

  it('también cuenta como campo una lista desplegable o un texto largo', () => {
    render(
      <Modal titulo="Anular" alCerrar={() => undefined}>
        <button type="button">Antes</button>
        <textarea aria-label="Motivo" />
      </Modal>,
    );

    expect(screen.getByRole('textbox', { name: 'Motivo' })).toHaveFocus();
  });

  it('sin campos, pone el foco en el primer botón', () => {
    render(
      <Modal titulo="Aviso" alCerrar={() => undefined}>
        <p>Listo</p>
        <button type="button">Aceptar</button>
        <button type="button">Otro</button>
      </Modal>,
    );

    expect(screen.getByRole('button', { name: 'Aceptar' })).toHaveFocus();
  });

  it('sin nada para enfocar, no rompe', () => {
    render(
      <Modal titulo="Sólo texto" alCerrar={() => undefined}>
        <p>Nada para tocar</p>
      </Modal>,
    );

    expect(screen.getByRole('dialog')).toHaveTextContent('Nada para tocar');
    expect(document.body).toHaveFocus();
  });

  it('se cierra con Escape y no con otras teclas', async () => {
    const alCerrar = vi.fn();
    const persona = userEvent.setup();
    render(
      <Modal titulo="Precio" alCerrar={alCerrar}>
        <input aria-label="Precio nuevo" />
      </Modal>,
    );

    await persona.keyboard('{Enter}a');
    expect(alCerrar).not.toHaveBeenCalled();
    await persona.keyboard('{Escape}');

    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('Escape usa la última forma de cerrar que se le pasó', async () => {
    const primera = vi.fn();
    const segunda = vi.fn();
    const persona = userEvent.setup();
    const { rerender } = render(
      <Modal titulo="Precio" alCerrar={primera}>
        <p>x</p>
      </Modal>,
    );

    rerender(
      <Modal titulo="Precio" alCerrar={segunda}>
        <p>x</p>
      </Modal>,
    );
    await persona.keyboard('{Escape}');

    expect(primera).not.toHaveBeenCalled();
    expect(segunda).toHaveBeenCalledTimes(1);
  });

  it('mientras está abierta la pantalla de atrás no se desplaza, y al cerrarse vuelve como estaba', () => {
    document.body.style.overflow = 'auto';
    const { unmount } = render(
      <Modal titulo="Precio" alCerrar={() => undefined}>
        <p>x</p>
      </Modal>,
    );

    expect(document.body.style.overflow).toBe('hidden');
    unmount();

    expect(document.body.style.overflow).toBe('auto');
  });

  it('al cerrarse deja de escuchar Escape', async () => {
    const alCerrar = vi.fn();
    const persona = userEvent.setup();
    const { unmount } = render(
      <Modal titulo="Precio" alCerrar={alCerrar}>
        <p>x</p>
      </Modal>,
    );

    unmount();
    await persona.keyboard('{Escape}');

    expect(alCerrar).not.toHaveBeenCalled();
  });

  it('al cerrarse devuelve el foco a donde estaba', async () => {
    function Pantalla() {
      const [abierta, setAbierta] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setAbierta(true)}>
            Cambiar precio
          </button>
          {abierta && (
            <Modal titulo="Precio" alCerrar={() => setAbierta(false)}>
              <input aria-label="Precio nuevo" />
            </Modal>
          )}
        </>
      );
    }
    const persona = userEvent.setup();
    render(<Pantalla />);

    await persona.click(screen.getByRole('button', { name: 'Cambiar precio' }));
    expect(screen.getByRole('textbox', { name: 'Precio nuevo' })).toHaveFocus();
    await persona.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cambiar precio' })).toHaveFocus();
  });

  it('si lo que tenía el foco no se puede volver a enfocar, se cierra igual sin error', () => {
    function Pantalla() {
      const [abierta, setAbierta] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setAbierta(true)}>
            Abrir
          </button>
          {abierta && (
            <Modal titulo="Precio" alCerrar={() => setAbierta(false)}>
              <input aria-label="Precio nuevo" />
            </Modal>
          )}
        </>
      );
    }
    render(<Pantalla />);
    const boton = screen.getByRole('button', { name: 'Abrir' });
    boton.focus();
    // Como un elemento de otro espacio de nombres (p. ej. MathML en Safari 15), que no tiene focus().
    Object.defineProperty(boton, 'focus', { value: undefined, configurable: true });

    fireEvent.click(boton);
    expect(screen.getByRole('textbox', { name: 'Precio nuevo' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });
});

describe('Confirmar', () => {
  it('pregunta con el título y el detalle, y el foco arranca en la opción segura', () => {
    render(
      <Confirmar titulo="¿Anular la venta?" textoSi="Anular" textoNo="Volver" alConfirmar={() => undefined} alCerrar={() => undefined}>
        <p>Se devuelve el stock.</p>
      </Confirmar>,
    );

    const ventana = screen.getByRole('dialog', { name: '¿Anular la venta?' });
    expect(ventana).toHaveTextContent('Se devuelve el stock.');
    expect(screen.getByRole('button', { name: 'Volver' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Anular' })).toHaveClass('btn-amarillo');
  });

  it('las acciones peligrosas se marcan como tales', () => {
    render(<Confirmar titulo="¿Dar de baja?" textoSi="Dar de baja" textoNo="Volver" peligro alConfirmar={() => undefined} alCerrar={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Dar de baja' })).toHaveClass('btn-peligro');
  });

  it('la opción segura cierra sin confirmar', async () => {
    const alConfirmar = vi.fn();
    const alCerrar = vi.fn();
    const persona = userEvent.setup();
    render(<Confirmar titulo="¿Salir?" textoSi="Salir" textoNo="Quedarme" alConfirmar={alConfirmar} alCerrar={alCerrar} />);

    await persona.click(screen.getByRole('button', { name: 'Quedarme' }));

    expect(alCerrar).toHaveBeenCalledTimes(1);
    expect(alConfirmar).not.toHaveBeenCalled();
  });

  it('mientras confirma, el botón queda deshabilitado para no confirmar dos veces', async () => {
    let terminar!: () => void;
    const alConfirmar = vi.fn(() => new Promise<void>((r) => (terminar = r)));
    const persona = userEvent.setup();
    render(<Confirmar titulo="¿Anular?" textoSi="Anular" textoNo="Volver" alConfirmar={alConfirmar} alCerrar={() => undefined} />);

    await persona.click(screen.getByRole('button', { name: 'Anular' }));

    expect(screen.getByRole('button', { name: 'Anular' })).toBeDisabled();
    await persona.click(screen.getByRole('button', { name: 'Anular' }));
    expect(alConfirmar).toHaveBeenCalledTimes(1);
    await act(async () => terminar());
    expect(screen.getByRole('button', { name: 'Anular' })).toBeEnabled();
  });

  it('acepta una confirmación que no espera nada', async () => {
    const alConfirmar = vi.fn();
    const persona = userEvent.setup();
    render(<Confirmar titulo="¿Seguir?" textoSi="Seguir" textoNo="Volver" alConfirmar={alConfirmar} alCerrar={() => undefined} />);

    await persona.click(screen.getByRole('button', { name: 'Seguir' }));

    expect(alConfirmar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Seguir' })).toBeEnabled();
  });

  it('si la confirmación falla, muestra el error en la ventana y deja volver a intentar', async () => {
    const alConfirmar = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new ErrorApi(409, 'No se puede dar de baja: tiene órdenes pendientes.'))
      .mockResolvedValueOnce(undefined);
    const errorEnConsola = vi.spyOn(console, 'error');
    const persona = userEvent.setup();
    render(<Confirmar titulo="¿Dar de baja?" textoSi="Dar de baja" textoNo="Volver" alConfirmar={alConfirmar} alCerrar={() => undefined} />);

    await persona.click(screen.getByRole('button', { name: 'Dar de baja' }));

    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(
      'No se puede dar de baja: tiene órdenes pendientes.',
    );
    expect(screen.getByRole('button', { name: 'Dar de baja' })).toBeEnabled();
    expect(errorEnConsola).not.toHaveBeenCalled();

    await persona.click(screen.getByRole('button', { name: 'Dar de baja' }));

    expect(alConfirmar).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si la confirmación falla por un error inesperado, muestra el mensaje genérico y deja el error en la consola', async () => {
    const falla = new TypeError('x is undefined');
    const alConfirmar = vi.fn(() => Promise.reject(falla));
    const errorEnConsola = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const persona = userEvent.setup();
    render(<Confirmar titulo="¿Anular?" textoSi="Anular" textoNo="Volver" alConfirmar={alConfirmar} alCerrar={() => undefined} />);

    await persona.click(screen.getByRole('button', { name: 'Anular' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo salió mal. Probá de nuevo.');
    expect(screen.getByRole('button', { name: 'Anular' })).toBeEnabled();
    expect(errorEnConsola).toHaveBeenCalledWith(falla);
  });
});

describe('CampoClave', () => {
  function Campo(props: { autoFocus?: boolean }) {
    const [valor, setValor] = useState('');
    return (
      <>
        <CampoClave etiqueta="Contraseña" valor={valor} alCambiar={setValor} autoComplete="current-password" {...props} />
        <p>Escrito: {valor}</p>
      </>
    );
  }

  it('oculta lo que se escribe y avisa cada cambio', async () => {
    const persona = userEvent.setup();
    render(<Campo />);
    const campo = screen.getByLabelText('Contraseña');

    expect(campo).toHaveAttribute('type', 'password');
    expect(campo).toHaveAttribute('autocomplete', 'current-password');
    await persona.type(campo, 'secreta1');

    expect(campo).toHaveValue('secreta1');
    expect(screen.getByText('Escrito: secreta1')).toBeInTheDocument();
  });

  it('el botón Mostrar deja ver la contraseña, y Ocultar la vuelve a esconder', async () => {
    const persona = userEvent.setup();
    render(<Campo />);
    const campo = screen.getByLabelText('Contraseña');

    await persona.click(screen.getByRole('button', { name: 'Mostrar' }));
    expect(campo).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ocultar' })).toHaveAttribute('aria-pressed', 'true');

    await persona.click(screen.getByRole('button', { name: 'Ocultar' }));
    expect(campo).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Mostrar' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('puede arrancar con el foco puesto', () => {
    render(<Campo autoFocus />);
    expect(screen.getByLabelText('Contraseña')).toHaveFocus();
  });

  it('cada campo tiene su propia etiqueta', () => {
    render(
      <>
        <CampoClave etiqueta="Contraseña nueva" valor="" alCambiar={() => undefined} autoComplete="new-password" />
        <CampoClave etiqueta="Repetir contraseña nueva" valor="" alCambiar={() => undefined} autoComplete="new-password" />
      </>,
    );

    expect(screen.getByLabelText('Contraseña nueva')).not.toBe(screen.getByLabelText('Repetir contraseña nueva'));
  });
});

describe('EtiquetaEstado', () => {
  it.each([
    ['PENDIENTE', 'etiqueta-alerta'],
    ['RECIBIDA', 'etiqueta-ok'],
  ])('marca %s con su color', (estado, clase) => {
    render(<EtiquetaEstado estado={estado} />);
    expect(screen.getByText(estado)).toHaveClass('etiqueta', clase);
  });

  it('cualquier otro estado va sin color', () => {
    render(<EtiquetaEstado estado="CANCELADA" />);
    expect(screen.getByText('CANCELADA')).toHaveAttribute('class', 'etiqueta');
  });
});

describe('useDemorado', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('devuelve el valor de entrada enseguida al empezar', () => {
    const { result } = renderHook(() => useDemorado('llave'));
    expect(result.current).toBe('llave');
  });

  it('espera 250 ms sin cambios antes de pasar el valor nuevo', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v }) => useDemorado(v), { initialProps: { v: '' } });

    rerender({ v: 'y' });
    rerender({ v: 'ya' });
    act(() => vi.advanceTimersByTime(200));
    rerender({ v: 'yal' });
    act(() => vi.advanceTimersByTime(249));
    expect(result.current).toBe('');

    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe('yal');
  });

  it('se le puede pedir otra demora', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v }) => useDemorado(v, 1000), { initialProps: { v: 1 } });

    rerender({ v: 2 });
    act(() => vi.advanceTimersByTime(999));
    expect(result.current).toBe(1);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(2);
  });

  it('si la pantalla se cierra antes, no queda nada pendiente', () => {
    vi.useFakeTimers();
    const { rerender, unmount } = renderHook(({ v }) => useDemorado(v), { initialProps: { v: 'a' } });

    rerender({ v: 'b' });
    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
