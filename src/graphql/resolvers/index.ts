import type { Resolvers } from '../generados/resolvers-types';
import { queryResolvers } from './query.resolver';
import { mutationResolvers } from './mutation.resolver';
import { pedidoResolvers } from './pedido.resolver';
import { itemPedidoResolvers } from './itemPedido.resolver';
import { mesaResolvers } from './mesa.resolver';

/**
 * Mapa raíz de resolvers tipado con GraphQL Code Generator.
 * Cada tipo del esquema vive en su propio archivo dentro de `src/graphql/resolvers/`.
 */
export const resolvers: Resolvers = {
  ...queryResolvers,
  ...mutationResolvers,
  ...pedidoResolvers,
  ...itemPedidoResolvers,
  ...mesaResolvers,
};
