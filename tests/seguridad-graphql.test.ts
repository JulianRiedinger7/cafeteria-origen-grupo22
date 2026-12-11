import express from 'express';
import { expressMiddleware } from '@apollo/server/express4';
import type { ApolloServer } from '@apollo/server';
import request from 'supertest';
import { afterEach, describe, expect, test } from 'vitest';

import { crearContexto, type ContextoGraphQL } from '../src/graphql/contexto';
import { esProduccion } from '../src/graphql/seguridad';
import { crearServidorApollo } from '../src/graphql/servidor';

interface ServidorPruebaHttp {
  app: express.Express;
  servidor: ApolloServer<ContextoGraphQL>;
}

const MENSAJE_INTROSPECCION_DESHABILITADA =
  'La introspección de GraphQL está deshabilitada en este entorno.';

const servidoresAbiertos: ApolloServer<ContextoGraphQL>[] = [];

async function conNodeEnv<T>(valor: string, fn: () => Promise<T> | T): Promise<T> {
  const anterior = process.env.NODE_ENV;
  process.env.NODE_ENV = valor;
  try {
    return await fn();
  } finally {
    if (anterior === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = anterior;
    }
  }
}

async function crearAppGraphqlConOpciones(
  opciones?: { produccion?: boolean },
): Promise<ServidorPruebaHttp> {
  const servidor = crearServidorApollo(opciones);
  await servidor.start();
  servidoresAbiertos.push(servidor);

  const app = express();
  app.use(
    '/graphql',
    express.json(),
    expressMiddleware<ContextoGraphQL>(servidor, {
      context: crearContexto,
    }),
  );

  return { app, servidor };
}

async function crearAppGraphqlEnEntorno(nodeEnv: string): Promise<ServidorPruebaHttp> {
  return conNodeEnv(nodeEnv, async () => crearAppGraphqlConOpciones());
}

afterEach(async () => {
  while (servidoresAbiertos.length > 0) {
    const servidor = servidoresAbiertos.pop();
    if (servidor) {
      await servidor.stop();
    }
  }
});

describe('Seguridad GraphQL · Falla 25 (Introspección y landing page en producción)', () => {
  describe('CA-1: detección dinámica de producción y bloqueo de __schema / __type', () => {
    test('CA-1: esProduccion evalúa dinámicamente process.env.NODE_ENV', async () => {
      const enProd = await conNodeEnv('production', () => esProduccion());
      const enDev = await conNodeEnv('development', () => esProduccion());
      const enTest = await conNodeEnv('test', () => esProduccion());

      expect(enProd).toBe(true);
      expect(enDev).toBe(false);
      expect(enTest).toBe(false);
    });

    test('CA-1: bloquea __schema en producción con BAD_USER_INPUT y mensaje seguro en castellano', async () => {
      const { app } = await crearAppGraphqlEnEntorno('production');

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'IntrospeccionEsquema',
          query: 'query IntrospeccionEsquema { __schema { types { name } } }',
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(Array.isArray(res.body.errors)).toBe(true);
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_INTROSPECCION_DESHABILITADA);
      expect(res.body.errors[0].message).not.toContain('Apollo Server');
      expect(res.body.errors[0].message).not.toContain('introspection: true');
    });

    test('CA-1: bloquea __type en producción con BAD_USER_INPUT y mensaje seguro en castellano', async () => {
      const { app } = await crearAppGraphqlEnEntorno('production');

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'IntrospeccionTipo',
          query: 'query IntrospeccionTipo { __type(name: "Mutation") { name fields { name } } }',
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(Array.isArray(res.body.errors)).toBe(true);
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_INTROSPECCION_DESHABILITADA);
      expect(res.body.errors[0].message).not.toContain('Apollo Server');
    });
  });

  describe('CA-2: landing page / Apollo Sandbox / Playground deshabilitados en producción', () => {
    test('CA-2: GET /graphql con Accept text/html responde HTTP 400 JSON y nunca HTML en producción', async () => {
      const { app } = await crearAppGraphqlEnEntorno('production');

      const res = await request(app).get('/graphql').set('Accept', 'text/html');

      expect(res.status).toBe(400);
      expect(res.headers['content-type'] ?? '').not.toContain('text/html');
      expect(res.text).not.toContain('Apollo Server');
      expect(res.text).not.toContain('apollo-server-landing-page');
      expect(res.text.toLowerCase()).not.toContain('sandbox');
    });

    test('CA-2: GET /graphql con Accept text/html y Apollo-Require-Preflight responde HTTP 406 sin HTML en producción', async () => {
      const { app } = await crearAppGraphqlEnEntorno('production');

      const res = await request(app)
        .get('/graphql')
        .set('Accept', 'text/html')
        .set('Apollo-Require-Preflight', 'true');

      expect(res.status).toBe(406);
      expect(res.headers['content-type'] ?? '').not.toContain('text/html');
      expect(res.text).not.toContain('Apollo Server');
      expect(res.text).not.toContain('apollo-server-landing-page');
    });
  });

  describe('CA-3: evasión por GET, alias y fragmentos también bloqueada en producción', () => {
    test('CA-3: bloquea introspección por GET /graphql con cabecera de preflight', async () => {
      const { app } = await crearAppGraphqlEnEntorno('production');

      const res = await request(app)
        .get('/graphql')
        .set('Apollo-Require-Preflight', 'true')
        .query({ query: 'query IntrospeccionGet { __schema { types { name } } }' });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_INTROSPECCION_DESHABILITADA);
    });

    test('CA-3: bloquea __schema oculto con alias dentro de un fragmento', async () => {
      const { app } = await crearAppGraphqlEnEntorno('production');

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'EvasionIntrospeccion',
          query:
            'query EvasionIntrospeccion { ...CamposOcultos } fragment CamposOcultos on Query { s: __schema { types { name } } }',
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_INTROSPECCION_DESHABILITADA);
    });
  });

  describe('CA-4: configuración explícita por entorno y ausencia de regresiones', () => {
    test('CA-4: crearServidorApollo({ produccion: true }) bloquea introspección y permite salud y __typename en NODE_ENV=test', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: true });

      const resIntro = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'IntrospeccionExplicita',
          query: 'query IntrospeccionExplicita { __schema { types { name } } }',
        });

      expect(resIntro.status).toBe(400);
      expect(resIntro.body.data).toBeUndefined();
      expect(resIntro.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resIntro.body.errors[0].message).toBe(MENSAJE_INTROSPECCION_DESHABILITADA);

      const resSalud = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'Salud',
          query: 'query Salud { salud __typename }',
        });

      expect(resSalud.status).toBe(200);
      expect(resSalud.body.errors).toBeUndefined();
      expect(resSalud.body.data).toEqual({ salud: 'ok', __typename: 'Query' });
    });

    test('CA-4: crearServidorApollo({ produccion: false }) mantiene la introspección habilitada en desarrollo/test', async () => {
      const { app } = await conNodeEnv('production', () =>
        crearAppGraphqlConOpciones({ produccion: false }),
      );

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'IntrospeccionDev',
          query: 'query IntrospeccionDev { __schema { queryType { name } } }',
        });

      expect(res.status).toBe(200);
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data).toEqual({
        __schema: { queryType: { name: 'Query' } },
      });
    });
  });
});
