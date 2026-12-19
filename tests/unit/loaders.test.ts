import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import * as pedidos from '../../src/services/pedidos.service';
import { crearLoaders } from '../../src/graphql/loaders';

describe('DataLoaders · batching y aislamiento por petición (F10 · CA-1)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  test('CA-1: agrupa y deduplica consultas de mesas, productos e ítems en 1 SQL por entidad', async () => {
    const { rows: mesas } = await db.query<{ id: number; numero: number }>(
      'SELECT id, numero FROM mesas ORDER BY numero LIMIT 2',
    );
    const { rows: productos } = await db.query<{ id: number; nombre: string }>(
      'SELECT id, nombre FROM productos ORDER BY id LIMIT 2',
    );

    const p1 = await pedidos.crearPedido({
      mesaId: mesas[0].id,
      items: [{ productoId: productos[0].id, cantidad: 1 }],
    });
    const p2 = await pedidos.crearPedido({
      mesaId: mesas[1].id,
      items: [{ productoId: productos[1].id, cantidad: 2 }],
    });

    const loaders = crearLoaders();

    const { resultado: mesasCargadas, consultas: sqlMesas } = await db.contarConsultas(() =>
      Promise.all([
        loaders.mesaPorId.load(mesas[0].id),
        loaders.mesaPorId.load(mesas[1].id),
        loaders.mesaPorId.load(mesas[0].id),
        loaders.mesaPorId.load(99999),
      ]),
    );
    expect(sqlMesas).toBe(1);
    expect(mesasCargadas[0]?.numero).toBe(mesas[0].numero);
    expect(mesasCargadas[1]?.numero).toBe(mesas[1].numero);
    expect(mesasCargadas[2]?.numero).toBe(mesas[0].numero);
    expect(mesasCargadas[3]).toBeNull();

    const { resultado: productosCargados, consultas: sqlProductos } = await db.contarConsultas(
      () =>
        Promise.all([
          loaders.productoPorId.load(productos[0].id),
          loaders.productoPorId.load(productos[1].id),
          loaders.productoPorId.load(99999),
        ]),
    );
    expect(sqlProductos).toBe(1);
    expect(productosCargados[0]?.nombre).toBe(productos[0].nombre);
    expect(productosCargados[0]?.precio).toBeGreaterThan(0);
    expect(productosCargados[1]?.nombre).toBe(productos[1].nombre);
    expect(productosCargados[2]).toBeNull();

    const { resultado: itemsCargados, consultas: sqlItems } = await db.contarConsultas(() =>
      Promise.all([
        loaders.itemsPorPedidoId.load(p1.pedido.id),
        loaders.itemsPorPedidoId.load(p2.pedido.id),
        loaders.itemsPorPedidoId.load(99999),
      ]),
    );
    expect(sqlItems).toBe(1);
    expect(itemsCargados[0]).toHaveLength(1);
    expect(itemsCargados[1]).toHaveLength(1);
    expect(itemsCargados[2]).toEqual([]);
  });

  test('CA-1: cada invocación de crearLoaders entrega instancias aisladas sin caché compartida', async () => {
    const loadersA = crearLoaders();
    const loadersB = crearLoaders();

    expect(loadersA.mesaPorId).not.toBe(loadersB.mesaPorId);
    expect(loadersA.productoPorId).not.toBe(loadersB.productoPorId);
    expect(loadersA.itemsPorPedidoId).not.toBe(loadersB.itemsPorPedidoId);
  });
});
