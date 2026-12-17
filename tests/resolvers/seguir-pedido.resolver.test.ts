import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import * as pedidos from '../../src/services/pedidos.service';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidorApollo } from '../../src/graphql/servidor';

interface PedidoSeguimientoPrueba {
  id: string;
  estado: 'PENDIENTE' | 'EN_PREPARACION' | 'LISTO' | 'ENTREGADO' | 'CANCELADO';
  total: number;
  creadoEn: string;
  mesa?: {
    id: string;
    numero: number;
  } | null;
  items: Array<{
    cantidad: number;
    subtotal: number;
    producto: {
      id: string;
      nombre: string;
      precio: number;
    };
  }>;
}

function contextoAnonimo(): ContextoGraphQL {
  return {
    usuario: null,
    loaders: crearLoaders(),
  };
}

async function obtenerProductoIdPorNombre(nombre: string): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    'SELECT id FROM productos WHERE nombre = $1',
    [nombre],
  );
  if (!rows[0]) {
    throw new Error(`Producto no encontrado en test: ${nombre}`);
  }
  return rows[0].id;
}

const QUERY_PEDIDO_SIN_MESA = `
  query SeguirPedido($id: ID!) {
    pedido(id: $id) {
      id
      estado
      total
      creadoEn
      items {
        cantidad
        subtotal
        producto {
          id
          nombre
          precio
        }
      }
    }
  }
`;

const QUERY_PEDIDO_CON_MESA = `
  query SeguirPedidoConMesa($id: ID!) {
    pedido(id: $id) {
      id
      estado
      mesa {
        id
        numero
      }
    }
  }
`;

describe('Resolvers · Query.pedido(id) y Pedido.mesa (F5)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  describe('CA-1: Query.pedido(id) público devuelve estado, ítems y total', () => {
    test('CA-1: usuario anónimo consulta pedido(id) y obtiene estado, ítems y total sin login', async () => {
      const server = crearServidorApollo();
      const espressoId = await obtenerProductoIdPorNombre('Espresso Mediano Colombia'); // 7360
      const muffinId = await obtenerProductoIdPorNombre('Muffin de chocolate'); // 2500

      const creado = await pedidos.crearPedido({
        mesaId: null,
        items: [
          { productoId: espressoId, cantidad: 2 },
          { productoId: muffinId, cantidad: 1 },
        ],
      });

      const respuesta = await server.executeOperation<{ pedido: PedidoSeguimientoPrueba | null }>(
        {
          operationName: 'SeguirPedido',
          query: QUERY_PEDIDO_SIN_MESA,
          variables: { id: String(creado.pedido.id) },
        },
        {
          contextValue: contextoAnonimo(),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toBeUndefined();
        const pedido = respuesta.body.singleResult.data?.pedido;
        expect(pedido).toBeDefined();
        expect(pedido).not.toBeNull();
        if (!pedido) return;

        expect(pedido.id).toBe(String(creado.pedido.id));
        expect(pedido.estado).toBe('PENDIENTE');
        expect(pedido.total).toBe(17220);
        expect(Date.parse(pedido.creadoEn)).not.toBeNaN();
        expect(pedido.items).toHaveLength(2);
        expect(pedido.items[0]).toEqual({
          cantidad: 2,
          subtotal: 14720,
          producto: {
            id: String(espressoId),
            nombre: 'Espresso Mediano Colombia',
            precio: 7360,
          },
        });
        expect(pedido.items[1]).toEqual({
          cantidad: 1,
          subtotal: 2500,
          producto: {
            id: String(muffinId),
            nombre: 'Muffin de chocolate',
            precio: 2500,
          },
        });
      }
    });
  });

  describe('CA-2: Pedido.mesa tiene su propio resolver', () => {
    test('CA-2: Pedido.mesa resuelve la mesa solo cuando se solicita y devuelve null si no tiene mesa', async () => {
      const server = crearServidorApollo();
      const muffinId = await obtenerProductoIdPorNombre('Muffin de chocolate');
      const { rows: mesas } = await db.query<{ id: number }>(
        'SELECT id FROM mesas WHERE numero = 4',
      );
      const mesa4Id = mesas[0].id;

      const conMesa = await pedidos.crearPedido({
        mesaId: mesa4Id,
        items: [{ productoId: muffinId, cantidad: 1 }],
      });
      const sinMesa = await pedidos.crearPedido({
        mesaId: null,
        items: [{ productoId: muffinId, cantidad: 1 }],
      });

      const { resultado: resConMesa, consultas: sqlConMesa } = await db.contarConsultas(() =>
        server.executeOperation<{ pedido: PedidoSeguimientoPrueba | null }>(
          {
            operationName: 'SeguirPedidoConMesa',
            query: QUERY_PEDIDO_CON_MESA,
            variables: { id: String(conMesa.pedido.id) },
          },
          { contextValue: contextoAnonimo() },
        ),
      );

      expect(resConMesa.body.kind).toBe('single');
      if (resConMesa.body.kind === 'single') {
        expect(resConMesa.body.singleResult.errors).toBeUndefined();
        expect(resConMesa.body.singleResult.data?.pedido?.mesa).toEqual({
          id: String(mesa4Id),
          numero: 4,
        });
      }
      expect(sqlConMesa).toBe(3);

      const { resultado: resSinCampoMesa, consultas: sqlSinCampoMesa } = await db.contarConsultas(
        () =>
          server.executeOperation<{ pedido: PedidoSeguimientoPrueba | null }>(
            {
              operationName: 'SeguirPedido',
              query: QUERY_PEDIDO_SIN_MESA,
              variables: { id: String(conMesa.pedido.id) },
            },
            { contextValue: contextoAnonimo() },
          ),
      );

      expect(resSinCampoMesa.body.kind).toBe('single');
      if (resSinCampoMesa.body.kind === 'single') {
        expect(resSinCampoMesa.body.singleResult.errors).toBeUndefined();
      }
      expect(sqlSinCampoMesa).toBe(2);

      const resSinMesa = await server.executeOperation<{ pedido: PedidoSeguimientoPrueba | null }>(
        {
          operationName: 'SeguirPedidoConMesa',
          query: QUERY_PEDIDO_CON_MESA,
          variables: { id: String(sinMesa.pedido.id) },
        },
        { contextValue: contextoAnonimo() },
      );

      expect(resSinMesa.body.kind).toBe('single');
      if (resSinMesa.body.kind === 'single') {
        expect(resSinMesa.body.singleResult.errors).toBeUndefined();
        expect(resSinMesa.body.singleResult.data?.pedido?.mesa).toBeNull();
      }
    });
  });

  describe('CA-3: id inválido devuelve BAD_USER_INPUT', () => {
    test('CA-3: rechaza id no entero positivo con BAD_USER_INPUT', async () => {
      const server = crearServidorApollo();

      for (const idInvalido of ['', '0', '-3', 'abc']) {
        const respuesta = await server.executeOperation(
          {
            operationName: 'SeguirPedido',
            query: QUERY_PEDIDO_SIN_MESA,
            variables: { id: idInvalido },
          },
          { contextValue: contextoAnonimo() },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.data?.pedido ?? null).toBeNull();
          const err = respuesta.body.singleResult.errors?.[0];
          expect(err?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(err?.message).toBe('El id del pedido debe ser un número entero positivo.');
        }
      }
    });
  });

  describe('CA-4: pedido inexistente devuelve NOT_FOUND', () => {
    test('CA-4: devuelve NOT_FOUND cuando el pedido no existe', async () => {
      const server = crearServidorApollo();

      const respuesta = await server.executeOperation(
        {
          operationName: 'SeguirPedido',
          query: QUERY_PEDIDO_SIN_MESA,
          variables: { id: '99999' },
        },
        { contextValue: contextoAnonimo() },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.data?.pedido ?? null).toBeNull();
        const err = respuesta.body.singleResult.errors?.[0];
        expect(err?.extensions?.code).toBe('NOT_FOUND');
        expect(err?.message).toBe('Pedido no encontrado.');
      }
    });
  });
});
