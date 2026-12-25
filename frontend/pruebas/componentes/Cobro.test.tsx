import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Cobro } from '../../src/componentes/Cobro';

function armar(props: Partial<ComponentProps<typeof Cobro>> = {}) {
  const alCobrar = vi.fn();
  const persona = userEvent.setup();
  const r = render(<Cobro total={9500} alCobrar={alCobrar} {...props} />);
  return { persona, alCobrar, ...r };
}

const boton = (nombre: string) => screen.getByRole('button', { name: nombre });
const monto = (medio: string) => screen.getByLabelText(medio);
const estado = () => screen.getByText(/^(Completo|Falta|Sobra|Hay un monto|No hay nada)/);
const seleccion = (campo: HTMLElement) => [(campo as HTMLInputElement).selectionStart, (campo as HTMLInputElement).selectionEnd];

describe('Cobro', () => {
  describe('con un solo medio', () => {
    it('tocar un medio pide confirmar el total con ese medio y recién al confirmar cobra', async () => {
      const { persona, alCobrar } = armar();

      await persona.click(boton('Transferencia'));

      const ventana = within(screen.getByRole('dialog', { name: '¿Confirmás el pago?' }));
      expect(ventana.getByText('Transferencia')).toBeInTheDocument();
      expect(ventana.getByText('$9.500')).toBeInTheDocument();
      expect(ventana.queryByText('Total')).not.toBeInTheDocument();
      expect(alCobrar).not.toHaveBeenCalled();
      // El foco queda en Volver: un Enter de más no cobra.
      expect(ventana.getByRole('button', { name: 'Volver' })).toHaveFocus();

      await persona.click(ventana.getByRole('button', { name: 'Confirmar' }));

      expect(alCobrar).toHaveBeenCalledTimes(1);
      expect(alCobrar).toHaveBeenCalledWith([{ medio: 'Transferencia', monto: 9500 }]);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('si no se confirma no cobra: Volver o Escape cierran la confirmación', async () => {
      const { persona, alCobrar } = armar();

      await persona.click(boton('Efectivo'));
      await persona.click(boton('Volver'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(boton('Efectivo')).toHaveFocus();

      await persona.click(boton('Tarjeta'));
      await persona.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      expect(alCobrar).not.toHaveBeenCalled();
    });

    it('ofrece los tres medios y la opción de dividir el pago', () => {
      armar();
      for (const nombre of ['Efectivo', 'Transferencia', 'Tarjeta', 'Dividir pago']) expect(boton(nombre)).toBeEnabled();
    });

    it('sin total para cobrar no deja cobrar ni dividir', () => {
      armar({ total: 0 });
      for (const nombre of ['Efectivo', 'Transferencia', 'Tarjeta', 'Dividir pago']) expect(boton(nombre)).toBeDisabled();
    });

    it('deshabilitado no deja cobrar aunque haya total', () => {
      armar({ deshabilitado: true });
      for (const nombre of ['Efectivo', 'Transferencia', 'Tarjeta', 'Dividir pago']) expect(boton(nombre)).toBeDisabled();
    });
  });

  describe('con el pago dividido', () => {
    it('muestra un monto por medio y arranca diciendo cuánto falta', async () => {
      const { persona } = armar();

      await persona.click(boton('Dividir pago'));

      for (const medio of ['Efectivo', 'Transferencia', 'Tarjeta']) expect(monto(medio)).toHaveValue('');
      expect(estado()).toHaveTextContent('Falta $9.500');
      expect(boton('Cobrar')).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'Efectivo' })).not.toBeInTheDocument();
    });

    it('va diciendo cuánto falta o sobra y cobra recién cuando los montos completan el total', async () => {
      const { persona, alCobrar } = armar();
      await persona.click(boton('Dividir pago'));

      await persona.type(monto('Efectivo'), '5000');
      expect(estado()).toHaveTextContent('Falta $4.500');
      expect(estado()).toHaveClass('aviso-alerta');

      // Al entrar a Tarjeta se propone lo que falta: se borra para poner otro monto.
      await persona.clear(monto('Tarjeta'));
      await persona.type(monto('Tarjeta'), '5000');
      expect(estado()).toHaveTextContent('Sobra $500');
      expect(estado()).toHaveClass('aviso-error');
      expect(boton('Cobrar')).toBeDisabled();

      await persona.clear(monto('Tarjeta'));
      await persona.type(monto('Tarjeta'), '4.500');
      expect(estado()).toHaveTextContent('Completo');
      expect(estado()).toHaveClass('aviso-ok');
      expect(boton('Cobrar')).toBeEnabled();

      await persona.click(boton('Cobrar'));

      // La confirmación muestra cuánto se cobra con cada medio y el total.
      expect(screen.getByRole('dialog', { name: '¿Confirmás el pago?' })).toHaveTextContent('Efectivo$5.000Tarjeta$4.500Total$9.500');
      expect(alCobrar).not.toHaveBeenCalled();
      await persona.click(boton('Confirmar'));

      // El medio que quedó vacío no se manda.
      expect(alCobrar).toHaveBeenCalledWith([
        { medio: 'Efectivo', monto: 5000 },
        { medio: 'Tarjeta', monto: 4500 },
      ]);
    });

    it('con un monto cargado, al elegir otro medio propone lo que falta, seleccionado para poder cambiarlo', async () => {
      const { persona, alCobrar } = armar();
      await persona.click(boton('Dividir pago'));
      await persona.type(monto('Efectivo'), '4000');

      await persona.click(monto('Transferencia'));
      expect(monto('Transferencia')).toHaveValue('5500');
      expect(estado()).toHaveTextContent('Completo');
      // Lo que se escribe reemplaza lo propuesto.
      expect(seleccion(monto('Transferencia'))).toEqual([0, 4]);
      await persona.keyboard('3000');
      expect(monto('Transferencia')).toHaveValue('3000');
      expect(estado()).toHaveTextContent('Falta $2.500');
      // Otro clic en el mismo medio ya no selecciona todo: deja poner el cursor.
      await persona.click(monto('Transferencia'));
      expect(seleccion(monto('Transferencia'))).toEqual([4, 4]);

      // Pasando con el teclado también lo propone seleccionado.
      await persona.tab();
      expect(monto('Tarjeta')).toHaveFocus();
      expect(monto('Tarjeta')).toHaveValue('2500');
      expect(seleccion(monto('Tarjeta'))).toEqual([0, 4]);
      await persona.keyboard('2500');
      expect(monto('Tarjeta')).toHaveValue('2500');
      // Después de escribir, un clic tampoco vuelve a seleccionar todo.
      await persona.click(monto('Tarjeta'));
      expect(seleccion(monto('Tarjeta'))).toEqual([4, 4]);

      await persona.click(boton('Cobrar'));
      await persona.click(boton('Confirmar'));
      expect(alCobrar).toHaveBeenCalledWith([
        { medio: 'Efectivo', monto: 4000 },
        { medio: 'Transferencia', monto: 3000 },
        { medio: 'Tarjeta', monto: 2500 },
      ]);
    });

    it('lo propuesto queda seleccionado al entrar y, si el clic del mouse mueve el cursor, lo vuelve a seleccionar una sola vez', async () => {
      const { persona } = armar();
      await persona.click(boton('Dividir pago'));
      await persona.type(monto('Efectivo'), '4000');
      const campo = monto('Transferencia') as HTMLInputElement;

      act(() => campo.focus());
      expect(campo).toHaveValue('5500');
      expect(seleccion(campo)).toEqual([0, 4]);

      // El navegador deja el cursor donde se hizo clic; al soltar el botón se vuelve a seleccionar todo.
      campo.setSelectionRange(2, 2);
      expect(fireEvent.mouseUp(campo)).toBe(false);
      expect(seleccion(campo)).toEqual([0, 4]);

      // Los clics siguientes dejan el cursor donde se hizo clic.
      campo.setSelectionRange(2, 2);
      expect(fireEvent.mouseUp(campo)).toBe(true);
      expect(seleccion(campo)).toEqual([2, 2]);
    });

    it('propone lo que falta también con centavos', async () => {
      const { persona, alCobrar } = armar({ total: 1000.5 });
      await persona.click(boton('Dividir pago'));
      await persona.type(monto('Efectivo'), '600');

      await persona.click(monto('Tarjeta'));

      expect(monto('Tarjeta')).toHaveValue('400,5');
      await persona.click(boton('Cobrar'));
      await persona.click(boton('Confirmar'));
      expect(alCobrar).toHaveBeenCalledWith([
        { medio: 'Efectivo', monto: 600 },
        { medio: 'Tarjeta', monto: 400.5 },
      ]);
    });

    it('no propone nada sin montos cargados, con un monto no válido, si no falta nada o en un medio que ya tiene monto', async () => {
      const { persona } = armar();
      await persona.click(boton('Dividir pago'));

      // Sin ningún monto cargado.
      await persona.click(monto('Efectivo'));
      expect(monto('Efectivo')).toHaveValue('');

      // Con un monto que no es válido.
      await persona.type(monto('Efectivo'), '4000');
      await persona.clear(monto('Transferencia'));
      await persona.type(monto('Transferencia'), 'mil');
      await persona.click(monto('Tarjeta'));
      expect(monto('Tarjeta')).toHaveValue('');

      // Si los montos ya completan el total.
      await persona.clear(monto('Transferencia'));
      await persona.type(monto('Transferencia'), '5500');
      await persona.click(monto('Tarjeta'));
      expect(monto('Tarjeta')).toHaveValue('');

      // En un medio que ya tiene monto.
      await persona.clear(monto('Transferencia'));
      await persona.type(monto('Transferencia'), '1000');
      await persona.click(monto('Efectivo'));
      expect(monto('Efectivo')).toHaveValue('4000');
      expect(estado()).toHaveTextContent('Falta $4.500');
    });

    it('acepta montos con coma decimal y no manda los medios en cero', async () => {
      const { persona, alCobrar } = armar({ total: 1000.5 });
      await persona.click(boton('Dividir pago'));

      await persona.type(monto('Efectivo'), '0');
      await persona.type(monto('Transferencia'), '$ 1000,50');
      expect(estado()).toHaveTextContent('Completo');

      await persona.click(boton('Cobrar'));
      await persona.click(boton('Confirmar'));

      expect(alCobrar).toHaveBeenCalledWith([{ medio: 'Transferencia', monto: 1000.5 }]);
    });

    it('avisa si un monto no es un número o es negativo y no deja cobrar', async () => {
      const { persona } = armar();
      await persona.click(boton('Dividir pago'));
      await persona.type(monto('Transferencia'), '9500');
      expect(estado()).toHaveTextContent('Completo');

      await persona.type(monto('Efectivo'), 'mil');
      expect(estado()).toHaveTextContent('Hay un monto que no es válido.');
      expect(estado()).toHaveClass('aviso-error');
      expect(boton('Cobrar')).toBeDisabled();

      await persona.clear(monto('Efectivo'));
      await persona.type(monto('Efectivo'), '-100');
      expect(estado()).toHaveTextContent('Hay un monto que no es válido.');
      expect(boton('Cobrar')).toBeDisabled();
    });

    it('usa el texto que se le pasa para el botón de cobrar', async () => {
      const { persona } = armar({ textoDividido: 'Cobrar seña' });

      await persona.click(boton('Dividir pago'));

      expect(boton('Cobrar seña')).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'Cobrar' })).not.toBeInTheDocument();
    });

    it('deshabilitado no deja cobrar aunque los montos estén completos', async () => {
      const { persona, alCobrar, rerender } = armar();
      await persona.click(boton('Dividir pago'));
      await persona.type(monto('Efectivo'), '9500');
      expect(boton('Cobrar')).toBeEnabled();

      rerender(<Cobro total={9500} alCobrar={alCobrar} deshabilitado />);

      expect(estado()).toHaveTextContent('Completo');
      expect(boton('Cobrar')).toBeDisabled();
    });

    it('sin total para cobrar avisa que no hay nada para cobrar en lugar de decir Completo', async () => {
      const { persona, alCobrar, rerender } = armar();
      await persona.click(boton('Dividir pago'));

      rerender(<Cobro total={0} alCobrar={alCobrar} />);

      expect(estado()).toHaveTextContent('No hay nada para cobrar.');
      expect(estado()).toHaveClass('aviso-alerta');
      expect(estado()).not.toHaveClass('aviso-ok');
      expect(boton('Cobrar')).toBeDisabled();
    });

    it('sin total para cobrar no dice que sobra lo cargado, pero sí avisa si un monto no es válido', async () => {
      const { persona, alCobrar, rerender } = armar();
      await persona.click(boton('Dividir pago'));
      await persona.type(monto('Efectivo'), '5000');

      rerender(<Cobro total={0} alCobrar={alCobrar} deshabilitado />);

      expect(estado()).toHaveTextContent('No hay nada para cobrar.');
      expect(boton('Cobrar')).toBeDisabled();
      await persona.type(monto('Tarjeta'), 'x');
      expect(estado()).toHaveTextContent('Hay un monto que no es válido.');
    });

    it('volver a un solo medio descarta los montos cargados', async () => {
      const { persona, alCobrar } = armar();
      await persona.click(boton('Dividir pago'));
      await persona.type(monto('Efectivo'), '3000');

      await persona.click(boton('Volver a un solo medio'));

      expect(boton('Efectivo')).toBeEnabled();
      expect(screen.queryByLabelText('Efectivo')).not.toBeInTheDocument();
      await persona.click(boton('Dividir pago'));
      expect(monto('Efectivo')).toHaveValue('');
      expect(estado()).toHaveTextContent('Falta $9.500');
      expect(alCobrar).not.toHaveBeenCalled();
    });
  });
});
