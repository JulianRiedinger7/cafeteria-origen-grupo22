# Spec 001 — Endpoint GraphQL único y helpers base de seguridad

- **Rama:** `feat/001-endpoint-graphql`
- **Responsable:** Integrante 1
- **Revisor:** _<Integrante 2 o Integrante 3>_
- **Estado:** Aprobada para implementación incremental (TDD)

## 1. Resumen y objetivo

Montar el servidor **Apollo Server 4** (`@apollo/server` + `expressMiddleware`) sobre la aplicación Express existente en el endpoint único **`POST /graphql`** (Funcionalidad 1 del TP Final), estableciendo la arquitectura base tipada con GraphQL Code Generator (`src/graphql/`) y los helpers centrales que reutilizarán todas las funcionalidades siguientes:

- Contexto por petición (`contexto.ts`) conectado a la sesión por cookie `sid` del TP4 y con DataLoaders frescos por request (`loaders.ts`).
- Validación de entradas con Zod → `BAD_USER_INPUT` (`seguridad.ts`).
- Control de autenticación y roles por resolver (`exigirSesion` y `exigirRol`).
- Formateo seguro de errores (`formatearError`) que respeta los 5 códigos esperados en `extensions.code` y oculta stack traces y detalles internos en `INTERNAL_SERVER_ERROR`.
- Protección `csrfPrevention: true` y rechazo de mutaciones por `GET`.

Las rutas REST existentes y `GET /api/salud` se mantienen operativas en esta iteración para no romper el sistema ni la batería del TP4 mientras se migran las funcionalidades 2 a 10 y el frontend.

## 2. Fragmento de esquema SDL

Se crea `src/graphql/schema.graphql` como única fuente de verdad del esquema:

```graphql
# =============================================================================
# Esquema GraphQL — Cafetería Origen (única fuente de verdad)
# =============================================================================

type Query {
  """Verifica que el endpoint GraphQL esté operativo."""
  salud: String!
}
```

> Las funcionalidades siguientes (002 en adelante) irán agregando aquí sus `enum`, `type`, `input`, `Query` y `Mutation` y regenerando `src/graphql/generados/resolvers-types.ts` mediante `npm run codegen`.

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Endpoint `POST /graphql` operativo):** Dado el servidor Express con Apollo Server 4 montado, cuando un cliente envía `POST /graphql` con `Content-Type: application/json` y la operación nombrada `query Salud { salud }`, entonces responde HTTP `200` con `{ data: { salud: "ok" } }` y sin `errors`.
- **CA-2 (Mutaciones rechazadas por `GET`):** Dado el endpoint `/graphql`, cuando un cliente intenta enviar una operación de tipo `mutation` mediante `GET /graphql` (incluso incluyendo la cabecera `Apollo-Require-Preflight: true`), entonces el servidor rechaza la petición con HTTP `405` sin ejecutar la operación.
- **CA-3 (Protección CSRF en `/graphql` — Falla 8 TP4):** Dado `csrfPrevention: true` en Apollo Server 4, cuando un cliente envía `GET /graphql?query={salud}` sin cabecera de preflight (`Apollo-Require-Preflight` ni `X-Apollo-Operation-Name`) ni `Content-Type: application/json`, entonces el servidor rechaza la petición con HTTP `400`.
- **CA-4 (Ejecución aislada de resolvers con `server.executeOperation`):** Dado `crearServidorApollo()` y un `ContextoGraphQL`, cuando se ejecuta `server.executeOperation({ query: 'query Salud { salud }' }, { contextValue })`, entonces devuelve `data: { salud: "ok" }` y sin `errors`.
- **CA-5 (Contexto HTTP con sesión `sid` y DataLoaders por petición):** Dado `crearContexto({ req, res })`:
  - cuando la petición no trae cookie `sid` válida, entonces `contexto.usuario` es `null`;
  - cuando la petición trae una cookie `sid` de una sesión activa creada con `middleware/sesion.ts`, entonces `contexto.usuario` corresponde al usuario de esa sesión;
  - cuando se invoca `crearContexto` en dos peticiones distintas, entonces devuelve instancias distintas de `loaders` (nunca compartidas globalmente).
- **CA-6 (Validación con Zod → `BAD_USER_INPUT`):** Dado el helper `validarConZod(esquema, datos)`, cuando los datos no cumplen el esquema Zod, entonces lanza un `GraphQLError` con `extensions.code = "BAD_USER_INPUT"` y el mensaje legible en castellano definido en la regla (nunca `INTERNAL_SERVER_ERROR`).
- **CA-7 (Control de sesión y roles — `exigirSesion` y `exigirRol`):** Dado un `ContextoGraphQL`:
  - cuando `contexto.usuario` es `null`, entonces `exigirSesion` y `exigirRol` lanzan `GraphQLError` con `extensions.code = "UNAUTHENTICATED"`;
  - cuando el usuario está autenticado pero su rol no está en la lista blanca permitida (ej. `cliente` accediendo a una operación de `admin`), entonces `exigirRol` lanza `GraphQLError` con `extensions.code = "FORBIDDEN"`;
  - cuando el usuario tiene un rol permitido, entonces `exigirRol` devuelve el `UsuarioSesion`.
- **CA-8 (`formatearError` protege información interna y preserva códigos esperados):** Dado `formatearError`:
  - cuando recibe un error con `extensions.code` en `{ BAD_USER_INPUT, NOT_FOUND, UNAUTHENTICATED, FORBIDDEN, TOO_MANY_REQUESTS }`, entonces conserva el `message` en castellano, `path` y `extensions.code`, removiendo cualquier `stacktrace`;
  - cuando recibe un error inesperado (por ejemplo una falla SQL o excepción no controlada con `stacktrace`), entonces devuelve `extensions.code = "INTERNAL_SERVER_ERROR"` y el mensaje genérico `"Error interno del servidor."`, sin incluir `stacktrace`, rutas internas ni SQL.
- **CA-9 (Compatibilidad con `/api/salud` y suite existente):** Dado el servidor con `/graphql` montado, cuando se solicita `GET /api/salud`, entonces continúa respondiendo HTTP `200` con `{ ok: true, servicio: "cafeteria-origen" }` y toda la batería existente (`npm test`, `npm run test:seguridad`, `npm run check:security`) sigue pasando en verde.

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| Entrada rechazada por Zod | `BAD_USER_INPUT` | Mensaje de la regla Zod incumplida (o `"Los datos enviados no son válidos."`) |
| Recurso inexistente (helper base) | `NOT_FOUND` | Mensaje específico del recurso |
| Operación sin sesión activa | `UNAUTHENTICATED` | `"Necesitás iniciar sesión para realizar esta operación."` |
| Usuario autenticado sin rol permitido | `FORBIDDEN` | `"No tenés permisos suficientes para realizar esta operación."` |
| Exceso de intentos / costo (helper base) | `TOO_MANY_REQUESTS` | `"Demasiados intentos. Esperá unos minutos antes de volver a intentar."` |
| Error no previsto / SQL / excepción interna | `INTERNAL_SERVER_ERROR` | `"Error interno del servidor."` (sin stack trace ni SQL) |

## 5. Seguridad y consideraciones

- **Sin `any` en TypeScript:** los tipos de resolvers se generan automáticamente con `npm run codegen` a partir de `src/graphql/schema.graphql`.
- **CSRF (Falla 8 TP4):** `csrfPrevention: true` habilitado desde el primer día en Apollo Server 4.
- **Exposición de información (Falla 22 TP4):** `includeStacktraceInErrorResponses: false` y `formatearError` sanitizando errores no previstos.
- **Aislamiento de caché (N+1 / Falla 30):** `crearLoaders()` se instancia una vez por request dentro de `crearContexto()`.
- **Fallas nuevas (25 a 32):** esta spec deja los puntos de extensión limpios (`obtenerReglasValidacion()`, `express.json` propio para `/graphql`, opciones en `crearServidorApollo()`) **sin** adelantar todavía las correcciones específicas de fallas 25–32, que se observarán en `localhost` y resolverán cada una en su propia spec SDD → TDD.
