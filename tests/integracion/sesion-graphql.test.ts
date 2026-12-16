import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import app from '../../src/app';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import { sesiones } from '../../src/middleware/sesion';

const MUTATION_LOGIN = `
  mutation Login($usuario: String!, $contrasena: String!) {
    login(usuario: $usuario, contrasena: $contrasena) {
      id
      usuario
      rol
      nombre
    }
  }
`;

const QUERY_YO = `
  query Yo {
    yo {
      id
      usuario
      rol
      nombre
    }
  }
`;

type Agente = ReturnType<typeof request.agent>;

async function obtenerTokenCsrf(agente: Agente): Promise<string> {
  const res = await agente.get('/api/csrf-token');
  expect(res.status).toBe(200);
  const token = (res.body as { token?: string }).token;
  expect(typeof token).toBe('string');
  return token as string;
}

describe('Integración HTTP · Sesión GraphQL (cookie sid punta a punta)', () => {
  beforeAll(async () => {
    await inicializarBase();
    const hash = await bcrypt.hash('Clave_Http_2026!', 10);
    await db.query(
      `INSERT INTO usuarios (username, password, rol, nombre)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, rol = EXCLUDED.rol`,
      ['http_admin', hash, 'admin', 'Admin HTTP'],
    );
  });

  afterEach(() => {
    sesiones.clear();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  test('CA-4: login exitoso devuelve Usuario, setea cookie sid segura y habilita Query yo', async () => {
    const cliente = request.agent(app);
    const tokenAnonimo = await obtenerTokenCsrf(cliente);

    const resLogin = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('X-CSRF-Token', tokenAnonimo)
      .send({
        operationName: 'Login',
        query: MUTATION_LOGIN,
        variables: { usuario: 'http_admin', contrasena: 'Clave_Http_2026!' },
      });

    expect(resLogin.status).toBe(200);
    expect(resLogin.body.errors).toBeUndefined();
    expect(resLogin.body.data.login).toMatchObject({
      usuario: 'http_admin',
      rol: 'ADMIN',
      nombre: 'Admin HTTP',
    });
    expect(JSON.stringify(resLogin.body)).not.toContain('Clave_Http_2026!');

    const cookies = resLogin.headers['set-cookie'] as unknown as string[] | undefined;
    const cookieSid = cookies?.find((c) => c.startsWith('sid=')) || '';
    expect(cookieSid).toMatch(/^sid=[^;]+/);
    expect(cookieSid).toMatch(/HttpOnly/i);
    expect(cookieSid).toMatch(/SameSite=Lax/i);

    const tokenSesion = await obtenerTokenCsrf(cliente);
    const resYo = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('X-CSRF-Token', tokenSesion)
      .send({
        operationName: 'Yo',
        query: QUERY_YO,
      });

    expect(resYo.status).toBe(200);
    expect(resYo.body.errors).toBeUndefined();
    expect(resYo.body.data.yo).toMatchObject({
      usuario: 'http_admin',
      rol: 'ADMIN',
      nombre: 'Admin HTTP',
    });
  });

  test('CA-4: token CSRF anónimo habilita login, deja de ser válido con sid y se renueva para la sesión', async () => {
    const cliente = request.agent(app);
    const tokenAnonimo = await obtenerTokenCsrf(cliente);

    const resLogin = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', tokenAnonimo)
      .send({
        operationName: 'Login',
        query: MUTATION_LOGIN,
        variables: { usuario: 'http_admin', contrasena: 'Clave_Http_2026!' },
      });

    expect(resLogin.status).toBe(200);
    expect(resLogin.body.errors).toBeUndefined();
    expect(resLogin.body.data.login).toMatchObject({
      usuario: 'http_admin',
      rol: 'ADMIN',
    });

    const cookies = resLogin.headers['set-cookie'] as unknown as string[] | undefined;
    const cookieSid = cookies?.find((c) => c.startsWith('sid=')) || '';
    expect(cookieSid).toMatch(/^sid=[^;]+/);

    const resTokenViejo = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', tokenAnonimo)
      .send({ operationName: 'Yo', query: QUERY_YO });

    expect(resTokenViejo.status).toBe(403);
    expect(resTokenViejo.body).toEqual({
      error: 'Token anti-CSRF inválido o ausente.',
      code: 'CSRF_INVALID',
    });

    const tokenSesion = await obtenerTokenCsrf(cliente);
    expect(tokenSesion).not.toBe(tokenAnonimo);

    const resYo = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', tokenSesion)
      .send({ operationName: 'Yo', query: QUERY_YO });

    expect(resYo.status).toBe(200);
    expect(resYo.body.errors).toBeUndefined();
    expect(resYo.body.data.yo).toMatchObject({
      usuario: 'http_admin',
      rol: 'ADMIN',
    });

    const resLogout = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('Apollo-Require-Preflight', 'true')
      .set('X-CSRF-Token', tokenSesion)
      .send({ operationName: 'Logout', query: 'mutation Logout { logout }' });

    expect(resLogout.status).toBe(200);
    expect(resLogout.body.errors).toBeUndefined();
    expect(resLogout.body.data).toEqual({ logout: true });
  });

  test('CA-5: logout invalida la sesión en servidor y la cookie anterior ya no autentica en Query yo', async () => {
    const cliente = request.agent(app);
    const tokenAnonimo = await obtenerTokenCsrf(cliente);

    const resLogin = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('X-CSRF-Token', tokenAnonimo)
      .send({
        operationName: 'Login',
        query: MUTATION_LOGIN,
        variables: { usuario: 'http_admin', contrasena: 'Clave_Http_2026!' },
      });

    const cookies = resLogin.headers['set-cookie'] as unknown as string[] | undefined;
    const cookieSidOriginal = (cookies?.find((c) => c.startsWith('sid=')) || '').split(';')[0];
    expect(cookieSidOriginal).toMatch(/^sid=.+/);

    const tokenSesion = await obtenerTokenCsrf(cliente);
    const resLogout = await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('X-CSRF-Token', tokenSesion)
      .send({
        operationName: 'Logout',
        query: 'mutation Logout { logout }',
      });

    expect(resLogout.status).toBe(200);
    expect(resLogout.body.errors).toBeUndefined();
    expect(resLogout.body.data).toEqual({ logout: true });
    expect(sesiones.size).toBe(0);

    // Reenviar manualmente la cookie vieja no debe recuperar la sesión (Falla 16 TP4)
    const clienteCookieVieja = request.agent(app);
    clienteCookieVieja.set('Cookie', cookieSidOriginal);
    const tokenCookieVieja = await obtenerTokenCsrf(clienteCookieVieja);
    const resYoConCookieVieja = await clienteCookieVieja
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('X-CSRF-Token', tokenCookieVieja)
      .send({
        operationName: 'Yo',
        query: QUERY_YO,
      });

    expect(resYoConCookieVieja.status).toBe(200);
    expect(resYoConCookieVieja.body.errors).toBeUndefined();
    expect(resYoConCookieVieja.body.data).toEqual({ yo: null });
  });
});
