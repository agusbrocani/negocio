import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CampoFecha } from '../../src/componentes/CampoFecha';

type Props = ComponentProps<typeof CampoFecha>;

// Hoy es jueves 24/12/2026.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 24, 10, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

// El campo dentro de una pantalla que guarda la fecha que le avisa.
function armar(props: Partial<Props> = {}) {
  const alCambiar = vi.fn();
  function Pantalla() {
    const [valor, setValor] = useState(props.valor ?? '');
    return (
      <CampoFecha
        etiqueta="Día"
        {...props}
        valor={valor}
        alCambiar={(v) => {
          alCambiar(v);
          setValor(v);
        }}
      />
    );
  }
  const persona = userEvent.setup();
  const r = render(<Pantalla />);
  return { persona, alCambiar, ...r };
}

const campo = () => screen.getByLabelText('Día');
const botonCalendario = () => screen.getByRole('button', { name: 'Abrir calendario' });
const calendario = () => within(screen.getByRole('dialog', { name: 'Calendario: Día' }));
const dia = (fecha: string) => calendario().getByRole('button', { name: fecha });
const mesVisible = () => calendario().getByText(/^[A-Z][a-z]+ \d{4}$/);
const vaciosAlPrincipio = () => document.querySelectorAll('.calendario-dias > span').length;

describe('CampoFecha', () => {
  describe('escribiendo', () => {
    it('muestra la fecha como DD/MM/AAAA, con la etiqueta asociada al campo', () => {
      armar({ valor: '2026-12-05' });
      expect(campo()).toHaveValue('05/12/2026');
      expect(campo()).toHaveAttribute('placeholder', 'DD/MM/AAAA');
      expect(campo()).toHaveAttribute('aria-invalid', 'false');
    });

    it('pone las barras solas y avisa la fecha recién cuando está completa', async () => {
      const { persona, alCambiar } = armar();

      await persona.type(campo(), '2012');
      expect(campo()).toHaveValue('20/12');
      expect(alCambiar).not.toHaveBeenCalled();

      await persona.type(campo(), '2026');
      expect(campo()).toHaveValue('20/12/2026');
      expect(alCambiar).toHaveBeenCalledTimes(1);
      expect(alCambiar).toHaveBeenCalledWith('2026-12-20');
    });

    it('acepta la fecha escrita con barras y sin ceros: "1/2/2026" es el 01/02/2026', async () => {
      const { persona, alCambiar } = armar();
      await persona.type(campo(), '1/2/2026');
      expect(campo()).toHaveValue('01/02/2026');
      expect(alCambiar).toHaveBeenLastCalledWith('2026-02-01');
    });

    it('una fecha que no existe queda marcada y no se avisa; al salir del campo vuelve la fecha que vale', async () => {
      const { persona, alCambiar } = armar({ valor: '2026-12-20' });
      await persona.clear(campo());
      alCambiar.mockClear();

      await persona.type(campo(), '31022026');
      expect(campo()).toHaveAttribute('aria-invalid', 'true');
      expect(alCambiar).not.toHaveBeenCalled();

      await persona.tab();
      // Al borrar, la fecha quedó vacía: es la que vale.
      expect(campo()).toHaveValue('');
      expect(campo()).toHaveAttribute('aria-invalid', 'false');
    });

    it('a medio escribir no cambia la fecha, y al salir del campo vuelve a mostrar la que vale', async () => {
      const { persona, alCambiar } = armar({ valor: '2026-12-20' });
      await persona.type(campo(), '{Backspace}{Backspace}{Backspace}');
      expect(campo()).toHaveValue('20/12/2');
      expect(campo()).toHaveAttribute('aria-invalid', 'false');

      await persona.tab();

      expect(campo()).toHaveValue('20/12/2026');
      expect(alCambiar).not.toHaveBeenCalled();
    });

    it('fuera de los límites queda marcada y no se avisa', async () => {
      const { persona, alCambiar } = armar({ valor: '2026-12-20', min: '2026-12-10', max: '2026-12-24' });
      await persona.clear(campo());
      alCambiar.mockClear();

      await persona.type(campo(), '25122026');
      expect(campo()).toHaveAttribute('aria-invalid', 'true');
      await persona.clear(campo());
      await persona.type(campo(), '09122026');
      expect(campo()).toHaveAttribute('aria-invalid', 'true');
      expect(alCambiar).not.toHaveBeenCalledWith(expect.stringMatching(/^2026/));

      await persona.clear(campo());
      await persona.type(campo(), '10122026');
      expect(campo()).toHaveAttribute('aria-invalid', 'false');
      expect(alCambiar).toHaveBeenLastCalledWith('2026-12-10');
    });

    it('borrar el campo deja la fecha vacía', async () => {
      const { persona, alCambiar } = armar({ valor: '2026-12-20' });
      await persona.clear(campo());
      expect(alCambiar).toHaveBeenCalledWith('');
      await persona.tab();
      expect(campo()).toHaveValue('');
    });

    it('si la fecha cambia desde afuera, muestra la nueva', () => {
      const alCambiar = vi.fn();
      const { rerender } = render(<CampoFecha etiqueta="Día" valor="2026-12-20" alCambiar={alCambiar} />);
      rerender(<CampoFecha etiqueta="Día" valor="2026-11-03" alCambiar={alCambiar} />);
      expect(campo()).toHaveValue('03/11/2026');
      rerender(<CampoFecha etiqueta="Día" valor="" alCambiar={alCambiar} />);
      expect(campo()).toHaveValue('');
    });
  });

  describe('con el calendario', () => {
    it('abre en el mes de la fecha elegida, con el foco en ella, y marca hoy', async () => {
      const { persona } = armar({ valor: '2026-12-20' });

      await persona.click(botonCalendario());

      expect(botonCalendario()).toHaveAttribute('aria-expanded', 'true');
      expect(mesVisible()).toHaveTextContent('Diciembre 2026');
      expect(dia('20/12/2026')).toHaveAttribute('aria-pressed', 'true');
      expect(dia('20/12/2026')).toHaveFocus();
      expect(dia('24/12/2026')).toHaveAttribute('aria-current', 'date');
      expect(dia('23/12/2026')).not.toHaveAttribute('aria-current');
      expect(calendario().getAllByRole('button', { name: /\/12\/2026$/ })).toHaveLength(31);
      // El 1/12/2026 es martes: la semana empieza el lunes.
      expect(vaciosAlPrincipio()).toBe(1);
    });

    it('elegir un día lo pone en el campo, avisa la fecha y cierra el calendario', async () => {
      const { persona, alCambiar } = armar({ valor: '2026-12-20' });
      await persona.click(botonCalendario());

      await persona.click(calendario().getByRole('button', { name: 'Mes anterior' }));
      expect(mesVisible()).toHaveTextContent('Noviembre 2026');
      expect(vaciosAlPrincipio()).toBe(6);
      expect(calendario().queryByRole('button', { pressed: true })).not.toBeInTheDocument();
      await persona.click(dia('05/11/2026'));

      expect(alCambiar).toHaveBeenCalledWith('2026-11-05');
      expect(campo()).toHaveValue('05/11/2026');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(botonCalendario()).toHaveFocus();
      expect(botonCalendario()).toHaveAttribute('aria-expanded', 'false');
    });

    it('pasa de año al cambiar de mes', async () => {
      const { persona } = armar({ valor: '2027-01-15' });
      await persona.click(botonCalendario());
      expect(mesVisible()).toHaveTextContent('Enero 2027');

      await persona.click(calendario().getByRole('button', { name: 'Mes anterior' }));
      expect(mesVisible()).toHaveTextContent('Diciembre 2026');
      await persona.click(calendario().getByRole('button', { name: 'Mes siguiente' }));
      await persona.click(calendario().getByRole('button', { name: 'Mes siguiente' }));
      expect(mesVisible()).toHaveTextContent('Febrero 2027');
      expect(calendario().getAllByRole('button', { name: /\/02\/2027$/ })).toHaveLength(28);
      // El 1/2/2027 es lunes.
      expect(vaciosAlPrincipio()).toBe(0);
    });

    it('sin fecha abre en el mes de hoy, con el foco en hoy', async () => {
      const { persona } = armar();
      await persona.click(botonCalendario());
      expect(mesVisible()).toHaveTextContent('Diciembre 2026');
      expect(dia('24/12/2026')).toHaveFocus();
    });

    it('no deja elegir días ni ir a meses fuera de los límites', async () => {
      const { persona } = armar({ min: '2026-11-15', max: '2026-12-24' });
      await persona.click(botonCalendario());

      expect(dia('24/12/2026')).toBeEnabled();
      expect(dia('25/12/2026')).toBeDisabled();
      expect(calendario().getByRole('button', { name: 'Mes siguiente' })).toBeDisabled();
      await persona.click(calendario().getByRole('button', { name: 'Mes anterior' }));
      expect(dia('14/11/2026')).toBeDisabled();
      expect(dia('15/11/2026')).toBeEnabled();
      expect(calendario().getByRole('button', { name: 'Mes anterior' })).toBeDisabled();
    });

    it('si hoy está fuera de los límites, abre en el mes del límite y con el foco en el primer día que se puede elegir', async () => {
      const { persona, unmount } = armar({ max: '2026-10-20' });
      await persona.click(botonCalendario());
      expect(mesVisible()).toHaveTextContent('Octubre 2026');
      expect(dia('01/10/2026')).toHaveFocus();
      unmount();

      const otro = armar({ min: '2027-03-10' });
      await otro.persona.click(botonCalendario());
      expect(mesVisible()).toHaveTextContent('Marzo 2027');
      expect(dia('10/03/2027')).toHaveFocus();
    });

    it('si los límites se cruzan no hay ningún día para elegir', async () => {
      const { persona } = armar({ min: '2026-12-20', max: '2026-12-10' });
      await persona.click(botonCalendario());
      const dias = calendario().getAllByRole('button', { name: /\/12\/2026$/ });
      expect(dias.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
      expect(botonCalendario()).toHaveFocus();
    });

    it('se cierra con Escape, con un clic afuera o con el mismo botón, sin cambiar la fecha', async () => {
      const { persona, alCambiar } = armar({ valor: '2026-12-20' });

      await persona.click(botonCalendario());
      await persona.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(botonCalendario()).toHaveFocus();

      await persona.click(botonCalendario());
      // Un clic adentro del calendario no lo cierra.
      fireEvent.mouseDown(dia('10/12/2026'));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      fireEvent.mouseDown(document.body);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await persona.click(botonCalendario());
      await persona.keyboard('{ArrowLeft}');
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      await persona.click(botonCalendario());
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      expect(alCambiar).not.toHaveBeenCalled();
      expect(campo()).toHaveValue('20/12/2026');
    });

    it('se abre hacia la izquierda si a la derecha no entra', async () => {
      const { persona } = armar();
      const caja = campo().parentElement!;
      const medida = vi.spyOn(caja, 'getBoundingClientRect');

      medida.mockReturnValue({ left: window.innerWidth - 200 } as DOMRect);
      await persona.click(botonCalendario());
      expect(screen.getByRole('dialog')).toHaveClass('calendario', 'calendario-derecha');
      await persona.click(botonCalendario());

      medida.mockReturnValue({ left: 20 } as DOMRect);
      await persona.click(botonCalendario());
      expect(screen.getByRole('dialog')).not.toHaveClass('calendario-derecha');
    });
  });
});
