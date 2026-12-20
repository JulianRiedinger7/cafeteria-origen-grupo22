import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import app from '../../src/app';
import * as db from '../../src/db';
import { inicializarBase, sembrarDatosPrueba } from '../../src/inicializar';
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

const QUERY_PEDIDOS_COMPLETA = `
  query PedidosConDetalle {
    pedidos {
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
          precio
        }
      }
    }
  }
`;

const QUERY_PEDIDOS_BASICA = `
  query PedidosBasicos {
    pedidos {
      id
      estado
      total
    }
  }
`;

async function obtenerTokenCsrf(agenteHttp: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agenteHttp.get('/api/csrf-token');
  const token = (res.body as { token?: string }).token;
  return typeof token === 'string' ? token : '';
}

async function autenticarBarista(): Promise<{
  agente: ReturnType<typeof request.agent>;
  token: string;
}> {
  const hash = await bcrypt.hash('ClaveBaristaN1!', 10);
  await db.query(
    `INSERT INTO usuarios (username, password, rol, nombre)
     VALUES ($1, $2, 'barista', 'Barista N1')
     ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, rol = 'barista'`,
    ['barista_n1_test', hash],
  );

  const agente = request.agent(app);
  const tokenInicial = await obtenerTokenCsrf(agente);
  await agente
    .post('/graphql')
    .set('Content-Type', 'application/json')
    .set('Apollo-Require-Preflight', 'true')
    .set('X-CSRF-Token', tokenInicial)
    .send({
      operationName: 'Login',
      query: MUTATION_LOGIN,
      variables: { usuario: 'barista_n1_test', contrasena: 'ClaveBaristaN1!' },
    });

  const token = await obtenerTokenCsrf(agente);
  return { agente, token };
}

describe('Integración HTTP · Sin N+1 con DataLoader (F10)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  test('CA-2: consulta 20 pedidos con sus ítems, productos y mesas en <= 4 consultas SQL', async () => {
    await sembrarDatosPrueba();
    const { agente, token } = await autenticarBarista();

    const { rows: mesas } = await db.query<{ id: number }>(
      'SELECT id FROM mesas ORDER BY numero LIMIT 10',
    );
    const { rows: productos } = await db.query<{ id: number }>(
      'SELECT id FROM productos WHERE activo = true ORDER BY id LIMIT 6',
    );

    for (let i = 0; i < 20; i += 1) {
      await pedidos.crearPedido({
        mesaId: mesas[i % mesas.length].id,
        items: [
          { productoId: productos[i % productos.length].id, cantidad: 1 },
          { productoId: productos[(i + 1) % productos.length].id, cantidad: 2 },
        ],
      });
    }

    const { resultado: res, consultas } = await db.contarConsultas(async () =>
      agente
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('Apollo-Require-Preflight', 'true')
        .set('X-CSRF-Token', token)
        .send({
          operationName: 'PedidosConDetalle',
          query: QUERY_PEDIDOS_COMPLETA,
        }),
    );

    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    const lista = res.body.data.pedidos as Array<{
      id: string;
      total: number;
      mesa: { id: string; numero: number } | null;
      items: Array<{
        cantidad: number;
        subtotal: number;
        producto: { id: string; nombre: string; precio: number };
      }>;
    }>;

    expect(lista).toHaveLength(20);
    for (const pedido of lista) {
      expect(pedido.mesa).not.toBeNull();
      expect(pedido.items).toHaveLength(2);
      expect(pedido.items[0].producto.precio).toBeGreaterThan(0);
      expect(pedido.total).toBe(
        pedido.items[0].subtotal + pedido.items[1].subtotal,
      );
    }

    expect(consultas).toBeLessThanOrEqual(4);
  });

  test('CA-3: consulta sin mesa ni ítems ejecuta 1 SQL y peticiones consecutivas no comparten caché', async () => {
    const { agente, token } = await autenticarBarista();

    const { resultado: resBasica, consultas } = await db.contarConsultas(async () =>
      agente
        .post('/graphql')
        .set('Content-Type', 'application/json')
        .set('Apollo-Require-Preflight', 'true')
        .set('X-CSRF-Token', token)
        .send({
          operationName: 'PedidosBasicos',
          query: QUERY_PEDIDOS_BASICA,
        }),
    );

    expect(resBasica.status).toBe(200);
    expect(resBasica.body.errors).toBeUndefined();
    expect(consultas).toBe(1);

    const primero = (resBasica.body.data.pedidos as Array<{ id: string; estado: string }>)[0];
    expect(primero.estado).toBe('PENDIENTE');

    await db.query("UPDATE pedidos SET estado = 'LISTO' WHERE id = $1", [Number(primero.id)]);

    const resDespues = await agente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', token)
      .send({
        operationName: 'PedidosBasicos',
        query: QUERY_PEDIDOS_BASICA,
      });

    expect(resDespues.status).toBe(200);
    const actualizado = (resDespues.body.data.pedidos as Array<{ id: string; estado: string }>).find(
      (p) => p.id === primero.id,
    );
    expect(actualizado?.estado).toBe('LISTO');
  });
});
