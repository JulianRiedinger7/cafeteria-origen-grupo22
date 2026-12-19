import { describe, expect, test } from 'vitest';
import { esTransicionEstadoValida } from '../../src/services/pedidos.service';

describe('Máquina de estados de pedidos (F6)', () => {
  test('CA-4: permite las transiciones válidas PENDIENTE -> EN_PREPARACION -> LISTO -> ENTREGADO y PENDIENTE -> CANCELADO', () => {
    expect(esTransicionEstadoValida('PENDIENTE', 'EN_PREPARACION')).toBe(true);
    expect(esTransicionEstadoValida('PENDIENTE', 'CANCELADO')).toBe(true);
    expect(esTransicionEstadoValida('EN_PREPARACION', 'LISTO')).toBe(true);
    expect(esTransicionEstadoValida('LISTO', 'ENTREGADO')).toBe(true);
  });

  test('CA-5: rechaza transiciones inválidas incluida cancelación fuera de PENDIENTE', () => {
    const invalidas: Array<[string, string]> = [
      ['PENDIENTE', 'PENDIENTE'],
      ['PENDIENTE', 'LISTO'],
      ['PENDIENTE', 'ENTREGADO'],
      ['EN_PREPARACION', 'PENDIENTE'],
      ['EN_PREPARACION', 'ENTREGADO'],
      ['EN_PREPARACION', 'CANCELADO'],
      ['LISTO', 'PENDIENTE'],
      ['LISTO', 'EN_PREPARACION'],
      ['LISTO', 'CANCELADO'],
      ['ENTREGADO', 'PENDIENTE'],
      ['ENTREGADO', 'LISTO'],
      ['ENTREGADO', 'CANCELADO'],
      ['CANCELADO', 'PENDIENTE'],
      ['CANCELADO', 'EN_PREPARACION'],
    ];

    for (const [actual, nuevo] of invalidas) {
      expect(esTransicionEstadoValida(actual, nuevo)).toBe(false);
    }
  });
});
