# Spec 011 — Falla 25: Introspección y landing page abiertas en producción

- **Rama:** `fix/falla-25-introspeccion`
- **Responsable:** Integrante 1 (Julián)
- **Revisor:** Equipo (revisión en PR hacia `dev`)
- **Estado:** Borrador (pendiente de aprobación antes de implementar)

## 1. Resumen y objetivo

Corregir la **Falla 25 de seguridad en GraphQL** (*Introspección abierta en producción*, OWASP API9:2023 / A05:2021 Security Misconfiguration):

1. Configurar explícitamente `introspection: !produccion` en `crearServidorApollo()` (`src/graphql/servidor.ts`) evaluando dinámicamente `esProduccion()` sobre `process.env.NODE_ENV === 'production'` (con soporte opcional de sobreescritura tipada para pruebas aisladas).
2. Deshabilitar por completo la *landing page* / Apollo Sandbox / GraphQL Playground en producción mediante `ApolloServerPluginLandingPageDisabled()`, de modo que `GET /graphql` con `Accept: text/html` no sirva HTML interactivo ni filtre versión/tecnología del servidor.
3. Sanitizar el error de validación `INTROSPECTION_DISABLED` en `formatearError()` (`src/graphql/seguridad.ts`) para responder siempre con `extensions.code = "BAD_USER_INPUT"` y un mensaje claro en castellano, sin filtrar `"Apollo Server"` ni instrucciones internas de configuración.

### Observación previa en `localhost` (antes de corregir)

Se levantó el servidor Express + Apollo Server 4 actual en `localhost` y se enviaron peticiones HTTP reales en ambos modos:

1. **En `NODE_ENV=development` (configuración por defecto / `docker-compose.yml`):**
   - `POST /graphql` con `query IntrospeccionEsquema { __schema { queryType { name } mutationType { name } types { name kind } } }` → devolvió **HTTP `200`** con el inventario completo de tipos (`Query`, `Mutation`, `Usuario`, `Rol`, `ReporteOrigen`, etc.) sin autenticación.
   - `POST /graphql` con `query IntrospeccionTipo { __type(name: "Mutation") { name fields { name args { name } } } }` → devolvió **HTTP `200`** exponiendo todas las mutaciones sensibles (`login`, `logout`, `cambiarRol`, `probarConexion`) y el nombre de todos sus argumentos (`usuario`, `contrasena`, `usuarioId`, `rol`, `host`).
   - `GET /graphql` con `Accept: text/html` → devolvió **HTTP `200`** (`text/html`, 3.524 bytes) con el **Apollo Sandbox** embebido.

2. **En `NODE_ENV=production` (antes de corregir):**
   - `GET /graphql` con `Accept: text/html` → devolvió **HTTP `200`** (`text/html`, 2.881 bytes) con la *landing page* por defecto de Apollo (`ApolloServerPluginLandingPageProductionDefault`), incluyendo `<title>Apollo Server</title>`, scripts desde `apollo-server-landing-page.cdn.apollographql.com` y la versión del paquete (`@apollo/server@4.13.0`).
   - `POST /graphql` con `__schema` o `__type` → aunque Apollo bloquea por default implícito, devolvió **HTTP `400`** con el mensaje en inglés que filtra tecnología y pistas de configuración interna:
     `"GraphQL introspection is not allowed by Apollo Server, but the query contained __schema or __type. To enable introspection, pass introspection: true to ApolloServer in production"`.
   - Adicionalmente, `esProduccion()` en `src/graphql/seguridad.ts` leía `config.nodeEnv` (congelado al importar `src/config.ts`), y `src/graphql/servidor.ts` no declaraba explícitamente `introspection` ni `ApolloServerPluginLandingPageDisabled()`.

## 2. Fragmento de esquema SDL

Esta falla es de configuración y endurecimiento del servidor GraphQL; **no agrega ni modifica tipos, queries ni mutations** en `src/graphql/schema.graphql`.

```graphql
# Sin cambios en src/graphql/schema.graphql (solo endurecimiento de Apollo Server y formatearError).
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test en `tests/seguridad-graphql.test.ts` (ejecutado por `npm run test:seguridad`) cuyo nombre referencia el código `CA-X`.

- **CA-1 (Detección dinámica de producción y bloqueo de `__schema` / `__type` con mensaje seguro en castellano):**
  - Dado `esProduccion()` en `src/graphql/seguridad.ts`, cuando `process.env.NODE_ENV` es `'production'`, entonces devuelve `true`; cuando es `'development'` o `'test'`, entonces devuelve `false` (evaluado dinámicamente sin depender del valor congelado al importar `config.ts`).
  - Dado `crearServidorApollo()` inicializado con `NODE_ENV=production`, cuando un cliente envía una consulta con `__schema` (`query IntrospeccionEsquema { __schema { types { name } } }`) o `__type` (`query IntrospeccionTipo { __type(name: "Mutation") { name fields { name } } }`), entonces el servidor rechaza la operación sin devolver `data`, con `extensions.code = "BAD_USER_INPUT"` y el mensaje en castellano `"La introspección de GraphQL está deshabilitada en este entorno."`, sin exponer `"Apollo Server"`, `"introspection: true"` ni nombres internos de configuración.
- **CA-2 (Landing page / Sandbox / Playground deshabilitados en producción):**
  - Dado el endpoint HTTP `/graphql` montado con `crearServidorApollo()` en `NODE_ENV=production`, cuando un cliente solicita `GET /graphql` con cabecera `Accept: text/html`:
    - sin cabecera de preflight, entonces responde HTTP `400` (bloqueo `csrfPrevention`) y `Content-Type` distinto de `text/html`, sin devolver HTML ni referencias a Apollo Sandbox, GraphQL Playground, `"Apollo Server"` ni scripts del CDN de Apollo;
    - enviando `Apollo-Require-Preflight: true`, entonces responde HTTP `406` (*Not Acceptable*, negociación de contenido GraphQL-over-HTTP al no haber landing page HTML) y `Content-Type` distinto de `text/html`, sin devolver HTML ni referencias a `"Apollo Server"` ni scripts del CDN.
- **CA-3 (Evasión por `GET`, alias o fragmentos también bloqueada en producción):**
  - Dado el endpoint HTTP `/graphql` en `NODE_ENV=production`, cuando un cliente intenta consultar introspección mediante `GET /graphql?query={__schema{types{name}}}` con `Apollo-Require-Preflight: true`, o mediante `POST /graphql` ocultando `__schema` o `__type` detrás de alias y fragmentos (`query Evasion { ...F } fragment F on Query { s: __schema { types { name } } }`), entonces el servidor rechaza la operación con HTTP `400`, `extensions.code = "BAD_USER_INPUT"` y el mensaje seguro en castellano, sin devolver datos del esquema.
- **CA-4 (Configuración explícita por entorno y ausencia de regresiones):**
  - Dado `crearServidorApollo({ produccion: true })` (incluso cuando `process.env.NODE_ENV` es `'test'`), cuando un cliente envía una consulta de introspección `__schema`, entonces es rechazada con `BAD_USER_INPUT` y mensaje seguro; cuando envía una operación legítima `query Salud { salud __typename }`, entonces responde HTTP `200` con `{ data: { salud: "ok", __typename: "Query" } }` y sin `errors`.
  - Dado `crearServidorApollo({ produccion: false })` (entorno de desarrollo/test), cuando un cliente consulta `query IntrospeccionDev { __schema { queryType { name } } }`, entonces responde con `{ data: { __schema: { queryType: { name: "Query" } } } }` y sin `errors`.

## 4. Casos de error

| Escenario | HTTP / `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| Consulta con `__schema` en producción | `400` / `BAD_USER_INPUT` | `"La introspección de GraphQL está deshabilitada en este entorno."` |
| Consulta con `__type` en producción | `400` / `BAD_USER_INPUT` | `"La introspección de GraphQL está deshabilitada en este entorno."` |
| Introspección en producción oculta en alias, fragmento o `GET` | `400` / `BAD_USER_INPUT` | `"La introspección de GraphQL está deshabilitada en este entorno."` |
| `GET /graphql` con `Accept: text/html` sin preflight en producción | `400` (sin HTML) | Error de bloqueo CSRF (sin landing page ni Sandbox) |
| `GET /graphql` con `Accept: text/html` + `Apollo-Require-Preflight: true` en producción | `406` (sin HTML) | Error *Not Acceptable* por negociación de contenido (sin landing page ni Sandbox) |

## 5. Seguridad y consideraciones

- **Defensa en profundidad (Falla 25):** no confiar en el comportamiento por defecto de Apollo Server; declarar explícitamente `introspection: !produccion`, `nodeEnv` y `plugins: produccion ? [ApolloServerPluginLandingPageDisabled()] : []`.
- **Sin fuga de información del servidor (Falla 22 / Falla 31):** ocultar el mensaje nativo de `NoIntrospection` de Apollo Server (`"GraphQL introspection is not allowed by Apollo Server..."`) detrás de un mensaje genérico en castellano en `formatearError()`.
- **Compatibilidad con clientes reales:** `__typename` sigue funcionando en producción porque es metadato de tipo requerido por clientes GraphQL y no expone el esquema completo ni las operaciones disponibles.
- **Desarrollo local:** en `NODE_ENV=development` y `NODE_ENV=test` la introspección permanece habilitada para herramientas locales (`npm run codegen`, depuración y tests).
- **Alcance ético:** toda verificación se ejecuta exclusivamente contra `localhost` / instancias en memoria de test.
