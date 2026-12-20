import { describe, expect, test, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import request from 'supertest';
import app from '../../src/app';
import { crearSesion, sesiones } from '../../src/middleware/sesion';
import { crearContexto } from '../../src/graphql/contexto';

function crearReqMock(cookieHeader?: string): Request {
  return {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
  } as unknown as Request;
}

function crearResMock(): Response {
  return {
    cookie: () => undefined,
  } as unknown as Response;
}

async function obtenerTokenCsrf(agenteHttp: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agenteHttp.get('/api/csrf-token');
  const token = (res.body as { token?: string }).token;
  return typeof token === 'string' ? token : '';
}

describe('Integración GraphQL · endpoint y contexto', () => {
  afterEach(() => {
    sesiones.clear();
  });

  describe('CA-5: contexto HTTP con sesión sid y DataLoaders por petición', () => {
    test('CA-5: devuelve usuario null cuando la petición no trae cookie sid válida', async () => {
      const ctx = await crearContexto({
        req: crearReqMock(),
        res: crearResMock(),
      });

      expect(ctx.usuario).toBeNull();
      expect(ctx.loaders).toBeDefined();
    });

    test('CA-5: lee el usuario autenticado desde una sesión activa en cookie sid', async () => {
      const reqLogin = crearReqMock();
      const resLogin = crearResMock();
      const sid = crearSesion(reqLogin, resLogin, {
        id: 7,
        username: 'barista_test',
        rol: 'barista',
        nombre: 'Barista Test',
      });

      const ctx = await crearContexto({
        req: crearReqMock(`sid=${encodeURIComponent(sid)}`),
        res: crearResMock(),
      });

      expect(ctx.usuario).toEqual({
        id: 7,
        username: 'barista_test',
        rol: 'barista',
        nombre: 'Barista Test',
      });
    });

    test('CA-5: instancia loaders distintos en cada petición HTTP', async () => {
      const ctx1 = await crearContexto({
        req: crearReqMock(),
        res: crearResMock(),
      });
      const ctx2 = await crearContexto({
        req: crearReqMock(),
        res: crearResMock(),
      });

      expect(ctx1.loaders).not.toBe(ctx2.loaders);
    });
  });

  describe('CA-1, CA-2, CA-3 y CA-9: endpoint HTTP POST /graphql', () => {
    test('CA-1: POST /graphql ejecuta la operación nombrada Salud y responde 200', async () => {
      const cliente = request.agent(app);
      const token = await obtenerTokenCsrf(cliente);
      const res = await cliente
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('X-CSRF-Token', token)
        .send({
          operationName: 'Salud',
          query: 'query Salud { salud }',
        });

      expect(res.status).toBe(200);
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data).toEqual({ salud: 'ok' });
    });

    test('CA-2: rechaza mutaciones enviadas por GET /graphql con HTTP 405', async () => {
      const res = await request(app)
        .get('/graphql')
        .set('Apollo-Require-Preflight', 'true')
        .query({ query: 'mutation IntentoGet { __typename }' });

      expect(res.status).toBe(405);
    });

    test('CA-3: csrfPrevention rechaza GET /graphql sin cabecera de preflight con HTTP 400', async () => {
      const res = await request(app).get('/graphql?query={salud}');

      expect(res.status).toBe(400);
    });

    test('CA-9: GET /api/salud sigue respondiendo HTTP 200 ok', async () => {
      const res = await request(app).get('/api/salud');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.servicio).toBe('cafeteria-origen');
    });
  });
});
