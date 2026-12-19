import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase, sembrarDatosPrueba } from '../../src/inicializar';
import * as pedidos from '../../src/services/pedidos.service';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidorApollo } from '../../src/graphql/servidor';
import type { Rol } from '../../src/tipos';

interface PedidoColaPrueba {
  id: string;
  estado: 'PENDIENTE' | 'EN_PREPARACION' | 'LISTO' | 'ENTREGADO' | 'CANCELADO';
  total: number;
  mesa: {
    id: string;
    numero: number;
  } | null;
  items: Array<{
    cantidad: number;
    subtotal: number;
    producto: {
      id: string;
      nombre: string;
    };
  }>;
}

function contextoConRol(rol: Rol | null): ContextoGraphQL {
  return {
    usuario: rol
      ? { id: 10, username: `test_${rol}`, rol, nombre: `Usuario ${rol}` }
      : null,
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

async function obtenerMesaIdPorNumero(numero: number): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    'SELECT id FROM mesas WHERE numero = $1',
    [numero],
  );
  if (!rows[0]) {
    throw new Error(`Mesa no encontrada en test: ${numero}`);
  }
  return rows[0].id;
}

const QUERY_PEDIDOS = `
  query PedidosCola($mesaId: Int, $estado: EstadoPedido) {
    pedidos(mesaId: $mesaId, estado: $estado) {
      id
      estado
      total
      mesa {
        id
        numero
      }
      items {
        cantidad
        subtotal
        producto {
          id
          nombre
        }
      }
    }
  }
`;

const MUTATION_CAMBIAR_ESTADO = `
  mutation CambiarEstadoPedido($id: ID!, $estado: EstadoPedido!) {
    cambiarEstadoPedido(id: $id, estado: $estado) {
      id
      estado
      total
      mesa {
        id
        numero
      }
    }
  }
`;

describe('Resolvers · Cola de la barra (F6)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  describe('CA-1: autorización de Query.pedidos', () => {
    test('CA-1: rechaza anónimo con UNAUTHENTICATED y cliente con FORBIDDEN', async () => {
      const server = crearServidorApollo();

      const resAnon = await server.executeOperation(
        { operationName: 'PedidosCola', query: QUERY_PEDIDOS },
        { contextValue: contextoConRol(null) },
      );
      expect(resAnon.body.kind).toBe('single');
      if (resAnon.body.kind === 'single') {
        expect(resAnon.body.singleResult.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED');
      }

      const resCliente = await server.executeOperation(
        { operationName: 'PedidosCola', query: QUERY_PEDIDOS },
        { contextValue: contextoConRol('cliente') },
      );
      expect(resCliente.body.kind).toBe('single');
      if (resCliente.body.kind === 'single') {
        expect(resCliente.body.singleResult.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
      }
    });

    test('CA-1: permite consultar pedidos a barista, mozo y admin', async () => {
      const server = crearServidorApollo();

      for (const rol of ['barista', 'mozo', 'admin'] as const) {
        const res = await server.executeOperation<{ pedidos: PedidoColaPrueba[] }>(
          { operationName: 'PedidosCola', query: QUERY_PEDIDOS },
          { contextValue: contextoConRol(rol) },
        );
        expect(res.body.kind).toBe('single');
        if (res.body.kind === 'single') {
          expect(res.body.singleResult.errors).toBeUndefined();
          expect(Array.isArray(res.body.singleResult.data?.pedidos)).toBe(true);
        }
      }
    });
  });

  describe('CA-2: filtros mesaId y estado en Query.pedidos', () => {
    test('CA-2: filtra por mesaId y estado y rechaza mesaId inválido con BAD_USER_INPUT', async () => {
      await sembrarDatosPrueba();
      const server = crearServidorApollo();
      const muffinId = await obtenerProductoIdPorNombre('Muffin de chocolate');
      const mesa1Id = await obtenerMesaIdPorNumero(1);
      const mesa2Id = await obtenerMesaIdPorNumero(2);

      const p1 = await pedidos.crearPedido({
        mesaId: mesa1Id,
        items: [{ productoId: muffinId, cantidad: 1 }],
      });
      const p2 = await pedidos.crearPedido({
        mesaId: mesa2Id,
        items: [{ productoId: muffinId, cantidad: 2 }],
      });
      await db.query("UPDATE pedidos SET estado = 'EN_PREPARACION' WHERE id = $1", [p2.pedido.id]);

      const resPendientes = await server.executeOperation<{ pedidos: PedidoColaPrueba[] }>(
        {
          operationName: 'PedidosCola',
          query: QUERY_PEDIDOS,
          variables: { estado: 'PENDIENTE' },
        },
        { contextValue: contextoConRol('barista') },
      );
      expect(resPendientes.body.kind).toBe('single');
      if (resPendientes.body.kind === 'single') {
        expect(resPendientes.body.singleResult.errors).toBeUndefined();
        const ids = resPendientes.body.singleResult.data?.pedidos.map((p) => p.id) ?? [];
        expect(ids).toContain(String(p1.pedido.id));
        expect(ids).not.toContain(String(p2.pedido.id));
      }

      const resCombinado = await server.executeOperation<{ pedidos: PedidoColaPrueba[] }>(
        {
          operationName: 'PedidosCola',
          query: QUERY_PEDIDOS,
          variables: { mesaId: mesa2Id, estado: 'EN_PREPARACION' },
        },
        { contextValue: contextoConRol('mozo') },
      );
      expect(resCombinado.body.kind).toBe('single');
      if (resCombinado.body.kind === 'single') {
        expect(resCombinado.body.singleResult.errors).toBeUndefined();
        const lista = resCombinado.body.singleResult.data?.pedidos ?? [];
        expect(lista).toHaveLength(1);
        expect(lista[0].id).toBe(String(p2.pedido.id));
        expect(lista[0].mesa).toEqual({ id: String(mesa2Id), numero: 2 });
      }

      for (const mesaInvalida of [0, -1]) {
        const resInvalida = await server.executeOperation(
          {
            operationName: 'PedidosCola',
            query: QUERY_PEDIDOS,
            variables: { mesaId: mesaInvalida },
          },
          { contextValue: contextoConRol('barista') },
        );
        expect(resInvalida.body.kind).toBe('single');
        if (resInvalida.body.kind === 'single') {
          expect(resInvalida.body.singleResult.errors?.[0]?.extensions?.code).toBe(
            'BAD_USER_INPUT',
          );
        }
      }
    });
  });

  describe('CA-3: autorización de Mutation.cambiarEstadoPedido', () => {
    test('CA-3: rechaza anónimo con UNAUTHENTICATED y cliente/mozo con FORBIDDEN', async () => {
      const server = crearServidorApollo();
      const muffinId = await obtenerProductoIdPorNombre('Muffin de chocolate');
      const creado = await pedidos.crearPedido({
        mesaId: null,
        items: [{ productoId: muffinId, cantidad: 1 }],
      });

      const resAnon = await server.executeOperation(
        {
          operationName: 'CambiarEstadoPedido',
          query: MUTATION_CAMBIAR_ESTADO,
          variables: { id: String(creado.pedido.id), estado: 'EN_PREPARACION' },
        },
        { contextValue: contextoConRol(null) },
      );
      expect(resAnon.body.kind).toBe('single');
      if (resAnon.body.kind === 'single') {
        expect(resAnon.body.singleResult.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED');
      }

      for (const rol of ['cliente', 'mozo'] as const) {
        const resProhibido = await server.executeOperation(
          {
            operationName: 'CambiarEstadoPedido',
            query: MUTATION_CAMBIAR_ESTADO,
            variables: { id: String(creado.pedido.id), estado: 'EN_PREPARACION' },
          },
          { contextValue: contextoConRol(rol) },
        );
        expect(resProhibido.body.kind).toBe('single');
        if (resProhibido.body.kind === 'single') {
          expect(resProhibido.body.singleResult.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
        }
      }

      const { rows } = await db.query<{ estado: string }>(
        'SELECT estado FROM pedidos WHERE id = $1',
        [creado.pedido.id],
      );
      expect(rows[0].estado).toBe('PENDIENTE');
    });
  });

  describe('CA-4: transiciones válidas en Mutation.cambiarEstadoPedido', () => {
    test('CA-4: barista avanza PENDIENTE -> EN_PREPARACION -> LISTO -> ENTREGADO y admin cancela desde PENDIENTE', async () => {
      const server = crearServidorApollo();
      const muffinId = await obtenerProductoIdPorNombre('Muffin de chocolate');

      const pFlujo = await pedidos.crearPedido({
        mesaId: null,
        items: [{ productoId: muffinId, cantidad: 1 }],
      });

      for (const estado of ['EN_PREPARACION', 'LISTO', 'ENTREGADO'] as const) {
        const res = await server.executeOperation<{ cambiarEstadoPedido: PedidoColaPrueba }>(
          {
            operationName: 'CambiarEstadoPedido',
            query: MUTATION_CAMBIAR_ESTADO,
            variables: { id: String(pFlujo.pedido.id), estado },
          },
          { contextValue: contextoConRol('barista') },
        );
        expect(res.body.kind).toBe('single');
        if (res.body.kind === 'single') {
          expect(res.body.singleResult.errors).toBeUndefined();
          expect(res.body.singleResult.data?.cambiarEstadoPedido.estado).toBe(estado);
        }
      }

      const pCancel = await pedidos.crearPedido({
        mesaId: null,
        items: [{ productoId: muffinId, cantidad: 1 }],
      });

      const resCancel = await server.executeOperation<{ cambiarEstadoPedido: PedidoColaPrueba }>(
        {
          operationName: 'CambiarEstadoPedido',
          query: MUTATION_CAMBIAR_ESTADO,
          variables: { id: String(pCancel.pedido.id), estado: 'CANCELADO' },
        },
        { contextValue: contextoConRol('admin') },
      );
      expect(resCancel.body.kind).toBe('single');
      if (resCancel.body.kind === 'single') {
        expect(resCancel.body.singleResult.errors).toBeUndefined();
        expect(resCancel.body.singleResult.data?.cambiarEstadoPedido.estado).toBe('CANCELADO');
      }
    });
  });

  describe('CA-5: transiciones inválidas, id inválido y pedido inexistente', () => {
    test('CA-5: rechaza transiciones inválidas con BAD_USER_INPUT sin modificar el estado', async () => {
      const server = crearServidorApollo();
      const muffinId = await obtenerProductoIdPorNombre('Muffin de chocolate');

      const creado = await pedidos.crearPedido({
        mesaId: null,
        items: [{ productoId: muffinId, cantidad: 1 }],
      });

      const resSalto = await server.executeOperation(
        {
          operationName: 'CambiarEstadoPedido',
          query: MUTATION_CAMBIAR_ESTADO,
          variables: { id: String(creado.pedido.id), estado: 'LISTO' },
        },
        { contextValue: contextoConRol('barista') },
      );
      expect(resSalto.body.kind).toBe('single');
      if (resSalto.body.kind === 'single') {
        expect(resSalto.body.singleResult.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
        expect(resSalto.body.singleResult.errors?.[0]?.message).toBe(
          'Transición de estado inválida: no se puede pasar de PENDIENTE a LISTO.',
        );
      }

      await db.query("UPDATE pedidos SET estado = 'EN_PREPARACION' WHERE id = $1", [
        creado.pedido.id,
      ]);

      const resCancelTardia = await server.executeOperation(
        {
          operationName: 'CambiarEstadoPedido',
          query: MUTATION_CAMBIAR_ESTADO,
          variables: { id: String(creado.pedido.id), estado: 'CANCELADO' },
        },
        { contextValue: contextoConRol('barista') },
      );
      expect(resCancelTardia.body.kind).toBe('single');
      if (resCancelTardia.body.kind === 'single') {
        expect(resCancelTardia.body.singleResult.errors?.[0]?.extensions?.code).toBe(
          'BAD_USER_INPUT',
        );
        expect(resCancelTardia.body.singleResult.errors?.[0]?.message).toBe(
          'Transición de estado inválida: no se puede pasar de EN_PREPARACION a CANCELADO.',
        );
      }

      const { rows } = await db.query<{ estado: string }>(
        'SELECT estado FROM pedidos WHERE id = $1',
        [creado.pedido.id],
      );
      expect(rows[0].estado).toBe('EN_PREPARACION');
    });

    test('CA-5: rechaza id inválido con BAD_USER_INPUT y pedido inexistente con NOT_FOUND', async () => {
      const server = crearServidorApollo();

      for (const idInvalido of ['', '0', 'abc']) {
        const res = await server.executeOperation(
          {
            operationName: 'CambiarEstadoPedido',
            query: MUTATION_CAMBIAR_ESTADO,
            variables: { id: idInvalido, estado: 'EN_PREPARACION' },
          },
          { contextValue: contextoConRol('barista') },
        );
        expect(res.body.kind).toBe('single');
        if (res.body.kind === 'single') {
          expect(res.body.singleResult.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(res.body.singleResult.errors?.[0]?.message).toBe(
            'El id del pedido debe ser un número entero positivo.',
          );
        }
      }

      const resNoEncontrado = await server.executeOperation(
        {
          operationName: 'CambiarEstadoPedido',
          query: MUTATION_CAMBIAR_ESTADO,
          variables: { id: '99999', estado: 'EN_PREPARACION' },
        },
        { contextValue: contextoConRol('barista') },
      );
      expect(resNoEncontrado.body.kind).toBe('single');
      if (resNoEncontrado.body.kind === 'single') {
        expect(resNoEncontrado.body.singleResult.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
        expect(resNoEncontrado.body.singleResult.errors?.[0]?.message).toBe(
          'Pedido no encontrado.',
        );
      }
    });
  });
});
