# Spec 017 — Falla 28: Límite de costo/complejidad y paginación con `limit` máximo

- **Rama:** `fix/falla-28-costo`
- **Responsable:** Integrante 3 (Clara)
- **Revisor:** Integrante 2
- **Estado:** Implementada

## 1. Resumen y objetivo

Corregir la **Falla 28** (*Consultas costosas*, OWASP API4:2023): incluso respetando la profundidad máxima (Falla 27) y el máximo de alias (Falla 26), un atacante puede combinar múltiples listas anidadas, alias permitidos o solicitar listas sin cota para generar consultas de alto costo computacional/SQL en una sola petición `POST /graphql`.

Se implementan dos controles complementarios:
1. **Límite de costo/complejidad AST (`crearReglaLimiteCosto`):** regla de validación previa a la ejecución en `src/graphql/seguridad.ts` (registrada en `obtenerReglasValidacion()`) que calcula el costo ponderado de la operación expandiendo fragmentos y rechaza cualquier operación cuyo costo supere `MAX_COSTO_OPERACION = 500` con `extensions.code = "TOO_MANY_REQUESTS"` antes de ejecutar resolvers.
2. **Paginación acotada con `limit` máximo en `Query.pedidos` y `Mesa.pedidos`:** argumentos opcionales `limit: Int` (1..50, por defecto 50) y `offset: Int` (≥ 0, por defecto 0) validados con Zod (`BAD_USER_INPUT`) y aplicados con `LIMIT $n OFFSET $m` parametrizados en `src/services/pedidos.service.ts`.

## 2. Fragmento de esquema SDL

Se actualizan `Mesa.pedidos` y `Query.pedidos` en `src/graphql/schema.graphql`:

```graphql
type Mesa {
  id: ID!
  numero: Int!
  pedidos(estado: EstadoPedido, limit: Int, offset: Int): [Pedido!]!
}

extend type Query { # integrado dentro de type Query
  """Lista pedidos filtrando opcionalmente por mesaId y estado, con paginación acotada (solo BARISTA, MOZO, ADMIN)."""
  pedidos(mesaId: Int, estado: EstadoPedido, limit: Int, offset: Int): [Pedido!]!
}
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Rechazo de consultas costosas antes de ejecutar resolvers → `TOO_MANY_REQUESTS`):**
  - Dado el servidor GraphQL con `obtenerReglasValidacion()`, cuando un cliente envía una operación cuyo costo supera `500` (por ejemplo combinando 5 alias permitidos de `pedidos` con `mesa` e `items { producto }` o un `limit` elevado), entonces la validación AST la rechaza con `extensions.code = "TOO_MANY_REQUESTS"` y mensaje `"La consulta supera el costo máximo permitido (500)."` sin invocar resolvers ni consultar la BD.
- **CA-2 (Cálculo de costo también a través de fragmentos nombrados e *inline*):**
  - Dado una consulta costosa que distribuye sus selecciones en fragmentos nombrados o *inline*, cuando se envía a `POST /graphql`, entonces la regla suma el costo efectivo expandido y la rechaza con `TOO_MANY_REQUESTS`.
- **CA-3 (Paginación con `limit` máximo `50` y `offset` en `Query.pedidos`):**
  - Dado pedidos existentes en la base y un usuario autorizado (`barista`), cuando consulta `pedidos(limit: 2, offset: 1)`, entonces devuelve como máximo 2 pedidos saltando el primero.
  - Cuando envía `limit` fuera de `1..50` (ej. `0`, `-1`, `51`, `1000`) u `offset < 0`, entonces Zod rechaza con `extensions.code = "BAD_USER_INPUT"` y mensaje claro en castellano.
- **CA-4 (No regresión en consultas legítimas e introspección en desarrollo):**
  - Dado consultas válidas del sistema (`PedidosConDetalle` de F10 con 20 pedidos, `ConsultaProfundidadPermitida` de Falla 27 y `__schema` en desarrollo/test), cuando se ejecutan, entonces responden sin errores de costo ni de paginación.

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| Costo de operación > 500 | `TOO_MANY_REQUESTS` | `"La consulta supera el costo máximo permitido (500)."` |
| `limit` fuera de `1..50` | `BAD_USER_INPUT` | `"El límite debe ser un número entero entre 1 y 50."` |
| `offset` negativo o no entero | `BAD_USER_INPUT` | `"El desplazamiento (offset) debe ser un entero mayor o igual a 0."` |

## 5. Seguridad y consideraciones

- **Validación AST antes de ejecutar (`obtenerReglasValidacion`):** bloquea abuso de recursos sin tocar PostgreSQL ni DataLoaders.
- **Paginación SQL parametrizada:** `LIMIT $n` y `OFFSET $m` siempre como parámetros posicionales.
- **Sin `any` en TypeScript:** tipos regenerados con `npm run codegen`.
- **Documentación:** al cerrar, completar `## Falla 28 — Consultas costosas` en `SEGURIDAD-GRAPHQL.md`.
