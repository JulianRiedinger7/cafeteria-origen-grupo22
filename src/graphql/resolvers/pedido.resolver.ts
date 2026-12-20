import type { Resolvers } from '../generados/resolvers-types';
import { mapearItemBaseGraphql, mapearMesaGraphql } from '../mappers/pedido.mapper';

export const pedidoResolvers: Pick<Resolvers, 'Pedido'> = {
  Pedido: {
    mesa: async (parent, _args, contexto) => {
      if (parent.mesa !== undefined) {
        return parent.mesa;
      }
      if (parent.mesaId === null) {
        return null;
      }
      const mesa = await contexto.loaders.mesaPorId.load(parent.mesaId);
      return mesa ? mapearMesaGraphql(mesa) : null;
    },

    items: async (parent, _args, contexto) => {
      if (parent.items !== undefined) {
        return parent.items;
      }
      const items = await contexto.loaders.itemsPorPedidoId.load(Number(parent.id));
      return items.map(mapearItemBaseGraphql);
    },
  },
};
