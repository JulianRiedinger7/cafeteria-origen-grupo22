import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import * as db from './db';
import { CATALOGO } from './catalogo';
import type { Rol } from './tipos';
import config from './config';

interface UsuarioInicial {
  username: string;
  password?: string;
  rol: Rol;
  nombre: string;
}

/**
 * Carga los datos iniciales (usuarios y catǭlogo) si la base estǭ vac��a.
 *
 * Las contrase��as nuevas se guardan con bcrypt. Las cuentas antiguas en texto
 * plano se migran aqu�� de forma idempotente, preservando la clave original.
 */

export const USUARIOS_INICIALES: UsuarioInicial[] = [
  {
    username: 'admin',
    password: config.adminPassword,
    rol: 'admin',
    nombre: 'Administraci��n',
  },
  {
    username: 'valentina',
    password: config.valentinaPassword,
    rol: 'admin',
    nombre: 'Valentina',
  },
  {
    username: 'barista',
    password: config.baristaPassword,
    rol: 'barista',
    nombre: 'Barista',
  },
  {
    username: 'mozo',
    password: config.mozoPassword,
    rol: 'mozo',
    nombre: 'Mozo de sala',
  },
  {
    username: 'cliente',
    password: config.clientePassword,
    rol: 'cliente',
    nombre: 'Cliente',
  },
];

export async function inicializarBase(): Promise<void> {
  const rondasBcrypt = config.nodeEnv === 'test' ? 4 : 12;
  // --- Usuarios -------------------------------------------------------------
  if (config.nodeEnv !== 'production') {
    for (const usuario of USUARIOS_INICIALES) {
      const claveGenerada = !usuario.password;
      const password = usuario.password || crypto.randomBytes(12).toString('base64url');
      const passwordHash = await bcrypt.hash(password, rondasBcrypt);
      const { rowCount } = await db.query(
        `INSERT INTO usuarios (username, password, rol, nombre)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO NOTHING`,
        [usuario.username, passwordHash, usuario.rol, usuario.nombre],
      );
      if (rowCount && claveGenerada && config.nodeEnv === 'development') {
        console.log(`[init] Usuario "${usuario.username}" creado con clave temporal: ${password}`);
      }
    }
  }

  const { rows: usuarios } = await db.query<{ id: number; password: string }>(
    'SELECT id, password FROM usuarios',
  );
  for (const usuario of usuarios) {
    if (/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(usuario.password)) continue;
    const passwordHash = await bcrypt.hash(usuario.password, rondasBcrypt);
    await db.query('UPDATE usuarios SET password = $1 WHERE id = $2', [
      passwordHash,
      usuario.id,
    ]);
  }

  // --- Catǭlogo -------------------------------------------------------------
  for (const producto of CATALOGO) {
    await db.query(
      `INSERT INTO productos
         (nombre, tipo, variedad, tamano, gramos, precio_base, precio_por_gramo, descripcion)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (nombre) DO NOTHING`,
      [
        producto.nombre,
        producto.tipo,
        producto.variedad,
        producto.tamano,
        producto.gramos,
        producto.precio_base,
        producto.precio_por_gramo,
        producto.descripcion,
      ],
    );
  }

  // --- Mesas ----------------------------------------------------------------
  try {
    for (let numero = 1; numero <= 12; numero += 1) {
      await db.query(
        `INSERT INTO mesas (numero)
         VALUES ($1)
         ON CONFLICT (numero) DO NOTHING`,
        [numero],
      );
    }
  } catch (err) {
    const codigoPg = (err as { code?: string }).code;
    if (codigoPg === '42P01') {
      console.warn(
        '[init] La tabla "mesas" no existe en este volumen de PostgreSQL. ' +
          'Ejecutǭ `docker compose down -v && docker compose up -d --build` para recrear el esquema.',
      );
    } else {
      throw err;
    }
  }
}

/** [TEST] Limpia datos de negocio para dejar la base en estado conocido. */
export async function resetearDatosPrueba(): Promise<void> {
  await db.query('RESET ROLE');
  await db.query('TRUNCATE TABLE pedido_items, pedidos, comentarios, mesas, productos, usuarios RESTART IDENTITY CASCADE');
  await db.query('SET ROLE origen_app');
}

/** [TEST] Restaura datos iniciales deterministas para pruebas. */
export async function sembrarDatosPrueba(): Promise<void> {
  await resetearDatosPrueba();
  await inicializarBase();
}
