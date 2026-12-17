import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../../src/app';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import * as pedidos from '../../src/services/pedidos.service';

const QUERY_PEDIDO = `
  query SeguirPedido($id: ID!) {
    pedido(id: $id) {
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

describe('Integración HTTP · Query.pedido(id) vía POST /graphql (F5)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  test('CA-1 y CA-2: consulta pedido por id sin cookie de sesión incluyendo mesa e ítems', async () => {
    const { rows: productos } = await db.query<{ id: number }>(
      "SELECT id FROM productos WHERE nombre = 'Muffin de chocolate'",
    );
    const { rows: mesas } = await db.query<{ id: number }>(
      'SELECT id FROM mesas WHERE numero = 4',
    );

    const creado = await pedidos.crearPedido({
      mesaId: mesas[0].id,
      items: [{ productoId: productos[0].id, cantidad: 2 }],
    });

    const cliente = request.agent(app);
    const token = await obtenerTokenCsrf(cliente);

    const res = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', token)
      .send({
        operationName: 'SeguirPedido',
        query: QUERY_PEDIDO,
        variables: { id: String(creado.pedido.id) },
      });

    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.pedido.estado).toBe('PENDIENTE');
    expect(res.body.data.pedido.total).toBe(5000);
    expect(res.body.data.pedido.mesa).toEqual({
      id: String(mesas[0].id),
      numero: 4,
    });
    expect(res.body.data.pedido.items).toHaveLength(1);
  });

  test('CA-4: devuelve NOT_FOUND vía POST /graphql cuando el pedido no existe', async () => {
    const cliente = request.agent(app);
    const token = await obtenerTokenCsrf(cliente);

    const res = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', token)
      .send({
        operationName: 'SeguirPedido',
        query: QUERY_PEDIDO,
        variables: { id: '99999' },
      });

    expect(res.status).toBe(200);
    expect(res.body.data.pedido).toBeNull();
    expect(res.body.errors[0].extensions).toEqual({ code: 'NOT_FOUND' });
    expect(res.body.errors[0].message).toBe('Pedido no encontrado.');
  });
});
