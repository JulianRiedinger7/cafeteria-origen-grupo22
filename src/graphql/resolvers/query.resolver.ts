import { z } from 'zod';
import * as catalogo from '../../services/catalogo.service';
import * as comentarios from '../../services/comentarios.service';
import * as pedidos from '../../services/pedidos.service';
import * as reportes from '../../services/reportes.service';
import * as usuarios from '../../services/usuarios.service';
import {
  EstadoPedido as EstadoPedidoGraphql,
  TipoProducto as TipoProductoGraphql,
  type Resolvers,
} from '../generados/resolvers-types';
import { mapearPedidoBaseGraphql, mapearPedidoGraphql } from '../mappers/pedido.mapper';
import {
  mapearProductoGraphql,
  tipoProductoGraphqlADb,
} from '../mappers/producto.mapper';
import { mapearResenaGraphql } from '../mappers/resena.mapper';
import { mapearUsuarioGraphql } from '../mappers/usuario.mapper';
import {
  DEFAULT_LIMIT_PAGINACION,
  MAX_LIMIT_PAGINACION,
  errorEntradaInvalida,
  errorNoEncontrado,
  exigirRol,
  validarConZod,
} from '../seguridad';

const REGEX_FECHA_SOLA = /^\d{4}-\d{2}-\d{2}$/;
const REGEX_ISO_VALIDO =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

const esquemaFechaIsoOpcional = z
  .string()
  .trim()
  .refine(
    (valor) => REGEX_ISO_VALIDO.test(valor) && !Number.isNaN(Date.parse(valor)),
    'Fecha inválida. Usá formato ISO 8601 (ej. 2026-12-01).',
  )
  .nullish();

const esquemaFiltroReporte = z.object({
  desde: esquemaFechaIsoOpcional,
  hasta: esquemaFechaIsoOpcional,
});

const esquemaFiltrosCatalogo = z.object({
  tipo: z.enum(TipoProductoGraphql).nullish(),
  variedad: z
    .string()
    .trim()
    .min(1, 'El filtro de variedad no puede estar vacío.')
    .max(60, 'El filtro de variedad no puede superar los 60 caracteres.')
    .nullish(),
  q: z
    .string()
    .trim()
    .min(1, 'El término de búsqueda no puede estar vacío.')
    .max(100, 'El término de búsqueda no puede superar los 100 caracteres.')
    .nullish(),
});

const esquemaIdProducto = z.object({
  id: z.coerce
    .number({ error: 'El id del producto debe ser un número entero positivo.' })
    .int('El id del producto debe ser un número entero positivo.')
    .positive('El id del producto debe ser un número entero positivo.'),
});

const esquemaIdPedido = z.object({
  id: z
    .string({ error: 'El id del pedido debe ser un número entero positivo.' })
    .trim()
    .regex(/^[1-9]\d*$/, 'El id del pedido debe ser un número entero positivo.')
    .transform((valor) => Number(valor)),
});

const esquemaFiltrosPedidos = z.object({
  mesaId: z
    .number({ error: 'El id de la mesa debe ser un número entero positivo.' })
    .int('El id de la mesa debe ser un número entero positivo.')
    .positive('El id de la mesa debe ser un número entero positivo.')
    .nullish(),
  estado: z.enum(EstadoPedidoGraphql).nullish(),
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

export const queryResolvers: Pick<Resolvers, 'Query'> = {
  Query: {
    salud: () => 'ok',

    productos: async (_parent, args) => {
      const entrada = validarConZod(esquemaFiltrosCatalogo, args);
      const lista = await catalogo.listar({
        tipo: entrada.tipo ? tipoProductoGraphqlADb(entrada.tipo) : undefined,
        variedad: entrada.variedad ?? undefined,
        q: entrada.q ?? undefined,
      });
      return lista.map(mapearProductoGraphql);
    },

    producto: async (_parent, args) => {
      const { id } = validarConZod(esquemaIdProducto, args);
      const producto = await catalogo.obtener(id);
      if (!producto || !producto.activo) {
        throw errorNoEncontrado('Producto no encontrado.');
      }
      return mapearProductoGraphql(producto);
    },

    pedido: async (_parent, args) => {
      const { id } = validarConZod(esquemaIdPedido, args);
      const pedido = await pedidos.obtenerPedidoPorId(id);
      if (!pedido) {
        throw errorNoEncontrado('Pedido no encontrado.');
      }
      return mapearPedidoGraphql(pedido);
    },

    pedidos: async (_parent, args, contexto) => {
      exigirRol(contexto, ['barista', 'mozo', 'admin']);
      const entrada = validarConZod(esquemaFiltrosPedidos, args);
      const lista = await pedidos.listarPedidosSinDetalle({
        mesaId: entrada.mesaId ?? undefined,
        estado: entrada.estado ?? undefined,
        limit: entrada.limit ?? DEFAULT_LIMIT_PAGINACION,
        offset: entrada.offset ?? 0,
      });
      return lista.map(mapearPedidoBaseGraphql);
    },

    variedades: async () => {
      return catalogo.variedades();
    },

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

    reportePorOrigen: async (_parent, args, contexto) => {
      exigirRol(contexto, ['admin']);
      const entrada = validarConZod(esquemaFiltroReporte, args);

      const desde = entrada.desde ?? undefined;
      const hastaNormalizado =
        entrada.hasta && REGEX_FECHA_SOLA.test(entrada.hasta)
          ? `${entrada.hasta}T23:59:59.999Z`
          : (entrada.hasta ?? undefined);

      if (desde && hastaNormalizado && Date.parse(desde) > Date.parse(hastaNormalizado)) {
        throw errorEntradaInvalida(
          "La fecha 'desde' no puede ser posterior a 'hasta'.",
        );
      }

      return reportes.reportePorOrigen({
        desde,
        hasta: hastaNormalizado,
      });
    },

    resenias: async () => {
      const lista = await comentarios.listar();
      return lista.map(mapearResenaGraphql);
    },
  },
};
