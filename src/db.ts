import fs from 'fs';
import path from 'path';
import { Pool, type QueryResultRow } from 'pg';
import type { PGlite } from '@electric-sql/pglite';
import config from './config';

export interface ResultadoConsulta<T extends QueryResultRow = QueryResultRow> {
  rows: T[];
  rowCount: number | null;
}

const RUTA_ESQUEMA_SQL = path.join(__dirname, '..', 'docker', 'initdb', '01-esquema.sql');

let instanciaPool: Pool | null = null;
let instanciaPglite: PGlite | null = null;
let promesaPglite: Promise<PGlite> | null = null;
let contadorConsultas: number | null = null;

/**
 * En entorno de test (`NODE_ENV=test`) se utiliza PGlite en memoria para que
 * `npm test` corra sin necesitar Docker. Si se define `USE_POSTGRES=true`, se
 * conecta al PostgreSQL real configurado por variables de entorno.
 */
export function usaBaseEnMemoria(): boolean {
  return process.env.NODE_ENV === 'test' && process.env.USE_POSTGRES !== 'true';
}

function obtenerPool(): Pool {
  if (!instanciaPool) {
    instanciaPool = new Pool({
      host: config.db.host,
      port: config.db.port,
      database: config.db.database,
      user: config.db.user,
      password: config.db.password,
      max: 10,
      idleTimeoutMillis: 30000,
    });

    instanciaPool.on('error', (err) => {
      console.error('[db] error inesperado en el pool:', err.message);
    });
  }
  return instanciaPool;
}

function separarSentenciasSql(sql: string): string[] {
  const sinComentarios = sql.replace(/--[^\n]*/g, '');
  return sinComentarios
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function obtenerPglite(): Promise<PGlite> {
  if (instanciaPglite) return instanciaPglite;
  if (!promesaPglite) {
    promesaPglite = (async () => {
      const { PGlite: PGliteCtor } = await import('@electric-sql/pglite');
      const cliente = new PGliteCtor();
      const esquemaSql = fs.readFileSync(RUTA_ESQUEMA_SQL, 'utf8');
      for (const sentencia of separarSentenciasSql(esquemaSql)) {
        await cliente.query(sentencia);
      }
      await cliente.query(
        `DO $$
         BEGIN
           IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'origen_app') THEN
             CREATE ROLE origen_app LOGIN PASSWORD 'origen_app_2024';
           END IF;
         END $$;`,
      );
      await cliente.query('GRANT USAGE ON SCHEMA public TO origen_app');
      await cliente.query(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO origen_app',
      );
      await cliente.query(
        'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO origen_app',
      );
      await cliente.query('SET ROLE origen_app');
      instanciaPglite = cliente;
      return cliente;
    })();
  }
  return promesaPglite;
}

/**
 * Ejecuta una consulta SQL parametrizada (`$1, $2, ...`) sobre PostgreSQL o
 * sobre PGlite en memoria (en `NODE_ENV=test`).
 */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<ResultadoConsulta<T>> {
  if (contadorConsultas !== null) {
    contadorConsultas += 1;
  }

  if (usaBaseEnMemoria()) {
    const cliente = await obtenerPglite();
    const resultado = await cliente.query<T>(text, params);
    return {
      rows: resultado.rows,
      rowCount: resultado.affectedRows ?? resultado.rows.length,
    };
  }

  const resultado = await obtenerPool().query<T>(text, params);
  return {
    rows: resultado.rows,
    rowCount: resultado.rowCount,
  };
}

/** Vacía todas las tablas y reinicia las secuencias (pensado para tests / `resetear`). */
export async function reiniciarBaseTest(): Promise<void> {
  if (usaBaseEnMemoria()) {
    const cliente = await obtenerPglite();
    await cliente.query('RESET ROLE');
    await cliente.query(
      'TRUNCATE TABLE pedido_items, pedidos, mesas, comentarios, productos, usuarios RESTART IDENTITY CASCADE',
    );
    await cliente.query('SET ROLE origen_app');
    return;
  }
  await query('DELETE FROM pedido_items');
  await query('DELETE FROM pedidos');
  await query('DELETE FROM mesas');
  await query('DELETE FROM comentarios');
  await query('DELETE FROM productos');
  await query('DELETE FROM usuarios');
}

/** Cierra las conexiones abiertas (PGlite o Pool de PostgreSQL). */
export async function cerrarBase(): Promise<void> {
  if (instanciaPglite) {
    const cliente = instanciaPglite;
    instanciaPglite = null;
    promesaPglite = null;
    await cliente.close();
  }
  if (instanciaPool) {
    const poolActual = instanciaPool;
    instanciaPool = null;
    await poolActual.end();
  }
}

/* --------------------- contador de consultas SQL (N+1) --------------------- */

export function reiniciarContadorConsultas(): void {
  contadorConsultas = 0;
}

export function obtenerCantidadConsultas(): number {
  return contadorConsultas ?? 0;
}

export function detenerContadorConsultas(): void {
  contadorConsultas = null;
}

/**
 * Ejecuta una función asíncrona contando cuántas consultas SQL disparó contra
 * la base de datos. Útil para demostrar que DataLoader resuelve el N+1.
 */
export async function contarConsultas<T>(
  fn: () => Promise<T>,
): Promise<{ resultado: T; consultas: number }> {
  contadorConsultas = 0;
  try {
    const resultado = await fn();
    return { resultado, consultas: contadorConsultas };
  } finally {
    contadorConsultas = null;
  }
}
