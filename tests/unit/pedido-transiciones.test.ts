import { describe, expect, test } from 'vitest';
import { esTransicionEstadoValida } from '../../src/services/pedidos.service';

describe('Máquina de estados de pedidos (F6)', () => {
  test('CA-4: permite las transiciones válidas PENDIENTE -> EN_PREPARACION -> LISTO -> ENTREGADO y PENDIENTE -> CANCELADO', () => {
    expect(esTransicionEstadoValida('PENDIENTE', 'EN_PREPARACION')).toBe(true);
    expect(esTransicionEstadoValida('PENDIENTE', 'CANCELADO')).toBe(true);
    expect(esTransicionEstadoValida('EN_PREPARACION', 'LISTO')).toBe(true);
    expect(esTransicionEstadoValida('LISTO', 'ENTREGADO')).toBe(true);
  });
});
