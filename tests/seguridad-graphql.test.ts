import express from 'express';
import { expressMiddleware } from '@apollo/server/express4';
import type { ApolloServer } from '@apollo/server';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

import app from '../src/app';
import { crearContexto, type ContextoGraphQL } from '../src/graphql/contexto';
import { crearLoaders } from '../src/graphql/loaders';
import { esProduccion } from '../src/graphql/seguridad';
import { crearServidorApollo } from '../src/graphql/servidor';
import { inicializarBase, sembrarDatosPrueba } from '../src/inicializar';
import * as pedidos from '../src/services/pedidos.service';
import * as usuarios from '../src/services/usuarios.service';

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

describe('Seguridad GraphQL · Falla 26 (Límite de alias por operación)', () => {
  const MENSAJE_LIMITE_ALIAS = 'La operación supera el máximo permitido de 5 alias.';

  describe('CA-1: límite máximo de 5 alias directos por operación', () => {
    test('CA-1: rechaza una operación con 6 alias en validación con BAD_USER_INPUT', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });
      const campos = Array.from({ length: 6 }, (_, i) => `a${i + 1}: salud`).join(' ');

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'SeisAlias',
          query: `query SeisAlias { ${campos} }`,
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_LIMITE_ALIAS);
    });

    test('CA-1: rechaza amplificación con 20 alias en una sola petición HTTP', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });
      const campos = Array.from({ length: 20 }, (_, i) => `a${i + 1}: salud`).join(' ');

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'VeinteAlias',
          query: `query VeinteAlias { ${campos} }`,
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_LIMITE_ALIAS);
    });

    test('CA-1: permite una operación legítima con hasta 5 alias', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });
      const campos = Array.from({ length: 5 }, (_, i) => `a${i + 1}: salud`).join(' ');

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'CincoAlias',
          query: `query CincoAlias { ${campos} }`,
        });

      expect(res.status).toBe(200);
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data).toEqual({
        a1: 'ok',
        a2: 'ok',
        a3: 'ok',
        a4: 'ok',
        a5: 'ok',
      });
    });
  });

  describe('CA-2: conteo de alias en fragmentos inline, fragmentos nombrados repetidos y anidados', () => {
    test('CA-2: rechaza 6 alias dentro de un fragmento inline', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'AliasInline',
          query:
            'query AliasInline { ... on Query { a1: salud a2: salud a3: salud a4: salud a5: salud a6: salud } }',
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_LIMITE_ALIAS);
    });

    test('CA-2: rechaza fragmento nombrado con 2 alias propagado 3 veces (6 alias efectivos)', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'AliasFragmentoRepetido',
          query:
            'query AliasFragmentoRepetido { ...Bloque ...Bloque ...Bloque } fragment Bloque on Query { a1: salud a2: salud }',
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_LIMITE_ALIAS);
    });

    test('CA-2: rechaza alias anidados dentro de objetos y fragmentos que superan 5 en total', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'AliasAnidados',
          query:
            'query AliasAnidados { u1: yo { ...CamposUsuario } u2: yo { ...CamposUsuario } } fragment CamposUsuario on Usuario { i: id r: rol }',
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_LIMITE_ALIAS);
    });
  });

  describe('CA-3: bloqueo de múltiples intentos de Mutation.login en una misma operación', () => {
    const MENSAJE_UN_SOLO_LOGIN =
      'Solo se permite un intento de inicio de sesión por operación.';

    test('CA-3: rechaza 2 alias de Mutation.login en una misma operación sin invocar usuarios.autenticar', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });
      const espiaAutenticar = vi.spyOn(usuarios, 'autenticar').mockResolvedValue(null);

      try {
        const res = await request(app)
          .post('/graphql')
          .set('Content-Type', 'application/json')
          .send({
            operationName: 'DosLogins',
            query: `
              mutation DosLogins {
                i1: login(usuario: "barista", contrasena: "clave-1") { id }
                i2: login(usuario: "barista", contrasena: "clave-2") { id }
              }
            `,
          });

        expect(res.status).toBe(400);
        expect(res.body.data).toBeUndefined();
        expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
        expect(res.body.errors[0].message).toBe(MENSAJE_UN_SOLO_LOGIN);
        expect(espiaAutenticar).not.toHaveBeenCalled();
      } finally {
        espiaAutenticar.mockRestore();
      }
    });

    test('CA-3: rechaza múltiples Mutation.login ocultos mediante fragmentos sobre Mutation', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });
      const espiaAutenticar = vi.spyOn(usuarios, 'autenticar').mockResolvedValue(null);

      try {
        const res = await request(app)
          .post('/graphql')
          .set('Content-Type', 'application/json')
          .send({
            operationName: 'LoginEnFragmentos',
            query: `
              mutation LoginEnFragmentos {
                ...L1
                ...L2
              }
              fragment L1 on Mutation {
                i1: login(usuario: "barista", contrasena: "clave-1") { id }
              }
              fragment L2 on Mutation {
                i2: login(usuario: "barista", contrasena: "clave-2") { id }
              }
            `,
          });

        expect(res.status).toBe(400);
        expect(res.body.data).toBeUndefined();
        expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
        expect(res.body.errors[0].message).toBe(MENSAJE_UN_SOLO_LOGIN);
        expect(espiaAutenticar).not.toHaveBeenCalled();
      } finally {
        espiaAutenticar.mockRestore();
      }
    });
  });
});

describe('Seguridad GraphQL · Falla 31 (Sugerencias y mensajes que filtran el esquema en producción)', () => {
  const MENSAJE_CONSULTA_INVALIDA = 'La consulta GraphQL no es válida.';

  describe('CA-1: oculta sugerencias y detalles del esquema en errores de validación de producción', () => {
    test('CA-1: oculta sugerencias y nombres reales ante typos en Query y Mutation en producción', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: true });

      const resQuery = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'TypoCampo',
          query: 'query TypoCampo { usuarioss { id } }',
        });

      expect(resQuery.status).toBe(400);
      expect(resQuery.body.data).toBeUndefined();
      expect(resQuery.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resQuery.body.errors[0].message).toBe(MENSAJE_CONSULTA_INVALIDA);
      const textoQuery = JSON.stringify(resQuery.body);
      expect(textoQuery).not.toContain('Did you mean');
      expect(textoQuery).not.toContain('usuarios');
      expect(textoQuery).not.toContain('usuarioss');

      const resMutation = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'TypoMutacion',
          query: 'mutation TypoMutacion { cambiarRo(usuarioId: "1", rol: ADMIN) { id } }',
        });

      expect(resMutation.status).toBe(400);
      expect(resMutation.body.data).toBeUndefined();
      expect(resMutation.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resMutation.body.errors[0].message).toBe(MENSAJE_CONSULTA_INVALIDA);
      const textoMutation = JSON.stringify(resMutation.body);
      expect(textoMutation).not.toContain('Did you mean');
      expect(textoMutation).not.toContain('cambiarRol');
      expect(textoMutation).not.toContain('cambiarRo');
    });

    test('CA-1: oculta sugerencias de argumentos, tipos y enums literales en producción', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: true });

      const resArg = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'TypoArgumento',
          query: 'mutation TypoArgumento { probarConexion(hostt: "127.0.0.1") }',
        });

      expect(resArg.status).toBe(400);
      expect(Array.isArray(resArg.body.errors)).toBe(true);
      for (const err of resArg.body.errors as Array<{
        message: string;
        extensions: Record<string, unknown>;
      }>) {
        expect(err.extensions).toEqual({ code: 'BAD_USER_INPUT' });
        expect(err.message).toBe(MENSAJE_CONSULTA_INVALIDA);
      }
      const textoArg = JSON.stringify(resArg.body);
      expect(textoArg).not.toContain('Did you mean');
      expect(textoArg).not.toContain('host');
      expect(textoArg).not.toContain('String!');

      const resTipo = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'TypoTipo',
          query: 'query TypoTipo { ... on Usuari { id } }',
        });

      expect(resTipo.status).toBe(400);
      expect(resTipo.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resTipo.body.errors[0].message).toBe(MENSAJE_CONSULTA_INVALIDA);
      const textoTipo = JSON.stringify(resTipo.body);
      expect(textoTipo).not.toContain('Did you mean');
      expect(textoTipo).not.toContain('Usuario');
      expect(textoTipo).not.toContain('Usuari');

      const resEnum = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'TypoEnumLiteral',
          query: 'mutation TypoEnumLiteral { cambiarRol(usuarioId: "1", rol: ADMINN) { id } }',
        });

      expect(resEnum.status).toBe(400);
      expect(resEnum.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resEnum.body.errors[0].message).toBe(MENSAJE_CONSULTA_INVALIDA);
      const textoEnum = JSON.stringify(resEnum.body);
      expect(textoEnum).not.toContain('Did you mean');
      expect(textoEnum).not.toContain('ADMIN');
      expect(textoEnum).not.toContain('Rol');
    });
  });

  describe('CA-2: errores controlados de reglas propias, Zod y autorización se conservan en producción', () => {
    test('CA-2: preserva mensajes en castellano de Falla 25, Falla 26, Zod y autorización en producción', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: true });

      const resIntro = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'Intro',
          query: 'query Intro { __schema { types { name } } }',
        });
      expect(resIntro.status).toBe(400);
      expect(resIntro.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resIntro.body.errors[0].message).toBe(MENSAJE_INTROSPECCION_DESHABILITADA);

      const resAlias = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'SeisAliasProd',
          query:
            'query SeisAliasProd { a1: salud a2: salud a3: salud a4: salud a5: salud a6: salud }',
        });
      expect(resAlias.status).toBe(400);
      expect(resAlias.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resAlias.body.errors[0].message).toBe(
        'La operación supera el máximo permitido de 5 alias.',
      );

      const resDosLogins = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'DosLoginsProd',
          query:
            'mutation DosLoginsProd { i1: login(usuario: "a", contrasena: "b") { id } i2: login(usuario: "c", contrasena: "d") { id } }',
        });
      expect(resDosLogins.status).toBe(400);
      expect(resDosLogins.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resDosLogins.body.errors[0].message).toBe(
        'Solo se permite un intento de inicio de sesión por operación.',
      );

      const resZod = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'LoginVacioProd',
          query: 'mutation LoginVacioProd { login(usuario: "   ", contrasena: "x") { id } }',
        });
      expect(resZod.status).toBe(200);
      expect(resZod.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resZod.body.errors[0].message).toBe('El usuario es obligatorio.');

      const resAuth = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'UsuariosAnonProd',
          query: 'query UsuariosAnonProd { usuarios { id } }',
        });
      expect(resAuth.status).toBe(200);
      expect(resAuth.body.errors[0].extensions).toEqual({ code: 'UNAUTHENTICATED' });
      expect(resAuth.body.errors[0].message).toBe(
        'Necesitás iniciar sesión para realizar esta operación.',
      );
    });
  });

  describe('CA-3: errores de coerción de variables en producción tampoco filtran sugerencias ni el esquema', () => {
    const MENSAJE_VARIABLES_INVALIDAS =
      'Los parámetros enviados en la operación no son válidos.';

    test('CA-3: oculta sugerencias Did you mean y detalles del enum Rol ante variables inválidas en producción', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: true });

      const resEnumVar = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'TypoEnumVariable',
          query:
            'mutation TypoEnumVariable($r: Rol!) { cambiarRol(usuarioId: "1", rol: $r) { id } }',
          variables: { r: 'ADMINN' },
        });

      expect(resEnumVar.body.data).toBeUndefined();
      expect(resEnumVar.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resEnumVar.body.errors[0].message).toBe(MENSAJE_VARIABLES_INVALIDAS);
      const texto = JSON.stringify(resEnumVar.body);
      expect(texto).not.toContain('Did you mean');
      expect(texto).not.toContain('ADMIN');
      expect(texto).not.toContain('Rol');
      expect(texto).not.toContain('ADMINN');

      const resTipoVar = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'TipoVariableInvalido',
          query:
            'mutation TipoVariableInvalido($r: Rol!) { cambiarRol(usuarioId: "1", rol: $r) { id } }',
          variables: { r: 123 },
        });

      expect(resTipoVar.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(resTipoVar.body.errors[0].message).toBe(MENSAJE_VARIABLES_INVALIDAS);
      expect(JSON.stringify(resTipoVar.body)).not.toContain('Rol');
    });
  });

  describe('CA-4: entorno de desarrollo/test conserva sugerencias útiles', () => {
    test('CA-4: en desarrollo (produccion: false) se mantienen las sugerencias Did you mean', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .send({
          operationName: 'TypoCampoDev',
          query: 'query TypoCampoDev { usuarioss { id } }',
        });

      expect(res.status).toBe(400);
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toContain('Did you mean "usuarios"?');
    });
  });
});

describe('Seguridad GraphQL Falla 29 (Batching de operaciones sin límite)', () => {
    const MENSAJE_BATCHING_DESHABILITADO =
    'No se permite enviar m?ltiples operaciones GraphQL en una misma petici?n.';

  describe('CA-1: batch deshabilitado en produccion con mensaje controlado', () => {
    test('CA-1: rechaza un batch de 2 operaciones en produccion con BAD_USER_INPUT y mensaje en castellano', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: true });

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json')
        .set('Apollo-Require-Preflight', 'true')
        .send([
          { query: 'query A { salud }' },
          { query: 'query B { __typename }' },
        ]);

      expect(res.status).toBe(400);
      expect(Array.isArray(res.body.errors)).toBe(true);
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_BATCHING_DESHABILITADO);
      expect(JSON.stringify(res.body)).not.toContain('Operation batching disabled');
    });
  });

  describe('CA-2: batch deshabilitado tambien en desarrollo/test', () => {
    test('CA-2: rechaza un batch de 2 operaciones en modo no produccion con BAD_USER_INPUT y mensaje en castellano', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: false });

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json')
        .set('Apollo-Require-Preflight', 'true')
        .send([
          { query: 'query A { salud }' },
          { query: 'query B { salud }' },
        ]);

      expect(res.status).toBe(400);
      expect(Array.isArray(res.body.errors)).toBe(true);
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(MENSAJE_BATCHING_DESHABILITADO);
      expect(JSON.stringify(res.body)).not.toContain('Operation batching disabled');
    });
  });

  describe('CA-3: no regresion operacion unica sigue funcionando', () => {
    test('CA-3: acepta una operacipn unica (body objeto) y responde con data', async () => {
      const { app } = await crearAppGraphqlConOpciones({ produccion: true });

      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json')
        .set('Apollo-Require-Preflight', 'true')
        .send({ query: 'query Salud { salud }' });

      expect(res.status).toBe(200);
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data).toEqual({ salud: 'ok' });
    });
  });
});

describe('Seguridad GraphQL — Falla 32 (Tamaño de body sin límite)', () => {
  test('CA-1: rechaza body JSON mayor a 100kb con 413, mensaje controlado y code PAYLOAD_TOO_LARGE', async () => {
    const relleno = 'a'.repeat(102401);
    const body = JSON.stringify({
      query: 'query Salud { salud }',
      variables: { relleno },
    });

    expect(Buffer.byteLength(body, 'utf8')).toBeGreaterThan(102400);

    const res = await request(app)
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .send(body);

    expect(res.status).toBe(413);
    expect(res.body.data).toBeUndefined();
    expect(Array.isArray(res.body.errors)).toBe(true);
    expect(res.body.errors[0].extensions).toEqual({ code: 'PAYLOAD_TOO_LARGE' });
    expect(res.body.errors[0].message).toBe('La petición supera el tamaño máximo permitido.');
    expect(JSON.stringify(res.body)).not.toContain('entity.too.large');
    expect(JSON.stringify(res.body)).not.toContain('stack');
    expect(JSON.stringify(res.body)).not.toContain(relleno.slice(0, 32));
  });

  test('CA-2: permite operación GraphQL válida pequeña con preflight y CSRF válido', async () => {
    const agente = request.agent(app);
    const csrf = await agente.get('/api/csrf-token');
    expect(csrf.status).toBe(200);
    const token = (csrf.body as { token?: string }).token;
    expect(typeof token).toBe('string');

    const res = await agente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', token as string)
      .send({
        operationName: 'Salud',
        query: 'query Salud { salud }',
      });

    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data).toEqual({ salud: 'ok' });
  });

  test('CA-3: rechaza POST /graphql con mutación sin token CSRF y no ejecuta el resolver', async () => {
    const espiaAutenticar = vi.spyOn(usuarios, 'autenticar').mockResolvedValue({
      id: 1,
      username: 'admin',
      password: 'hash-prueba',
      rol: 'admin',
      nombre: 'Admin',
      creado_en: new Date(),
    });

    try {
      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json')
        .set('Apollo-Require-Preflight', 'true')
        .send({
          operationName: 'Login',
          query:
            'mutation Login($usuario: String!, $contrasena: String!) { login(usuario: $usuario, contrasena: $contrasena) { id } }',
          variables: { usuario: 'admin', contrasena: 'Secreta_123' },
        });

      expect(res.status).toBe(403);
      expect(res.body).toEqual({
        error: 'Token anti-CSRF inválido o ausente.',
        code: 'CSRF_INVALID',
      });
      expect(espiaAutenticar).not.toHaveBeenCalled();
    } finally {
      espiaAutenticar.mockRestore();
    }
  });

  test('CA-5: rechaza POST /graphql con Origin o Referer de otro host', async () => {
    const agente = request.agent(app);
    const csrf = await agente.get('/api/csrf-token');
    expect(csrf.status).toBe(200);
    const token = (csrf.body as { token?: string }).token;
    expect(typeof token).toBe('string');

    const cabecerasInvalidas = [
      { nombre: 'Origin', valor: 'https://origen-malicioso.example' },
      { nombre: 'Referer', valor: 'https://referer-malicioso.example/formulario' },
    ];

    for (const cabecera of cabecerasInvalidas) {
      const res = await agente
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('Apollo-Require-Preflight', 'true')
        .set('X-CSRF-Token', token as string)
        .set(cabecera.nombre, cabecera.valor)
        .send({ operationName: 'Salud', query: 'query Salud { salud }' });

      expect(res.status).toBe(403);
      expect(res.body).toEqual({
        error: 'Origen de la petición no permitido.',
        code: 'CSRF_ORIGIN_INVALID',
      });
    }
  });

});

describe('Seguridad GraphQL · Falla 27 (Límite de profundidad máx. 6)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  test('CA-1: rechaza consulta de profundidad > 6 con HTTP 400 BAD_USER_INPUT y sin ejecutar resolvers', async () => {
    const { app } = await crearAppGraphqlConOpciones({ produccion: false });
    const espiaPedido = vi.spyOn(pedidos, 'obtenerPedidoPorId');

    const queryProfunda = `
      query ConsultaProfunda {
        pedido(id: "1") {
          mesa {
            pedidos {
              mesa {
                pedidos {
                  mesa {
                    pedidos {
                      id
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;

    try {
      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json')
        .set('Apollo-Require-Preflight', 'true')
        .send({
          operationName: 'ConsultaProfunda',
          query: queryProfunda,
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
      expect(res.body.errors[0].message).toBe(
        'La consulta supera la profundidad máxima permitida (6).',
      );
      expect(espiaPedido).not.toHaveBeenCalled();
    } finally {
      espiaPedido.mockRestore();
    }
  });

  test('CA-2: rechaza consulta que supera profundidad 6 mediante fragmentos', async () => {
    const { app } = await crearAppGraphqlEnEntorno('production');

    const queryConFragmento = `
      query ConsultaProfundaFragmento {
        pedido(id: "1") {
          ...NivelMesa
        }
      }
      fragment NivelMesa on Pedido {
        mesa {
          pedidos {
            mesa {
              pedidos {
                mesa {
                  pedidos {
                    id
                  }
                }
              }
            }
          }
        }
      }
    `;

    const res = await request(app)
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .send({
        operationName: 'ConsultaProfundaFragmento',
        query: queryConFragmento,
      });

    expect(res.status).toBe(400);
    expect(res.body.data).toBeUndefined();
    expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
    expect(res.body.errors[0].message).toBe(
      'La consulta supera la profundidad máxima permitida (6).',
    );
  });

  test('CA-3: permite consultas válidas de profundidad <= 6 sin errores de profundidad', async () => {
    const { app } = await crearAppGraphqlConOpciones({ produccion: false });

    const queryValida = `
      query ConsultaProfundidadPermitida {
        pedido(id: "99999") {
          id
          estado
          mesa {
            id
            numero
            pedidos {
              id
              mesa {
                id
                pedidos {
                  id
                }
              }
            }
          }
        }
      }
    `;

    const res = await request(app)
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .send({
        operationName: 'ConsultaProfundidadPermitida',
        query: queryValida,
      });

    expect(res.status).toBe(200);
    expect(res.body.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
  });
});

describe('Seguridad GraphQL · Falla 28 (Límite de costo y paginación con limit máximo)', () => {
  test('CA-1: rechaza consulta costosa (> 500) con TOO_MANY_REQUESTS sin ejecutar resolvers', async () => {
    const { app } = await crearAppGraphqlConOpciones({ produccion: false });
    const espiaListar = vi.spyOn(pedidos, 'listarPedidosSinDetalle');

    const queryCostosa = `
      query ConsultaCostosa {
        p1: pedidos { id estado total mesa { id numero } items { cantidad subtotal producto { id nombre precio } } }
        p2: pedidos { id estado total mesa { id numero } items { cantidad subtotal producto { id nombre precio } } }
        p3: pedidos { id estado total mesa { id numero } items { cantidad subtotal producto { id nombre precio } } }
        p4: pedidos { id estado total mesa { id numero } items { cantidad subtotal producto { id nombre precio } } }
        p5: pedidos { id estado total mesa { id numero } items { cantidad subtotal producto { id nombre precio } } }
      }
    `;

    try {
      const res = await request(app)
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json')
        .set('Apollo-Require-Preflight', 'true')
        .send({
          operationName: 'ConsultaCostosa',
          query: queryCostosa,
        });

      expect(res.status).toBe(400);
      expect(res.body.data).toBeUndefined();
      expect(res.body.errors[0].extensions).toEqual({ code: 'TOO_MANY_REQUESTS' });
      expect(res.body.errors[0].message).toBe(
        'La consulta supera el costo máximo permitido (500).',
      );
      expect(espiaListar).not.toHaveBeenCalled();
    } finally {
      espiaListar.mockRestore();
    }
  });

  test('CA-2: rechaza consulta costosa oculta mediante fragmentos con TOO_MANY_REQUESTS', async () => {
    const { app } = await crearAppGraphqlEnEntorno('production');

    const queryCostosaFragmentos = `
      query ConsultaCostosaFragmentos {
        p1: pedidos { ...DetalleCompleto }
        p2: pedidos { ...DetalleCompleto }
        p3: pedidos { ...DetalleCompleto }
        p4: pedidos { ...DetalleCompleto }
        p5: pedidos { ...DetalleCompleto }
      }
      fragment DetalleCompleto on Pedido {
        id
        estado
        total
        mesa { id numero }
        items {
          cantidad
          subtotal
          producto { id nombre precio }
        }
      }
    `;

    const res = await request(app)
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .send({
        operationName: 'ConsultaCostosaFragmentos',
        query: queryCostosaFragmentos,
      });

    expect(res.status).toBe(400);
    expect(res.body.data).toBeUndefined();
    expect(res.body.errors[0].extensions).toEqual({ code: 'TOO_MANY_REQUESTS' });
  });

  test('CA-3: paginación con limit (1..50) y offset en Query.pedidos y rechazo de limit > 50', async () => {
    await inicializarBase();
    await sembrarDatosPrueba();
    const { rows: productos } = await pedidos.obtenerProductosPorIds([1]).then(async (m) => {
      if (m.size > 0) return { rows: [{ id: 1 }] };
      const { rows } = await (await import('../src/db')).query<{ id: number }>(
        'SELECT id FROM productos LIMIT 1',
      );
      return { rows };
    });

    for (let i = 0; i < 4; i += 1) {
      await pedidos.crearPedido({
        mesaId: null,
        items: [{ productoId: productos[0].id, cantidad: 1 }],
      });
    }

    const server = crearServidorApollo({ produccion: false });
    servidoresAbiertos.push(server);
    const contextoBarista: ContextoGraphQL = {
      usuario: { id: 1, username: 'barista_test', rol: 'barista', nombre: 'Barista' },
      loaders: crearLoaders(),
    };

    const resPaginado = await server.executeOperation<{ pedidos: Array<{ id: string }> }>(
      {
        operationName: 'PedidosPaginados',
        query: 'query PedidosPaginados($limit: Int, $offset: Int) { pedidos(limit: $limit, offset: $offset) { id } }',
        variables: { limit: 2, offset: 1 },
      },
      { contextValue: contextoBarista },
    );

    expect(resPaginado.body.kind).toBe('single');
    if (resPaginado.body.kind === 'single') {
      expect(resPaginado.body.singleResult.errors).toBeUndefined();
      expect(resPaginado.body.singleResult.data?.pedidos).toHaveLength(2);
    }

    const resLimitExcedido = await server.executeOperation(
      {
        operationName: 'PedidosPaginados',
        query: 'query PedidosPaginados($limit: Int) { pedidos(limit: $limit) { id } }',
        variables: { limit: 51 },
      },
      { contextValue: contextoBarista },
    );

    expect(resLimitExcedido.body.kind).toBe('single');
    if (resLimitExcedido.body.kind === 'single') {
      expect(resLimitExcedido.body.singleResult.errors?.[0]?.extensions?.code).toBe(
        'BAD_USER_INPUT',
      );
    }
  });

  test('CA-4: no regresión en consultas válidas de costo permitido', async () => {
    const { app } = await crearAppGraphqlConOpciones({ produccion: false });

    const res = await request(app)
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .send({
        operationName: 'ConsultaValida',
        query: 'query ConsultaValida { productos { id nombre precio } variedades }',
      });

    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
  });
});

describe('Seguridad GraphQL · Falla 30 (Autorización por campo en Mesa.pedidos)', () => {
  test('CA-1: anónimo no puede leer Mesa.pedidos navegando desde Query.pedido(id)', async () => {
    await inicializarBase();
    await sembrarDatosPrueba();
    const { rows: mesas } = await (await import('../src/db')).query<{ id: number }>(
      'SELECT id FROM mesas WHERE numero = 4',
    );
    const { rows: productos } = await (await import('../src/db')).query<{ id: number }>(
      'SELECT id FROM productos LIMIT 1',
    );

    const p1 = await pedidos.crearPedido({
      mesaId: mesas[0].id,
      items: [{ productoId: productos[0].id, cantidad: 1 }],
    });
    await pedidos.crearPedido({
      mesaId: mesas[0].id,
      items: [{ productoId: productos[0].id, cantidad: 2 }],
    });

    const { app } = await crearAppGraphqlConOpciones({ produccion: false });
    const res = await request(app)
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Accept', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .send({
        operationName: 'PedidoMesaPedidos',
        query:
          'query PedidoMesaPedidos($id: ID!) { pedido(id: $id) { id mesa { numero pedidos { id estado total } } } }',
        variables: { id: String(p1.pedido.id) },
      });

    expect(res.status).toBe(200);
    expect(res.body.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED');
    expect(res.body.data?.pedido?.mesa?.pedidos ?? null).toBeNull();
  });

  test('CA-2: usuario con rol cliente recibe FORBIDDEN al solicitar Mesa.pedidos', async () => {
    const { rows: mesas } = await (await import('../src/db')).query<{ id: number }>(
      'SELECT id FROM mesas WHERE numero = 4',
    );
    const { rows: productos } = await (await import('../src/db')).query<{ id: number }>(
      'SELECT id FROM productos LIMIT 1',
    );
    const p1 = await pedidos.crearPedido({
      mesaId: mesas[0].id,
      items: [{ productoId: productos[0].id, cantidad: 1 }],
    });

    const server = crearServidorApollo({ produccion: false });
    servidoresAbiertos.push(server);

    const resCliente = await server.executeOperation(
      {
        operationName: 'PedidoMesaPedidos',
        query:
          'query PedidoMesaPedidos($id: ID!) { pedido(id: $id) { id mesa { numero pedidos { id estado } } } }',
        variables: { id: String(p1.pedido.id) },
      },
      {
        contextValue: {
          usuario: { id: 99, username: 'cliente_test', rol: 'cliente', nombre: 'Cliente' },
          loaders: crearLoaders(),
        },
      },
    );

    expect(resCliente.body.kind).toBe('single');
    if (resCliente.body.kind === 'single') {
      expect(resCliente.body.singleResult.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
    }
  });

  test('CA-3: personal autorizado accede a Mesa.pedidos y anónimo mantiene acceso a Pedido.mesa { id numero }', async () => {
    const { rows: mesas } = await (await import('../src/db')).query<{ id: number }>(
      'SELECT id FROM mesas WHERE numero = 4',
    );
    const { rows: productos } = await (await import('../src/db')).query<{ id: number }>(
      'SELECT id FROM productos LIMIT 1',
    );
    const p1 = await pedidos.crearPedido({
      mesaId: mesas[0].id,
      items: [{ productoId: productos[0].id, cantidad: 1 }],
    });

    const server = crearServidorApollo({ produccion: false });
    servidoresAbiertos.push(server);

    const resBarista = await server.executeOperation<{
      pedido: { id: string; mesa: { numero: number; pedidos: Array<{ id: string }> } | null } | null;
    }>(
      {
        operationName: 'PedidoMesaPedidos',
        query:
          'query PedidoMesaPedidos($id: ID!) { pedido(id: $id) { id mesa { numero pedidos { id estado } } } }',
        variables: { id: String(p1.pedido.id) },
      },
      {
        contextValue: {
          usuario: { id: 10, username: 'barista_test', rol: 'barista', nombre: 'Barista' },
          loaders: crearLoaders(),
        },
      },
    );

    expect(resBarista.body.kind).toBe('single');
    if (resBarista.body.kind === 'single') {
      expect(resBarista.body.singleResult.errors).toBeUndefined();
      expect(resBarista.body.singleResult.data?.pedido?.mesa?.pedidos.length).toBeGreaterThanOrEqual(
        1,
      );
    }

    const resAnonMesa = await server.executeOperation<{
      pedido: { id: string; estado: string; mesa: { id: string; numero: number } | null } | null;
    }>(
      {
        operationName: 'PedidoMesaBasica',
        query:
          'query PedidoMesaBasica($id: ID!) { pedido(id: $id) { id estado mesa { id numero } } }',
        variables: { id: String(p1.pedido.id) },
      },
      {
        contextValue: {
          usuario: null,
          loaders: crearLoaders(),
        },
      },
    );

    expect(resAnonMesa.body.kind).toBe('single');
    if (resAnonMesa.body.kind === 'single') {
      expect(resAnonMesa.body.singleResult.errors).toBeUndefined();
      expect(resAnonMesa.body.singleResult.data?.pedido?.mesa).toEqual({
        id: String(mesas[0].id),
        numero: 4,
      });
    }
  });
});