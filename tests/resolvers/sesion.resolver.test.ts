import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import bcrypt from 'bcryptjs';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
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

  describe('CA-2: validación de entrada con Zod en login', () => {
    const MUTATION_LOGIN = `
      mutation Login($usuario: String!, $contrasena: String!) {
        login(usuario: $usuario, contrasena: $contrasena) {
          id
          usuario
          rol
        }
      }
    `;

    test('CA-2: rechaza usuario vacío o solo espacios con BAD_USER_INPUT', async () => {
      const server = crearServidorApollo();

      const respuesta = await server.executeOperation(
        {
          operationName: 'Login',
          query: MUTATION_LOGIN,
          variables: { usuario: '   ', contrasena: 'Sec_Clave_2024!' },
        },
        {
          contextValue: crearContextoPrueba(null),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toHaveLength(1);
        expect(respuesta.body.singleResult.errors?.[0].extensions?.code).toBe(
          'BAD_USER_INPUT',
        );
        expect(respuesta.body.singleResult.errors?.[0].message).toBe(
          'El usuario es obligatorio.',
        );
      }
    });

    test('CA-2: rechaza contraseña vacía con BAD_USER_INPUT', async () => {
      const server = crearServidorApollo();

      const respuesta = await server.executeOperation(
        {
          operationName: 'Login',
          query: MUTATION_LOGIN,
          variables: { usuario: 'barista', contrasena: '' },
        },
        {
          contextValue: crearContextoPrueba(null),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toHaveLength(1);
        expect(respuesta.body.singleResult.errors?.[0].extensions?.code).toBe(
          'BAD_USER_INPUT',
        );
        expect(respuesta.body.singleResult.errors?.[0].message).toBe(
          'La contraseña es obligatoria.',
        );
      }
    });
  });

  describe('CA-3: credenciales inválidas y SQLi sin enumeración', () => {
    const MUTATION_LOGIN = `
      mutation Login($usuario: String!, $contrasena: String!) {
        login(usuario: $usuario, contrasena: $contrasena) {
          id
          usuario
          rol
        }
      }
    `;

    beforeAll(async () => {
      await inicializarBase();
      const hash = await bcrypt.hash('Clave_Gql_2026!', 10);
      await db.query(
        `INSERT INTO usuarios (username, password, rol, nombre)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, rol = EXCLUDED.rol`,
        ['gql_barista', hash, 'barista', 'Barista GraphQL'],
      );
    });

    afterAll(async () => {
      await db.cerrarBase();
    });

    test('CA-3: usuario inexistente y contraseña incorrecta devuelven exactamente el mismo error UNAUTHENTICATED', async () => {
      const server = crearServidorApollo();

      const respInexistente = await server.executeOperation(
        {
          operationName: 'Login',
          query: MUTATION_LOGIN,
          variables: { usuario: 'usuario_que_no_existe', contrasena: 'cualquiera' },
        },
        { contextValue: crearContextoPrueba(null) },
      );

      const respClaveMala = await server.executeOperation(
        {
          operationName: 'Login',
          query: MUTATION_LOGIN,
          variables: { usuario: 'gql_barista', contrasena: 'clave-equivocada' },
        },
        { contextValue: crearContextoPrueba(null) },
      );

      expect(respInexistente.body.kind).toBe('single');
      expect(respClaveMala.body.kind).toBe('single');
      if (
        respInexistente.body.kind === 'single' &&
        respClaveMala.body.kind === 'single'
      ) {
        const err1 = respInexistente.body.singleResult.errors?.[0];
        const err2 = respClaveMala.body.singleResult.errors?.[0];
        expect(err1?.extensions?.code).toBe('UNAUTHENTICATED');
        expect(err2?.extensions?.code).toBe('UNAUTHENTICATED');
        expect(err1?.message).toBe('Usuario o contraseña incorrectos.');
        expect(err2?.message).toBe(err1?.message);
      }
    });

    test('CA-3: rechaza payloads de inyección SQL en login con UNAUTHENTICATED sin reflejar la entrada', async () => {
      const server = crearServidorApollo();

      for (const payload of ["' OR 1=1 --", "admin'--"]) {
        const respuesta = await server.executeOperation(
          {
            operationName: 'Login',
            query: MUTATION_LOGIN,
            variables: { usuario: payload, contrasena: 'x' },
          },
          { contextValue: crearContextoPrueba(null) },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          const error = respuesta.body.singleResult.errors?.[0];
          expect(error?.extensions?.code).toBe('UNAUTHENTICATED');
          expect(error?.message).toBe('Usuario o contraseña incorrectos.');
          expect(error?.message).not.toContain(payload);
        }
      }
    });
  });

  describe('CA-5: Mutation logout', () => {
    test('CA-5: logout sin sesión devuelve true de forma idempotente sin errores', async () => {
      const server = crearServidorApollo();

      const respuesta = await server.executeOperation(
        {
          operationName: 'Logout',
          query: 'mutation Logout { logout }',
        },
        { contextValue: crearContextoPrueba(null) },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toBeUndefined();
        expect(respuesta.body.singleResult.data).toEqual({ logout: true });
      }
    });
  });
});
