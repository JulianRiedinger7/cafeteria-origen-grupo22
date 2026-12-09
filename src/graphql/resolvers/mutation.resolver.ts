import { z } from 'zod';
import type { Resolvers } from '../generados/resolvers-types';
import { validarConZod } from '../seguridad';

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
      validarConZod(esquemaLogin, args);
      throw new Error('Autenticación pendiente de implementar.');
    },
  },
};
