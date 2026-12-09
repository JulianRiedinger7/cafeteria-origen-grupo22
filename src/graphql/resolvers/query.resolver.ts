import type { Resolvers } from '../generados/resolvers-types';
import { mapearUsuarioGraphql } from '../mappers/usuario.mapper';

export const queryResolvers: Pick<Resolvers, 'Query'> = {
  Query: {
    salud: () => 'ok',
    yo: (_parent, _args, contexto) => {
      if (!contexto.usuario) return null;
      return mapearUsuarioGraphql(contexto.usuario);
    },
  },
};
