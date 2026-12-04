import { describe, expect, test } from 'vitest';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidorApollo } from '../../src/graphql/servidor';
import type { ContextoGraphQL } from '../../src/graphql/contexto';

function contextoAnonimo(): ContextoGraphQL {
  return {
    usuario: null,
    loaders: crearLoaders(),
  };
}

describe('Resolvers · Query.salud', () => {
  test('CA-4: server.executeOperation ejecuta query Salud y devuelve ok sin errores', async () => {
    const server = crearServidorApollo();

    const respuesta = await server.executeOperation(
      {
        operationName: 'Salud',
        query: 'query Salud { salud }',
      },
      {
        contextValue: contextoAnonimo(),
      },
    );

    expect(respuesta.body.kind).toBe('single');
    if (respuesta.body.kind === 'single') {
      expect(respuesta.body.singleResult.errors).toBeUndefined();
      expect(respuesta.body.singleResult.data).toEqual({ salud: 'ok' });
    }
  });
});
