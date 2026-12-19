import type { Request } from 'express';
import { z } from 'zod';
import { crearSesion, destruirSesion } from '../../middleware/sesion';
import { resetearDatosPrueba, sembrarDatosPrueba } from '../../inicializar';
import * as comentarios from '../../services/comentarios.service';
import * as conexion from '../../services/conexion.service';
import * as pedidos from '../../services/pedidos.service';
import * as rateLimitLogin from '../../services/rate-limit-login.service';
import * as usuarios from '../../services/usuarios.service';
import type { UsuarioSesion } from '../../tipos';
import type { Resolvers } from '../generados/resolvers-types';
import { mapearPedidoGraphql } from '../mappers/pedido.mapper';
import { mapearResenaGraphql } from '../mappers/resena.mapper';
import { mapearUsuarioGraphql, rolGraphqlADb } from '../mappers/usuario.mapper';
import {
  errorDemasiadasPeticiones,
  errorEntradaInvalida,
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

const esquemaCrearResena = z.object({
  autor: z
    .string()
    .trim()
    .min(2, 'El autor debe tener entre 2 y 40 caracteres.')
    .max(40, 'El autor debe tener entre 2 y 40 caracteres.'),
  texto: z
    .string()
    .trim()
    .min(3, 'El texto debe tener entre 3 y 280 caracteres.')
    .max(280, 'El texto debe tener entre 3 y 280 caracteres.'),
  calificacion: z
    .number({ error: 'La calificación debe ser un número entero entre 1 y 5.' })
    .int('La calificación debe ser un número entero entre 1 y 5.')
    .min(1, 'La calificación debe ser un número entero entre 1 y 5.')
    .max(5, 'La calificación debe ser un número entero entre 1 y 5.'),
});

const esquemaIdResena = z.object({
  id: z.coerce
    .number({ error: 'El id de la reseña debe ser un número entero positivo.' })
    .int('El id de la reseña debe ser un número entero positivo.')
    .positive('El id de la reseña debe ser un número entero positivo.'),
});

export const esquemaItemPedidoInput = z.object({
  productoId: z
    .string({ error: 'El id del producto debe ser un número entero positivo.' })
    .trim()
    .regex(/^[1-9]\d*$/, 'El id del producto debe ser un número entero positivo.')
    .transform((valor) => Number(valor)),
  cantidad: z
    .number({ error: 'La cantidad debe ser un número entero entre 1 y 20.' })
    .int('La cantidad debe ser un número entero entre 1 y 20.')
    .min(1, 'La cantidad debe ser un número entero entre 1 y 20.')
    .max(20, 'La cantidad debe ser un número entero entre 1 y 20.'),
});

export const esquemaNuevoPedidoInput = z.object({
  mesaId: z
    .number({ error: 'El id de la mesa debe ser un número entero positivo.' })
    .int('El id de la mesa debe ser un número entero positivo.')
    .positive('El id de la mesa debe ser un número entero positivo.')
    .nullish(),
  items: z
    .array(esquemaItemPedidoInput)
    .min(1, 'El pedido debe incluir al menos un ítem.')
    .max(20, 'El pedido no puede superar los 20 ítems.'),
});

const esquemaIdPedido = z
  .string({ error: 'El id del pedido debe ser un número entero positivo.' })
  .trim()
  .regex(/^[1-9]\d*$/, 'El id del pedido debe ser un número entero positivo.')
  .transform((valor) => Number(valor));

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

    crearResena: async (_parent, args) => {
      const entrada = validarConZod(esquemaCrearResena, args);
      const creada = await comentarios.crear(entrada);
      return mapearResenaGraphql(creada);
    },

    eliminarResena: async (_parent, args, contexto) => {
      exigirRol(contexto, ['admin']);
      const { id } = validarConZod(esquemaIdResena, args);
      const eliminada = await comentarios.eliminar(id);
      if (!eliminada) {
        throw errorNoEncontrado('Reseña no encontrada.');
      }
      return mapearResenaGraphql(eliminada);
    },

    crearPedido: async (_parent, args) => {
      const entrada = validarConZod(esquemaNuevoPedidoInput, args.input);
      try {
        const creado = await pedidos.crearPedido({
          mesaId: entrada.mesaId ?? null,
          items: entrada.items,
        });
        return mapearPedidoGraphql(creado);
      } catch (err) {
        if (err instanceof pedidos.ErrorEntradaPedido) {
          throw errorEntradaInvalida(err.message);
        }
        throw err;
      }
    },

    cambiarEstadoPedido: async (_parent, args, contexto) => {
      exigirRol(contexto, ['barista', 'admin']);
      const id = validarConZod(esquemaIdPedido, args.id);
      try {
        const actualizado = await pedidos.cambiarEstadoPedido(id, args.estado);
        return mapearPedidoGraphql(actualizado);
      } catch (err) {
        if (err instanceof pedidos.ErrorPedidoNoEncontrado) {
          throw errorNoEncontrado(err.message);
        }
        if (err instanceof pedidos.ErrorEntradaPedido) {
          throw errorEntradaInvalida(err.message);
        }
        throw err;
      }
    },

    resetear: async () => {
      await resetearDatosPrueba();
      return true;
    },

    sembrar: async () => {
      await sembrarDatosPrueba();
      return true;
    },
  },
};
