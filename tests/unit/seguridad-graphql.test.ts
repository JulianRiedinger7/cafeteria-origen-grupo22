import { describe, expect, test } from 'vitest';
import { GraphQLError } from 'graphql';
import { z } from 'zod';
import {
  exigirRol,
  exigirSesion,
  formatearError,
  validarConZod,
} from '../../src/graphql/seguridad';
import { crearServidorApollo } from '../../src/graphql/servidor';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import { crearLoaders } from '../../src/graphql/loaders';
import type { Rol } from '../../src/tipos';

function contextoConRol(rol: Rol | null): ContextoGraphQL {
  return {
    usuario: rol
      ? { id: 1, username: `usuario_${rol}`, rol, nombre: `Usuario ${rol}` }
      : null,
    loaders: crearLoaders(),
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

  describe('CA-8: formatearError conserva códigos esperados y oculta detalles internos', () => {
    test('CA-8: conserva los 5 códigos esperados y el mensaje en castellano sin stacktrace', () => {
      const codigosEsperados = [
        'BAD_USER_INPUT',
        'NOT_FOUND',
        'UNAUTHENTICATED',
        'FORBIDDEN',
        'TOO_MANY_REQUESTS',
      ] as const;

      for (const code of codigosEsperados) {
        const salida = formatearError(
          {
            message: `Mensaje controlado para ${code}`,
            path: ['crearPedido'],
            extensions: {
              code,
              stacktrace: ['Error: traza interna en src/graphql/resolvers.ts:12:3'],
            },
          },
          new Error('original'),
        );

        expect(salida.message).toBe(`Mensaje controlado para ${code}`);
        expect(salida.path).toEqual(['crearPedido']);
        expect(salida.extensions).toEqual({ code });
      }
    });

    test('CA-8: convierte errores no previstos (SQL o internos) en INTERNAL_SERVER_ERROR genérico sin stacktrace', () => {
      const salida = formatearError(
        {
          message: 'relation "usuarios" does not exist at SELECT * FROM usuarios',
          path: ['reporte'],
          extensions: {
            code: 'INTERNAL_SERVER_ERROR',
            stacktrace: ['Error: relation usuarios at src/db.ts:44:12'],
          },
        },
        new Error('SQL boom'),
      );

      expect(salida.message).toBe('Error interno del servidor.');
      expect(salida.path).toEqual(['reporte']);
      expect(salida.extensions).toEqual({ code: 'INTERNAL_SERVER_ERROR' });
      expect(JSON.stringify(salida)).not.toContain('SELECT');
      expect(JSON.stringify(salida)).not.toContain('usuarios');
      expect(JSON.stringify(salida)).not.toContain('stacktrace');
    });
  });

  describe('CA-6 (Spec 007): mutaciones resetear y sembrar exclusivas de NODE_ENV=test', () => {
    test('CA-6: en NODE_ENV=development resetear y sembrar no se exponen en el esquema', async () => {
      const envOriginal = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const servidorDev = crearServidorApollo();

        const resResetear = await servidorDev.executeOperation(
          { operationName: 'Resetear', query: 'mutation Resetear { resetear }' },
          { contextValue: contextoConRol(null) },
        );
        const resSembrar = await servidorDev.executeOperation(
          { operationName: 'Sembrar', query: 'mutation Sembrar { sembrar }' },
          { contextValue: contextoConRol(null) },
        );

        for (const res of [resResetear, resSembrar]) {
          expect(res.body.kind).toBe('single');
          if (res.body.kind === 'single') {
            const errores = res.body.singleResult.errors ?? [];
            expect(errores.length).toBeGreaterThan(0);
            expect(errores[0]?.extensions?.code).toBe('BAD_USER_INPUT');
          }
        }
      } finally {
        process.env.NODE_ENV = envOriginal;
      }
    });
  });
});
