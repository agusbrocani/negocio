import { describe, expect, it } from 'vitest';
import {
  ErrorApp,
  escaparLike,
  esDuplicado,
  esquemaPagos,
  falla,
  fechaISO,
  idParam,
  leer,
  MEDIOS,
  plata,
  redondear2,
  texto,
  textoONulo,
} from '../src/util.js';
import { z } from 'zod';

describe('ErrorApp y falla', () => {
  it('guardan el código HTTP, el mensaje y los datos extra', () => {
    const e = falla(409, 'Ya existe.', { campo: 'mail' });
    expect(e).toBeInstanceOf(ErrorApp);
    expect(e).toBeInstanceOf(Error);
    expect(e.status).toBe(409);
    expect(e.message).toBe('Ya existe.');
    expect(e.extra).toEqual({ campo: 'mail' });
  });

  it('sin datos extra, extra queda vacío', () => {
    expect(falla(400, 'Mal.').extra).toBeUndefined();
  });
});

describe('leer', () => {
  const esquema = z.object({ n: z.number({ error: 'Falta el número.' }) });

  it('devuelve los datos válidos', () => {
    expect(leer(esquema, { n: 3 })).toEqual({ n: 3 });
  });

  it('con datos inválidos tira un 400 con el mensaje del primer problema', () => {
    expect(() => leer(esquema, {})).toThrow(expect.objectContaining({ status: 400, message: 'Falta el número.' }));
  });

  it('los mensajes que no tienen uno propio salen en castellano', () => {
    try {
      leer(z.string(), 5);
      expect.unreachable();
    } catch (e) {
      expect((e as ErrorApp).message).toMatch(/esperado|inválid/i);
    }
  });

  it('si la validación no trae ningún problema, usa un mensaje genérico', () => {
    const raro = { safeParse: () => ({ success: false, error: { issues: [] } }) } as unknown as z.ZodType;
    expect(() => leer(raro, 1)).toThrow('Los datos no son válidos.');
  });
});

describe('texto y textoONulo', () => {
  it('recortan los espacios y descartan lo que no es texto', () => {
    expect(texto('  hola ')).toBe('hola');
    expect(texto(5)).toBe('');
    expect(texto(undefined)).toBe('');
    expect(textoONulo('  ')).toBeNull();
    expect(textoONulo(' a ')).toBe('a');
  });
});

describe('idParam', () => {
  it('acepta enteros positivos', () => {
    expect(idParam('12')).toBe(12);
    expect(idParam(3)).toBe(3);
  });

  it.each(['0', '-1', '1.5', 'abc', undefined, ''])('con %s tira un 404', (v) => {
    expect(() => idParam(v)).toThrow(expect.objectContaining({ status: 404, message: 'No existe.' }));
  });
});

describe('redondear2 y plata', () => {
  it('redondea a dos decimales', () => {
    expect(redondear2(10.126)).toBe(10.13);
    expect(redondear2(0.1 + 0.2)).toBe(0.3);
    expect(redondear2(5)).toBe(5);
  });

  it('muestra la plata con punto de miles y sin decimales', () => {
    expect(plata(1234567)).toBe('$1.234.567');
    expect(plata(999.6)).toBe('$1.000');
    expect(plata(0)).toBe('$0');
    expect(plata(-2500)).toBe('-$2.500');
    expect(plata(null)).toBe('');
    expect(plata(undefined)).toBe('');
  });
});

describe('esquemaPagos', () => {
  it('acepta pagos con medios válidos y montos positivos', () => {
    expect(esquemaPagos.parse([{ medio: 'Efectivo', monto: 10 }])).toHaveLength(1);
    expect(MEDIOS).toEqual(['Efectivo', 'Transferencia', 'Tarjeta']);
  });

  it('rechaza un medio desconocido, montos no positivos y la lista vacía', () => {
    expect(() => leer(esquemaPagos, [{ medio: 'Cheque', monto: 1 }])).toThrow('El medio de pago no es válido.');
    expect(() => leer(esquemaPagos, [{ medio: 'Efectivo', monto: 0 }])).toThrow('Los montos tienen que ser mayores que cero.');
    expect(() => leer(esquemaPagos, [])).toThrow('Elegí cómo paga.');
  });
});

describe('fechaISO', () => {
  it('acepta AAAA-MM-DD y rechaza otros formatos', () => {
    expect(fechaISO.parse('2026-12-24')).toBe('2026-12-24');
    expect(() => leer(fechaISO, '24/12/2026')).toThrow('La fecha no es válida.');
  });

  it('rechaza fechas que no existen y la falta de fecha, con el mismo mensaje', () => {
    expect(fechaISO.parse('2024-02-29')).toBe('2024-02-29');
    for (const f of ['2023-02-29', '2026-02-31', '2026-13-01', '2026-00-10', undefined, 20261224]) {
      expect(() => leer(fechaISO, f)).toThrow('La fecha no es válida.');
    }
  });
});

describe('escaparLike', () => {
  it('escapa los comodines de LIKE', () => {
    expect(escaparLike('50%_a\\b')).toBe('50\\%\\_a\\\\b');
    expect(escaparLike('llave')).toBe('llave');
  });
});

describe('esDuplicado', () => {
  it('reconoce el error de Postgres por valor repetido', () => {
    expect(esDuplicado({ code: '23505' })).toBe(true);
    expect(esDuplicado({ code: '23503' })).toBe(false);
    expect(esDuplicado(null)).toBe(false);
    expect(esDuplicado('23505')).toBe(false);
  });
});
