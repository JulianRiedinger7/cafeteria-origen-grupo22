import fs from 'fs';
import path from 'path';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import app from '../../src/app';
import config from '../../src/config';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import { sesiones } from '../../src/middleware/sesion';

// PNG válido mínimo de 1x1 píxel (magic bytes 89 50 4E 47 0D 0A 1A 0A)
const PNG_VALIDO_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const MUTATION_LOGIN = `
  mutation Login($usuario: String!, $contrasena: String!) {
    login(usuario: $usuario, contrasena: $contrasena) {
      id
      usuario
      rol
    }
  }
`;

async function obtenerCsrf(agenteHttp: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agenteHttp.get('/api/csrf-token');
  return String(res.body.token || '');
}

describe('Integración REST · POST /api/admin/imagenes (CA-6)', () => {
  const archivosSubidos: string[] = [];

  beforeAll(async () => {
    await inicializarBase();
    const hash = await bcrypt.hash('Clave_Img_2026!', 10);
    await db.query(
      `INSERT INTO usuarios (username, password, rol, nombre)
       VALUES ($1, $2, 'admin', 'Admin Imagenes')
       ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, rol = 'admin'`,
      ['img_admin', hash],
    );
    await db.query(
      `INSERT INTO usuarios (username, password, rol, nombre)
       VALUES ($1, $2, 'cliente', 'Cliente Imagenes')
       ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, rol = 'cliente'`,
      ['img_cliente', hash],
    );
  });

  afterEach(() => {
    sesiones.clear();
  });

  afterAll(async () => {
    for (const archivo of archivosSubidos) {
      if (fs.existsSync(archivo)) {
        fs.unlinkSync(archivo);
      }
    }
    await db.cerrarBase();
  });

  test('CA-6: rechaza subida sin sesión con 401 y con rol cliente con 403', async () => {
    const anonimo = request.agent(app);
    const csrfAnon = await obtenerCsrf(anonimo);
    const resAnon = await anonimo
      .post('/api/admin/imagenes')
      .set('X-CSRF-Token', csrfAnon)
      .send({ nombre: 'logo.png', contenidoBase64: PNG_VALIDO_BASE64 });

    expect(resAnon.status).toBe(401);

    const cliente = request.agent(app);
    const csrfLogin = await obtenerCsrf(cliente);
    await cliente
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('X-CSRF-Token', csrfLogin)
      .send({
        operationName: 'Login',
        query: MUTATION_LOGIN,
        variables: { usuario: 'img_cliente', contrasena: 'Clave_Img_2026!' },
      });
    const csrfCliente = await obtenerCsrf(cliente);

    const resCliente = await cliente
      .post('/api/admin/imagenes')
      .set('X-CSRF-Token', csrfCliente)
      .send({ nombre: 'logo.png', contenidoBase64: PNG_VALIDO_BASE64 });

    expect(resCliente.status).toBe(403);
  });

  test('CA-6: rechaza extensión prohibida (.html) y contenido con MIME falso (.png)', async () => {
    const admin = request.agent(app);
    const csrfLogin = await obtenerCsrf(admin);
    await admin
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('X-CSRF-Token', csrfLogin)
      .send({
        operationName: 'Login',
        query: MUTATION_LOGIN,
        variables: { usuario: 'img_admin', contrasena: 'Clave_Img_2026!' },
      });
    const csrf = await obtenerCsrf(admin);

    const resHtml = await admin
      .post('/api/admin/imagenes')
      .set('X-CSRF-Token', csrf)
      .send({
        nombre: 'xss.html',
        contenidoBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
      });
    expect(resHtml.status).toBe(400);

    const resMimeFalso = await admin
      .post('/api/admin/imagenes')
      .set('X-CSRF-Token', csrf)
      .send({
        nombre: 'falso.png',
        contenidoBase64: Buffer.from('esto no es un png real').toString('base64'),
      });
    expect(resMimeFalso.status).toBe(400);
  });

  test('CA-6: permite a ADMIN subir un PNG válido guardándolo con nombre UUID aleatorio', async () => {
    const admin = request.agent(app);
    const csrfLogin = await obtenerCsrf(admin);
    await admin
      .post('/graphql')
      .set('Content-Type', 'application/json')
      .set('X-CSRF-Token', csrfLogin)
      .send({
        operationName: 'Login',
        query: MUTATION_LOGIN,
        variables: { usuario: 'img_admin', contrasena: 'Clave_Img_2026!' },
      });
    const csrf = await obtenerCsrf(admin);

    const res = await admin
      .post('/api/admin/imagenes')
      .set('X-CSRF-Token', csrf)
      .send({
        nombre: '../../mi-logo.png',
        contenidoBase64: PNG_VALIDO_BASE64,
      });

    expect(res.status).toBe(200);
    expect(typeof res.body.url).toBe('string');
    expect(res.body.url).toMatch(/^\/uploads\/[0-9a-f-]{36}\.png$/i);
    expect(res.body.bytes).toBeGreaterThan(0);

    const nombreGuardado = path.basename(res.body.url);
    const rutaFisica = path.join(config.uploadsDir, nombreGuardado);
    expect(fs.existsSync(rutaFisica)).toBe(true);
    archivosSubidos.push(rutaFisica);
  });
});
