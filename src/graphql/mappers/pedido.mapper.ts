import type { Mesa as MesaDb } from '../../tipos';
import type { PedidoDetalle } from '../../services/pedidos.service';
import {
  EstadoPedido,
  type ItemPedido as ItemPedidoGraphql,
} from '../generados/resolvers-types';
import { mapearProductoGraphql } from './producto.mapper';

export interface MesaPadreGraphql {
  id: string;
  numero: number;
}

export interface PedidoPadreGraphql {
  id: string;
  mesaId: number | null;
  mesa?: MesaPadreGraphql | null;
  estado: EstadoPedido;
  items: ItemPedidoGraphql[];
  total: number;
  creadoEn: string;
}

const MAPA_ESTADO_DB_A_GQL: Record<string, EstadoPedido> = {
  PENDIENTE: EstadoPedido.Pendiente,
  EN_PREPARACION: EstadoPedido.EnPreparacion,
  LISTO: EstadoPedido.Listo,
  ENTREGADO: EstadoPedido.Entregado,
  CANCELADO: EstadoPedido.Cancelado,
};

export function estadoPedidoDbAGraphql(estado: string): EstadoPedido {
  return MAPA_ESTADO_DB_A_GQL[estado] ?? EstadoPedido.Pendiente;
}

export function mapearMesaGraphql(mesa: MesaDb): MesaPadreGraphql {
  return {
    id: String(mesa.id),
    numero: mesa.numero,
  };
}

export function mapearPedidoGraphql(detalle: PedidoDetalle): PedidoPadreGraphql {
  return {
    id: String(detalle.pedido.id),
    mesaId: detalle.pedido.mesa_id ?? null,
    ...(detalle.mesa !== undefined
      ? { mesa: detalle.mesa ? mapearMesaGraphql(detalle.mesa) : null }
      : {}),
    estado: estadoPedidoDbAGraphql(detalle.pedido.estado),
    items: detalle.items.map((item) => ({
      producto: mapearProductoGraphql(item.producto),
      cantidad: item.cantidad,
      subtotal: item.subtotal,
    })),
    total: Math.round(Number(detalle.pedido.total)),
    creadoEn: new Date(detalle.pedido.creado_en).toISOString(),
  };
}
