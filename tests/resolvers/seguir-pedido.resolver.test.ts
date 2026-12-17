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
});
