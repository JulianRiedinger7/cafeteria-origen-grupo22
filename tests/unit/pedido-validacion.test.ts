import { describe, expect, test } from 'vitest';
import { GraphQLError } from 'graphql';
import { validarConZod } from '../../src/graphql/seguridad';
import { esquemaNuevoPedidoInput } from '../../src/graphql/resolvers/mutation.resolver';

function capturarBadUserInput(datos: unknown): GraphQLError {
  let capturado: unknown;
  try {
    validarConZod(esquemaNuevoPedidoInput, datos);
  } catch (err) {
    capturado = err;
  }
  expect(capturado).toBeInstanceOf(GraphQLError);
  return capturado as GraphQLError;
}

describe('Validación Zod · NuevoPedidoInput (F4 · CA-3)', () => {
  test('CA-3: acepta un pedido válido con mesaId numérico, 1..20 ítems y cantidades enteras 1..20', () => {
    const resultado = validarConZod(esquemaNuevoPedidoInput, {
      mesaId: 4,
      items: [
        { productoId: '5', cantidad: 1 },
        { productoId: '19', cantidad: 20 },
      ],
    });

    expect(resultado).toEqual({
      mesaId: 4,
      items: [
        { productoId: 5, cantidad: 1 },
        { productoId: 19, cantidad: 20 },
      ],
    });
  });

  test('CA-3: rechaza lista de ítems vacía y más de 20 ítems con BAD_USER_INPUT', () => {
    const errVacio = capturarBadUserInput({
      mesaId: 1,
      items: [],
    });
    expect(errVacio.extensions?.code).toBe('BAD_USER_INPUT');
    expect(errVacio.message).toBe('El pedido debe incluir al menos un ítem.');

    const itemsExcedidos = Array.from({ length: 21 }, () => ({
      productoId: '1',
      cantidad: 1,
    }));
    const errMax = capturarBadUserInput({
      mesaId: 1,
      items: itemsExcedidos,
    });
    expect(errMax.extensions?.code).toBe('BAD_USER_INPUT');
    expect(errMax.message).toBe('El pedido no puede superar los 20 ítems.');
  });

  test('CA-3: rechaza cantidad 0, negativa, mayor a 20 o decimal con BAD_USER_INPUT', () => {
    for (const cantidad of [0, -1, 21, 1.5]) {
      const err = capturarBadUserInput({
        items: [{ productoId: '1', cantidad }],
      });
      expect(err.extensions?.code).toBe('BAD_USER_INPUT');
      expect(err.message).toBe('La cantidad debe ser un número entero entre 1 y 20.');
    }
  });

  test('CA-3: rechaza productoId y mesaId no enteros positivos con BAD_USER_INPUT', () => {
    for (const productoId of ['', '0', '-2', 'abc', '1.5']) {
      const err = capturarBadUserInput({
        items: [{ productoId, cantidad: 1 }],
      });
      expect(err.extensions?.code).toBe('BAD_USER_INPUT');
      expect(err.message).toBe('El id del producto debe ser un número entero positivo.');
    }

    for (const mesaId of [0, -1, 2.5]) {
      const err = capturarBadUserInput({
        mesaId,
        items: [{ productoId: '1', cantidad: 1 }],
      });
      expect(err.extensions?.code).toBe('BAD_USER_INPUT');
      expect(err.message).toBe('El id de la mesa debe ser un número entero positivo.');
    }
  });
});
