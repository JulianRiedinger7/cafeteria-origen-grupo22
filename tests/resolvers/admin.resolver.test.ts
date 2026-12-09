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

  describe('CA-2 y CA-3: Mutation cambiarRol y bloqueo de propio rol', () => {
    const MUTATION_CAMBIAR_ROL = `
      mutation CambiarRol($usuarioId: ID!, $rol: Rol!) {
        cambiarRol(usuarioId: $usuarioId, rol: $rol) {
          id
          usuario
          rol
        }
      }
    `;

    test('CA-2: rechaza anónimo con UNAUTHENTICATED y roles no admin con FORBIDDEN', async () => {
      const server = crearServidorApollo();

      const respAnon = await server.executeOperation(
        {
          operationName: 'CambiarRol',
          query: MUTATION_CAMBIAR_ROL,
          variables: { usuarioId: '2', rol: 'BARISTA' },
        },
        { contextValue: contextoConRol(null) },
      );

      expect(respAnon.body.kind).toBe('single');
      if (respAnon.body.kind === 'single') {
        expect(respAnon.body.singleResult.errors?.[0].extensions?.code).toBe(
          'UNAUTHENTICATED',
        );
      }

      for (const rol of ['cliente', 'barista', 'mozo'] as const) {
        const resp = await server.executeOperation(
          {
            operationName: 'CambiarRol',
            query: MUTATION_CAMBIAR_ROL,
            variables: { usuarioId: '2', rol: 'ADMIN' },
          },
          { contextValue: contextoConRol(rol, 99) },
        );

        expect(resp.body.kind).toBe('single');
        if (resp.body.kind === 'single') {
          expect(resp.body.singleResult.errors?.[0].extensions?.code).toBe(
            'FORBIDDEN',
          );
        }
      }
    });

    test('CA-2: rechaza usuarioId inválido con BAD_USER_INPUT y usuario inexistente con NOT_FOUND', async () => {
      const server = crearServidorApollo();

      const respInvalido = await server.executeOperation(
        {
          operationName: 'CambiarRol',
          query: MUTATION_CAMBIAR_ROL,
          variables: { usuarioId: 'abc', rol: 'BARISTA' },
        },
        { contextValue: contextoConRol('admin', 1) },
      );

      expect(respInvalido.body.kind).toBe('single');
      if (respInvalido.body.kind === 'single') {
        expect(respInvalido.body.singleResult.errors?.[0].extensions?.code).toBe(
          'BAD_USER_INPUT',
        );
      }

      const respInexistente = await server.executeOperation(
        {
          operationName: 'CambiarRol',
          query: MUTATION_CAMBIAR_ROL,
          variables: { usuarioId: '999999', rol: 'BARISTA' },
        },
        { contextValue: contextoConRol('admin', 1) },
      );

      expect(respInexistente.body.kind).toBe('single');
      if (respInexistente.body.kind === 'single') {
        expect(respInexistente.body.singleResult.errors?.[0].extensions?.code).toBe(
          'NOT_FOUND',
        );
      }
    });

    test('CA-2: permite a ADMIN cambiar el rol de otro usuario y persiste el cambio', async () => {
      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO usuarios (username, password, rol, nombre)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (username) DO UPDATE SET rol = 'cliente'
         RETURNING id`,
        ['admin_objetivo', '$2a$10$hashficticioparatest000000000000000000000000000000000', 'cliente', 'Objetivo'],
      );
      const idObjetivo = rows[0].id;

      const server = crearServidorApollo();
      const respuesta = await server.executeOperation(
        {
          operationName: 'CambiarRol',
          query: MUTATION_CAMBIAR_ROL,
          variables: { usuarioId: String(idObjetivo), rol: 'MOZO' },
        },
        { contextValue: contextoConRol('admin', idObjetivo + 100) },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toBeUndefined();
        expect(respuesta.body.singleResult.data?.cambiarRol).toEqual({
          id: String(idObjetivo),
          usuario: 'admin_objetivo',
          rol: 'MOZO',
        });
      }

      const { rows: verificado } = await db.query<{ rol: string }>(
        'SELECT rol FROM usuarios WHERE id = $1',
        [idObjetivo],
      );
      expect(verificado[0].rol).toBe('mozo');
    });

    test('CA-3: impide que un ADMIN cambie su propio rol devolviendo FORBIDDEN (Falla 19)', async () => {
      const { rows } = await db.query<{ id: number }>(
        'SELECT id FROM usuarios WHERE username = $1',
        ['admin'],
      );
      const idAdmin = rows[0].id;

      const server = crearServidorApollo();
      const respuesta = await server.executeOperation(
        {
          operationName: 'CambiarRol',
          query: MUTATION_CAMBIAR_ROL,
          variables: { usuarioId: String(idAdmin), rol: 'CLIENTE' },
        },
        { contextValue: contextoConRol('admin', idAdmin) },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        const error = respuesta.body.singleResult.errors?.[0];
        expect(error?.extensions?.code).toBe('FORBIDDEN');
        expect(error?.message).toBe('No podés cambiar tu propio rol.');
      }

      const { rows: verificado } = await db.query<{ rol: string }>(
        'SELECT rol FROM usuarios WHERE id = $1',
        [idAdmin],
      );
      expect(verificado[0].rol).toBe('admin');
    });
  });

  describe('CA-4: Query reportePorOrigen restringida a ADMIN', () => {
    const QUERY_REPORTE = `
      query ReportePorOrigen($desde: String, $hasta: String) {
        reportePorOrigen(desde: $desde, hasta: $hasta) {
          origen
          unidades
          facturado
        }
      }
    `;

    test('CA-4: rechaza anónimo con UNAUTHENTICATED y roles no admin con FORBIDDEN', async () => {
      const server = crearServidorApollo();

      const respAnon = await server.executeOperation(
        { operationName: 'ReportePorOrigen', query: QUERY_REPORTE },
        { contextValue: contextoConRol(null) },
      );

      expect(respAnon.body.kind).toBe('single');
      if (respAnon.body.kind === 'single') {
        expect(respAnon.body.singleResult.errors?.[0].extensions?.code).toBe(
          'UNAUTHENTICATED',
        );
      }

      for (const rol of ['cliente', 'barista', 'mozo'] as const) {
        const resp = await server.executeOperation(
          { operationName: 'ReportePorOrigen', query: QUERY_REPORTE },
          { contextValue: contextoConRol(rol) },
        );

        expect(resp.body.kind).toBe('single');
        if (resp.body.kind === 'single') {
          expect(resp.body.singleResult.errors?.[0].extensions?.code).toBe(
            'FORBIDDEN',
          );
        }
      }
    });

    test('CA-4: rechaza fechas inválidas, payloads SQL y rango invertido con BAD_USER_INPUT', async () => {
      const server = crearServidorApollo();

      for (const vars of [
        { desde: 'no-es-una-fecha' },
        { hasta: "2026-12-01'; DROP TABLE pedidos--" },
        { desde: '2026-12-10', hasta: '2026-12-01' },
      ]) {
        const resp = await server.executeOperation(
          {
            operationName: 'ReportePorOrigen',
            query: QUERY_REPORTE,
            variables: vars,
          },
          { contextValue: contextoConRol('admin') },
        );

        expect(resp.body.kind).toBe('single');
        if (resp.body.kind === 'single') {
          const error = resp.body.singleResult.errors?.[0];
          expect(error?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(error?.message).toMatch(/Fecha inválida|no puede ser posterior/);
        }
      }
    });

    test('CA-4: agrupa unidades y facturación por origen respetando fechas y excluyendo CANCELADO', async () => {
      const { rows: prodCol } = await db.query<{ id: number }>(
        "SELECT id FROM productos WHERE nombre = 'Espresso Mediano Colombia'",
      );
      const { rows: prodBra } = await db.query<{ id: number }>(
        "SELECT id FROM productos WHERE nombre = 'Espresso Pocillo Brasil'",
      );
      const idCol = prodCol[0].id;
      const idBra = prodBra[0].id;

      // Pedido 1 (noviembre): 2 Colombia x 7360 = 14720
      const { rows: p1 } = await db.query<{ id: number }>(
        `INSERT INTO pedidos (mesa, cliente, estado, total, creado_en)
         VALUES ('1', 'RepTest', 'ENTREGADO', 14720, '2026-11-15T12:00:00Z')
         RETURNING id`,
      );
      await db.query(
        `INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
         VALUES ($1, $2, 2, 7360)`,
        [p1[0].id, idCol],
      );

      // Pedido 2 (diciembre): 3 Brasil x 5020 = 15060
      const { rows: p2 } = await db.query<{ id: number }>(
        `INSERT INTO pedidos (mesa, cliente, estado, total, creado_en)
         VALUES ('2', 'RepTest', 'PENDIENTE', 15060, '2026-12-05T15:00:00Z')
         RETURNING id`,
      );
      await db.query(
        `INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
         VALUES ($1, $2, 3, 5020)`,
        [p2[0].id, idBra],
      );

      // Pedido 3 (diciembre, CANCELADO): NO debe sumarse
      const { rows: p3 } = await db.query<{ id: number }>(
        `INSERT INTO pedidos (mesa, cliente, estado, total, creado_en)
         VALUES ('3', 'RepTest', 'CANCELADO', 50200, '2026-12-05T16:00:00Z')
         RETURNING id`,
      );
      await db.query(
        `INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
         VALUES ($1, $2, 10, 5020)`,
        [p3[0].id, idBra],
      );

      const server = crearServidorApollo();

      // Sin filtros: incluye noviembre y diciembre, excluye CANCELADO
      const respTotal = await server.executeOperation(
        { operationName: 'ReportePorOrigen', query: QUERY_REPORTE },
        { contextValue: contextoConRol('admin') },
      );

      expect(respTotal.body.kind).toBe('single');
      if (respTotal.body.kind === 'single') {
        expect(respTotal.body.singleResult.errors).toBeUndefined();
        const filas = respTotal.body.singleResult.data?.reportePorOrigen as Array<{
          origen: string;
          unidades: number;
          facturado: number;
        }>;
        expect(filas).toEqual([
          { origen: 'Brasil', unidades: 3, facturado: 15060 },
          { origen: 'Colombia', unidades: 2, facturado: 14720 },
        ]);
      }

      // Con filtro solo diciembre: devuelve solo Brasil (y sin el CANCELADO)
      const respDic = await server.executeOperation(
        {
          operationName: 'ReportePorOrigen',
          query: QUERY_REPORTE,
          variables: { desde: '2026-12-01', hasta: '2026-12-05' },
        },
        { contextValue: contextoConRol('admin') },
      );

      expect(respDic.body.kind).toBe('single');
      if (respDic.body.kind === 'single') {
        expect(respDic.body.singleResult.errors).toBeUndefined();
        expect(respDic.body.singleResult.data?.reportePorOrigen).toEqual([
          { origen: 'Brasil', unidades: 3, facturado: 15060 },
        ]);
      }
    });
  });

  describe('CA-5: Mutation probarConexion restringida a ADMIN y lista blanca (Falla 20)', () => {
    const MUTATION_PROBAR_CONEXION = `
      mutation ProbarConexion($host: String!) {
        probarConexion(host: $host)
      }
    `;

    test('CA-5: rechaza anónimo con UNAUTHENTICATED y roles no admin con FORBIDDEN', async () => {
      const server = crearServidorApollo();

      const respAnon = await server.executeOperation(
        {
          operationName: 'ProbarConexion',
          query: MUTATION_PROBAR_CONEXION,
          variables: { host: '127.0.0.1' },
        },
        { contextValue: contextoConRol(null) },
      );

      expect(respAnon.body.kind).toBe('single');
      if (respAnon.body.kind === 'single') {
        expect(respAnon.body.singleResult.errors?.[0].extensions?.code).toBe(
          'UNAUTHENTICATED',
        );
      }

      for (const rol of ['cliente', 'barista', 'mozo'] as const) {
        const resp = await server.executeOperation(
          {
            operationName: 'ProbarConexion',
            query: MUTATION_PROBAR_CONEXION,
            variables: { host: '127.0.0.1' },
          },
          { contextValue: contextoConRol(rol) },
        );

        expect(resp.body.kind).toBe('single');
        if (resp.body.kind === 'single') {
          expect(resp.body.singleResult.errors?.[0].extensions?.code).toBe(
            'FORBIDDEN',
          );
        }
      }
    });

    test('CA-5: rechaza hosts fuera de lista blanca y payloads de inyección de comandos con BAD_USER_INPUT', async () => {
      const server = crearServidorApollo();

      for (const hostPeligroso of [
        'evil.example.com',
        '127.0.0.1; echo INYECCION',
        '127.0.0.1 && id',
        '$(whoami)',
      ]) {
        const resp = await server.executeOperation(
          {
            operationName: 'ProbarConexion',
            query: MUTATION_PROBAR_CONEXION,
            variables: { host: hostPeligroso },
          },
          { contextValue: contextoConRol('admin') },
        );

        expect(resp.body.kind).toBe('single');
        if (resp.body.kind === 'single') {
          const error = resp.body.singleResult.errors?.[0];
          expect(error?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(error?.message).toBe('Host no permitido.');
        }
      }
    });

    test('CA-5: acepta host en lista blanca (127.0.0.1) usando spawn sin shell y devuelve booleano', async () => {
      const server = crearServidorApollo();

      const resp = await server.executeOperation(
        {
          operationName: 'ProbarConexion',
          query: MUTATION_PROBAR_CONEXION,
          variables: { host: '127.0.0.1' },
        },
        { contextValue: contextoConRol('admin') },
      );

      expect(resp.body.kind).toBe('single');
      if (resp.body.kind === 'single') {
        expect(resp.body.singleResult.errors).toBeUndefined();
        expect(resp.body.singleResult.data?.probarConexion).toBe(true);
      }
    });
  });
});
