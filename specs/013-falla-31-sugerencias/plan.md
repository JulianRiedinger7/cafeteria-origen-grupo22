# Plan técnico 013 — Falla 31: Mensajes que filtran el esquema y sugerencias en producción

## 1. Archivos a crear o modificar

### Archivos modificados
- `src/graphql/seguridad.ts` — agregar `crearFormateadorError(opciones?: OpcionesFormateadorError)`, `eliminarSugerenciasEsquema(mensaje: string)`, etiquetar con `esErrorControlado: true` los `GraphQLError` emitidos por nuestras propias reglas de validación (`crearReglaLimiteAlias`), sanitizar errores de validación/sintaxis (`CODIGOS_GRAPHQL_CLIENTE`) y de coerción de variables (`BAD_USER_INPUT` con `Variable "$..." got invalid value` o sugerencias `"Did you mean..."`) cuando `produccion === true`, y exportar `formatearError = crearFormateadorError()`.
- `src/graphql/servidor.ts` — importar `ApolloServerPluginDisableSuggestions` desde `@apollo/server/plugin/disableSuggestions`, configurar `hideSchemaDetailsFromClientErrors: produccion`, registrar `ApolloServerPluginDisableSuggestions()` en `plugins` cuando `produccion === true` y pasar `formatError: crearFormateadorError({ produccion })`.
- `tests/seguridad-graphql.test.ts` — agregar la suite de **Falla 31** cubriendo `CA-1`, `CA-2`, `CA-3` y `CA-4` (ejecutada por `npm run test:seguridad`).
- `SEGURIDAD-GRAPHQL.md` — completar la sección de la **Falla 31**.

## 2. Diseño detallado

### `src/graphql/seguridad.ts`
- **Constantes y expresiones regulares (sin estado global `/g` en `.test()`):**
  - `MENSAJE_CONSULTA_INVALIDA = 'La consulta GraphQL no es válida.'`
  - `MENSAJE_VARIABLES_INVALIDAS = 'Los parámetros enviados en la operación no son válidos.'`
  - `PATRON_COERCION_VARIABLE = /^Variable "\$[^"]+" got invalid value\b/`
  - `PATRON_SUGERENCIA_ESQUEMA = /(?:,?\s*did you mean to use\b[^?]*\?|\s*Did you mean\b[^?]*\?|\s*¿Quisiste decir\b[^?]*\?)/i`
- **`eliminarSugerenciasEsquema(mensaje: string): string`:** remueve cualquier ocurrencia de `PATRON_SUGERENCIA_ESQUEMA` de forma global y recorta espacios.
- **`crearReglaLimiteAlias()`:** agrega `esErrorControlado: true` en `extensions` (además de `code: 'BAD_USER_INPUT'`), de modo que `crearFormateadorError` distinga nuestras reglas de seguridad propias (que devuelven mensajes controlados en castellano) de los errores internos de validación de `graphql-js`.
- **`crearFormateadorError(opciones?: OpcionesFormateadorError)`:**
  - Resuelve `const produccion = opciones.produccion ?? esProduccion();`.
  - En la rama `CODIGOS_ESPERADOS.has(codigo)`:
    - Si `produccion && codigo === 'BAD_USER_INPUT'` y el mensaje coincide con `PATRON_COERCION_VARIABLE` o `PATRON_SUGERENCIA_ESQUEMA`, devuelve `{ message: MENSAJE_VARIABLES_INVALIDAS, ...(path), extensions: { code: 'BAD_USER_INPUT' } }`.
    - En caso contrario conserva el mensaje controlado en castellano y `extensions: { code: codigo }`.
  - En la rama `CODIGOS_GRAPHQL_CLIENTE.has(codigo)`:
    - `validationErrorCode === 'INTROSPECTION_DISABLED'` → mensaje seguro de Falla 25.
    - `esErrorControlado === true` → conserva mensaje controlado en castellano (sin exponer el flag `esErrorControlado` en `extensions`).
    - Si `produccion` es `true` → devuelve `{ message: MENSAJE_CONSULTA_INVALIDA, ...(path), extensions: { code: 'BAD_USER_INPUT' } }`.
    - Si `produccion` es `false` → conserva el detalle completo del error (incluyendo `"Did you mean..."`) para depuración local.
  - En cualquier otro código → `'Error interno del servidor.'` con `INTERNAL_SERVER_ERROR`.
- **`export const formatearError = crearFormateadorError();`** para mantener compatibilidad total con `tests/unit/seguridad-graphql.test.ts`.

### `src/graphql/servidor.ts`
- Cuando `produccion === true`:
  - `hideSchemaDetailsFromClientErrors: true`
  - `plugins: [ApolloServerPluginLandingPageDisabled(), ApolloServerPluginDisableSuggestions()]`
  - `formatError: crearFormateadorError({ produccion })`
- Cuando `produccion === false`:
  - `hideSchemaDetailsFromClientErrors: false`
  - `plugins: []`
  - `formatError: crearFormateadorError({ produccion })`

### Riesgos de seguridad cubiertos
- **Falla 31 (validación):** impide reconstrucción del esquema por fuerza bruta de nombres (campos, mutaciones, argumentos, tipos y valores de enum) mediante mensajes de error o sugerencias `"Did you mean..."`.
- **Falla 31 (coerción de variables):** cierra la brecha que deja `ApolloServerPluginDisableSuggestions()` por sí solo al no cubrir errores de `getVariableValues` / `coerceInputValue`.
- **Falla 5 / 22 TP4:** evita reflejar entrada del cliente y detalles de tipos internos en mensajes de error de producción.
