import { within } from '@testing-library/react';
import { vi } from 'vitest';
import type { Proveedor } from '../../src/tipos';
import type { RespuestaFalsa } from './api-falsa';

// Ayudas de las pruebas de las pantallas de administración (lista de precios, proveedores, usuarios, registro y reportes).

// Fija el día de hoy (sólo Date: los timers siguen siendo reales). Por defecto, el jueves 24/12/2026 al mediodía.
export function fijarHoy(fecha = new Date(2026, 11, 24, 12, 0, 0)) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(fecha);
}

// La API contesta null (p. ej. cuando todavía no hubo ninguna importación).
export const NULO: RespuestaFalsa = { texto: 'null' };

export function proveedor(o: Partial<Proveedor> & Pick<Proveedor, 'id' | 'nombre'>): Proveedor {
  return { forma_pedido: 'WhatsApp', telefono: '', mail: '', ganancia: null, columnas: null, activo: true, ordenes_pendientes: 0, ...o };
}

// Las celdas de cada fila del cuerpo de una tabla, como texto (sin espacios en los extremos).
export function filasDe(tabla: HTMLElement): string[][] {
  return within(tabla)
    .getAllByRole('row')
    .filter((fila) => within(fila).queryAllByRole('cell').length > 0)
    .map((fila) => within(fila).getAllByRole('cell').map((c) => (c.textContent ?? '').trim()));
}

// La fila de una tabla que tiene una celda con ese texto visible (la celda entera, o lo que cumpla la expresión).
export function filaCon(texto: string | RegExp): HTMLElement {
  const celdas = within(document.body)
    .getAllByRole('cell')
    .filter((c) => {
      const t = (c.textContent ?? '').replace(/\s+/g, ' ').trim();
      return typeof texto === 'string' ? t === texto : texto.test(t);
    });
  if (celdas.length !== 1) throw new Error(`Se esperaba una celda con «${String(texto)}» y hay ${celdas.length}.`);
  return celdas[0]!.closest('tr')!;
}
