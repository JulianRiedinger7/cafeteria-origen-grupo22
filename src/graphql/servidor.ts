import fs from 'fs';
import path from 'path';
import { ApolloServer } from '@apollo/server';
import type { ContextoGraphQL } from './contexto';
import { resolvers } from './resolvers';
import { esProduccion, formatearError, obtenerReglasValidacion } from './seguridad';

const RUTA_ESQUEMA = path.join(__dirname, 'schema.graphql');

/** Carga el esquema SDL desde `src/graphql/schema.graphql`. */
export function cargarTypeDefs(): string {
  return fs.readFileSync(RUTA_ESQUEMA, 'utf8');
}

/**
 * Crea una instancia de Apollo Server 4 configurada con el esquema, resolvers
 * y defensas base. Se reutiliza en `src/app.ts` (`expressMiddleware`) y en los
 * tests de resolvers (`server.executeOperation`).
 */
export function crearServidorApollo(): ApolloServer<ContextoGraphQL> {
  const produccion = esProduccion();

  return new ApolloServer<ContextoGraphQL>({
    typeDefs: cargarTypeDefs(),
    resolvers,
    formatError: formatearError,
    validationRules: obtenerReglasValidacion(),
    introspection: !produccion,
    csrfPrevention: true,
    includeStacktraceInErrorResponses: false,
    // TODO (Falla 25): deshabilitar landing page en producción (CA-2) y opción explícita (CA-4).
    // TODO (Falla 29): configurar explícitamente política de batching (`allowBatchedHttpRequests`).
  });
}
