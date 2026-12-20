import type { Resolvers } from '../generados/resolvers-types';
import { mapearProductoGraphql } from '../mappers/producto.mapper';

export const itemPedidoResolvers: Pick<Resolvers, 'ItemPedido'> = {
  ItemPedido: {
    producto: async (parent, _args, contexto) => {
      if (parent.producto !== undefined) {
        return parent.producto;
      }
      const producto = await contexto.loaders.productoPorId.load(parent.productoId);
      if (!producto) {
        throw new Error('Producto no encontrado.');
      }
      return mapearProductoGraphql(producto);
    },
  },
};
