import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidorApollo } from '../../src/graphql/servidor';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import type { Rol } from '../../src/tipos';

function contextoConRol(rol: Rol | null, id = 1): ContextoGraphQL {
  return {
    usuario: rol
      ? { id, username: `ctx_${rol}`, rol, nombre: `Usuario ${rol}` }
      : null,
    loaders: crearLoaders(),
  };
}

describe('Resolvers · Administración (usuarios, cambiarRol, reportePorOrigen, probarConexion)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  describe('CA-1: Query usuarios restringida a ADMIN', () => {
    const QUERY_USUARIOS = `
      query Usuarios {
        usuarios {
          id
          usuario
          rol
          nombre
        }
      }
    `;

    test('CA-1: rechaza usuario anónimo con UNAUTHENTICATED', async () => {
      const server = crearServidorApollo();

      const respuesta = await server.executeOperation(
        { operationName: 'Usuarios', query: QUERY_USUARIOS },
        { contextValue: contextoConRol(null) },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors?.[0].extensions?.code).toBe(
          'UNAUTHENTICATED',
        );
      }
    });

    test('CA-1: rechaza roles cliente, barista y mozo con FORBIDDEN', async () => {
      const server = crearServidorApollo();

      for (const rol of ['cliente', 'barista', 'mozo'] as const) {
        const respuesta = await server.executeOperation(
          { operationName: 'Usuarios', query: QUERY_USUARIOS },
          { contextValue: contextoConRol(rol) },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.errors?.[0].extensions?.code).toBe(
            'FORBIDDEN',
          );
        }
      }
    });

    test('CA-1: permite a ADMIN listar los usuarios sin exponer contraseñas', async () => {
      const server = crearServidorApollo();

      const respuesta = await server.executeOperation(
        { operationName: 'Usuarios', query: QUERY_USUARIOS },
        { contextValue: contextoConRol('admin') },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toBeUndefined();
        const lista = respuesta.body.singleResult.data?.usuarios as Array<{
          id: string;
          usuario: string;
          rol: string;
        }>;
        expect(Array.isArray(lista)).toBe(true);
        expect(lista.length).toBeGreaterThanOrEqual(5);
        expect(lista.some((u) => u.usuario === 'admin' && u.rol === 'ADMIN')).toBe(
          true,
        );
        expect(JSON.stringify(respuesta.body.singleResult.data)).not.toContain(
          'password',
        );
      }
    });
  });
});
