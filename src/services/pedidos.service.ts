import * as db from '../db';
import { calcularPrecio } from '../catalogo';
import type {
  Mesa,
  Numerico,
  Pedido,
  PedidoConItems,
  PedidoItem,
  Producto,
  ProductoConPrecio,
} from '../tipos';

/** Un renglón del pedido, tal como llega en el cuerpo de la petición. */
export interface ItemPedido {
  productoId: number;
  cantidad: number;
}

/** Pedido nuevo, tal como llega en el cuerpo de la petición. */
export interface NuevoPedido {
  mesa: string;
  cliente: string;
  items: ItemPedido[];
}

/** Id tal como llega en la URL (texto) o ya convertido. */
type Id = number | string;

/**
 * Servicio de pedidos.
 *
 * -----------------------------------------------------------------------------
 * FALLA — Validación de entrada débil o insuficiente (OWASP A04:2021)
 * -----------------------------------------------------------------------------
 * No se valida nada de lo que llega en el cuerpo de la petición:
 *  - `cantidad` puede ser negativa (el total del pedido queda negativo),
 *    cero, un número decimal o un texto.
 *  - No hay un máximo de items ni de cantidad (DoS / facturas absurdas).
 *  - `mesa` y `cliente` no se validan ni se acotan en longitud.
 *  - Si el productoId no existe, la excepción sube y se filtra el stack.
 *
 * La corrección es validar TIPO (entero), RANGO (1..N), LONGITUD y FORMATO
 * de cada campo en el servidor, usando listas blancas.
 * -----------------------------------------------------------------------------
 */

/**
 * Crea un pedido a partir de una lista de items { productoId, cantidad }.
 * Total = suma de calcularPrecio(producto) x cantidad
 */
export async function crear({ mesa, cliente, items }: NuevoPedido): Promise<PedidoConItems | null> {
  // FALLA: no se valida que items exista, sea un array, ni que cada cantidad
  // sea un entero positivo. Los tipos de `NuevoPedido` NO alcanzan: el cuerpo
  // de la petición llega como `any` y en ejecución puede traer cualquier cosa.
  const filas: { productoId: number; cantidad: number; precioUnitario: number }[] = [];

  for (const item of items) {
    // Si el producto no existe, buscarProducto devuelve null y `precio`
    // revienta con un TypeError cuyo stack se filtra al cliente.
    const producto = await buscarProducto(item.productoId);
    const precioUnitario = calcularPrecio(producto);
    filas.push({
      productoId: producto.id,
      cantidad: item.cantidad,
      precioUnitario,
    });
  }

  const total = filas.reduce(
    (acc, f) => acc + f.precioUnitario * f.cantidad,
    0
  );

  const { rows } = await db.query<Pedido>(
    `INSERT INTO pedidos (mesa, cliente, estado, total)
     VALUES ($1, $2, 'abierto', $3)
     RETURNING *`,
    [mesa, cliente, total]
  );
  const pedido = rows[0];

  for (const fila of filas) {
    await db.query(
      `INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
       VALUES ($1, $2, $3, $4)`,
      [pedido.id, fila.productoId, fila.cantidad, fila.precioUnitario]
    );
  }

  return obtenerConItems(pedido.id);
}

/** Busca un producto por id (helper interno). */
async function buscarProducto(productoId: number): Promise<Producto> {
  const { rows } = await db.query<Producto>('SELECT * FROM productos WHERE id = $1', [productoId]);
  return rows[0];
}

/** Lista pedidos (con filtro opcional por mesa). */
export async function listar(mesa?: string): Promise<Pedido[]> {
  const sql = mesa
    ? 'SELECT * FROM pedidos WHERE mesa = $1 ORDER BY id DESC'
    : 'SELECT * FROM pedidos ORDER BY id DESC';

  const { rows } = await db.query<Pedido>(sql, mesa ? [mesa] : []);
  return rows;
}

/** Devuelve un pedido con sus items. */
export async function obtenerConItems(id: Id): Promise<PedidoConItems | null> {
  const { rows: pedidos } = await db.query<Pedido>(
    'SELECT * FROM pedidos WHERE id = $1',
    [id]
  );
  const pedido = pedidos[0];
  if (!pedido) return null;

  const { rows: items } = await db.query<PedidoItem>(
    `SELECT pi.*, pr.nombre AS producto_nombre
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      WHERE pi.pedido_id = $1`,
    [id]
  );

  return { ...pedido, items };
}

/** Cambia el estado de un pedido. */
export async function cambiarEstado(id: Id, estado: string): Promise<Pedido | null> {
  const { rows } = await db.query<Pedido>(
    'UPDATE pedidos SET estado = $1 WHERE id = $2 RETURNING *',
    [estado, id]
  );
  return rows[0] || null;
}

export interface CrearPedidoItemInput {
  productoId: number;
  cantidad: number;
}

export interface CrearPedidoInput {
  mesaId: number | null;
  items: CrearPedidoItemInput[];
}

export interface ItemPedidoDetalle {
  producto: ProductoConPrecio;
  cantidad: number;
  subtotal: number;
}

export interface PedidoDetalle {
  pedido: Pedido;
  mesa?: Mesa | null;
  items: ItemPedidoDetalle[];
}

/** Error de dominio cuando una entrada referenciada (mesa/producto) no es válida. */
export class ErrorEntradaPedido extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorEntradaPedido';
  }
}

/**
 * Crea un pedido nuevo para la API GraphQL (F4), calculando precios y total
 * exclusivamente desde `calcularPrecio()` en estado inicial `PENDIENTE`.
 */
export async function crearPedido({ mesaId, items }: CrearPedidoInput): Promise<PedidoDetalle> {
  let mesa: Mesa | null = null;
  if (mesaId !== null) {
    const { rows: mesas } = await db.query<Mesa>(
      'SELECT id, numero FROM mesas WHERE id = $1',
      [mesaId],
    );
    if (!mesas[0]) {
      throw new ErrorEntradaPedido('La mesa indicada no existe.');
    }
    mesa = mesas[0];
  }

  const idsProductos = Array.from(new Set(items.map((i) => i.productoId)));
  const { rows: filasProductos } = await db.query<Producto>(
    'SELECT * FROM productos WHERE id = ANY($1::int[]) AND activo = true',
    [idsProductos],
  );

  const productosPorId = new Map<number, ProductoConPrecio>();
  for (const fila of filasProductos) {
    productosPorId.set(fila.id, {
      ...fila,
      precio: calcularPrecio(fila),
    });
  }

  const itemsDetalle: ItemPedidoDetalle[] = [];
  const productosIdsInsert: number[] = [];
  const cantidadesInsert: number[] = [];
  const preciosInsert: number[] = [];
  let total = 0;

  for (const item of items) {
    const producto = productosPorId.get(item.productoId);
    if (!producto) {
      throw new ErrorEntradaPedido('Uno o más productos no existen o no están disponibles.');
    }
    const precioUnitario = Math.round(producto.precio);
    const subtotal = precioUnitario * item.cantidad;
    total += subtotal;

    itemsDetalle.push({
      producto,
      cantidad: item.cantidad,
      subtotal,
    });
    productosIdsInsert.push(producto.id);
    cantidadesInsert.push(item.cantidad);
    preciosInsert.push(precioUnitario);
  }

  const { rows: pedidosInsertados } = await db.query<Pedido>(
    `INSERT INTO pedidos (mesa, mesa_id, cliente, estado, total)
     VALUES ($1, $2, NULL, 'PENDIENTE', $3)
     RETURNING *`,
    [mesa ? String(mesa.numero) : null, mesa ? mesa.id : null, total],
  );
  const pedido = pedidosInsertados[0];

  const pedidoIdsInsert = itemsDetalle.map(() => pedido.id);
  await db.query(
    `INSERT INTO pedido_items (pedido_id, producto_id, cantidad, precio_unitario)
     SELECT * FROM UNNEST($1::int[], $2::int[], $3::int[], $4::numeric[])`,
    [pedidoIdsInsert, productosIdsInsert, cantidadesInsert, preciosInsert],
  );

  return {
    pedido,
    mesa,
    items: itemsDetalle,
  };
}

interface FilaItemConProducto extends Producto {
  pedido_id_ref: number;
  item_cantidad: number;
  item_precio_unitario: Numerico;
  producto_id_ref: number;
}

function mapearFilaItemDetalle(fila: FilaItemConProducto): ItemPedidoDetalle {
  const productoBase: Producto = {
    id: fila.producto_id_ref,
    nombre: fila.nombre,
    tipo: fila.tipo,
    variedad: fila.variedad,
    tamano: fila.tamano,
    gramos: fila.gramos,
    precio_base: fila.precio_base,
    precio_por_gramo: fila.precio_por_gramo,
    descripcion: fila.descripcion,
    activo: fila.activo,
  };
  const producto: ProductoConPrecio = {
    ...productoBase,
    precio: calcularPrecio(productoBase),
  };
  const precioUnitario = Math.round(Number(fila.item_precio_unitario));
  return {
    producto,
    cantidad: fila.item_cantidad,
    subtotal: precioUnitario * fila.item_cantidad,
  };
}

async function cargarItemsDePedidos(
  pedidoIds: number[],
): Promise<Map<number, ItemPedidoDetalle[]>> {
  const mapa = new Map<number, ItemPedidoDetalle[]>();
  if (pedidoIds.length === 0) return mapa;

  const { rows: filasItems } = await db.query<FilaItemConProducto>(
    `SELECT pr.*,
            pi.pedido_id AS pedido_id_ref,
            pi.producto_id AS producto_id_ref,
            pi.cantidad AS item_cantidad,
            pi.precio_unitario AS item_precio_unitario
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      WHERE pi.pedido_id = ANY($1::int[])
      ORDER BY pi.id`,
    [pedidoIds],
  );

  for (const fila of filasItems) {
    const lista = mapa.get(fila.pedido_id_ref) ?? [];
    lista.push(mapearFilaItemDetalle(fila));
    mapa.set(fila.pedido_id_ref, lista);
  }

  return mapa;
}

/**
 * Obtiene un pedido por su id con sus ítems y productos calculados (F5).
 * No consulta `mesas`: `Pedido.mesa` se resuelve bajo demanda en su propio resolver.
 */
export async function obtenerPedidoPorId(id: number): Promise<PedidoDetalle | null> {
  const { rows: pedidos } = await db.query<Pedido>(
    'SELECT * FROM pedidos WHERE id = $1',
    [id],
  );
  const pedido = pedidos[0];
  if (!pedido) return null;

  const itemsPorPedido = await cargarItemsDePedidos([pedido.id]);
  return {
    pedido,
    items: itemsPorPedido.get(pedido.id) ?? [],
  };
}

export interface PedidoItemBase {
  id: number;
  pedido_id: number;
  producto_id: number;
  cantidad: number;
  precio_unitario: Numerico;
}

/** Carga en lote múltiples mesas por sus IDs (para DataLoader F10). */
export async function obtenerMesasPorIds(
  ids: readonly number[],
): Promise<Map<number, Mesa>> {
  const mapa = new Map<number, Mesa>();
  if (ids.length === 0) return mapa;
  const { rows } = await db.query<Mesa>(
    'SELECT id, numero FROM mesas WHERE id = ANY($1::int[])',
    [Array.from(new Set(ids))],
  );
  for (const fila of rows) {
    mapa.set(fila.id, fila);
  }
  return mapa;
}

/** Carga en lote múltiples productos por sus IDs con precio calculado (para DataLoader F10). */
export async function obtenerProductosPorIds(
  ids: readonly number[],
): Promise<Map<number, ProductoConPrecio>> {
  const mapa = new Map<number, ProductoConPrecio>();
  if (ids.length === 0) return mapa;
  const { rows } = await db.query<Producto>(
    'SELECT * FROM productos WHERE id = ANY($1::int[])',
    [Array.from(new Set(ids))],
  );
  for (const fila of rows) {
    mapa.set(fila.id, {
      ...fila,
      precio: calcularPrecio(fila),
    });
  }
  return mapa;
}

/** Carga en lote los ítems de múltiples pedidos agrupados por `pedido_id` (para DataLoader F10). */
export async function obtenerItemsPorPedidosIds(
  pedidoIds: readonly number[],
): Promise<Map<number, PedidoItemBase[]>> {
  const mapa = new Map<number, PedidoItemBase[]>();
  if (pedidoIds.length === 0) return mapa;
  const { rows } = await db.query<PedidoItemBase>(
    `SELECT id, pedido_id, producto_id, cantidad, precio_unitario
       FROM pedido_items
      WHERE pedido_id = ANY($1::int[])
      ORDER BY id`,
    [Array.from(new Set(pedidoIds))],
  );
  for (const fila of rows) {
    const lista = mapa.get(fila.pedido_id) ?? [];
    lista.push(fila);
    mapa.set(fila.pedido_id, lista);
  }
  return mapa;
}

export interface FiltrosPedidos {
  mesaId?: number;
  estado?: string;
  limit?: number;
  offset?: number;
}

/** Lista pedidos (solo fila base) filtrando opcionalmente por `mesaId` y `estado` (F10). */
export async function listarPedidosSinDetalle(
  filtros: FiltrosPedidos = {},
): Promise<Pedido[]> {
  const condiciones: string[] = [];
  const parametros: Array<number | string> = [];

  if (filtros.mesaId !== undefined) {
    parametros.push(filtros.mesaId);
    condiciones.push(`mesa_id = $${parametros.length}`);
  }
  if (filtros.estado !== undefined) {
    parametros.push(filtros.estado);
    condiciones.push(`estado = $${parametros.length}`);
  }

  let sql =
    'SELECT * FROM pedidos' +
    (condiciones.length ? ` WHERE ${condiciones.join(' AND ')}` : '') +
    ' ORDER BY id ASC';

  if (filtros.limit !== undefined) {
    parametros.push(filtros.limit);
    sql += ` LIMIT $${parametros.length}`;
  }
  if (filtros.offset !== undefined && filtros.offset > 0) {
    parametros.push(filtros.offset);
    sql += ` OFFSET $${parametros.length}`;
  }

  const { rows } = await db.query<Pedido>(sql, parametros);
  return rows;
}

/** Lista pedidos filtrando opcionalmente por `mesaId` y `estado` en orden FIFO (F6). */
export async function listarPedidos(filtros: FiltrosPedidos = {}): Promise<PedidoDetalle[]> {
  const condiciones: string[] = [];
  const parametros: Array<number | string> = [];

  if (filtros.mesaId !== undefined) {
    parametros.push(filtros.mesaId);
    condiciones.push(`mesa_id = $${parametros.length}`);
  }
  if (filtros.estado !== undefined) {
    parametros.push(filtros.estado);
    condiciones.push(`estado = $${parametros.length}`);
  }

  const sql =
    'SELECT * FROM pedidos' +
    (condiciones.length ? ` WHERE ${condiciones.join(' AND ')}` : '') +
    ' ORDER BY id ASC';

  const { rows: pedidos } = await db.query<Pedido>(sql, parametros);
  if (pedidos.length === 0) return [];

  const itemsPorPedido = await cargarItemsDePedidos(pedidos.map((p) => p.id));
  return pedidos.map((pedido) => ({
    pedido,
    items: itemsPorPedido.get(pedido.id) ?? [],
  }));
}

export type EstadoPedidoDominio =
  | 'PENDIENTE'
  | 'EN_PREPARACION'
  | 'LISTO'
  | 'ENTREGADO'
  | 'CANCELADO';

export const TRANSICIONES_VALIDAS: Readonly<
  Record<EstadoPedidoDominio, readonly EstadoPedidoDominio[]>
> = {
  PENDIENTE: ['EN_PREPARACION', 'CANCELADO'],
  EN_PREPARACION: ['LISTO'],
  LISTO: ['ENTREGADO'],
  ENTREGADO: [],
  CANCELADO: [],
};

export function esTransicionEstadoValida(actual: string, nuevo: string): boolean {
  const permitidas = TRANSICIONES_VALIDAS[actual as EstadoPedidoDominio];
  if (!permitidas) return false;
  return permitidas.includes(nuevo as EstadoPedidoDominio);
}

/** Error de dominio cuando un pedido buscado por id no existe. */
export class ErrorPedidoNoEncontrado extends Error {
  constructor(mensaje = 'Pedido no encontrado.') {
    super(mensaje);
    this.name = 'ErrorPedidoNoEncontrado';
  }
}

/** Cambia el estado de un pedido validando la máquina de estados (F6). */
export async function cambiarEstadoPedido(
  id: number,
  nuevoEstado: EstadoPedidoDominio,
): Promise<PedidoDetalle> {
  const { rows: existentes } = await db.query<Pedido>(
    'SELECT * FROM pedidos WHERE id = $1',
    [id],
  );
  const actual = existentes[0];
  if (!actual) {
    throw new ErrorPedidoNoEncontrado('Pedido no encontrado.');
  }

  if (!esTransicionEstadoValida(actual.estado, nuevoEstado)) {
    throw new ErrorEntradaPedido(
      `Transición de estado inválida: no se puede pasar de ${actual.estado} a ${nuevoEstado}.`,
    );
  }

  const { rows: actualizados } = await db.query<Pedido>(
    'UPDATE pedidos SET estado = $1 WHERE id = $2 RETURNING *',
    [nuevoEstado, id],
  );
  const pedido = actualizados[0];
  const itemsPorPedido = await cargarItemsDePedidos([pedido.id]);
  return {
    pedido,
    items: itemsPorPedido.get(pedido.id) ?? [],
  };
}

/** Busca una mesa por su id (para el resolver `Pedido.mesa`). */
export async function obtenerMesaPorId(id: number): Promise<Mesa | null> {
  const { rows } = await db.query<Mesa>(
    'SELECT id, numero FROM mesas WHERE id = $1',
    [id],
  );
  return rows[0] || null;
}
