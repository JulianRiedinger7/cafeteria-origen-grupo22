import * as pedidos from '../../services/pedidos.service';
import type { Resolvers } from '../generados/resolvers-types';
import { mapearPedidoBaseGraphql } from '../mappers/pedido.mapper';

export const mesaResolvers: Pick<Resolvers, 'Mesa'> = {
  Mesa: {
    pedidos: async (parent, args) => {
      const lista = await pedidos.listarPedidosSinDetalle({
        mesaId: Number(parent.id),
        estado: args.estado ?? undefined,
      });
      return lista.map(mapearPedidoBaseGraphql);
    },
  },
};
