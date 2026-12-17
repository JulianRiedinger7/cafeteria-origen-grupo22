import * as pedidos from '../../services/pedidos.service';
import type { Resolvers } from '../generados/resolvers-types';
import { mapearMesaGraphql } from '../mappers/pedido.mapper';

export const pedidoResolvers: Pick<Resolvers, 'Pedido'> = {
  Pedido: {
    mesa: async (parent) => {
      if (parent.mesa !== undefined) {
        return parent.mesa;
      }
      if (parent.mesaId === null) {
        return null;
      }
      const mesa = await pedidos.obtenerMesaPorId(parent.mesaId);
      return mesa ? mapearMesaGraphql(mesa) : null;
    },
  },
};
