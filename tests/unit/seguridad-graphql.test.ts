import { describe, expect, test } from 'vitest';
import { GraphQLError } from 'graphql';
import { z } from 'zod';
import {
  exigirRol,
  exigirSesion,
  validarConZod,
} from '../../src/graphql/seguridad';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import type { Rol } from '../../src/tipos';

function contextoConRol(rol: Rol | null): ContextoGraphQL {
  return {
    usuario: rol
      ? { id: 1, username: `usuario_${rol}`, rol, nombre: `Usuario ${rol}` }
      : null,
    loaders: {},
  };
}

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

  describe('CA-7: control de sesión y roles', () => {
    test('CA-7: exigirSesion rechaza contexto anónimo con UNAUTHENTICATED', () => {
      expect(() => exigirSesion(contextoConRol(null))).toThrowError(
        expect.objectContaining({
          extensions: { code: 'UNAUTHENTICATED' },
        }),
      );
    });

    test('CA-7: exigirRol rechaza contexto anónimo con UNAUTHENTICATED', () => {
      expect(() => exigirRol(contextoConRol(null), ['admin'])).toThrowError(
        expect.objectContaining({
          extensions: { code: 'UNAUTHENTICATED' },
        }),
      );
    });

    test('CA-7: exigirRol rechaza rol insuficiente (cliente en operación de admin) con FORBIDDEN', () => {
      expect(() => exigirRol(contextoConRol('cliente'), ['admin'])).toThrowError(
        expect.objectContaining({
          extensions: { code: 'FORBIDDEN' },
        }),
      );
    });

    test('CA-7: exigirRol devuelve el usuario cuando su rol está en la lista permitida', () => {
      const barista = exigirRol(contextoConRol('barista'), ['barista', 'admin']);
      expect(barista.rol).toBe('barista');

      const admin = exigirRol(contextoConRol('admin'), ['admin']);
      expect(admin.rol).toBe('admin');
    });
  });
});
