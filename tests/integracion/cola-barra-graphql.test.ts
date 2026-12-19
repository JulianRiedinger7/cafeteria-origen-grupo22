import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import app from '../../src/app';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import * as pedidos from '../../src/services/pedidos.service';

const MUTATION_LOGIN = `
  mutation Login($usuario: String!, $contrasena: String!) {
    login(usuario: $usuario, contrasena: $contrasena) {
      id
      usuario
      rol
    }
  }
`;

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
    }
  }
`;

async function obtenerTokenCsrf(agenteHttp: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agenteHttp.get('/api/csrf-token');
  const token = (res.body as { token?: string }).token;
  return typeof token === 'string' ? token : '';
}

describe('Integración HTTP · Cola de la barra vía POST /graphql (F6)', () => {
  beforeAll(async () => {
    await inicializarBase();
    const hash = await bcrypt.hash('ClaveBaristaTest2026!', 10);
    await db.query(
      `INSERT INTO usuarios (username, password, rol, nombre)
       VALUES ($1, $2, 'barista', 'Barista Cola Test')
       ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, rol = 'barista'`,
      ['barista_cola_test', hash],
    );
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  test('CA-1..CA-5: barista autenticado lista cola, avanza estado y recibe BAD_USER_INPUT en transición inválida', async () => {
    const { rows: productos } = await db.query<{ id: number }>(
      "SELECT id FROM productos WHERE nombre = 'Muffin de chocolate'",
    );
    const { rows: mesas } = await db.query<{ id: number }>(
      'SELECT id FROM mesas WHERE numero = 3',
    );
    const creado = await pedidos.crearPedido({
      mesaId: mesas[0].id,
      items: [{ productoId: productos[0].id, cantidad: 1 }],
    });

    const agente = request.agent(app);
    const tokenInicial = await obtenerTokenCsrf(agente);

    const resLogin = await agente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', tokenInicial)
      .send({
        operationName: 'Login',
        query: MUTATION_LOGIN,
        variables: {
          usuario: 'barista_cola_test',
          contrasena: 'ClaveBaristaTest2026!',
        },
      });
    expect(resLogin.status).toBe(200);
    expect(resLogin.body.errors).toBeUndefined();

    const tokenBarista = await obtenerTokenCsrf(agente);

    const resCola = await agente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', tokenBarista)
      .send({
        operationName: 'PedidosCola',
        query: QUERY_PEDIDOS,
        variables: { estado: 'PENDIENTE' },
      });
    expect(resCola.status).toBe(200);
    expect(resCola.body.errors).toBeUndefined();
    const encontrados = (resCola.body.data.pedidos as Array<{ id: string }>).map((p) => p.id);
    expect(encontrados).toContain(String(creado.pedido.id));

    const resAvance = await agente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', tokenBarista)
      .send({
        operationName: 'CambiarEstadoPedido',
        query: MUTATION_CAMBIAR_ESTADO,
        variables: { id: String(creado.pedido.id), estado: 'EN_PREPARACION' },
      });
    expect(resAvance.status).toBe(200);
    expect(resAvance.body.data.cambiarEstadoPedido.estado).toBe('EN_PREPARACION');

    const resInvalida = await agente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', tokenBarista)
      .send({
        operationName: 'CambiarEstadoPedido',
        query: MUTATION_CAMBIAR_ESTADO,
        variables: { id: String(creado.pedido.id), estado: 'CANCELADO' },
      });
    expect(resInvalida.status).toBe(200);
    expect(resInvalida.body.data).toBeNull();
    expect(resInvalida.body.errors[0].extensions).toEqual({ code: 'BAD_USER_INPUT' });
  });
});
