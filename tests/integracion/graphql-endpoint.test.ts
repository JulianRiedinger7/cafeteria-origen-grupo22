import { describe, expect, test, afterEach } from 'vitest';
import type { Request, Response } from 'express';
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
});
