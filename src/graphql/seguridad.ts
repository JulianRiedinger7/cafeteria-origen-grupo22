import {
  GraphQLError,
  type GraphQLFormattedError,
  type ValidationRule,
} from 'graphql';
import { ZodError, type ZodType } from 'zod';
import type { Rol, UsuarioSesion } from '../tipos';
import type { ContextoGraphQL } from './contexto';

/**
 * Códigos de error oficiales del contrato GraphQL (`extensions.code`).
 * Los cinco primeros representan errores esperados y nunca deben terminar como
 * INTERNAL_SERVER_ERROR.
 */
export type CodigoErrorGraphQL =
  | 'BAD_USER_INPUT'
  | 'NOT_FOUND'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'TOO_MANY_REQUESTS'
  | 'INTERNAL_SERVER_ERROR';

const CODIGOS_ESPERADOS: ReadonlySet<string> = new Set<CodigoErrorGraphQL>([
  'BAD_USER_INPUT',
  'NOT_FOUND',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'TOO_MANY_REQUESTS',
]);

const CODIGOS_GRAPHQL_CLIENTE: ReadonlySet<string> = new Set([
  'GRAPHQL_PARSE_FAILED',
  'GRAPHQL_VALIDATION_FAILED',
  'BAD_REQUEST',
  'OPERATION_RESOLUTION_FAILURE',
]);

export function crearErrorGraphQL(
  mensaje: string,
  codigo: CodigoErrorGraphQL,
): GraphQLError {
  return new GraphQLError(mensaje, {
    extensions: { code: codigo },
  });
}

export function errorEntradaInvalida(mensaje: string): GraphQLError {
  return crearErrorGraphQL(mensaje, 'BAD_USER_INPUT');
}

export function errorNoEncontrado(mensaje: string): GraphQLError {
  return crearErrorGraphQL(mensaje, 'NOT_FOUND');
}

export function errorNoAutenticado(
  mensaje = 'Necesitás iniciar sesión para realizar esta operación.',
): GraphQLError {
  return crearErrorGraphQL(mensaje, 'UNAUTHENTICATED');
}

export function errorProhibido(
  mensaje = 'No tenés permisos suficientes para realizar esta operación.',
): GraphQLError {
  return crearErrorGraphQL(mensaje, 'FORBIDDEN');
}

export function errorDemasiadasPeticiones(
  mensaje = 'Demasiados intentos. Esperá unos minutos antes de volver a intentar.',
): GraphQLError {
  return crearErrorGraphQL(mensaje, 'TOO_MANY_REQUESTS');
}

/**
 * Valida una entrada usando un esquema Zod y transforma cualquier error de
 * validación en `GraphQLError` con `extensions.code = 'BAD_USER_INPUT'`.
 */
export function validarConZod<T>(esquema: ZodType<T>, datos: unknown): T {
  try {
    return esquema.parse(datos);
  } catch (err) {
    if (err instanceof ZodError) {
      const primerProblema = err.issues[0];
      throw errorEntradaInvalida(
        primerProblema?.message || 'Los datos enviados no son válidos.',
      );
    }
    throw err;
  }
}

/** Exige que exista una sesión activa en el contexto y devuelve el usuario. */
export function exigirSesion(contexto: ContextoGraphQL): UsuarioSesion {
  if (!contexto.usuario) {
    throw errorNoAutenticado();
  }
  return contexto.usuario;
}

/**
 * Exige sesión activa y comprueba que el rol pertenezca a la lista blanca
 * permitida. Debe usarse en cada resolver sensible (incluidos campos anidados).
 */
export function exigirRol(
  contexto: ContextoGraphQL,
  rolesPermitidos: readonly Rol[],
): UsuarioSesion {
  const usuario = exigirSesion(contexto);
  if (!rolesPermitidos.includes(usuario.rol)) {
    throw errorProhibido();
  }
  return usuario;
}

/**
 * Formatea los errores de GraphQL antes de responder al cliente:
 *  - Conserva los 5 códigos esperados sin exponer `stacktrace`.
 *  - Convierte errores no previstos en `INTERNAL_SERVER_ERROR` genérico.
 */
export function formatearError(
  errorFormateado: GraphQLFormattedError,
  _errorOriginal: unknown,
): GraphQLFormattedError {
  const codigo =
    typeof errorFormateado.extensions?.code === 'string'
      ? errorFormateado.extensions.code
      : 'INTERNAL_SERVER_ERROR';

  if (CODIGOS_ESPERADOS.has(codigo)) {
    return {
      message: errorFormateado.message,
      ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
      extensions: { code: codigo },
    };
  }

  if (CODIGOS_GRAPHQL_CLIENTE.has(codigo)) {
    if (errorFormateado.extensions?.validationErrorCode === 'INTROSPECTION_DISABLED') {
      return {
        message: 'La introspección de GraphQL está deshabilitada en este entorno.',
        ...(errorFormateado.locations ? { locations: errorFormateado.locations } : {}),
        ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
        extensions: { code: 'BAD_USER_INPUT' },
      };
    }

    // TODO (Falla 31): desactivar sugerencias de esquema en producción.
    return {
      message: errorFormateado.message,
      ...(errorFormateado.locations ? { locations: errorFormateado.locations } : {}),
      ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
      extensions: { code: 'BAD_USER_INPUT' },
    };
  }

  return {
    message: 'Error interno del servidor.',
    ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
    extensions: { code: 'INTERNAL_SERVER_ERROR' },
  };
}

export function esProduccion(nodeEnv: string | undefined = process.env.NODE_ENV): boolean {
  return nodeEnv === 'production';
}

/**
 * Reglas de validación adicionales de GraphQL.
 * Se completan con SDD + TDD en las fallas 26 (alias), 27 (profundidad),
 * 28 (costo) y 31 (sugerencias en producción).
 */
export function obtenerReglasValidacion(): ValidationRule[] {
  return [];
}
