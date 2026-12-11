# Spec 013 — Falla 31: Mensajes que filtran el esquema y sugerencias en producción

- **Rama:** `fix/falla-31-sugerencias`
- **Responsable:** Integrante 1 (Julián)
- **Revisor:** Equipo (revisión en PR hacia `dev`)
- **Estado:** Borrador (pendiente de aprobación antes de implementar)

## 1. Resumen y objetivo

Corregir la **Falla 31 de seguridad en GraphQL** (*Mensajes que filtran el esquema / sugerencias "Did you mean...?" en producción*, OWASP API9:2023 / A05:2021 Security Misconfiguration):

1. Desactivar las sugerencias automáticas del motor GraphQL en producción mediante `hideSchemaDetailsFromClientErrors: true` y `ApolloServerPluginDisableSuggestions()` en `crearServidorApollo()` (`src/graphql/servidor.ts`).
2. Sanitizar en `crearFormateadorError({ produccion })` (`src/graphql/seguridad.ts`) los errores de validación, sintaxis y resolución generados por GraphQL en producción para responder siempre en castellano con `"La consulta GraphQL no es válida."` (`extensions.code = "BAD_USER_INPUT"`), sin exponer sugerencias (`"Did you mean ...?"`), nombres de campos/argumentos/tipos/enums ni reflejar entrada del cliente — preservando los mensajes controlados de nuestras propias reglas (Falla 25 introspección, Falla 26 alias/login) y de resolvers/Zod.
3. Cubrir el vector adicional que `ApolloServerPluginDisableSuggestions()` **no intercepta por sí solo**: los errores de **coerción de variables** (`Variable "$r" got invalid value ... Did you mean the enum value "ADMIN"?`), sanitizándolos en producción como `"Los parámetros enviados en la operación no son válidos."` (`extensions.code = "BAD_USER_INPUT"`).
4. Mantener las sugerencias y el detalle de errores de validación habilitados en `development` y `test` para conservar una buena experiencia de desarrollo local.

### Observación previa en `localhost` (antes de corregir)

Se levantó el servidor actual en `localhost` con `NODE_ENV=production` (ya con la Falla 25 corregida, es decir, con introspección `__schema`/`__type` deshabilitada) y se enviaron 6 peticiones `POST /graphql` con errores tipográficos deliberados:

1. **Typo en campo de `Query` (`query TypoCampo { usuarioss { id } }`):**
   - HTTP `400` → `"Cannot query field \"usuarioss\" on type \"Query\". Did you mean \"usuarios\"?"` (**revela la query administrativa `usuarios` aun sin introspección**).
2. **Typo en mutación administrativa (`mutation TypoMutacion { cambiarRo(usuarioId: "1", rol: ADMIN) { id } }`):**
   - HTTP `400` → `"Cannot query field \"cambiarRo\" on type \"Mutation\". Did you mean \"cambiarRol\"?"` (**revela la mutación `cambiarRol`**).
3. **Typo en argumento (`mutation TypoArgumento { probarConexion(hostt: "127.0.0.1") }`):**
   - HTTP `400` → devuelve dos errores: `"Unknown argument \"hostt\" on field \"Mutation.probarConexion\". Did you mean \"host\"?"` y `"Field \"probarConexion\" argument \"host\" of type \"String!\" is required, but it was not provided."` (**revela el argumento obligatorio `host` y su tipo `String!`**).
4. **Typo en nombre de tipo (`query TypoTipo { ... on Usuari { id } }`):**
   - HTTP `400` → `"Unknown type \"Usuari\". Did you mean \"Usuario\"?"` (**revela el tipo `Usuario`**).
5. **Typo en valor de enum literal (`mutation TypoEnumLiteral { cambiarRol(usuarioId: "1", rol: ADMINN) { id } }`):**
   - HTTP `400` → `"Value \"ADMINN\" does not exist in \"Rol\" enum. Did you mean the enum value \"ADMIN\"?"` (**revela el enum `Rol` y el valor `ADMIN`**).
6. **Typo en valor de enum vía `variables` (`mutation ($r: Rol!) { cambiarRol(usuarioId: "1", rol: $r) { id } }` con `variables: { r: "ADMINN" }`):**
   - HTTP `200` → `"Variable \"$r\" got invalid value \"ADMINN\"; Value \"ADMINN\" does not exist in \"Rol\" enum. Did you mean the enum value \"ADMIN\"?"` (**ocurre en coerción de variables posterior a validación, por lo que `ApolloServerPluginDisableSuggestions()` solo no lo bloquea**).

## 2. Fragmento de esquema SDL

Esta falla endurece el manejo de errores y plugins de Apollo Server; **no modifica `src/graphql/schema.graphql`**.

```graphql
# Sin cambios en src/graphql/schema.graphql.
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test en `tests/seguridad-graphql.test.ts` (ejecutado por `npm run test:seguridad`) cuyo nombre referencia el código `CA-X`.

- **CA-1 (Errores de validación GraphQL en producción no filtran sugerencias ni detalles del esquema):**
  - Dado el servidor GraphQL en producción (`NODE_ENV=production` o `{ produccion: true }`), cuando un cliente envía operaciones con errores tipográficos en campos de `Query` (`usuarioss`), mutaciones (`cambiarRo`), argumentos (`probarConexion(hostt: "127.0.0.1")`), tipos (`... on Usuari`) o valores literales de enum (`rol: ADMINN`), entonces responde HTTP `400` con `extensions.code = "BAD_USER_INPUT"` y el mensaje genérico en castellano `"La consulta GraphQL no es válida."`, sin contener `"Did you mean"`, sin exponer nombres reales del esquema (`usuarios`, `cambiarRol`, `host`, `String!`, `Usuario`, `ADMIN`, `Rol`) y sin reflejar la entrada enviada por el cliente.
- **CA-2 (Errores controlados de seguridad y dominio conservan su mensaje en producción):**
  - Dado el servidor GraphQL en producción, cuando se dispara una regla propia controlada (introspección de Falla 25, límite de >5 alias o múltiples `login` de Falla 26) o un error de validación Zod / autorización en un resolver (por ejemplo `login` con usuario vacío o `usuarios` sin sesión), entonces conserva su mensaje claro en castellano y su `extensions.code` (`BAD_USER_INPUT`, `UNAUTHENTICATED`, `FORBIDDEN`, etc.).
- **CA-3 (Errores de coerción de variables en producción tampoco filtran sugerencias ni el esquema):**
  - Dado el servidor GraphQL en producción, cuando un cliente envía una operación parametrizada con variables inválidas que provocan coerción fallida (por ejemplo `mutation ($r: Rol!) { cambiarRol(usuarioId: "1", rol: $r) { id } }` con `variables: { r: "ADMINN" }`), entonces responde con `extensions.code = "BAD_USER_INPUT"` y el mensaje genérico en castellano `"Los parámetros enviados en la operación no son válidos."`, sin contener `"Did you mean"`, sin revelar `"ADMIN"` ni `"Rol"` y sin reflejar `"ADMINN"`.
- **CA-4 (Entorno de desarrollo/test conserva sugerencias útiles para depuración):**
  - Dado `crearServidorApollo({ produccion: false })` (desarrollo/test), cuando un cliente consulta `query TypoCampo { usuarioss { id } }`, entonces responde HTTP `400` con `extensions.code = "BAD_USER_INPUT"` conservando la sugerencia del motor (`Did you mean "usuarios"?`) para facilitar el desarrollo local.

## 4. Casos de error

| Escenario | HTTP / `extensions.code` | Mensaje esperado en producción (castellano) |
|---|---|---|
| Campo / mutación / tipo / argumento / enum literal inválido | `400` / `BAD_USER_INPUT` | `"La consulta GraphQL no es válida."` |
| Error de coerción en `variables` (ej. enum inválido) | `200` / `BAD_USER_INPUT` | `"Los parámetros enviados en la operación no son válidos."` |
| Introspección en producción (Falla 25) | `400` / `BAD_USER_INPUT` | `"La introspección de GraphQL está deshabilitada en este entorno."` |
| Exceso de alias o múltiples `login` (Falla 26) | `400` / `BAD_USER_INPUT` | `"La operación supera el máximo permitido de 5 alias."` / `"Solo se permite un intento de inicio de sesión por operación."` |
| Error Zod / dominio en resolver | `200` / `BAD_USER_INPUT` | Mensaje específico en castellano de la regla Zod |

## 5. Seguridad y consideraciones

- **Defensa en profundidad (Falla 31):** combinar `hideSchemaDetailsFromClientErrors: true` + `ApolloServerPluginDisableSuggestions()` (elimina sugerencias en validación) con `crearFormateadorError({ produccion })` (elimina fugas residuales de esquema, tipos obligatorios, reflejo de entrada y coerción de variables).
- **Complemento directo de Falla 25:** sin Falla 31, un atacante puede reconstruir el esquema completo por fuerza bruta de nombres usando herramientas como *Clairvoyance* aun con introspección deshabilitada.
- **Sin `any` ni regresiones:** `formatearError` mantiene compatibilidad total con los tests unitarios existentes y `npm run check:security` sigue en 37/37.
