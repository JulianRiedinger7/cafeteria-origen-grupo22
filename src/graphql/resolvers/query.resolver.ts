import type { Resolvers } from '../generados/resolvers-types';

export const queryResolvers: Pick<Resolvers, 'Query'> = {
  Query: {
    salud: () => 'ok',
  },
};
