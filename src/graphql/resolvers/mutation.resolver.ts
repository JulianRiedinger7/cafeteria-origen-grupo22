import type { Request } from 'express';
import { z } from 'zod';
import { crearSesion, destruirSesion } from '../../middleware/sesion';
import * as conexion from '../../services/conexion.service';
import * as rateLimitLogin from '../../services/rate-limit-login.service';
import * as usuarios from '../../services/usuarios.service';
import type { UsuarioSesion } from '../../tipos';
import type { Resolvers } from '../generados/resolvers-types';
import { mapearUsuarioGraphql, rolGraphqlADb } from '../mappers/usuario.mapper';
import {
  errorDemasiadasPeticiones,
  errorNoAutenticado,
  errorNoEncontrado,
  errorProhibido,
  exigirRol,
  validarConZod,
} from '../seguridad';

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

const esquemaIdEnteroPositivo = z
  .string()
  .trim()
  .regex(/^[1-9]\d*$/, 'El id de usuario debe ser un entero positivo.')
  .transform((valor) => Number(valor));

const esquemaHostPermitido = z
  .string()
  .trim()
  .refine(
    (valor): valor is conexion.HostPermitido => conexion.esHostPermitido(valor),
    'Host no permitido.',
  );

function extraerIpCliente(req?: Request): string | undefined {
  if (!req) return undefined;
  return req.ip || req.socket?.remoteAddress || undefined;
}

export const mutationResolvers: Pick<Resolvers, 'Mutation'> = {
  Mutation: {
    login: async (_parent, args, contexto) => {
      const entrada = validarConZod(esquemaLogin, args);
      const ip = extraerIpCliente(contexto.req);

      if (rateLimitLogin.estaBloqueadoLogin({ usuario: entrada.usuario, ip })) {
        throw errorDemasiadasPeticiones();
      }

      const usuario = await usuarios.autenticar(entrada.usuario, entrada.contrasena);
      if (!usuario) {
        rateLimitLogin.registrarIntentoFallidoLogin({ usuario: entrada.usuario, ip });
        throw errorNoAutenticado('Usuario o contraseña incorrectos.');
      }

      const usuarioSesion: UsuarioSesion = {
        id: usuario.id,
        username: usuario.username,
        rol: usuario.rol,
        nombre: usuario.nombre,
      };

      if (contexto.req && contexto.res) {
        crearSesion(contexto.req, contexto.res, usuarioSesion);
      }

      return mapearUsuarioGraphql(usuarioSesion);
    },

    logout: (_parent, _args, contexto) => {
      if (contexto.req) {
        destruirSesion(contexto.req);
      }
      if (contexto.res) {
        contexto.res.clearCookie('sid', { path: '/' });
      }
      return true;
    },

    cambiarRol: async (_parent, args, contexto) => {
      const adminActual = exigirRol(contexto, ['admin']);
      const idObjetivo = validarConZod(esquemaIdEnteroPositivo, args.usuarioId);

      if (idObjetivo === adminActual.id) {
        throw errorProhibido('No podés cambiar tu propio rol.');
      }

      const rolDb = rolGraphqlADb(args.rol);
      const actualizado = await usuarios.actualizar(idObjetivo, { rol: rolDb });
      if (!actualizado) {
        throw errorNoEncontrado('Usuario no encontrado.');
      }

      return mapearUsuarioGraphql({
        id: actualizado.id,
        username: actualizado.username,
        rol: actualizado.rol,
        nombre: actualizado.nombre,
      });
    },

    probarConexion: async (_parent, args, contexto) => {
      exigirRol(contexto, ['admin']);
      const hostSeguro = validarConZod(esquemaHostPermitido, args.host);
      return conexion.probarConexion(hostSeguro);
    },
  },
};
