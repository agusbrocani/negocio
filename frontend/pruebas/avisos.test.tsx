import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProveedorAvisos, useAvisar } from '../src/avisos';

// Botones que disparan avisos como lo hacen las pantallas.
function Disparador() {
  const avisar = useAvisar();
  return (
    <>
      <button type="button" onClick={() => avisar('Venta registrada')}>
        Aviso bueno
      </button>
      <button type="button" onClick={() => avisar('No se pudo anular la venta', 'error')}>
        Aviso de error
      </button>
      <button type="button" onClick={() => ['Uno', 'Dos', 'Tres', 'Cuatro'].forEach((t) => avisar(t))}>
        Cuatro avisos
      </button>
    </>
  );
}

// Con relojes falsos se usa fireEvent: userEvent queda esperando un setTimeout(0) de Testing Library que nunca llega.
function renderizar() {
  render(
    <ProveedorAvisos>
      <Disparador />
    </ProveedorAvisos>,
  );
}

const tocar = (nombre: string) => fireEvent.click(screen.getByRole('button', { name: nombre }));

const zona = () => screen.getByRole('status');

describe('avisos', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('muestra el aviso en una zona que leen los lectores de pantalla', () => {
    renderizar();

    expect(zona()).toHaveAttribute('aria-live', 'polite');
    expect(zona()).toBeEmptyDOMElement();
    tocar('Aviso bueno');

    expect(zona()).toHaveTextContent('Venta registrada');
    expect(screen.getByText('Venta registrada')).not.toHaveClass('mensaje-error');
  });

  it('los avisos de error se distinguen de los buenos', () => {
    renderizar();

    tocar('Aviso de error');

    expect(screen.getByText('No se pudo anular la venta')).toHaveClass('mensaje', 'mensaje-error');
  });

  it('el aviso bueno se va solo a los 4,5 segundos', () => {
    renderizar();
    tocar('Aviso bueno');

    act(() => vi.advanceTimersByTime(4499));
    expect(screen.getByText('Venta registrada')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Venta registrada')).not.toBeInTheDocument();
  });

  it('el aviso de error queda más tiempo: se va a los 7 segundos', () => {
    renderizar();
    tocar('Aviso de error');

    act(() => vi.advanceTimersByTime(6999));
    expect(screen.getByText('No se pudo anular la venta')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('No se pudo anular la venta')).not.toBeInTheDocument();
  });

  it('muestra como mucho los tres últimos avisos', () => {
    renderizar();

    tocar('Cuatro avisos');

    expect(screen.queryByText('Uno')).not.toBeInTheDocument();
    expect([...zona().children].map((m) => m.textContent)).toEqual(['Dos', 'Tres', 'Cuatro']);
  });

  it('cada aviso se va a su tiempo sin llevarse a los otros', () => {
    renderizar();
    tocar('Aviso de error');
    act(() => vi.advanceTimersByTime(3000));
    tocar('Aviso bueno');

    act(() => vi.advanceTimersByTime(4000));
    expect(screen.queryByText('No se pudo anular la venta')).not.toBeInTheDocument();
    expect(screen.getByText('Venta registrada')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(500));
    expect(zona()).toBeEmptyDOMElement();
  });

  it('fuera del proveedor, avisar no hace nada ni rompe la pantalla', () => {
    render(<Disparador />);

    tocar('Aviso bueno');

    expect(screen.queryByText('Venta registrada')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
