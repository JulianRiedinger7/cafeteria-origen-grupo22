/**
 * =============================================================================
 * BATERÍA DE SEGURIDAD GRAPHQL — fuerza bruta en Mutation.login (archivo aislado)
 * =============================================================================
 *
 * Se mantiene en un archivo separado (`tests/seguridad-graphql-login.test.ts`)
 * porque el rate limit de `Mutation.login` lleva contadores en memoria por
 * cuenta y por IP; aislarlo evita bloquear los logins de otras suites.
 * =============================================================================
 */

import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

import app from '../src/app';
import * as db from '../src/db';
import type { ContextoGraphQL } from '../src/graphql/contexto';
import { crearLoaders } from '../src/graphql/loaders';
import { crearServidorApollo } from '../src/graphql/servidor';
import { inicializarBase } from '../src/inicializar';
import { sesiones } from '../src/middleware/sesion';
import * as usuarios from '../src/services/usuarios.service';

const MUTATION_LOGIN = `
  mutation Login($usuario: String!, $contrasena: String!) {
    login(usuario: $usuario, contrasena: $contrasena) {
      id
      usuario
      rol
    }
  }
`;

const MENSAJE_BLOQUEO =
  'Demasiados intentos. Esperá unos minutos antes de volver a intentar.';

function crearContextoConIp(ip: string): ContextoGraphQL {
  const req = {
    ip,
    headers: {},
    socket: { remoteAddress: ip },
  } as unknown as Request;
  const res = {
    cookie: () => undefined,
    clearCookie: () => undefined,
  } as unknown as Response;

  return {
    usuario: null,
    req,
    res,
    loaders: crearLoaders(),
  };
}

async function sembrarUsuario(username: string, password: string): Promise<void> {
  const hash = await bcrypt.hash(password, 10);
  await db.query(
    `INSERT INTO usuarios (username, password, rol, nombre)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, rol = EXCLUDED.rol`,
    [username, hash, 'barista', `Prueba ${username}`],
  );
}

describe('Seguridad GraphQL · Falla 26 (Rate limit por intento en Mutation.login)', () => {
  beforeAll(async () => {
    await inicializarBase();
    await sembrarUsuario('sec_gql_brute', 'Clave_Brute_2026!');
    await sembrarUsuario('sec_gql_distribuido', 'Clave_Dist_2026!');
    await sembrarUsuario('sec_gql_ventana', 'Clave_Ventana_2026!');
    await sembrarUsuario('sec_gql_valido', 'Clave_Valida_2026!');
  });

  afterEach(() => {
    sesiones.clear();
  });

  afterAll(async () => {
    await db.query("DELETE FROM usuarios WHERE username LIKE 'sec\\_gql\\_%'");
    await db.cerrarBase();
  });

  describe('CA-4: bloqueo tras 5 intentos fallidos por cuenta y por IP', () => {
    test('CA-4: bloquea el 6.º intento por POST /graphql con TOO_MANY_REQUESTS sin verificar contraseña', async () => {
      const cliente = request.agent(app);
      const csrf = await cliente.get('/api/csrf-token');
      const token = (csrf.body as { token?: string }).token;

      for (let i = 1; i <= 5; i++) {
        const res = await cliente
          .post('/graphql')
          .set('Content-Type', 'application/json')
          .set('X-CSRF-Token', token as string)
          .send({
            operationName: 'Login',
            query: MUTATION_LOGIN,
            variables: { usuario: 'sec_gql_brute', contrasena: `mal-${i}` },
          });

        expect(res.status).toBe(200);
        expect(res.body.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED');
        expect(res.body.errors?.[0]?.message).toBe('Usuario o contraseña incorrectos.');
      }

      const espiaAutenticar = vi.spyOn(usuarios, 'autenticar');
      try {
        const resBloqueado = await cliente
          .post('/graphql')
          .set('Content-Type', 'application/json')
          .set('X-CSRF-Token', token as string)
          .send({
            operationName: 'Login',
            query: MUTATION_LOGIN,
            variables: { usuario: 'sec_gql_brute', contrasena: 'Clave_Brute_2026!' },
          });

        expect(resBloqueado.status).toBe(200);
        expect(resBloqueado.body.data).toBeNull();
        expect(resBloqueado.body.errors?.[0]?.extensions?.code).toBe('TOO_MANY_REQUESTS');
        expect(resBloqueado.body.errors?.[0]?.message).toBe(MENSAJE_BLOQUEO);
        expect(resBloqueado.headers['set-cookie']).toBeUndefined();
        expect(espiaAutenticar).not.toHaveBeenCalled();
      } finally {
        espiaAutenticar.mockRestore();
      }
    });

    test('CA-4: bloquea password spraying desde la misma IP contra usuarios distintos con TOO_MANY_REQUESTS', async () => {
      const server = crearServidorApollo({ produccion: false });
      const ipAtacante = '198.51.100.10';

      for (let i = 1; i <= 5; i++) {
        const respuesta = await server.executeOperation(
          {
            operationName: 'Login',
            query: MUTATION_LOGIN,
            variables: { usuario: `sec_gql_spray_${i}`, contrasena: 'clave-equivocada' },
          },
          { contextValue: crearContextoConIp(ipAtacante) },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.errors?.[0]?.extensions?.code).toBe(
            'UNAUTHENTICATED',
          );
        }
      }

      const respuestaBloqueada = await server.executeOperation(
        {
          operationName: 'Login',
          query: MUTATION_LOGIN,
          variables: { usuario: 'sec_gql_spray_6', contrasena: 'clave-equivocada' },
        },
        { contextValue: crearContextoConIp(ipAtacante) },
      );

      expect(respuestaBloqueada.body.kind).toBe('single');
      if (respuestaBloqueada.body.kind === 'single') {
        expect(respuestaBloqueada.body.singleResult.errors?.[0]?.extensions?.code).toBe(
          'TOO_MANY_REQUESTS',
        );
        expect(respuestaBloqueada.body.singleResult.errors?.[0]?.message).toBe(
          MENSAJE_BLOQUEO,
        );
      }
    });

    test('CA-4: bloquea ataque distribuido contra la misma cuenta desde IPs distintas con TOO_MANY_REQUESTS', async () => {
      const server = crearServidorApollo({ produccion: false });

      for (let i = 1; i <= 5; i++) {
        const respuesta = await server.executeOperation(
          {
            operationName: 'Login',
            query: MUTATION_LOGIN,
            variables: { usuario: 'sec_gql_distribuido', contrasena: `dist-${i}` },
          },
          { contextValue: crearContextoConIp(`198.51.100.${20 + i}`) },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.errors?.[0]?.extensions?.code).toBe(
            'UNAUTHENTICATED',
          );
        }
      }

      const respuestaBloqueada = await server.executeOperation(
        {
          operationName: 'Login',
          query: MUTATION_LOGIN,
          variables: { usuario: 'sec_gql_distribuido', contrasena: 'Clave_Dist_2026!' },
        },
        { contextValue: crearContextoConIp('198.51.100.26') },
      );

      expect(respuestaBloqueada.body.kind).toBe('single');
      if (respuestaBloqueada.body.kind === 'single') {
        expect(respuestaBloqueada.body.singleResult.errors?.[0]?.extensions?.code).toBe(
          'TOO_MANY_REQUESTS',
        );
        expect(respuestaBloqueada.body.singleResult.errors?.[0]?.message).toBe(
          MENSAJE_BLOQUEO,
        );
      }
    });
  });

  describe('CA-5: expiración de ventana de 15 minutos y ausencia de regresiones', () => {
    test('CA-5: permite volver a autenticarse luego de expirar la ventana de 15 minutos', async () => {
      const server = crearServidorApollo({ produccion: false });
      const ipCliente = '198.51.100.30';
      let ahoraSimulado = Date.now() + 60 * 60 * 1000;
      const espiaAhora = vi.spyOn(Date, 'now').mockImplementation(() => ahoraSimulado);

      try {
        for (let i = 1; i <= 5; i++) {
          await server.executeOperation(
            {
              operationName: 'Login',
              query: MUTATION_LOGIN,
              variables: { usuario: 'sec_gql_ventana', contrasena: `mal-${i}` },
            },
            { contextValue: crearContextoConIp(ipCliente) },
          );
        }

        const bloqueado = await server.executeOperation(
          {
            operationName: 'Login',
            query: MUTATION_LOGIN,
            variables: { usuario: 'sec_gql_ventana', contrasena: 'Clave_Ventana_2026!' },
          },
          { contextValue: crearContextoConIp(ipCliente) },
        );
        expect(bloqueado.body.kind).toBe('single');
        if (bloqueado.body.kind === 'single') {
          expect(bloqueado.body.singleResult.errors?.[0]?.extensions?.code).toBe(
            'TOO_MANY_REQUESTS',
          );
        }

        // Avanzamos más allá de la ventana deslizante de 15 minutos.
        ahoraSimulado += 15 * 60 * 1000 + 1000;

        const desbloqueado = await server.executeOperation(
          {
            operationName: 'Login',
            query: MUTATION_LOGIN,
            variables: { usuario: 'sec_gql_ventana', contrasena: 'Clave_Ventana_2026!' },
          },
          { contextValue: crearContextoConIp(ipCliente) },
        );
        expect(desbloqueado.body.kind).toBe('single');
        if (desbloqueado.body.kind === 'single') {
          expect(desbloqueado.body.singleResult.errors).toBeUndefined();
          expect(desbloqueado.body.singleResult.data).toMatchObject({
            login: {
              usuario: 'sec_gql_ventana',
              rol: 'BARISTA',
            },
          });
        }
      } finally {
        espiaAhora.mockRestore();
      }
    });

    test('CA-5: logins exitosos repetidos no consumen el cupo de intentos fallidos', async () => {
      const server = crearServidorApollo({ produccion: false });
      const ipCliente = '198.51.100.40';

      for (let i = 1; i <= 7; i++) {
        const respuesta = await server.executeOperation(
          {
            operationName: 'Login',
            query: MUTATION_LOGIN,
            variables: { usuario: 'sec_gql_valido', contrasena: 'Clave_Valida_2026!' },
          },
          { contextValue: crearContextoConIp(ipCliente) },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.errors).toBeUndefined();
          expect(respuesta.body.singleResult.data).toMatchObject({
            login: { usuario: 'sec_gql_valido' },
          });
        }
      }
    });
  });
});
