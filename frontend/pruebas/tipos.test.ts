import { describe, expect, it } from 'vitest';
import { ESTADOS_TRABAJO, FORMAS_PEDIDO, MEDIOS } from '../src/tipos';

describe('opciones fijas de la app', () => {
  it('los medios de pago son efectivo, transferencia y tarjeta, en ese orden', () => {
    expect(MEDIOS).toEqual(['Efectivo', 'Transferencia', 'Tarjeta']);
  });

  it('a los proveedores se les pide por WhatsApp, mail, su app o teléfono', () => {
    expect(FORMAS_PEDIDO).toEqual(['WhatsApp', 'Mail', 'En su app, por código', 'Por teléfono']);
  });

  it('un trabajo pasa por Pendiente, En curso, Listo y Entregado', () => {
    expect(ESTADOS_TRABAJO).toEqual(['Pendiente', 'En curso', 'Listo', 'Entregado']);
  });
});
