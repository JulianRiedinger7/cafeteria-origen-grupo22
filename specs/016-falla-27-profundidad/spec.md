# Spec 016 — Falla 27: Límite de profundidad en consultas GraphQL (máx. 6)

- **Rama:** `fix/falla-27-profundidad`
- **Responsable:** Integrante 3 (Clara)
- **Revisor:** Integrante 2
- **Estado:** Implementada

## 1. Resumen y objetivo

Corregir la **Falla 27** (*Consultas profundas*, OWASP API4:2023): sin un límite de profundidad, el esquema cíclico `Pedido.mesa` ↔ `Mesa.pedidos` permite construir consultas anidadas arbitrariamente profundas (`pedido { mesa { pedidos { mesa { pedidos { mesa { pedidos { id } } } } } } }`) que multiplican resolvers y consultas SQL hasta agotar recursos del servidor y la base de datos.

Se agrega una regla de validación AST con `graphql-depth-limit` configurada con profundidad máxima **`6`** en `src/graphql/seguridad.ts`, registrada en `obtenerReglasValidacion()`, y normalizada en `crearFormateadorError()` con `extensions.code = "BAD_USER_INPUT"` y mensaje claro en castellano.

## 2. Fragmento de esquema SDL

No requiere cambios en `src/graphql/schema.graphql`. Aprovecha la relación cíclica existente `Pedido.mesa` ↔ `Mesa.pedidos` para verificar el bloqueo.

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Rechazo de consultas con profundidad mayor a 6 antes de ejecutar resolvers):**
  - Dado el servidor GraphQL configurado con `obtenerReglasValidacion()`, cuando un cliente envía por `POST /graphql` una consulta anidada de profundidad **7 o superior** (por ejemplo `pedido(id: "1") { mesa { pedidos { mesa { pedidos { mesa { pedidos { id } } } } } } }`), entonces la validación AST la rechaza con HTTP `400`, `extensions.code = "BAD_USER_INPUT"`, mensaje `"La consulta supera la profundidad máxima permitida (6)."` y **sin ejecutar ningún resolver ni consulta SQL**.
- **CA-2 (Bloqueo también cuando la profundidad se alcanza mediante fragmentos):**
  - Dado una consulta que intenta ocultar la profundidad > 6 usando fragmentos nombrados o *inline*, cuando se envía a `POST /graphql`, entonces `graphql-depth-limit` expande los fragmentos y la rechaza con HTTP `400` y `extensions.code = "BAD_USER_INPUT"`.
- **CA-3 (No regresión en consultas válidas de profundidad ≤ 6):**
  - Dado una consulta válida de profundidad ≤ 6 (por ejemplo `pedido(id: $id) { id mesa { id numero } items { cantidad subtotal producto { id nombre precio } } }` o profundidad exacta 6 en `pedido -> mesa -> pedidos -> mesa -> pedidos -> mesa { id }`), cuando se envía a `POST /graphql`, entonces responde HTTP `200` sin errores de profundidad.

## 4. Casos de error

| Escenario | HTTP / `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| Profundidad > 6 (directa o con fragmentos) | HTTP `400` / `BAD_USER_INPUT` | `"La consulta supera la profundidad máxima permitida (6)."` |

## 5. Seguridad y consideraciones

- **Validación previa a la ejecución (`validationRules`):** la consulta se rechaza en la fase de validación AST de GraphQL, antes de invocar resolvers o tocar PostgreSQL.
- **Sin `any` en TypeScript:** `@types/graphql-depth-limit` tipa `depthLimit` como `ValidationRule`.
- **Documentación:** al cerrar la falla, se completará su sección en `SEGURIDAD-GRAPHQL.md`.
