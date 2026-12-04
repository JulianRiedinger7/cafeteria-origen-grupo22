import { describe, expect, test } from 'vitest';
import { GraphQLError } from 'graphql';
import { z } from 'zod';
import { validarConZod } from '../../src/graphql/seguridad';

describe('Seguridad GraphQL · helpers unitarios', () => {
  describe('CA-6: validación de entrada con Zod', () => {
    const esquemaCantidad = z.object({
      cantidad: z
        .number()
        .int('La cantidad debe ser un número entero.')
        .min(1, 'La cantidad debe estar entre 1 y 20.')
        .max(20, 'La cantidad debe estar entre 1 y 20.'),
    });

    test('CA-6: devuelve los datos tipados cuando la entrada cumple el esquema Zod', () => {
      const resultado = validarConZod(esquemaCantidad, { cantidad: 3 });
      expect(resultado).toEqual({ cantidad: 3 });
    });

    test('CA-6: rechaza cantidad 0 con GraphQLError BAD_USER_INPUT y mensaje en castellano', () => {
      let errorCapturado: unknown;
      try {
        validarConZod(esquemaCantidad, { cantidad: 0 });
      } catch (err) {
        errorCapturado = err;
      }

      expect(errorCapturado).toBeInstanceOf(GraphQLError);
      const gqlError = errorCapturado as GraphQLError;
      expect(gqlError.message).toBe('La cantidad debe estar entre 1 y 20.');
      expect(gqlError.extensions?.code).toBe('BAD_USER_INPUT');
    });
  });
});
