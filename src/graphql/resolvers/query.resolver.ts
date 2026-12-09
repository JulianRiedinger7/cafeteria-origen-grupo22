import * as usuarios from '../../services/usuarios.service';
import type { Resolvers } from '../generados/resolvers-types';
import { mapearUsuarioGraphql } from '../mappers/usuario.mapper';
import { exigirRol } from '../seguridad';

export const queryResolvers: Pick<Resolvers, 'Query'> = {
  Query: {
    salud: () => 'ok',

    yo: (_parent, _args, contexto) => {
      if (!contexto.usuario) return null;
      return mapearUsuarioGraphql(contexto.usuario);
    },

    usuarios: async (_parent, _args, contexto) => {
      exigirRol(contexto, ['admin']);
      const lista = await usuarios.listar();
      return lista.map((u) =>
        mapearUsuarioGraphql({
          id: u.id,
          username: u.username,
          rol: u.rol,
          nombre: u.nombre,
        }),
      );
    },
  },
};
