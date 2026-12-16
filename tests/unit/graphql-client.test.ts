import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { describe, expect, test, vi } from 'vitest';

const RUTA_GRAPHQL_JS = path.join(__dirname, '..', '..', 'src', 'public', 'js', 'graphql.js');

interface OperacionGraphQL {
  operationName: string;
  query: string;
}

interface ErrorItemGraphQL {
  message: string;
  extensions?: {
    code?: string;
    [clave: string]: unknown;
  };
}

interface InstanciaErrorGraphQL extends Error {
  code: string;
  status: number;
  errores: ErrorItemGraphQL[];
}

interface ConstructorErrorGraphQL {
  new (
    mensaje: string,
    detalles?: { code?: string; status?: number; errores?: ErrorItemGraphQL[] },
  ): InstanciaErrorGraphQL;
}

interface OpcionesFetch {
  method?: string;
  credentials?: string;
  headers?: Record<string, string>;
  body?: string;
}

interface RespuestaFetchMinima {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}

type FetchCompatible = (url: string, opciones?: OpcionesFetch) => Promise<RespuestaFetchMinima>;

interface ClienteGraphQL {
  ejecutar: <TData = Record<string, unknown>>(
    operacion: OperacionGraphQL,
    variables?: Record<string, unknown> | null,
  ) => Promise<TData>;
}

interface ModuloOrigenGraphQL {
  ErrorGraphQL: ConstructorErrorGraphQL;
  crearCliente: (opciones?: {
    endpoint?: string;
    csrfEndpoint?: string;
    fetchFn?: FetchCompatible;
    headersExtra?: Record<string, string>;
  }) => ClienteGraphQL;
  ejecutar: <TData = Record<string, unknown>>(
    operacion: OperacionGraphQL,
    variables?: Record<string, unknown> | null,
  ) => Promise<TData>;
}

function cargarModuloGraphql(): ModuloOrigenGraphQL {
  expect(fs.existsSync(RUTA_GRAPHQL_JS), 'Debe existir src/public/js/graphql.js').toBe(true);
  delete require.cache[require.resolve(RUTA_GRAPHQL_JS)];
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require(RUTA_GRAPHQL_JS) as ModuloOrigenGraphQL;
}

function crearRespuesta(status: number, cuerpoTexto: string): RespuestaFetchMinima {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => cuerpoTexto,
  };
}

describe('Cliente GraphQL compartido (src/public/js/graphql.js) · CA-1 y CA-2', () => {
  test('CA-1: expone window.OrigenGraphQL en entorno navegador sin dependencias externas', () => {
    expect(fs.existsSync(RUTA_GRAPHQL_JS)).toBe(true);
    const codigo = fs.readFileSync(RUTA_GRAPHQL_JS, 'utf8');
    const ventana: Record<string, unknown> = {};
    const contexto = vm.createContext({
      window: ventana,
      globalThis: ventana,
      fetch: async () => crearRespuesta(200, JSON.stringify({ data: { salud: 'ok' } })),
    });

    vm.runInContext(codigo, contexto);

    const api = ventana.OrigenGraphQL as ModuloOrigenGraphQL | undefined;
    expect(api).toBeDefined();
    expect(typeof api?.ejecutar).toBe('function');
    expect(typeof api?.crearCliente).toBe('function');
    expect(typeof api?.ErrorGraphQL).toBe('function');
  });

  test('CA-1: envía POST /graphql con credentials same-origin, cabeceras seguras, operationName, query y variables, y devuelve data', async () => {
    const { crearCliente } = cargarModuloGraphql();
    const fetchMock = vi.fn<FetchCompatible>(async () =>
      crearRespuesta(200, JSON.stringify({ data: { yo: { id: '1', rol: 'ADMIN' } } })),
    );

    const cliente = crearCliente({ fetchFn: fetchMock });
    const operacion: OperacionGraphQL = {
      operationName: 'Yo',
      query: 'query Yo { yo { id rol } }',
    };

    const datos = await cliente.ejecutar<{ yo: { id: string; rol: string } }>(operacion, {
      filtro: 'activo',
    });

    expect(datos).toEqual({ yo: { id: '1', rol: 'ADMIN' } });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, opciones] = fetchMock.mock.calls[0];
    expect(url).toBe('/graphql');
    expect(opciones?.method).toBe('POST');
    expect(opciones?.credentials).toBe('same-origin');
    expect(opciones?.headers?.['Content-Type']).toBe('application/json');
    expect(opciones?.headers?.['Accept']).toBe('application/json');
    expect(opciones?.headers?.['Apollo-Require-Preflight']).toBe('true');

    const body = JSON.parse(opciones?.body || '{}') as Record<string, unknown>;
    expect(body).toEqual({
      operationName: 'Yo',
      query: 'query Yo { yo { id rol } }',
      variables: { filtro: 'activo' },
    });
  });

  test('CA-1: rechaza con ErrorGraphQL BAD_USER_INPUT sin invocar fetch ante operación o variables inválidas', async () => {
    const { crearCliente, ErrorGraphQL } = cargarModuloGraphql();
    const fetchMock = vi.fn<FetchCompatible>(async () =>
      crearRespuesta(200, JSON.stringify({ data: {} })),
    );
    const cliente = crearCliente({ fetchFn: fetchMock });

    const casosInvalidos: Array<() => Promise<unknown>> = [
      () => cliente.ejecutar({ operationName: '', query: 'query X { salud }' }),
      () => cliente.ejecutar({ operationName: 'X', query: '   ' }),
      () =>
        cliente.ejecutar(
          { operationName: 'X', query: 'query X { salud }' },
          [] as unknown as Record<string, unknown>,
        ),
      () =>
        cliente.ejecutar(
          { operationName: 'X', query: 'query X { salud }' },
          'no-objeto' as unknown as Record<string, unknown>,
        ),
    ];

    for (const ejecutarInvalido of casosInvalidos) {
      await expect(ejecutarInvalido()).rejects.toSatisfy((err: unknown) => {
        expect(err).toBeInstanceOf(ErrorGraphQL);
        const e = err as InstanciaErrorGraphQL;
        expect(e.code).toBe('BAD_USER_INPUT');
        expect(e.message).toBe('La operación GraphQL o sus variables no son válidas.');
        return true;
      });
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('CA-2: rechaza con ErrorGraphQL cuando HTTP 200 contiene json.errors (UNAUTHENTICATED, FORBIDDEN, TOO_MANY_REQUESTS)', async () => {
    const { crearCliente, ErrorGraphQL } = cargarModuloGraphql();
    const escenarios = [
      { code: 'UNAUTHENTICATED', message: 'Usuario o contraseña incorrectos.' },
      { code: 'FORBIDDEN', message: 'No podés cambiar tu propio rol.' },
      {
        code: 'TOO_MANY_REQUESTS',
        message: 'Demasiados intentos. Esperá unos minutos antes de volver a intentar.',
      },
    ];

    for (const escenario of escenarios) {
      const fetchMock = vi.fn<FetchCompatible>(async () =>
        crearRespuesta(
          200,
          JSON.stringify({
            data: null,
            errors: [{ message: escenario.message, extensions: { code: escenario.code } }],
          }),
        ),
      );

      const cliente = crearCliente({ fetchFn: fetchMock });

      await expect(
        cliente.ejecutar({ operationName: 'Prueba', query: 'query Prueba { salud }' }),
      ).rejects.toSatisfy((err: unknown) => {
        expect(err).toBeInstanceOf(ErrorGraphQL);
        const e = err as InstanciaErrorGraphQL;
        expect(e.message).toBe(escenario.message);
        expect(e.code).toBe(escenario.code);
        expect(e.status).toBe(200);
        expect(e.errores).toHaveLength(1);
        return true;
      });
    }
  });

  test('CA-2: rechaza con ErrorGraphQL ante HTTP 400 con errores GraphQL, HTTP 413 y HTTP 500 no JSON', async () => {
    const { crearCliente, ErrorGraphQL } = cargarModuloGraphql();
    const op: OperacionGraphQL = { operationName: 'Salud', query: 'query Salud { salud }' };

    // HTTP 400 con cuerpo GraphQL
    const cliente400 = crearCliente({
      fetchFn: async () =>
        crearRespuesta(
          400,
          JSON.stringify({
            errors: [
              {
                message: 'La operación supera el máximo permitido de 5 alias.',
                extensions: { code: 'BAD_USER_INPUT' },
              },
            ],
          }),
        ),
    });

    await expect(cliente400.ejecutar(op)).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ErrorGraphQL);
      const e = err as InstanciaErrorGraphQL;
      expect(e.status).toBe(400);
      expect(e.code).toBe('BAD_USER_INPUT');
      expect(e.message).toBe('La operación supera el máximo permitido de 5 alias.');
      return true;
    });

    // HTTP 413 body demasiado grande (Falla 32)
    const cliente413 = crearCliente({
      fetchFn: async () => crearRespuesta(413, 'Payload Too Large'),
    });

    await expect(cliente413.ejecutar(op)).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ErrorGraphQL);
      const e = err as InstanciaErrorGraphQL;
      expect(e.status).toBe(413);
      expect(e.code).toBe('PAYLOAD_TOO_LARGE');
      expect(e.message).toBe('La petición supera el tamaño máximo permitido.');
      return true;
    });

    // HTTP 500 HTML/no JSON sin filtrar cuerpo interno
    const cliente500 = crearCliente({
      fetchFn: async () => crearRespuesta(500, '<html><body>Stack trace interno</body></html>'),
    });

    await expect(cliente500.ejecutar(op)).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ErrorGraphQL);
      const e = err as InstanciaErrorGraphQL;
      expect(e.status).toBe(500);
      expect(e.code).toBe('HTTP_ERROR');
      expect(e.message).not.toContain('Stack trace');
      expect(e.message).not.toContain('<html>');
      return true;
    });
  });

  test('CA-2: rechaza con ErrorGraphQL NETWORK_ERROR cuando fetch falla por error de red', async () => {
    const { crearCliente, ErrorGraphQL } = cargarModuloGraphql();
    const cliente = crearCliente({
      fetchFn: async () => {
        throw new TypeError('Failed to fetch');
      },
    });

    await expect(
      cliente.ejecutar({ operationName: 'Salud', query: 'query Salud { salud }' }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ErrorGraphQL);
      const e = err as InstanciaErrorGraphQL;
      expect(e.code).toBe('NETWORK_ERROR');
      expect(e.status).toBe(0);
      expect(e.message).toBe('Error de conexión con el servidor.');
      return true;
    });
  });

  test('CA-4: reintenta una sola vez tras CSRF_INVALID obteniendo token de /api/csrf-token', async () => {
    const { crearCliente } = cargarModuloGraphql();
    const fetchMock = vi.fn<FetchCompatible>(async (url, opciones) => {
      if (url === '/api/csrf-token') {
        return crearRespuesta(200, JSON.stringify({ token: 'csrf-nuevo' }));
      }
      if (!opciones?.headers?.['X-CSRF-Token']) {
        return crearRespuesta(
          403,
          JSON.stringify({
            error: 'Token anti-CSRF inválido o ausente.',
            code: 'CSRF_INVALID',
          }),
        );
      }
      return crearRespuesta(200, JSON.stringify({ data: { salud: 'ok' } }));
    });

    const cliente = crearCliente({ fetchFn: fetchMock });
    const datos = await cliente.ejecutar<{ salud: string }>({
      operationName: 'Salud',
      query: 'query Salud { salud }',
    });

    expect(datos).toEqual({ salud: 'ok' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toBe('/graphql');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/csrf-token');
    expect(fetchMock.mock.calls[1][1]?.method).toBe('GET');
    expect(fetchMock.mock.calls[2][0]).toBe('/graphql');
    expect(fetchMock.mock.calls[2][1]?.headers?.['X-CSRF-Token']).toBe('csrf-nuevo');
  });

  test('CA-4: no reintenta ante CSRF_ORIGIN_INVALID y propaga su código', async () => {
    const { crearCliente, ErrorGraphQL } = cargarModuloGraphql();
    const fetchMock = vi.fn<FetchCompatible>(async () =>
      crearRespuesta(
        403,
        JSON.stringify({
          error: 'Origen de la petición no permitido.',
          code: 'CSRF_ORIGIN_INVALID',
        }),
      ),
    );

    const cliente = crearCliente({ fetchFn: fetchMock });

    await expect(
      cliente.ejecutar({ operationName: 'Salud', query: 'query Salud { salud }' }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ErrorGraphQL);
      const e = err as InstanciaErrorGraphQL;
      expect(e.code).toBe('CSRF_ORIGIN_INVALID');
      expect(e.status).toBe(403);
      return true;
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
