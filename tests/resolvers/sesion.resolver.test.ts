import { describe, expect, test } from 'vitest';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidorApollo } from '../../src/graphql/servidor';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import type { UsuarioSesion } from '../../src/tipos';

function crearContextoPrueba(usuario: UsuarioSesion | null): ContextoGraphQL {
  return {
    usuario,
    loaders: crearLoaders(),
  };
}

describe('Resolvers · Sesión (yo, login, logout)', () => {
  describe('CA-1: Query yo', () => {
    test('CA-1: devuelve null sin errores cuando no hay sesión', async () => {
      const server = crearServidorApollo();

      const respuesta = await server.executeOperation(
        {
          operationName: 'Yo',
          query: 'query Yo { yo { id usuario rol } }',
        },
        {
          contextValue: crearContextoPrueba(null),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toBeUndefined();
        expect(respuesta.body.singleResult.data).toEqual({ yo: null });
      }
    });

    test('CA-1: devuelve el usuario autenticado con rol mapeado al enum GraphQL', async () => {
      const server = crearServidorApollo();

      const respuesta = await server.executeOperation(
        {
          operationName: 'Yo',
          query: 'query Yo { yo { id usuario rol nombre } }',
        },
        {
          contextValue: crearContextoPrueba({
            id: 4,
            username: 'barista',
            rol: 'barista',
            nombre: 'Barista',
          }),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toBeUndefined();
        expect(respuesta.body.singleResult.data).toEqual({
          yo: {
            id: '4',
            usuario: 'barista',
            rol: 'BARISTA',
            nombre: 'Barista',
          },
        });
      }
    });
  });
});
