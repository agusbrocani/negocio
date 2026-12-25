import { render, screen } from '@testing-library/react';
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

describe('Cobro', () => {
  describe('con un solo medio', () => {
    it('tocar un medio cobra el total entero con ese medio', async () => {
      const { persona, alCobrar } = armar();

      await persona.click(boton('Transferencia'));

      expect(alCobrar).toHaveBeenCalledTimes(1);
      expect(alCobrar).toHaveBeenCalledWith([{ medio: 'Transferencia', monto: 9500 }]);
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

      // El medio que quedó vacío no se manda.
      expect(alCobrar).toHaveBeenCalledWith([
        { medio: 'Efectivo', monto: 5000 },
        { medio: 'Tarjeta', monto: 4500 },
      ]);
    });

    it('acepta montos con coma decimal y no manda los medios en cero', async () => {
      const { persona, alCobrar } = armar({ total: 1000.5 });
      await persona.click(boton('Dividir pago'));

      await persona.type(monto('Efectivo'), '0');
      await persona.type(monto('Transferencia'), '$ 1000,50');
      expect(estado()).toHaveTextContent('Completo');

      await persona.click(boton('Cobrar'));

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
