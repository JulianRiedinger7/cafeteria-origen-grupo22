import { z } from 'zod';
import * as usuarios from '../../services/usuarios.service';
import type { Resolvers } from '../generados/resolvers-types';
import { mapearUsuarioGraphql } from '../mappers/usuario.mapper';
import { errorNoAutenticado, validarConZod } from '../seguridad';

const esquemaLogin = z.object({
  usuario: z
    .string()
    .trim()
    .min(1, 'El usuario es obligatorio.')
    .max(60, 'El usuario no puede superar los 60 caracteres.'),
  contrasena: z
    .string()
    .min(1, 'La contraseña es obligatoria.')
    .max(200, 'La contraseña no puede superar los 200 caracteres.'),
});

export const mutationResolvers: Pick<Resolvers, 'Mutation'> = {
  Mutation: {
    login: async (_parent, args) => {
      const entrada = validarConZod(esquemaLogin, args);
      const usuario = await usuarios.autenticar(entrada.usuario, entrada.contrasena);
      if (!usuario) {
        throw errorNoAutenticado('Usuario o contraseña incorrectos.');
      }

      return mapearUsuarioGraphql({
        id: usuario.id,
        username: usuario.username,
        rol: usuario.rol,
        nombre: usuario.nombre,
      });
    },
  },
};
