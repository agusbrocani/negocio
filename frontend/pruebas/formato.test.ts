import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  copiarTexto,
  cuando,
  desdeISO,
  diaRelativo,
  DIAS_CORTOS,
  diaTrabajo,
  fechaCorta,
  formatearFecha,
  hora,
  hoyISO,
  isoATexto,
  isoLocal,
  leerFecha,
  leerEntero,
  leerNumero,
  numeroATexto,
  plata,
  plural,
  precioTexto,
  redondear2,
  sumarDias,
} from '../src/formato';

describe('plata', () => {
  it('muestra los pesos con punto de miles y sin decimales', () => {
    expect(plata(0)).toBe('$0');
    expect(plata(999)).toBe('$999');
    expect(plata(4750)).toBe('$4.750');
    expect(plata(1234567)).toBe('$1.234.567');
  });

  it('redondea los centavos al peso más cercano', () => {
    expect(plata(1234.5)).toBe('$1.235');
    expect(plata(1234.49)).toBe('$1.234');
  });

  it('pone el signo menos adelante del peso en los montos negativos', () => {
    expect(plata(-4750)).toBe('-$4.750');
  });

  it('no muestra nada si no hay un número válido', () => {
    expect(plata(null)).toBe('');
    expect(plata(undefined)).toBe('');
    expect(plata(Number.NaN)).toBe('');
    expect(plata(Number.POSITIVE_INFINITY)).toBe('');
  });
});

describe('precioTexto', () => {
  it('dice "A definir" cuando el artículo no tiene precio', () => {
    expect(precioTexto(null)).toBe('A definir');
    expect(precioTexto(undefined)).toBe('A definir');
  });

  it('muestra el precio en pesos cuando lo tiene', () => {
    expect(precioTexto(4750)).toBe('$4.750');
    expect(precioTexto(0)).toBe('$0');
  });
});

describe('redondear2', () => {
  it('deja dos decimales y corrige los errores de la coma flotante', () => {
    expect(redondear2(0.1 + 0.2)).toBe(0.3);
    expect(redondear2(10.126)).toBe(10.13);
    expect(redondear2(3)).toBe(3);
  });
});

describe('leerNumero', () => {
  it.each([
    ['4750', 4750],
    ['4.750', 4750],
    ['1.234.567', 1234567],
    ['4.750,50', 4750.5],
    ['$ 4750.5', 4750.5],
    ['4,750.50', 4750.5],
    ['1,234', 1234],
    ['1,234,567', 1234567],
    ['4,5', 4.5],
    ['12.5', 12.5],
    ['.5', 0.5],
    ['-3', -3],
    ['  $4.750  ', 4750],
  ])('entiende "%s" como %d', (texto, numero) => {
    expect(leerNumero(texto)).toBe(numero);
  });

  it.each(['', '   ', '$', 'abc', '12a', '1.2.3', '4,5,6'])('devuelve null si "%s" no es un número', (texto) => {
    expect(leerNumero(texto)).toBeNull();
  });

  it('devuelve null si el número es tan grande que no se puede representar', () => {
    expect(leerNumero('9'.repeat(400))).toBeNull();
  });
});

describe('numeroATexto', () => {
  it('escribe el número con coma decimal para cargarlo en un campo', () => {
    expect(numeroATexto(4750.5)).toBe('4750,5');
    expect(numeroATexto(10)).toBe('10');
    expect(numeroATexto(0)).toBe('0');
  });

  it('deja el campo vacío si no hay número', () => {
    expect(numeroATexto(null)).toBe('');
    expect(numeroATexto(undefined)).toBe('');
  });
});

describe('leerEntero', () => {
  it('acepta enteros, con signo y espacios alrededor', () => {
    expect(leerEntero(' 12 ')).toBe(12);
    expect(leerEntero('-3')).toBe(-3);
    expect(leerEntero('0')).toBe(0);
  });

  it.each(['', '1.5', '1,5', 'a', '3 4'])('devuelve null si "%s" no es un entero', (texto) => {
    expect(leerEntero(texto)).toBeNull();
  });
});

describe('fechas DD/MM/AAAA', () => {
  it('isoATexto pasa de AAAA-MM-DD a DD/MM/AAAA, y sin fecha no muestra nada', () => {
    expect(isoATexto('2026-12-24')).toBe('24/12/2026');
    expect(isoATexto('2027-01-05')).toBe('05/01/2027');
    expect(isoATexto('')).toBe('');
  });

  it('leerFecha pasa de DD/MM/AAAA a AAAA-MM-DD', () => {
    expect(leerFecha('24/12/2026')).toBe('2026-12-24');
    expect(leerFecha('29/02/2028')).toBe('2028-02-29');
  });

  it.each(['', '24/12', '24/12/26', '2026-12-24', '24-12-2026', ' 24/12/2026', '31/02/2026', '29/02/2026', '00/12/2026', '24/13/2026', '24/00/2026', '01/01/0020'])(
    'leerFecha devuelve null si "%s" no es una fecha completa que exista',
    (texto) => {
      expect(leerFecha(texto)).toBeNull();
    },
  );

  it.each([
    ['2', '2'],
    ['24', '24'],
    ['241', '24/1'],
    ['2412', '24/12'],
    ['24122', '24/12/2'],
    ['24122026', '24/12/2026'],
    ['24/12/2026', '24/12/2026'],
    ['241220269', '24/12/2026'],
    ['24/', '24'],
    ['1/', '01'],
    ['1/2/2026', '01/02/2026'],
    ['1-2-2026', '01/02/2026'],
    ['1.2.2026', '01/02/2026'],
    ['24/1/', '24/01'],
    ['/24', '24'],
    ['24//12', '24/12'],
    ['ab24c12x2026', '24/12/2026'],
    ['', ''],
  ])('formatearFecha deja "%s" como "%s"', (entrada, salida) => {
    expect(formatearFecha(entrada)).toBe(salida);
  });
});

describe('fechas', () => {
  beforeEach(() => {
    // Jueves 24 de diciembre de 2026, 10:00 hora local.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 24, 10, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('isoLocal arma la fecha AAAA-MM-DD con ceros a la izquierda y en hora local', () => {
    expect(isoLocal(new Date(2025, 0, 5))).toBe('2025-01-05');
    expect(isoLocal(new Date(2025, 11, 21, 23, 59))).toBe('2025-12-21');
  });

  it('hoyISO devuelve la fecha de hoy', () => {
    expect(hoyISO()).toBe('2026-12-24');
  });

  it('desdeISO lee la fecha a la medianoche local', () => {
    const d = desdeISO('2025-03-07');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2025, 2, 7, 0]);
  });

  it('desdeISO completa con el primer mes y el primer día si faltan', () => {
    expect(isoLocal(desdeISO('2025'))).toBe('2025-01-01');
    expect(isoLocal(desdeISO('2025-06'))).toBe('2025-06-01');
  });

  it('sumarDias pasa de mes y de año, hacia adelante y hacia atrás', () => {
    expect(sumarDias('2025-12-30', 3)).toBe('2026-01-02');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(sumarDias('2026-12-24', 0)).toBe('2026-12-24');
  });

  it('los días cortos de la semana empiezan en domingo', () => {
    expect(DIAS_CORTOS).toEqual(['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']);
  });

  it('hora muestra horas y minutos con dos cifras', () => {
    expect(hora('2025-12-21T09:05:00')).toBe('09:05');
    expect(hora('2025-12-21T15:30:00')).toBe('15:30');
  });

  it('fechaCorta muestra día y mes si es de este año, y el año si no', () => {
    expect(fechaCorta('2026-12-21')).toBe('21/12');
    expect(fechaCorta('2026-03-05')).toBe('05/03');
    expect(fechaCorta('2025-12-21')).toBe('21/12/2025');
  });

  it('fechaCorta acepta un momento con hora o un objeto Date', () => {
    expect(fechaCorta('2026-07-09T18:30:00')).toBe('09/07');
    expect(fechaCorta(new Date(2024, 1, 29))).toBe('29/02/2024');
  });

  it('diaRelativo dice Hoy, Mañana y Ayer', () => {
    expect(diaRelativo('2026-12-24')).toBe('Hoy');
    expect(diaRelativo('2026-12-25')).toBe('Mañana');
    expect(diaRelativo('2026-12-23')).toBe('Ayer');
  });

  it('diaRelativo nombra el día de la semana para los próximos seis días', () => {
    expect(diaRelativo('2026-12-26')).toBe('Sábado 26/12');
    expect(diaRelativo('2026-12-30')).toBe('Miércoles 30/12');
  });

  it('diaRelativo muestra la fecha para lo que está a una semana o más, o pasó hace más de un día', () => {
    expect(diaRelativo('2026-12-31')).toBe('31/12');
    expect(diaRelativo('2026-12-22')).toBe('22/12');
    expect(diaRelativo('2027-01-02')).toBe('02/01/2027');
  });

  it('cuando muestra el día relativo y la hora de un registro', () => {
    expect(cuando('2026-12-24T09:05:00')).toBe('Hoy, 09:05');
    expect(cuando('2026-12-23T18:30:00')).toBe('Ayer, 18:30');
    expect(cuando('2026-12-21T10:42:00')).toBe('21/12, 10:42');
  });

  it('diaTrabajo muestra el día y la hora del trabajo si los tiene', () => {
    expect(diaTrabajo('2026-12-24', '15:00')).toBe('Hoy, 15:00');
    expect(diaTrabajo('2026-12-25', null)).toBe('Mañana');
    expect(diaTrabajo('2026-12-28', '10:00')).toBe('Lunes 28/12, 10:00');
  });

  it('diaTrabajo avisa cuando el trabajo no tiene día', () => {
    expect(diaTrabajo(null, null)).toBe('Sin día');
    expect(diaTrabajo(null, '15:00')).toBe('Sin día, 15:00');
  });
});

describe('plural', () => {
  it('usa el singular sólo para uno', () => {
    expect(plural(1, 'artículo', 'artículos')).toBe('1 artículo');
    expect(plural(2, 'artículo', 'artículos')).toBe('2 artículos');
    expect(plural(0, 'artículo', 'artículos')).toBe('0 artículos');
  });
});

describe('copiarTexto', () => {
  const original = Object.getOwnPropertyDescriptor(document, 'execCommand');

  function simularCopia(resultado: () => boolean) {
    const vistos: { comando: string; texto: string; seleccionado: string; soloLectura: boolean }[] = [];
    const execCommand = vi.fn((comando: string) => {
      const area = document.querySelector('textarea')!;
      vistos.push({
        comando,
        texto: area.value,
        seleccionado: area.value.slice(area.selectionStart, area.selectionEnd),
        soloLectura: area.hasAttribute('readonly'),
      });
      return resultado();
    });
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true, writable: true });
    return { execCommand, vistos };
  }

  afterEach(() => {
    if (original) Object.defineProperty(document, 'execCommand', original);
    else delete (document as { execCommand?: unknown }).execCommand;
  });

  it('copia el texto seleccionándolo en un campo oculto y lo saca después', () => {
    const { vistos } = simularCopia(() => true);

    expect(copiarTexto('Llave Yale 3 x $4.750')).toBe(true);

    expect(vistos).toEqual([
      { comando: 'copy', texto: 'Llave Yale 3 x $4.750', seleccionado: 'Llave Yale 3 x $4.750', soloLectura: true },
    ]);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('pone el campo fuera de la vista para que no se vea al copiar', () => {
    let estilo: { position: string; top: string } | undefined;
    simularCopia(() => {
      const area = document.querySelector('textarea')!;
      estilo = { position: area.style.position, top: area.style.top };
      return true;
    });

    copiarTexto('hola');

    expect(estilo).toEqual({ position: 'fixed', top: '-1000px' });
  });

  it('avisa que no se pudo copiar si el navegador lo rechaza', () => {
    simularCopia(() => false);

    expect(copiarTexto('hola')).toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('avisa que no se pudo copiar si el navegador tira un error, y no deja el campo', () => {
    simularCopia(() => {
      throw new Error('No permitido');
    });

    expect(copiarTexto('hola')).toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });
});
