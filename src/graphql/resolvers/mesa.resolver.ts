import * as pedidos from '../../services/pedidos.service';
import type { Resolvers } from '../generados/resolvers-types';
import { mapearPedidoGraphql } from '../mappers/pedido.mapper';

export const mesaResolvers: Pick<Resolvers, 'Mesa'> = {
  Mesa: {
    pedidos: async (parent, args) => {
      const lista = await pedidos.listarPedidos({
        mesaId: Number(parent.id),
        estado: args.estado ?? undefined,
      });
      return lista.map(mapearPedidoGraphql);
    },
  },
};
