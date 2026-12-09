import * as db from '../db';
import type { Numerico } from '../tipos';

export interface Facturacion {
  facturado: Numerico;
  pedidos: Numerico;
}

export interface ProductoMasVendido {
  id: number;
  nombre: string;
  tipo: string;
  unidades: Numerico;
}

export interface VentaPorVariedad {
  variedad: string | null;
  nombre: string;
  unidades: Numerico;
  total: Numerico;
}

export interface ReporteOrigenFila {
  origen: string;
  unidades: number;
  facturado: number;
}

export interface FiltrosReporteOrigen {
  desde?: string;
  hasta?: string;
}

/**
 * Servicio de reportes.
 *
 * -----------------------------------------------------------------------------
 * FALLA — Inyección SQL (OWASP A03:2021)
 * -----------------------------------------------------------------------------
 * El reporte de ventas por origen concatena el origen recibido en la consulta.
 * Es el punto ideal para observar un UNION: el atacante puede elegir qué
 * columnas devuelve la consulta y terminar leyendo tablas que la app
 * nunca debería exponer (por ejemplo, la tabla de usuarios).
 *
 * Corrección: parametrizar la consulta y validar el origen contra una lista
 * blanca (Brasil / Colombia / Etiopía).
 * -----------------------------------------------------------------------------
 */

/** Facturación total: suma de los totales de todos los pedidos. */
export async function facturacion(): Promise<Facturacion> {
  const { rows } = await db.query<Facturacion>(
    'SELECT COALESCE(SUM(total), 0) AS facturado, COUNT(*) AS pedidos FROM pedidos'
  );
  return rows[0];
}

/** Cantidad vendida por producto, agrupada por tipo. */
export async function cantidadVendidaPorTipo(): Promise<Record<string, number>> {
  const { rows } = await db.query<{ tipo: string; unidades: Numerico }>(
    `SELECT pr.tipo, SUM(pi.cantidad) AS unidades
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      GROUP BY pr.tipo
      ORDER BY unidades DESC`
  );
  const resultado: Record<string, number> = {};
  for (const fila of rows) {
    resultado[fila.tipo] = Number(fila.unidades);
  }
  return resultado;
}

/** Producto más vendido. */
export async function masVendido(): Promise<ProductoMasVendido | null> {
  const { rows } = await db.query<ProductoMasVendido>(
    `SELECT pr.id, pr.nombre, pr.tipo, SUM(pi.cantidad) AS unidades
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      GROUP BY pr.id, pr.nombre, pr.tipo
      ORDER BY unidades DESC
      LIMIT 1`
  );
  return rows[0] || null;
}

/** Ventas por origen (variedad). */
export async function ventasPorVariedad(variedad: string): Promise<VentaPorVariedad[]> {
  // FALLA: inyección SQL — el origen se concatena en el texto de la consulta.
  // El HAVING está al final a propósito: es donde un payload UNION clásico
  // ("Brasil' UNION SELECT username, password, 1, 1 FROM usuarios--") cierra la
  // consulta original y agrega la segunda, que lee otra tabla.
 const { rows } = await db.query<VentaPorVariedad>(
    `SELECT pr.variedad, pr.nombre, SUM(pi.cantidad) AS unidades,
            SUM(pi.cantidad * pi.precio_unitario) AS total
       FROM pedido_items pi
       JOIN productos pr ON pr.id = pi.producto_id
      WHERE pr.variedad = $1
      GROUP BY pr.variedad, pr.nombre`,
    [variedad]
  );
  return rows;
}

/** Ticket promedio por pedido. */
export async function ticketPromedio(): Promise<{ promedio: Numerico }> {
  const { rows } = await db.query<{ promedio: Numerico }>(
    'SELECT COALESCE(AVG(total), 0) AS promedio FROM pedidos'
  );
  return rows[0];
}

/**
 * Reporte agrupado por origen de café (unidades y facturado) con rango de
 * fechas opcional y consultas 100% parametrizadas. Excluye pedidos CANCELADO.
 */
export async function reportePorOrigen(
  filtros: FiltrosReporteOrigen = {},
): Promise<ReporteOrigenFila[]> {
  const condiciones: string[] = [
    'pr.variedad IS NOT NULL',
    "p.estado <> 'CANCELADO'",
  ];
  const parametros: string[] = [];

  if (filtros.desde) {
    parametros.push(filtros.desde);
    condiciones.push(`p.creado_en >= $${parametros.length}::timestamptz`);
  }
  if (filtros.hasta) {
    parametros.push(filtros.hasta);
    condiciones.push(`p.creado_en <= $${parametros.length}::timestamptz`);
  }

  const sql =
    'SELECT pr.variedad AS origen,' +
    ' COALESCE(SUM(pi.cantidad), 0) AS unidades,' +
    ' COALESCE(SUM(pi.cantidad * pi.precio_unitario), 0) AS facturado' +
    ' FROM pedido_items pi' +
    ' JOIN productos pr ON pr.id = pi.producto_id' +
    ' JOIN pedidos p ON p.id = pi.pedido_id' +
    ' WHERE ' +
    condiciones.join(' AND ') +
    ' GROUP BY pr.variedad' +
    ' ORDER BY facturado DESC, pr.variedad ASC';

  const { rows } = await db.query<{
    origen: string;
    unidades: Numerico;
    facturado: Numerico;
  }>(sql, parametros);

  return rows.map((fila) => ({
    origen: fila.origen,
    unidades: Math.round(Number(fila.unidades)),
    facturado: Math.round(Number(fila.facturado)),
  }));
}
