import type { Request, Response } from 'express';
import type { UsuarioSesion } from '../tipos';
import type { Loaders } from './loaders';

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
