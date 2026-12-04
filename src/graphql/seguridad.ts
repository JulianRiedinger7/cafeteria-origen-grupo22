import { GraphQLError } from 'graphql';
import { ZodError, type ZodType } from 'zod';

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
