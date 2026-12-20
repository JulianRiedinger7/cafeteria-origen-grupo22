/* =============================================================================
   Cafetería Origen — cliente GraphQL compartido del frontend
   =============================================================================
   Centraliza las peticiones POST /graphql para todas las pantallas
   (index.html, barra.html, admin.html):
     - Exige operaciones nombradas constantes y pasa entradas solo en variables.
     - Envía cookie de sesión (credentials: 'same-origin') y preflight CSRF.
     - Inspecciona siempre json.errors incluso ante HTTP 200 OK.
   ============================================================================= */
(function (raiz) {
  'use strict';

  var ENDPOINT_POR_DEFECTO = '/graphql';

  class ErrorGraphQL extends Error {
    constructor(mensaje, detalles) {
      super(mensaje);
      var info = detalles || {};
      this.name = 'ErrorGraphQL';
      this.code = typeof info.code === 'string' ? info.code : 'INTERNAL_SERVER_ERROR';
      this.status = typeof info.status === 'number' ? info.status : 0;
      this.errores = Array.isArray(info.errores) ? info.errores : [];
    }
  }

  function esObjetoPlano(valor) {
    if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) {
      return false;
    }
    var proto = Object.getPrototypeOf(valor);
    return proto === Object.prototype || proto === null;
  }

  function validarEntrada(operacion, variables) {
    if (
      !operacion ||
      typeof operacion !== 'object' ||
      typeof operacion.operationName !== 'string' ||
      operacion.operationName.trim().length === 0 ||
      typeof operacion.query !== 'string' ||
      operacion.query.trim().length === 0
    ) {
      return false;
    }

    if (variables !== undefined && variables !== null && !esObjetoPlano(variables)) {
      return false;
    }

    return true;
  }

  function parsearJsonSeguro(texto) {
    if (!texto || typeof texto !== 'string') return null;
    try {
      return JSON.parse(texto);
    } catch (_err) {
      return null;
    }
  }

  function extraerPrimerError(errores, status) {
    var primero = errores[0] || {};
    var mensaje =
      typeof primero.message === 'string' && primero.message.trim().length > 0
        ? primero.message.trim()
        : 'No se pudo completar la operación.';
    var code =
      primero.extensions && typeof primero.extensions.code === 'string'
        ? primero.extensions.code
        : status === 400
          ? 'BAD_USER_INPUT'
          : 'INTERNAL_SERVER_ERROR';

    return new ErrorGraphQL(mensaje, {
      code: code,
      status: status,
      errores: errores,
    });
  }

  function extraerTokenCsrf(json) {
    if (!esObjetoPlano(json)) return null;
    var token = json.token;
    return typeof token === 'string' && token.length > 0 ? token : null;
  }

  function esCsrfInvalid(res, json) {
    return (
      res.status === 403 &&
      esObjetoPlano(json) &&
      (json.code === 'CSRF_INVALID' ||
        json.error === 'Token anti-CSRF inválido o ausente.')
    );
  }

  function obtenerFetchPorDefecto() {
    if (raiz && typeof raiz.fetch === 'function') {
      return raiz.fetch.bind(raiz);
    }
    if (typeof fetch === 'function') {
      return fetch;
    }
    return null;
  }

  function crearCliente(opciones) {
    var cfg = opciones || {};
    var endpoint =
      typeof cfg.endpoint === 'string' && cfg.endpoint.trim().length > 0
        ? cfg.endpoint.trim()
        : ENDPOINT_POR_DEFECTO;
    var endpointCsrf =
      typeof cfg.csrfEndpoint === 'string' && cfg.csrfEndpoint.trim().length > 0
        ? cfg.csrfEndpoint.trim()
        : '/api/csrf-token';
    var tokenCsrf = '';

    function resolverHeadersExtra() {
      if (typeof cfg.headersExtra === 'function') {
        var dinamicos = cfg.headersExtra();
        return esObjetoPlano(dinamicos) ? dinamicos : {};
      }
      return esObjetoPlano(cfg.headersExtra) ? cfg.headersExtra : {};
    }

    function obtenerTokenCsrf(fetchActivo) {
      return Promise.resolve()
        .then(function () {
          return fetchActivo(endpointCsrf, {
            method: 'GET',
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
          });
        })
        .then(function (res) {
          return res.text().then(function (texto) {
            var token = extraerTokenCsrf(parsearJsonSeguro(texto));
            if (!res.ok || !token) return null;
            tokenCsrf = token;
            return token;
          });
        })
        .catch(function () {
          return null;
        });
    }

    function ejecutar(operacion, variables, yaReintentado) {
      if (!validarEntrada(operacion, variables)) {
        return Promise.reject(
          new ErrorGraphQL('La operación GraphQL o sus variables no son válidas.', {
            code: 'BAD_USER_INPUT',
            status: 0,
            errores: [],
          }),
        );
      }

      var fetchActivo = typeof cfg.fetchFn === 'function' ? cfg.fetchFn : obtenerFetchPorDefecto();
      if (!fetchActivo) {
        return Promise.reject(
          new ErrorGraphQL('Error de conexión con el servidor.', {
            code: 'NETWORK_ERROR',
            status: 0,
            errores: [],
          }),
        );
      }

      var payload = {
        operationName: operacion.operationName.trim(),
        query: operacion.query,
        variables: variables || {},
      };

      var headers = Object.assign(
        {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Apollo-Require-Preflight': 'true',
        },
        resolverHeadersExtra(),
      );

      if (tokenCsrf) {
        headers['X-CSRF-Token'] = tokenCsrf;
      }

      return Promise.resolve()
        .then(function () {
          return fetchActivo(endpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: headers,
            body: JSON.stringify(payload),
          });
        })
        .catch(function () {
          throw new ErrorGraphQL('Error de conexión con el servidor.', {
            code: 'NETWORK_ERROR',
            status: 0,
            errores: [],
          });
        })
        .then(function (res) {
          return res.text().then(function (texto) {
            var json = parsearJsonSeguro(texto);

            if (esCsrfInvalid(res, json)) {
              if (yaReintentado === true) {
                throw new ErrorGraphQL('Token anti-CSRF inválido o ausente.', {
                  code: 'CSRF_INVALID',
                  status: 403,
                  errores: [],
                });
              }

              return obtenerTokenCsrf(fetchActivo).then(function (token) {
                if (!token) {
                  throw new ErrorGraphQL('Token anti-CSRF inválido o ausente.', {
                    code: 'CSRF_INVALID',
                    status: 403,
                    errores: [],
                  });
                }
                return ejecutar(operacion, variables, true);
              });
            }

            if (json && Array.isArray(json.errors) && json.errors.length > 0) {
              throw extraerPrimerError(json.errors, res.status);
            }

            if (
              !res.ok &&
              esObjetoPlano(json) &&
              typeof json.code === 'string' &&
              typeof json.error === 'string'
            ) {
              throw new ErrorGraphQL(json.error, {
                code: json.code,
                status: res.status,
                errores: [],
              });
            }

            if (!res.ok) {
              if (res.status === 413) {
                throw new ErrorGraphQL('La petición supera el tamaño máximo permitido.', {
                  code: 'PAYLOAD_TOO_LARGE',
                  status: 413,
                  errores: [],
                });
              }

              throw new ErrorGraphQL(
                'El servidor respondió con un error inesperado (' + res.status + ').',
                {
                  code: 'HTTP_ERROR',
                  status: res.status,
                  errores: [],
                },
              );
            }

            if (!json || typeof json !== 'object' || !('data' in json)) {
              throw new ErrorGraphQL('La respuesta del servidor no es válida.', {
                code: 'INVALID_RESPONSE',
                status: res.status,
                errores: [],
              });
            }

            return json.data;
          });
        });
    }

    return {
      ejecutar: ejecutar,
    };
  }

  var clientePorDefecto = crearCliente();

  var OrigenGraphQL = {
    ErrorGraphQL: ErrorGraphQL,
    crearCliente: crearCliente,
    ejecutar: clientePorDefecto.ejecutar,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = OrigenGraphQL;
  }

  if (raiz) {
    raiz.OrigenGraphQL = OrigenGraphQL;
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null);
