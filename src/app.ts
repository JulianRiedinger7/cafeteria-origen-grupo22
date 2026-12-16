import path from 'path';
import express from 'express';
import { expressMiddleware } from '@apollo/server/express4';

import config from './config';
import { emitirTokenCsrf, verificarCsrf } from './middleware/csrf';
import { rutaNoEncontrada, manejadorErrores } from './middleware/errores';
import { crearContexto, type ContextoGraphQL } from './graphql/contexto';
import { crearServidorApollo } from './graphql/servidor';
import authRoutes from './routes/auth.routes';
import productosRoutes from './routes/productos.routes';
import pedidosRoutes from './routes/pedidos.routes';
import reportesRoutes from './routes/reportes.routes';
import comentariosRoutes from './routes/comentarios.routes';
import adminRoutes from './routes/admin.routes';
import imagenesRoutes from './routes/imagenes.routes';
import debugRoutes from './routes/debug.routes';
import helmet from 'helmet';

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'"],
        objectSrc: ["'none'"],
        defaultSrc: ["'self'"],
        styleSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        imgSrc: ["'self'", 'data:'],
        upgradeInsecureRequests: config.nodeEnv === 'production' ? [] : null,
      },
    },
    xFrameOptions: {
      action: 'deny',
    },
    referrerPolicy: {
      policy: 'same-origin',
    },
  }),
);

/**
 * FALLA — Ajustes de configuración (OWASP A05:2021)
 *
 * Faltan:
 *  - helmet (cabeceras de seguridad: CSP, X-Content-Type-Options, HSTS...)
 *  - límite de tamaño del cuerpo más estricto por ruta
 *  - rate limiting global
 *  - política de CORS restringida al propio origen
 *  - helmet CSP además sirve como capa extra frente al XSS
 */
const jsonGlobal = express.json({ limit: '1mb' });
app.use((req, res, next) => {
  if (
    req.path === '/api/admin/subir-archivo' ||
    req.path === '/api/admin/imagenes' ||
    req.path === '/graphql'
  ) {
    return next();
  }
  return jsonGlobal(req, res, next);
});
app.use(express.urlencoded({ extended: true }));

// Archivos subidos por el panel de administración.
app.use('/uploads', (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});
app.use('/uploads', express.static(config.uploadsDir));

// Sitio web estático
app.use(express.static(path.join(__dirname, 'public')));

// --- GraphQL ----------------------------------------------------------------
let promesaMiddlewareGraphql: Promise<express.RequestHandler> | null = null;

/**
 * Inicia Apollo Server 4 una única vez y devuelve el middleware Express para `/graphql`.
 * Se invoca al arrancar (`src/server.ts`) y también de forma segura en la primera
 * petición HTTP durante los tests de integración con Supertest.
 */
export function inicializarGraphql(): Promise<express.RequestHandler> {
  if (!promesaMiddlewareGraphql) {
    promesaMiddlewareGraphql = (async () => {
      const servidorApollo = crearServidorApollo();
      await servidorApollo.start();
      return expressMiddleware<ContextoGraphQL>(servidorApollo, {
        context: crearContexto,
      });
    })();
  }
  return promesaMiddlewareGraphql;
}

app.use(
  '/graphql',
  express.json({ limit: '100kb' }),
  (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const error = err as { type?: string; status?: number };
    if (error?.type === 'entity.too.large' || error?.status === 413) {
      res.status(413).json({
        errors: [
          {
            message: 'La petición supera el tamaño máximo permitido.',
            extensions: { code: 'PAYLOAD_TOO_LARGE' },
          },
        ],
      });
      return;
    }
    next(err);
  },
  verificarCsrf,
  (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    if (
      req.method === 'GET' &&
      typeof req.query.query === 'string' &&
      /^\s*mutation\b/i.test(req.query.query)
    ) {
      res
        .status(405)
        .setHeader('Allow', 'POST')
        .json({
          errors: [
            {
              message: 'Las mutaciones solo se aceptan mediante POST /graphql.',
              extensions: { code: 'BAD_USER_INPUT' },
            },
          ],
        });
      return;
    }

    inicializarGraphql()
      .then((handler) => handler(req, res, next))
      .catch(next);
  },
);

// --- API --------------------------------------------------------------------
app.get('/api/salud', (req, res) => {
  res.json({ ok: true, servicio: 'cafeteria-origen', hora: new Date().toISOString() });
});

app.get('/api/csrf-token', emitirTokenCsrf);
app.use('/api', verificarCsrf);

app.use('/api/auth', authRoutes);
app.use('/api/productos', productosRoutes);
app.use('/api/pedidos', pedidosRoutes);
app.use('/api/reportes', reportesRoutes);
app.use('/api/comentarios', comentariosRoutes);
app.use('/api/admin/imagenes', imagenesRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/_diagnostico', debugRoutes);

app.use('/api', rutaNoEncontrada);

app.use(manejadorErrores);

export default app;
