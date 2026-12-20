import fs from 'fs';
import path from 'path';
import { ApolloServer, type ApolloServerPlugin } from '@apollo/server';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { ApolloServerPluginDisableSuggestions } from '@apollo/server/plugin/disableSuggestions';
import type { ContextoGraphQL } from './contexto';
import { resolvers } from './resolvers';
import type { Resolvers } from './generados/resolvers-types';
import {
  crearFormateadorError,
  esProduccion,
  obtenerReglasValidacion,
} from './seguridad';

const RUTA_ESQUEMA = path.join(__dirname, 'schema.graphql');

const MUTACIONES_SOLO_TEST = `
  """[TEST] Elimina datos de negocio para dejar la base en estado limpio."""
  resetear: Boolean!

  """[TEST] Carga datos iniciales deterministas para pruebas."""
  sembrar: Boolean!
`;

/** Carga el esquema SDL desde `src/graphql/schema.graphql`. */
export function cargarTypeDefs(incluirMutacionesTest = process.env.NODE_ENV === 'test'): string {
  const esquema = fs.readFileSync(RUTA_ESQUEMA, 'utf8');
  if (incluirMutacionesTest) return esquema;
  // CA-6: resetear/sembrar existen únicamente con NODE_ENV=test (nunca en development ni production).
  const normalizado = MUTACIONES_SOLO_TEST.replace(/\r?\n/g, '\n');
  const esquemaNormalizado = esquema.replace(/\r?\n/g, '\n');
  return esquemaNormalizado.replace(normalizado, '');
}

function resolversParaEntorno(incluirMutacionesTest: boolean): Resolvers {
  if (incluirMutacionesTest) return resolvers;

  const mutation = { ...resolvers.Mutation } as Record<string, unknown>;
  delete mutation.resetear;
  delete mutation.sembrar;

  return {
    ...resolvers,
    Mutation: mutation as Resolvers['Mutation'],
  };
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
  const incluirMutacionesTest = !produccion && nodeEnv === 'test';
  const plugins: ApolloServerPlugin<ContextoGraphQL>[] = produccion
    ? [ApolloServerPluginLandingPageDisabled(), ApolloServerPluginDisableSuggestions()]
    : [];

  return new ApolloServer<ContextoGraphQL>({
    typeDefs: cargarTypeDefs(incluirMutacionesTest),
    resolvers: resolversParaEntorno(incluirMutacionesTest),
    nodeEnv,
    formatError: crearFormateadorError({ produccion }),
    validationRules: obtenerReglasValidacion(),
    introspection: !produccion,
    hideSchemaDetailsFromClientErrors: produccion,
    plugins,
    csrfPrevention: true,
    includeStacktraceInErrorResponses: false,
    // Falla 29: batching HTTP deshabilitado explícitamente.
    allowBatchedHttpRequests: false,
  });
}
