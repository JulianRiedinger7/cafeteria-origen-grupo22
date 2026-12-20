import type { Request, Response } from 'express';
import { obtenerSesion } from '../middleware/sesion';
import type { UsuarioSesion } from '../tipos';
import { crearLoaders, type Loaders } from './loaders';

/**
 * Contexto compartido por los resolvers durante una operación GraphQL.
 * En tests de resolvers (`server.executeOperation`) se puede construir con
 * `usuario` simulado sin necesitar `req`/`res` de Express.
 */
export interface ContextoGraphQL {
  usuario: UsuarioSesion | null;
  req?: Request;
  res?: Response;
  loaders: Loaders;
}

/**
 * Construye el contexto de GraphQL por cada petición HTTP a `POST /graphql`,
 * leyendo la sesión de la cookie `sid` e instanciando DataLoaders frescos.
 */
export async function crearContexto({
  req,
  res,
}: {
  req: Request;
  res: Response;
}): Promise<ContextoGraphQL> {
  const sesion = obtenerSesion(req);
  return {
    usuario: sesion ? sesion.usuario : null,
    req,
    res,
    loaders: crearLoaders(),
  };
}
