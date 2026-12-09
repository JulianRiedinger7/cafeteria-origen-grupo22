import type { Rol as RolDb, UsuarioSesion } from '../../tipos';
import { Rol as RolGraphql, type Usuario as UsuarioGraphql } from '../generados/resolvers-types';

const MAPA_ROL_DB_A_GQL: Record<RolDb, RolGraphql> = {
  admin: RolGraphql.Admin,
  barista: RolGraphql.Barista,
  mozo: RolGraphql.Mozo,
  cliente: RolGraphql.Cliente,
};

const MAPA_ROL_GQL_A_DB: Record<RolGraphql, RolDb> = {
  [RolGraphql.Admin]: 'admin',
  [RolGraphql.Barista]: 'barista',
  [RolGraphql.Mozo]: 'mozo',
  [RolGraphql.Cliente]: 'cliente',
};

export function rolDbAGraphql(rol: RolDb): RolGraphql {
  return MAPA_ROL_DB_A_GQL[rol];
}

export function rolGraphqlADb(rol: RolGraphql): RolDb {
  return MAPA_ROL_GQL_A_DB[rol];
}

/**
 * Convierte un usuario del dominio/sesión al tipo GraphQL `Usuario`.
 * Nunca incluye el campo `password`.
 */
export function mapearUsuarioGraphql(usuario: UsuarioSesion): UsuarioGraphql {
  return {
    id: String(usuario.id),
    usuario: usuario.username,
    rol: rolDbAGraphql(usuario.rol),
    nombre: usuario.nombre ?? null,
  };
}
