import DataLoader from 'dataloader';
import * as pedidos from '../services/pedidos.service';
import type { PedidoItemBase } from '../services/pedidos.service';
import type { Mesa, ProductoConPrecio } from '../tipos';

/**
 * DataLoaders creados por petición para evitar consultas N+1 (Funcionalidad 10).
 *
 * IMPORTANTE: `crearLoaders()` se invoca una vez por cada request dentro de
 * `crearContexto()` para no compartir caché entre usuarios ni peticiones.
 */
export interface Loaders {
  mesaPorId: DataLoader<number, Mesa | null>;
  productoPorId: DataLoader<number, ProductoConPrecio | null>;
  itemsPorPedidoId: DataLoader<number, PedidoItemBase[]>;
}

export function crearLoaders(): Loaders {
  return {
    mesaPorId: new DataLoader<number, Mesa | null>(async (ids) => {
      const mapa = await pedidos.obtenerMesasPorIds(ids);
      return ids.map((id) => mapa.get(id) ?? null);
    }),
    productoPorId: new DataLoader<number, ProductoConPrecio | null>(async (ids) => {
      const mapa = await pedidos.obtenerProductosPorIds(ids);
      return ids.map((id) => mapa.get(id) ?? null);
    }),
    itemsPorPedidoId: new DataLoader<number, PedidoItemBase[]>(async (pedidoIds) => {
      const mapa = await pedidos.obtenerItemsPorPedidosIds(pedidoIds);
      return pedidoIds.map((id) => mapa.get(id) ?? []);
    }),
  };
}
