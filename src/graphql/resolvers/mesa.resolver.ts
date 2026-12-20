import { z } from 'zod';
import * as pedidos from '../../services/pedidos.service';
import type { Resolvers } from '../generados/resolvers-types';
import { mapearPedidoBaseGraphql } from '../mappers/pedido.mapper';
import {
  DEFAULT_LIMIT_PAGINACION,
  MAX_LIMIT_PAGINACION,
  exigirRol,
  validarConZod,
} from '../seguridad';

const esquemaPaginacionMesaPedidos = z.object({
  limit: z
    .number({ error: `El límite debe ser un número entero entre 1 y ${MAX_LIMIT_PAGINACION}.` })
    .int(`El límite debe ser un número entero entre 1 y ${MAX_LIMIT_PAGINACION}.`)
    .min(1, `El límite debe ser un número entero entre 1 y ${MAX_LIMIT_PAGINACION}.`)
    .max(MAX_LIMIT_PAGINACION, `El límite debe ser un número entero entre 1 y ${MAX_LIMIT_PAGINACION}.`)
    .nullish(),
  offset: z
    .number({ error: 'El desplazamiento (offset) debe ser un entero mayor o igual a 0.' })
    .int('El desplazamiento (offset) debe ser un entero mayor o igual a 0.')
    .min(0, 'El desplazamiento (offset) debe ser un entero mayor o igual a 0.')
    .nullish(),
});

export const mesaResolvers: Pick<Resolvers, 'Mesa'> = {
  Mesa: {
    pedidos: async (parent, args, contexto) => {
      exigirRol(contexto, ['barista', 'mozo', 'admin']);
      const paginacion = validarConZod(esquemaPaginacionMesaPedidos, args);
      const lista = await pedidos.listarPedidosSinDetalle({
        mesaId: Number(parent.id),
        estado: args.estado ?? undefined,
        limit: paginacion.limit ?? DEFAULT_LIMIT_PAGINACION,
        offset: paginacion.offset ?? 0,
      });
      return lista.map(mapearPedidoBaseGraphql);
    },
  },
};
