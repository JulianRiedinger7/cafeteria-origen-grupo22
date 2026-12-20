# Plan técnico 014 — Falla 29: Batching de operaciones sin límite explícito

## 1. Archivos a crear o modificar

### Archivos modificados
- `src/graphql/servidor.ts` — agregar `allowBatchedHttpRequests: false` en las opciones de `new ApolloServer<ContextoGraphQL>(...)`; quitar el `TODO (Falla 29)`.
- `src/graphql/seguridad.ts` — en `formatearError()`/`crearFormateadorError()`, detectar el error de batching deshabilitado de Apollo (`Operation batching disabled.` o `extensions.code === 'BAD_USER_INPUT'` con ese mensaje nativo) y devolver mensaje controlado en castellano: `"No se permite enviar múltiples operaciones GraphQL en una misma petición."` con `extensions.code = "BAD_USER_INPUT"`, preservando el patrón de errores controlados (como Falla 25). Marcarlo como error controlado para que el formateador de producción no lo reemplace por el genérico.
- `tests/seguridad-graphql.test.ts` — agregar suite `Falla 29 - batching de operaciones` con CA-1/CA-2/CA-3 usando Supertest contra app Express + `expressMiddleware` (igual patrón Falla 25/31).
- `SEGURIDAD-GRAPHQL.md` — completar la sección Falla 29.

### Archivos de spec
- `specs/014-falla-29-batching/spec.md`, `plan.md`, `tasks.md`.

## 2. Diseño detallado

### `src/graphql/servidor.ts`
- En `crearServidorApollo()` agregar:
  - `allowBatchedHttpRequests: false,`
- Mantener resto de opciones intactas (`csrfPrevention`, `validationRules`, `formatError`, etc.).

### `src/graphql/seguridad.ts`
- Agregar constante:
  - `const MENSAJE_BATCHING_DESHABILITADO = 'No se permite enviar múltiples operaciones GraphQL en una misma petición.';`
- En `formatearError()` (rama de códigos cliente / antes del genérico de producción) detectar el caso de batching:
  - condición: `errorFormateado.message === 'Operation batching disabled.'` (mensaje nativo de Apollo) o mensaje equivalente ya normalizado.
  - devolver `GraphQLFormattedError` con `message: MENSAJE_BATCHING_DESHABILITADO`, `extensions: { code: 'BAD_USER_INPUT' }` y marca de error controlado (`esErrorControlado: true`) para que `crearFormateadorError` no lo sobrescriba con el mensaje genérico.
- Nota: en Apollo 4 el error llega como `BAD_USER_INPUT`; el formateador de producción actualmente lo convierte a genérico ("La consulta GraphQL no es válida."). Hay que interceptarlo antes de esa sanitización genérica.

### Tests (`tests/seguridad-graphql.test.ts`)
- Reutilizar helper `crearAppGraphqlDePrueba`.
- **CA-1 (producción):** `crearServidorApollo({ produccion: true })`, `POST /graphql` con `.send([{query:'query A{salud}'},{query:'query B{__typename}'}])`, header `apollo-require-preflight: true` y `accept: application/json`. Esperar `status 400`, body con `errors[0].extensions.code === 'BAD_USER_INPUT'`, `message === "No se permite enviar múltiples operaciones GraphQL en una misma petición."`, y que el body string no contenga `Operation batching disabled`.
- **CA-2 (dev/test):** `crearServidorApollo({ produccion: false })` o default, mismo batch; esperar mismo mensaje/código.
- **CA-3 (no regresión):** `POST /graphql` con body objeto `{ query: 'query Salud { salud }' }`; esperar `200` y `data.salud === 'ok'`.

### Riesgos / notas
- **Sin cambios de esquema** ni resolvers.
- **Sin `any`**.
- El mensaje nativo se mapea para no filtrar inglés interno; coherente con Falla 25/31.
- No afecta `expressMiddleware` porque la opción está a nivel `ApolloServer`.
