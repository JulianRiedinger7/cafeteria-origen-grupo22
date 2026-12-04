# Plan técnico 001 — Endpoint GraphQL único y helpers base de seguridad

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/graphql/schema.graphql` — esquema SDL inicial (`type Query { salud: String! }`).
- `src/graphql/generados/resolvers-types.ts` — generado automáticamente con `npm run codegen`.
- `src/graphql/loaders.ts` — interfaz `Loaders` y fábrica `crearLoaders()` por petición.
- `src/graphql/contexto.ts` — interfaz `ContextoGraphQL` y `crearContexto({ req, res })` leyendo `obtenerSesion(req)` de `src/middleware/sesion.ts`.
- `src/graphql/seguridad.ts` — tipo `CodigoErrorGraphQL`, fábricas de `GraphQLError`, `validarConZod`, `exigirSesion`, `exigirRol`, `formatearError`, `esProduccion` y `obtenerReglasValidacion`.
- `src/graphql/resolvers/query.resolver.ts` — resolver tipado de `Query.salud`.
- `src/graphql/resolvers/index.ts` — composición raíz de `resolvers: Resolvers`.
- `src/graphql/servidor.ts` — `cargarTypeDefs()` y fábrica `crearServidorApollo()`.
- `tests/unit/seguridad-graphql.test.ts` — tests unitarios (`CA-6`, `CA-7`, `CA-8`).
- `tests/resolvers/salud.resolver.test.ts` — tests de resolver con `server.executeOperation` (`CA-4`).
- `tests/integracion/graphql-endpoint.test.ts` — tests HTTP con Supertest sobre `POST /graphql`, `GET /graphql`, CSRF y contexto (`CA-1`, `CA-2`, `CA-3`, `CA-5`, `CA-9`).

### Archivos modificados
- `src/app.ts` — excluir `/graphql` del `jsonGlobal` y montar `/graphql` con su propio `express.json` + `expressMiddleware<ContextoGraphQL>` inicializado de forma segura (`inicializarGraphql()`).
- `src/server.ts` — invocar `await inicializarGraphql()` al arrancar el servidor antes de `app.listen(...)`.

## 2. Diseño detallado

### Esquema y generación de tipos
- `codegen.ts` ya apunta a `src/graphql/schema.graphql` y genera `src/graphql/generados/resolvers-types.ts` enlazado a `ContextoGraphQL`.
- Todos los resolvers se tipan con `Resolvers` / `Pick<Resolvers, 'Query'>` sin usar `any`.

### Contexto y Loaders
- `ContextoGraphQL` contiene `{ usuario: UsuarioSesion | null; req?: Request; res?: Response; loaders: Loaders }`.
- `req` y `res` son opcionales para permitir construir contextos sintéticos simples en tests de resolvers (`server.executeOperation`) sin mockear Express.
- En HTTP real (`crearContexto`), `obtenerSesion(req)` lee la cookie `sid` existente del TP4 y `crearLoaders()` instancia un contenedor nuevo por petición.

### Helpers de errores, validación Zod y autorización (`src/graphql/seguridad.ts`)
- `validarConZod<T>(esquema: ZodType<T>, datos: unknown): T` captura `ZodError`, toma `err.issues[0]?.message` y lanza `errorEntradaInvalida(...)` (`BAD_USER_INPUT`).
- `exigirSesion(contexto)` valida `contexto.usuario !== null` o lanza `UNAUTHENTICATED`.
- `exigirRol(contexto, rolesPermitidos)` llama a `exigirSesion` y valida inclusión en la lista blanca o lanza `FORBIDDEN`.
- `formatearError(errorFormateado, _errorOriginal)`:
  - Si `extensions.code` está en los 5 códigos esperados (`BAD_USER_INPUT`, `NOT_FOUND`, `UNAUTHENTICATED`, `FORBIDDEN`, `TOO_MANY_REQUESTS`), devuelve `{ message, path, extensions: { code } }` sin `stacktrace`.
  - Si es un error de parseo/validación GraphQL del cliente (`GRAPHQL_PARSE_FAILED`, `GRAPHQL_VALIDATION_FAILED`, `BAD_REQUEST`, `OPERATION_RESOLUTION_FAILURE`), devuelve `extensions: { code: 'BAD_USER_INPUT' }` sin `stacktrace`.
  - Cualquier otro error devuelve `{ message: 'Error interno del servidor.', path, extensions: { code: 'INTERNAL_SERVER_ERROR' } }`.

### Montaje en Express (`src/app.ts`)
- Como `ApolloServer.start()` es asíncrono y los tests de Supertest importan `app` directamente, `inicializarGraphql()` cachea la promesa de arranque una sola vez.
- `src/server.ts` llama a `await inicializarGraphql()` al inicio para fallar rápido si hubiese error de esquema en arranque.
- `/graphql` queda fuera de `app.use('/api', verificarCsrf)` porque usa `csrfPrevention: true` propio de Apollo Server 4 + cookie `SameSite: 'lax'`.

## 3. Riesgos de seguridad cubiertos / delegados

- **Cubiertos en 001:** CSRF en `/graphql` (`csrfPrevention: true`), ocultamiento de stack traces/SQL (`formatearError` + `includeStacktraceInErrorResponses: false`), rechazo de mutaciones por `GET`, base de autorización por resolver/campo (`exigirRol`), aislamiento de DataLoaders por request.
- **Delegados a sus propias specs (fallas 25–32):** introspección en producción (25), límite de alias y rate limit por intento de login (26), profundidad máx. 6 (27), costo/paginación (28), política explícita de batching (29), autorización en campos anidados como `Mesa.pedidos` (30), supresión de sugerencias en producción (31) y límite estricto de tamaño de body en `/graphql` (32).
