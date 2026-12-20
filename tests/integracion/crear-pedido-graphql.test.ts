import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../../src/app';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';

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

async function obtenerTokenCsrf(agenteHttp: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agenteHttp.get('/api/csrf-token');
  const token = (res.body as { token?: string }).token;
  return typeof token === 'string' ? token : '';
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

describe('Integración HTTP · Mutation.crearPedido vía POST /graphql (F4)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  test('CA-1 y CA-2: crea pedidos con y sin mesaId vía POST /graphql con CSRF válido', async () => {
    const cliente = request.agent(app);
    const token = await obtenerTokenCsrf(cliente);
    const mesa4Id = await obtenerMesaIdPorNumero(4);
    const espressoId = await obtenerProductoIdPorNombre('Espresso Mediano Colombia');
    const muffinId = await obtenerProductoIdPorNombre('Muffin de chocolate');

    const resConMesa = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', token)
      .send({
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
      });

    expect(resConMesa.status).toBe(200);
    expect(resConMesa.body.errors).toBeUndefined();
    expect(resConMesa.body.data.crearPedido.estado).toBe('PENDIENTE');
    expect(resConMesa.body.data.crearPedido.total).toBe(17220);
    expect(resConMesa.body.data.crearPedido.mesa).toEqual({
      id: String(mesa4Id),
      numero: 4,
    });

    const resSinMesa = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', token)
      .send({
        operationName: 'CrearPedido',
        query: MUTATION_CREAR_PEDIDO,
        variables: {
          input: {
            items: [{ productoId: muffinId, cantidad: 2 }],
          },
        },
      });

    expect(resSinMesa.status).toBe(200);
    expect(resSinMesa.body.errors).toBeUndefined();
    expect(resSinMesa.body.data.crearPedido.mesa).toBeNull();
    expect(resSinMesa.body.data.crearPedido.total).toBe(5000);
  });

  test('CA-4: rechaza mesa inexistente vía POST /graphql con BAD_USER_INPUT', async () => {
    const cliente = request.agent(app);
    const token = await obtenerTokenCsrf(cliente);
    const muffinId = await obtenerProductoIdPorNombre('Muffin de chocolate');

    const res = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', token)
      .send({
        operationName: 'CrearPedido',
        query: MUTATION_CREAR_PEDIDO,
        variables: {
          input: {
            mesaId: 9999,
            items: [{ productoId: muffinId, cantidad: 1 }],
          },
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
    expect(res.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
    expect(res.body.errors[0].message).toBe('La mesa indicada no existe.');
  });
});
