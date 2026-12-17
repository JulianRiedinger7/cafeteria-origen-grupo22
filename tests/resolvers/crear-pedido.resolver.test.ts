import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidorApollo } from '../../src/graphql/servidor';

interface PedidoGraphqlPrueba {
  id: string;
  estado: 'PENDIENTE' | 'EN_PREPARACION' | 'LISTO' | 'ENTREGADO' | 'CANCELADO';
  total: number;
  creadoEn: string;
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

async function obtenerProductoIdPorNombre(nombre: string): Promise<string> {
  const { rows } = await db.query<{ id: number }>(
    'SELECT id FROM productos WHERE nombre = $1',
    [nombre],
  );
  if (!rows[0]) {
    throw new Error(`Producto no encontrado en test: ${nombre}`);
  }
  return String(rows[0].id);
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

const MUTATION_CREAR_PEDIDO = `
  mutation CrearPedido($input: NuevoPedidoInput!) {
    crearPedido(input: $input) {
      id
      estado
      total
      creadoEn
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
          precio
        }
      }
    }
  }
`;

describe('Resolvers · Mutation.crearPedido (F4)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  describe('CA-1: creación con mesaId válido, total calculado por la API y estado PENDIENTE', () => {
    test('CA-1: crea un pedido con mesaId válido en estado PENDIENTE y total calculado por la API', async () => {
      const server = crearServidorApollo();
      const mesa4Id = await obtenerMesaIdPorNumero(4);
      const espressoId = await obtenerProductoIdPorNombre('Espresso Mediano Colombia'); // 27 * 180 + 2500 = 7360
      const muffinId = await obtenerProductoIdPorNombre('Muffin de chocolate'); // 2500

      const respuesta = await server.executeOperation<{ crearPedido: PedidoGraphqlPrueba }>(
        {
          operationName: 'CrearPedido',
          query: MUTATION_CREAR_PEDIDO,
          variables: {
            input: {
              mesaId: mesa4Id,
              items: [
                { productoId: espressoId, cantidad: 2 },
                { productoId: muffinId, cantidad: 1 },
              ],
            },
          },
        },
        {
          contextValue: contextoAnonimo(),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toBeUndefined();
        const pedido = respuesta.body.singleResult.data?.crearPedido;
        expect(pedido).toBeDefined();
        if (!pedido) return;

        expect(Number(pedido.id)).toBeGreaterThan(0);
        expect(pedido.estado).toBe('PENDIENTE');
        expect(pedido.total).toBe(17220);
        expect(pedido.mesa).toEqual({ id: String(mesa4Id), numero: 4 });
        expect(Date.parse(pedido.creadoEn)).not.toBeNaN();
        expect(pedido.items).toHaveLength(2);
        expect(pedido.items[0]).toEqual({
          cantidad: 2,
          subtotal: 14720,
          producto: {
            id: espressoId,
            nombre: 'Espresso Mediano Colombia',
            precio: 7360,
          },
        });
        expect(pedido.items[1]).toEqual({
          cantidad: 1,
          subtotal: 2500,
          producto: {
            id: muffinId,
            nombre: 'Muffin de chocolate',
            precio: 2500,
          },
        });

        const { rows: filasPedido } = await db.query<{
          estado: string;
          mesa_id: number | null;
          total: string | number;
        }>('SELECT estado, mesa_id, total FROM pedidos WHERE id = $1', [Number(pedido.id)]);
        expect(filasPedido).toHaveLength(1);
        expect(filasPedido[0].estado).toBe('PENDIENTE');
        expect(filasPedido[0].mesa_id).toBe(mesa4Id);
        expect(Number(filasPedido[0].total)).toBe(17220);

        const { rows: filasItems } = await db.query<{
          producto_id: number;
          cantidad: number;
          precio_unitario: string | number;
        }>(
          'SELECT producto_id, cantidad, precio_unitario FROM pedido_items WHERE pedido_id = $1 ORDER BY id',
          [Number(pedido.id)],
        );
        expect(filasItems).toHaveLength(2);
        expect(filasItems[0].producto_id).toBe(Number(espressoId));
        expect(filasItems[0].cantidad).toBe(2);
        expect(Number(filasItems[0].precio_unitario)).toBe(7360);
        expect(filasItems[1].producto_id).toBe(Number(muffinId));
        expect(filasItems[1].cantidad).toBe(1);
        expect(Number(filasItems[1].precio_unitario)).toBe(2500);
      }
    });
  });

  describe('CA-2: pedido sin mesaId (para retirar en la barra)', () => {
    test('CA-2: crea un pedido omitiendo mesaId o con mesaId null devolviendo mesa null y total calculado', async () => {
      const server = crearServidorApollo();
      const filtradoId = await obtenerProductoIdPorNombre('Filtrado Mediano Brasil'); // 15 * 140 + 3200 = 5300

      for (const input of [
        { items: [{ productoId: filtradoId, cantidad: 2 }] },
        { mesaId: null, items: [{ productoId: filtradoId, cantidad: 2 }] },
      ]) {
        const respuesta = await server.executeOperation<{ crearPedido: PedidoGraphqlPrueba }>(
          {
            operationName: 'CrearPedido',
            query: MUTATION_CREAR_PEDIDO,
            variables: { input },
          },
          {
            contextValue: contextoAnonimo(),
          },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.errors).toBeUndefined();
          const pedido = respuesta.body.singleResult.data?.crearPedido;
          expect(pedido).toBeDefined();
          if (!pedido) return;

          expect(pedido.estado).toBe('PENDIENTE');
          expect(pedido.mesa).toBeNull();
          expect(pedido.total).toBe(10600);

          const { rows } = await db.query<{ mesa_id: number | null; estado: string }>(
            'SELECT mesa_id, estado FROM pedidos WHERE id = $1',
            [Number(pedido.id)],
          );
          expect(rows).toHaveLength(1);
          expect(rows[0].mesa_id).toBeNull();
          expect(rows[0].estado).toBe('PENDIENTE');
        }
      }
    });
  });

  describe('CA-3: validación Zod en el resolver (BAD_USER_INPUT)', () => {
    test('CA-3: rechaza items vacío y más de 20 ítems con BAD_USER_INPUT sin insertar pedidos', async () => {
      const server = crearServidorApollo();
      const espressoId = await obtenerProductoIdPorNombre('Espresso Pocillo Colombia');
      const { rows: antes } = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM pedidos',
      );

      const casos = [
        {
          input: { items: [] },
          mensaje: 'El pedido debe incluir al menos un ítem.',
        },
        {
          input: {
            items: Array.from({ length: 21 }, () => ({ productoId: espressoId, cantidad: 1 })),
          },
          mensaje: 'El pedido no puede superar los 20 ítems.',
        },
      ];

      for (const caso of casos) {
        const respuesta = await server.executeOperation(
          {
            operationName: 'CrearPedido',
            query: MUTATION_CREAR_PEDIDO,
            variables: { input: caso.input },
          },
          {
            contextValue: contextoAnonimo(),
          },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.data).toBeNull();
          const err = respuesta.body.singleResult.errors?.[0];
          expect(err?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(err?.message).toBe(caso.mensaje);
        }
      }

      const { rows: despues } = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM pedidos',
      );
      expect(despues[0].total).toBe(antes[0].total);
    });

    test('CA-3: rechaza cantidad 0, negativa o mayor a 20 con BAD_USER_INPUT', async () => {
      const server = crearServidorApollo();
      const espressoId = await obtenerProductoIdPorNombre('Espresso Pocillo Colombia');

      for (const cantidad of [0, -1, 21]) {
        const respuesta = await server.executeOperation(
          {
            operationName: 'CrearPedido',
            query: MUTATION_CREAR_PEDIDO,
            variables: {
              input: { items: [{ productoId: espressoId, cantidad }] },
            },
          },
          {
            contextValue: contextoAnonimo(),
          },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.data).toBeNull();
          const err = respuesta.body.singleResult.errors?.[0];
          expect(err?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(err?.message).toBe('La cantidad debe ser un número entero entre 1 y 20.');
        }
      }
    });

    test('CA-3: rechaza productoId inválido y mesaId no positivo con BAD_USER_INPUT', async () => {
      const server = crearServidorApollo();
      const espressoId = await obtenerProductoIdPorNombre('Espresso Pocillo Colombia');

      for (const productoId of ['', '0', '-2', 'abc']) {
        const respuesta = await server.executeOperation(
          {
            operationName: 'CrearPedido',
            query: MUTATION_CREAR_PEDIDO,
            variables: {
              input: { items: [{ productoId, cantidad: 1 }] },
            },
          },
          {
            contextValue: contextoAnonimo(),
          },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.data).toBeNull();
          const err = respuesta.body.singleResult.errors?.[0];
          expect(err?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(err?.message).toBe('El id del producto debe ser un número entero positivo.');
        }
      }

      for (const mesaId of [0, -1]) {
        const respuesta = await server.executeOperation(
          {
            operationName: 'CrearPedido',
            query: MUTATION_CREAR_PEDIDO,
            variables: {
              input: { mesaId, items: [{ productoId: espressoId, cantidad: 1 }] },
            },
          },
          {
            contextValue: contextoAnonimo(),
          },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.data).toBeNull();
          const err = respuesta.body.singleResult.errors?.[0];
          expect(err?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(err?.message).toBe('El id de la mesa debe ser un número entero positivo.');
        }
      }
    });
  });

  describe('CA-4: mesa inexistente devuelve BAD_USER_INPUT', () => {
    test('CA-4: rechaza mesaId inexistente con BAD_USER_INPUT sin insertar en BD', async () => {
      const server = crearServidorApollo();
      const espressoId = await obtenerProductoIdPorNombre('Espresso Pocillo Colombia');
      const { rows: antes } = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM pedidos',
      );

      const respuesta = await server.executeOperation(
        {
          operationName: 'CrearPedido',
          query: MUTATION_CREAR_PEDIDO,
          variables: {
            input: {
              mesaId: 9999,
              items: [{ productoId: espressoId, cantidad: 1 }],
            },
          },
        },
        {
          contextValue: contextoAnonimo(),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.data).toBeNull();
        const err = respuesta.body.singleResult.errors?.[0];
        expect(err?.extensions?.code).toBe('BAD_USER_INPUT');
        expect(err?.message).toBe('La mesa indicada no existe.');
      }

      const { rows: despues } = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM pedidos',
      );
      expect(despues[0].total).toBe(antes[0].total);
    });
  });

  describe('CA-5: producto inexistente o inactivo devuelve BAD_USER_INPUT sin inserciones parciales', () => {
    test('CA-5: rechaza productoId inexistente o inactivo con BAD_USER_INPUT sin crear pedido parcial', async () => {
      const server = crearServidorApollo();
      const espressoId = await obtenerProductoIdPorNombre('Espresso Pocillo Colombia');

      const { rows: insertado } = await db.query<{ id: number }>(
        `INSERT INTO productos (nombre, tipo, variedad, tamano, gramos, precio_base, precio_por_gramo, descripcion, activo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
         RETURNING id`,
        [
          'Producto Inactivo Prueba CA5',
          'espresso',
          'Brasil',
          'Pocillo',
          18,
          2500,
          140,
          'No disponible en carta',
        ],
      );
      const idInactivo = insertado[0].id;

      try {
        const { rows: antes } = await db.query<{ total: string }>(
          'SELECT COUNT(*)::text AS total FROM pedidos',
        );

        for (const productoInvalido of ['99999', String(idInactivo)]) {
          const respuesta = await server.executeOperation(
            {
              operationName: 'CrearPedido',
              query: MUTATION_CREAR_PEDIDO,
              variables: {
                input: {
                  items: [
                    { productoId: espressoId, cantidad: 1 },
                    { productoId: productoInvalido, cantidad: 2 },
                  ],
                },
              },
            },
            {
              contextValue: contextoAnonimo(),
            },
          );

          expect(respuesta.body.kind).toBe('single');
          if (respuesta.body.kind === 'single') {
            expect(respuesta.body.singleResult.data).toBeNull();
            const err = respuesta.body.singleResult.errors?.[0];
            expect(err?.extensions?.code).toBe('BAD_USER_INPUT');
            expect(err?.message).toBe('Uno o más productos no existen o no están disponibles.');
          }
        }

        const { rows: despues } = await db.query<{ total: string }>(
          'SELECT COUNT(*)::text AS total FROM pedidos',
        );
        expect(despues[0].total).toBe(antes[0].total);
      } finally {
        await db.query('DELETE FROM productos WHERE id = $1', [idInactivo]);
      }
    });
  });
});
