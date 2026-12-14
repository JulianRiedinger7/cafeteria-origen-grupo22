import fs from 'fs';
import path from 'path';
import { ApolloServer, type ApolloServerPlugin } from '@apollo/server';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { ApolloServerPluginDisableSuggestions } from '@apollo/server/plugin/disableSuggestions';
import type { ContextoGraphQL } from './contexto';
import { resolvers } from './resolvers';
import {
  crearFormateadorError,
  esProduccion,
  obtenerReglasValidacion,
} from './seguridad';

const RUTA_ESQUEMA = path.join(__dirname, 'schema.graphql');

/** Carga el esquema SDL desde `src/graphql/schema.graphql`. */
export function cargarTypeDefs(): string {
  return fs.readFileSync(RUTA_ESQUEMA, 'utf8');
}

export interface OpcionesServidorApollo {
  /** Fuerza el modo producción/desarrollo de Apollo Server (por defecto lee `esProduccion()`). */
  produccion?: boolean;
}

/**
 * Crea una instancia de Apollo Server 4 configurada con el esquema, resolvers
 * y defensas base. Se reutiliza en `src/app.ts` (`expressMiddleware`) y en los
 * tests de resolvers (`server.executeOperation`).
 */
export function crearServidorApollo(
  opciones: OpcionesServidorApollo = {},
): ApolloServer<ContextoGraphQL> {
  const produccion = opciones.produccion ?? esProduccion();
  const nodeEnv = produccion
    ? 'production'
    : process.env.NODE_ENV && process.env.NODE_ENV !== 'production'
      ? process.env.NODE_ENV
      : 'development';
  const plugins: ApolloServerPlugin<ContextoGraphQL>[] = produccion
    ? [ApolloServerPluginLandingPageDisabled(), ApolloServerPluginDisableSuggestions()]
    : [];

  return new ApolloServer<ContextoGraphQL>({
    typeDefs: cargarTypeDefs(),
    resolvers,
    nodeEnv,
    formatError: crearFormateadorError({ produccion }),
    validationRules: obtenerReglasValidacion(),
    introspection: !produccion,
    hideSchemaDetailsFromClientErrors: produccion,
    plugins,
    csrfPrevention: true,
    includeStacktraceInErrorResponses: false,
    // TODO (Falla 29): configurar explícitamente política de batching (`allowBatchedHttpRequests`).
  });
}
