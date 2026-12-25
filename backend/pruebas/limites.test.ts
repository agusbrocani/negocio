import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMPIAR_DESDE, Limitador } from '../src/limites.js';

const MINUTO = 60_000;

describe('Limitador', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  it('se llena al llegar al máximo, y cada clave cuenta aparte', () => {
    const l = new Limitador(3, 15 * MINUTO);
    expect(l.lleno('a')).toBe(false);
    expect([l.sumar('a'), l.sumar('a')]).toEqual([1, 2]);
    expect(l.lleno('a')).toBe(false);
    expect(l.sumar('a')).toBe(3);
    expect(l.lleno('a')).toBe(true);
    expect(l.lleno('b')).toBe(false);
  });

  it('cuando pasa la ventana, la clave vuelve a empezar de cero', () => {
    const l = new Limitador(2, 15 * MINUTO);
    l.sumar('a');
    l.sumar('a');
    vi.setSystemTime(Date.now() + 15 * MINUTO - 1);
    expect(l.lleno('a')).toBe(true);
    vi.setSystemTime(Date.now() + 1);
    expect(l.lleno('a')).toBe(false);
    expect(l.sumar('a')).toBe(1);
  });

  it('borrar deja la clave en cero', () => {
    const l = new Limitador(1, 15 * MINUTO);
    l.sumar('a');
    l.borrar('a');
    expect(l.lleno('a')).toBe(false);
    expect(l.sumar('a')).toBe(1);
  });

  it('con muchas claves guardadas, borra las que ya vencieron y conserva las demás', () => {
    const l = new Limitador(2, 15 * MINUTO);
    for (let i = 0; i < LIMPIAR_DESDE - 2; i++) l.sumar(`vieja-${i}`);
    vi.setSystemTime(Date.now() + 10 * MINUTO);
    l.sumar('reciente');
    l.sumar('reciente');
    vi.setSystemTime(Date.now() + 5 * MINUTO);
    l.sumar('otra');
    expect(l.tamano).toBe(LIMPIAR_DESDE);

    l.sumar('nueva');

    expect(l.tamano).toBe(3);
    expect(l.lleno('reciente')).toBe(true);
  });
});
