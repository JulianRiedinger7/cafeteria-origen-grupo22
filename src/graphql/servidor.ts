import fs from 'fs';
import path from 'path';
import { ApolloServer } from '@apollo/server';
import type { ContextoGraphQL } from './contexto';
import { resolvers } from './resolvers';
import { formatearError, obtenerReglasValidacion } from './seguridad';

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
  return new ApolloServer<ContextoGraphQL>({
    typeDefs: cargarTypeDefs(),
    resolvers,
    formatError: formatearError,
    validationRules: obtenerReglasValidacion(),
    csrfPrevention: true,
    includeStacktraceInErrorResponses: false,
    // TODO (Falla 25): deshabilitar introspección y landing page en producción.
    // TODO (Falla 29): configurar explícitamente política de batching (`allowBatchedHttpRequests`).
  });
}
