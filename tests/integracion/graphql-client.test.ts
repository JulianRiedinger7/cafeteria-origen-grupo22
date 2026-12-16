import http from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import bcrypt from 'bcryptjs';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import app, { inicializarGraphql } from '../../src/app';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import { sesiones } from '../../src/middleware/sesion';
import { reiniciarRateLimitLogin } from '../../src/services/rate-limit-login.service';

const RUTA_GRAPHQL_JS = path.join(__dirname, '..', '..', 'src', 'public', 'js', 'graphql.js');

interface OperacionGraphQL {
  operationName: string;
  query: string;
}

interface InstanciaErrorGraphQL extends Error {
  code: string;
  status: number;
  errores: Array<{ message: string; extensions?: { code?: string } }>;
}

interface ClienteGraphQL {
  ejecutar: <TData = Record<string, unknown>>(
    operacion: OperacionGraphQL,
    variables?: Record<string, unknown> | null,
  ) => Promise<TData>;
}

interface ModuloOrigenGraphQL {
  ErrorGraphQL: new (mensaje: string) => InstanciaErrorGraphQL;
  crearCliente: (opciones?: {
    endpoint?: string;
    csrfEndpoint?: string;
    fetchFn?: typeof fetch;
    headersExtra?: () => Record<string, string>;
  }) => ClienteGraphQL;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const OrigenGraphQL = require(RUTA_GRAPHQL_JS) as ModuloOrigenGraphQL;

const OP_SALUD: OperacionGraphQL = {
  operationName: 'Salud',
  query: 'query Salud { salud }',
};

const OP_LOGIN: OperacionGraphQL = {
  operationName: 'Login',
  query:
    'mutation Login($usuario: String!, $contrasena: String!) { login(usuario: $usuario, contrasena: $contrasena) { id usuario rol nombre } }',
};

const OP_YO: OperacionGraphQL = {
  operationName: 'Yo',
  query: 'query Yo { yo { id usuario rol nombre } }',
};

const OP_LOGOUT: OperacionGraphQL = {
  operationName: 'Logout',
  query: 'mutation Logout { logout }',
};

function crearClienteConCookies(endpoint: string): ClienteGraphQL {
  const cookies: Record<string, string> = {};

  const fetchConCookies: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    const cookieHeader = Object.keys(cookies)
      .map((nombre) => `${nombre}=${cookies[nombre]}`)
      .join('; ');
    if (cookieHeader) {
      headers.set('Cookie', cookieHeader);
    }

    const res = await fetch(input, { ...init, headers });
    const setCookies =
      typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const cruda of setCookies) {
      const par = cruda.split(';')[0]?.trim() || '';
      const separador = par.indexOf('=');
      if (separador <= 0) continue;
      const nombre = par.slice(0, separador);
      const valor = par.slice(separador + 1);
      if (valor) {
        cookies[nombre] = valor;
      } else {
        delete cookies[nombre];
      }
    }
    return res;
  };

  return OrigenGraphQL.crearCliente({
    endpoint,
    csrfEndpoint: new URL(endpoint).origin + '/api/csrf-token',
    fetchFn: fetchConCookies,
  });
}

describe('Integración HTTP real · cliente graphql.js contra POST /graphql (CA-3)', () => {
  let servidor: http.Server;
  let endpointGraphql = '';

  beforeAll(async () => {
    await inicializarBase();
    await inicializarGraphql();

    const hash = await bcrypt.hash('Clave_Frontend_2026!', 10);
    await db.query(
      `INSERT INTO usuarios (username, password, rol, nombre)
       VALUES ($1, $2, 'admin', 'Admin Frontend')
       ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, rol = 'admin', nombre = 'Admin Frontend'`,
      ['fe_admin', hash],
    );

    servidor = http.createServer(app);
    await new Promise<void>((resolve) => {
      servidor.listen(0, '127.0.0.1', () => resolve());
    });
    const direccion = servidor.address() as AddressInfo;
    endpointGraphql = `http://127.0.0.1:${direccion.port}/graphql`;
  });

  afterEach(() => {
    sesiones.clear();
    reiniciarRateLimitLogin();
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      servidor.close((err) => (err ? reject(err) : resolve()));
    });
    await db.cerrarBase();
  });

  test('CA-3: consulta Query.salud contra POST /graphql real y devuelve "ok"', async () => {
    const cliente = crearClienteConCookies(endpointGraphql);
    const datos = await cliente.ejecutar<{ salud: string }>(OP_SALUD);
    expect(datos).toEqual({ salud: 'ok' });
  });

  test('CA-3: ejecuta login válido, mantiene sesión con cookie sid en Query.yo y la cierra con logout', async () => {
    const cliente = crearClienteConCookies(endpointGraphql);

    const antes = await cliente.ejecutar<{ yo: null }>(OP_YO);
    expect(antes.yo).toBeNull();

    const loginRes = await cliente.ejecutar<{
      login: { id: string; usuario: string; rol: string; nombre: string };
    }>(OP_LOGIN, { usuario: 'fe_admin', contrasena: 'Clave_Frontend_2026!' });

    expect(loginRes.login.usuario).toBe('fe_admin');
    expect(loginRes.login.rol).toBe('ADMIN');

    const autenticado = await cliente.ejecutar<{
      yo: { id: string; usuario: string; rol: string; nombre: string } | null;
    }>(OP_YO);
    expect(autenticado.yo?.usuario).toBe('fe_admin');
    expect(autenticado.yo?.rol).toBe('ADMIN');

    const salida = await cliente.ejecutar<{ logout: boolean }>(OP_LOGOUT);
    expect(salida.logout).toBe(true);

    const despues = await cliente.ejecutar<{ yo: null }>(OP_YO);
    expect(despues.yo).toBeNull();
  });

  test('CA-3: propaga ErrorGraphQL UNAUTHENTICATED ante credenciales inválidas contra el servidor real', async () => {
    const cliente = crearClienteConCookies(endpointGraphql);

    await expect(
      cliente.ejecutar(OP_LOGIN, { usuario: 'fe_admin', contrasena: 'incorrecta' }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OrigenGraphQL.ErrorGraphQL);
      const e = err as InstanciaErrorGraphQL;
      expect(e.code).toBe('UNAUTHENTICATED');
      expect(e.status).toBe(200);
      expect(e.message).toBe('Usuario o contraseña incorrectos.');
      return true;
    });
  });
});
