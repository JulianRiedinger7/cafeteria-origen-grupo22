import {
  GraphQLError,
  Kind,
  type ArgumentNode,
  type FragmentDefinitionNode,
  type GraphQLFormattedError,
  type SelectionSetNode,
  type ValidationRule,
} from 'graphql';
import depthLimit from 'graphql-depth-limit';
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

export interface OpcionesFormateadorError {
  produccion?: boolean;
}

const MENSAJE_CONSULTA_INVALIDA = 'La consulta GraphQL no es válida.';
const MENSAJE_VARIABLES_INVALIDAS =
  'Los parámetros enviados en la operación no son válidos.';
const MENSAJE_BATCHING_DESHABILITADO =
  'No se permite enviar m?ltiples operaciones GraphQL en una misma petici?n.';
const MENSAJE_CALIFICACION_INVALIDA =
  'La calificación debe ser un número entero entre 1 y 5.';
const PATRON_COERCION_VARIABLE =
  /^Variable "\$[^"]+" (?:got invalid value|of required type)\b/;
const PATRON_ENTERO_INVALIDO =
  /^(?:Int cannot represent non-integer value:|Argument ".+" has invalid value .*Expected value of type \"Int\")/;
const PATRON_SUGERENCIA_ESQUEMA =
  /(?:,?\s*did you mean to use\b[^?]*\?|\s*Did you mean\b[^?]*\?|\s*¿Quisiste decir\b[^?]*\?)/i;
const PATRON_PROFUNDIDAD_EXCEDIDA = /exceeds maximum operation depth of \d+/i;

export const MAX_PROFUNDIDAD_OPERACION = 6;
export const MAX_COSTO_OPERACION = 500;
export const MAX_LIMIT_PAGINACION = 50;
export const DEFAULT_LIMIT_PAGINACION = 50;

/** Remueve sugerencias de esquema ("Did you mean ...?" / "¿Quisiste decir ...?"). */
export function eliminarSugerenciasEsquema(mensaje: string): string {
  return mensaje
    .replace(new RegExp(PATRON_SUGERENCIA_ESQUEMA.source, 'gi'), '')
    .trim();
}

/**
 * Crea la función `formatError` para Apollo Server 4:
 *  - Conserva los 5 códigos esperados sin exponer `stacktrace`.
 *  - En producción oculta sugerencias y detalles del esquema tanto en errores de
 *    validación/sintaxis GraphQL como en coerción de variables (Falla 31),
 *    preservando mensajes controlados de nuestras propias reglas (Fallas 25 y 26)
 *    y de validaciones Zod / dominio.
 *  - Convierte errores no previstos en `INTERNAL_SERVER_ERROR` genérico.
 */
export function crearFormateadorError(
  opciones: OpcionesFormateadorError = {},
): (
  errorFormateado: GraphQLFormattedError,
  errorOriginal: unknown,
) => GraphQLFormattedError {
  return (errorFormateado, _errorOriginal) => {
    const produccion = opciones.produccion ?? esProduccion();
    const codigo =
      typeof errorFormateado.extensions?.code === 'string'
        ? errorFormateado.extensions.code
        : 'INTERNAL_SERVER_ERROR';

    if (CODIGOS_ESPERADOS.has(codigo)) {
      if (
        produccion &&
        codigo === 'BAD_USER_INPUT' &&
        (PATRON_COERCION_VARIABLE.test(errorFormateado.message) ||
          PATRON_SUGERENCIA_ESQUEMA.test(errorFormateado.message))
      ) {
        return {
          message: MENSAJE_VARIABLES_INVALIDAS,
          ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
          extensions: { code: 'BAD_USER_INPUT' },
        };
      }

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

      if (errorFormateado.message === 'Operation batching disabled.') {
        return {
          message: MENSAJE_BATCHING_DESHABILITADO,
          ...(errorFormateado.locations ? { locations: errorFormateado.locations } : {}),
          ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
          extensions: { code: 'BAD_USER_INPUT' },
        };
      }


      if (errorFormateado.extensions?.esErrorControlado === true) {
        const codigoControlado =
          typeof errorFormateado.extensions.codigoControlado === 'string'
            ? errorFormateado.extensions.codigoControlado
            : 'BAD_USER_INPUT';
        return {
          message: errorFormateado.message,
          ...(errorFormateado.locations ? { locations: errorFormateado.locations } : {}),
          ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
          extensions: { code: codigoControlado },
        };
      }

      if (PATRON_ENTERO_INVALIDO.test(errorFormateado.message)) {
        return {
          message: MENSAJE_CALIFICACION_INVALIDA,
          ...(errorFormateado.locations ? { locations: errorFormateado.locations } : {}),
          ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
          extensions: { code: 'BAD_USER_INPUT' },
        };
      }

      if (PATRON_PROFUNDIDAD_EXCEDIDA.test(errorFormateado.message)) {
        return {
          message: `La consulta supera la profundidad máxima permitida (${MAX_PROFUNDIDAD_OPERACION}).`,
          ...(errorFormateado.locations ? { locations: errorFormateado.locations } : {}),
          ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
          extensions: { code: 'BAD_USER_INPUT' },
        };
      }

      if (produccion) {
        return {
          message: MENSAJE_CONSULTA_INVALIDA,
          ...(errorFormateado.path ? { path: errorFormateado.path } : {}),
          extensions: { code: 'BAD_USER_INPUT' },
        };
      }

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
  };
}

/** Formateador por defecto evaluando `esProduccion()` dinámicamente. */
export const formatearError = crearFormateadorError();

export function esProduccion(nodeEnv: string | undefined = process.env.NODE_ENV): boolean {
  return nodeEnv === 'production';
}

export const MAX_ALIAS_POR_OPERACION = 5;
export const MAX_LOGIN_POR_OPERACION = 1;

/**
 * Regla de validación de GraphQL que limita la cantidad de alias efectivos
 * por operación y prohíbe múltiples invocaciones de `Mutation.login` en una
 * misma operación (Falla 26), expandiendo fragmentos inline y nombrados con
 * protección frente a ciclos.
 */
export function crearReglaLimiteAlias(
  maxAlias: number = MAX_ALIAS_POR_OPERACION,
  maxLogin: number = MAX_LOGIN_POR_OPERACION,
): ValidationRule {
  return (contextoValidacion) => {
    const fragmentos = new Map<string, FragmentDefinitionNode>();
    for (const definicion of contextoValidacion.getDocument().definitions) {
      if (definicion.kind === Kind.FRAGMENT_DEFINITION) {
        fragmentos.set(definicion.name.value, definicion);
      }
    }

    function contarEnSeleccion(
      seleccion: SelectionSetNode,
      esRaizMutacion: boolean,
      pilaFragmentos: Set<string>,
    ): { alias: number; logins: number } {
      let alias = 0;
      let logins = 0;

      for (const nodo of seleccion.selections) {
        if (nodo.kind === Kind.FIELD) {
          if (nodo.alias) {
            alias += 1;
          }
          if (esRaizMutacion && nodo.name.value === 'login') {
            logins += 1;
          }
          if (nodo.selectionSet) {
            const sub = contarEnSeleccion(nodo.selectionSet, false, pilaFragmentos);
            alias += sub.alias;
          }
        } else if (nodo.kind === Kind.INLINE_FRAGMENT) {
          const sub = contarEnSeleccion(nodo.selectionSet, esRaizMutacion, pilaFragmentos);
          alias += sub.alias;
          logins += sub.logins;
        } else if (nodo.kind === Kind.FRAGMENT_SPREAD) {
          const nombre = nodo.name.value;
          if (pilaFragmentos.has(nombre)) continue;
          const fragmento = fragmentos.get(nombre);
          if (!fragmento) continue;
          const nuevaPila = new Set(pilaFragmentos);
          nuevaPila.add(nombre);
          const sub = contarEnSeleccion(fragmento.selectionSet, esRaizMutacion, nuevaPila);
          alias += sub.alias;
          logins += sub.logins;
        }
      }

      return { alias, logins };
    }

    return {
      OperationDefinition(operacion) {
        const esMutacion = operacion.operation === 'mutation';
        const { alias, logins } = contarEnSeleccion(
          operacion.selectionSet,
          esMutacion,
          new Set<string>(),
        );

        if (alias > maxAlias) {
          contextoValidacion.reportError(
            new GraphQLError(
              `La operación supera el máximo permitido de ${maxAlias} alias.`,
              {
                nodes: [operacion],
                extensions: { code: 'BAD_USER_INPUT', esErrorControlado: true },
              },
            ),
          );
        }

        if (esMutacion && logins > maxLogin) {
          contextoValidacion.reportError(
            new GraphQLError(
              'Solo se permite un intento de inicio de sesión por operación.',
              {
                nodes: [operacion],
                extensions: { code: 'BAD_USER_INPUT', esErrorControlado: true },
              },
            ),
          );
        }
      },
    };
  };
}

const CAMPOS_LISTA_RAIZ = new Set([
  'pedidos',
  'productos',
  'resenias',
  'usuarios',
  'reportePorOrigen',
]);

/**
 * Regla de validación AST que estima el costo/complejidad de cada operación
 * expandiendo fragmentos (con protección anti-ciclos) y rechaza consultas que
 * superen `maxCosto` con `TOO_MANY_REQUESTS` antes de ejecutar resolvers (Falla 28).
 */
export function crearReglaLimiteCosto(
  maxCosto: number = MAX_COSTO_OPERACION,
): ValidationRule {
  return (contextoValidacion) => {
    const fragmentos = new Map<string, FragmentDefinitionNode>();
    for (const definicion of contextoValidacion.getDocument().definitions) {
      if (definicion.kind === Kind.FRAGMENT_DEFINITION) {
        fragmentos.set(definicion.name.value, definicion);
      }
    }

    function obtenerMultiplicadorCampo(
      nombre: string,
      argumentos: readonly ArgumentNode[] | undefined,
    ): number {
      if (CAMPOS_LISTA_RAIZ.has(nombre)) {
        const argLimit = argumentos?.find((a) => a.name.value === 'limit');
        if (argLimit && argLimit.value.kind === Kind.INT) {
          const valor = Number(argLimit.value.value);
          if (Number.isFinite(valor) && valor > 0) {
            return valor;
          }
        }
        return 10;
      }
      if (nombre === 'items') return 3;
      return 1;
    }

    function calcularCostoSeleccion(
      seleccion: SelectionSetNode,
      pilaFragmentos: Set<string>,
    ): number {
      let costo = 0;

      for (const nodo of seleccion.selections) {
        if (nodo.kind === Kind.FIELD) {
          const nombre = nodo.name.value;
          if (nombre === '__schema' || nombre === '__type') {
            continue;
          }
          if (nodo.selectionSet) {
            const mult = obtenerMultiplicadorCampo(nombre, nodo.arguments);
            costo += mult * (1 + calcularCostoSeleccion(nodo.selectionSet, pilaFragmentos));
          } else {
            costo += 1;
          }
        } else if (nodo.kind === Kind.INLINE_FRAGMENT) {
          costo += calcularCostoSeleccion(nodo.selectionSet, pilaFragmentos);
        } else if (nodo.kind === Kind.FRAGMENT_SPREAD) {
          const nombreFrag = nodo.name.value;
          if (pilaFragmentos.has(nombreFrag)) continue;
          const fragmento = fragmentos.get(nombreFrag);
          if (!fragmento) continue;
          const nuevaPila = new Set(pilaFragmentos);
          nuevaPila.add(nombreFrag);
          costo += calcularCostoSeleccion(fragmento.selectionSet, nuevaPila);
        }
      }

      return costo;
    }

    return {
      OperationDefinition(operacion) {
        const costoTotal = calcularCostoSeleccion(operacion.selectionSet, new Set<string>());
        if (costoTotal > maxCosto) {
          contextoValidacion.reportError(
            new GraphQLError(
              `La consulta supera el costo máximo permitido (${maxCosto}).`,
              {
                nodes: [operacion],
                extensions: {
                  code: 'TOO_MANY_REQUESTS',
                  codigoControlado: 'TOO_MANY_REQUESTS',
                  esErrorControlado: true,
                },
              },
            ),
          );
        }
      },
    };
  };
}

/**
 * Reglas de validación adicionales de GraphQL.
 * Incluye Fallas 26 (alias), 27 (profundidad) y 28 (costo).
 */
export function obtenerReglasValidacion(): ValidationRule[] {
  return [
    crearReglaLimiteAlias(),
    depthLimit(MAX_PROFUNDIDAD_OPERACION),
    crearReglaLimiteCosto(),
  ];
}
