# Plan técnico 011 — Falla 25: Introspección y landing page abiertas en producción

## 1. Archivos a crear o modificar

### Archivos nuevos
- `tests/seguridad-graphql.test.ts` — batería de seguridad GraphQL ejecutada automáticamente por `npm run test:seguridad` (`vitest.seguridad.config.mts` incluye `tests/seguridad*.test.ts`), cubriendo `CA-1` a `CA-4` tanto con `server.executeOperation` como con peticiones HTTP reales vía Supertest sobre Express + `expressMiddleware`.

### Archivos modificados
- `src/graphql/seguridad.ts` — evaluar `esProduccion()` dinámicamente desde `process.env.NODE_ENV` (con parámetro opcional) y sanitizar el error de validación `INTROSPECTION_DISABLED` en `formatearError()` devolviendo `extensions.code = "BAD_USER_INPUT"` y el mensaje en castellano `"La introspección de GraphQL está deshabilitada en este entorno."`.
- `src/graphql/servidor.ts` — definir `export interface OpcionesServidorApollo { produccion?: boolean }`, calcular `const produccion = opciones.produccion ?? esProduccion()`, configurar explícitamente `nodeEnv`, `introspection: !produccion` y `plugins: produccion ? [ApolloServerPluginLandingPageDisabled()] : []` (importado desde `@apollo/server/plugin/disabled`).
- `SEGURIDAD-GRAPHQL.md` — completar la sección de la **Falla 25** (qué es, cómo se observó en `localhost`, cómo se corrigió, qué test la cubre y qué cambiaría en un proyecto real).

## 2. Diseño detallado

### `src/graphql/seguridad.ts`
- **`esProduccion(nodeEnv?: string): boolean`:**
  - Evalúa `(nodeEnv ?? process.env.NODE_ENV) === 'production'` en tiempo de ejecución en lugar de leer la copia estática `config.nodeEnv` capturada al importar el módulo.
  - Elimina la importación innecesaria de `config` si deja de usarse en `seguridad.ts`.
- **`formatearError(errorFormateado, errorOriginal)`:**
  - Dentro de la rama `CODIGOS_GRAPHQL_CLIENTE.has(codigo)`, inspeccionar `errorFormateado.extensions?.validationErrorCode`.
  - Cuando vale `'INTROSPECTION_DISABLED'`, devolver un `GraphQLFormattedError` con:
    - `message: 'La introspección de GraphQL está deshabilitada en este entorno.'`
    - `locations` y `path` si están presentes
    - `extensions: { code: 'BAD_USER_INPUT' }` (sin `validationErrorCode` ni `stacktrace`).

### `src/graphql/servidor.ts`
- Exportar `export interface OpcionesServidorApollo { produccion?: boolean; }`.
- En `crearServidorApollo(opciones: OpcionesServidorApollo = {}): ApolloServer<ContextoGraphQL>`:
  - `const produccion = opciones.produccion ?? esProduccion();`
  - `const plugins: ApolloServerPlugin<ContextoGraphQL>[] = produccion ? [ApolloServerPluginLandingPageDisabled()] : [];`
  - Configurar explícitamente:
    - `nodeEnv: produccion ? 'production' : (process.env.NODE_ENV || 'development')`
    - `introspection: !produccion`
    - `plugins`
    - manteniendo `formatError: formatearError`, `validationRules: obtenerReglasValidacion()`, `csrfPrevention: true`, `includeStacktraceInErrorResponses: false`.
- **Tipado estricto sin `any`:** usar `ApolloServerPlugin<ContextoGraphQL>` importado desde `@apollo/server` y `ApolloServerPluginLandingPageDisabled` desde `@apollo/server/plugin/disabled`.

### Estrategia de pruebas (`tests/seguridad-graphql.test.ts`)
- Helper local `crearAppGraphqlDePrueba(opciones?)` que crea un servidor Express mínimo con `express.json()` + `expressMiddleware(servidorApollo, { context: crearContexto })` y devuelve `{ app, servidor }` para poder cerrar el servidor con `await servidor.stop()` en `afterEach`/`afterAll` sin dejar handles abiertos.
- Al probar cambios en `process.env.NODE_ENV`, restaurar siempre el valor original en un bloque `try / finally` para no contaminar otros tests.
- Verificar compatibilidad total con `npm test` (Vitest funcional), `npm run test:seguridad` (Vitest seguridad), `npm run typecheck`, `npm run codegen` y `npm run check:security` (37/37).

### Riesgos de seguridad cubiertos
- **Falla 25:** bloquea enumeración completa del esquema (`__schema`, `__type`, incluso vía alias, fragmentos o `GET`) en producción y elimina la *landing page* / Sandbox / Playground en `GET /graphql`.
- **Falla 22 (sin fuga de detalles internos):** evita que el mensaje de error de introspección revele `"Apollo Server"` ni sugerencias de configuración interna.
- **Sin impacto en TP4:** no modifica rutas REST ni middlewares del TP4; `scripts/check-security.ts` permanece en 37/37.
