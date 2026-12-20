# Spec 005 — Seguir un pedido (`Query.pedido(id)` y `Pedido.mesa`)

- **Rama:** `feat/005-seguir-pedido`
- **Responsable:** Integrante 3 (Clara)
- **Revisor:** Integrante 2
- **Estado:** Implementada

## 1. Resumen y objetivo

Implementar la **Funcionalidad 5** del TP Final: exponer la query pública `pedido(id: ID!): Pedido` en `POST /graphql` para que cualquier cliente pueda consultar el estado, los ítems y el total de un pedido conociendo su `id`, sin necesidad de iniciar sesión.

Además, extraer la resolución de `Pedido.mesa` a su propio resolver de campo (`src/graphql/resolvers/pedido.resolver.ts`), de modo que la tabla `mesas` solo se consulte cuando la operación GraphQL solicite el campo `mesa` (preparando el terreno para el DataLoader de F10).

## 2. Fragmento de esquema SDL

Se agrega dentro de `type Query` en `src/graphql/schema.graphql`:

```graphql
extend type Query { # integrado dentro de type Query
  """Obtiene un pedido por su identificador (público: conocer el id alcanza)."""
  pedido(id: ID!): Pedido
}
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (`Query.pedido(id)` público devuelve estado, ítems y total):**
  - Dado un pedido existente en la base con sus ítems, cuando un cliente anónimo (sin sesión) ejecuta `query SeguirPedido($id: ID!) { pedido(id: $id) { id estado total creadoEn items { cantidad subtotal producto { id nombre precio } } } }`, entonces responde sin errores devolviendo `estado`, `items` (cada uno con `producto`, `cantidad` y `subtotal`), `total` y `creadoEn` en formato ISO 8601.
- **CA-2 (`Pedido.mesa` tiene su propio resolver):**
  - Dado un pedido con `mesaId` asignado (ej. mesa `4`) y otro sin mesa (`mesaId: null`), cuando se consulta `pedido(id)` pidiendo `mesa { id numero }`, entonces el resolver de campo `Pedido.mesa` devuelve `{ id, numero: 4 }` o `null` respectivamente.
  - Cuando la consulta `pedido(id)` **no** selecciona el campo `mesa`, el resolver `Pedido.mesa` no se ejecuta ni dispara consultas a la tabla `mesas`.
- **CA-3 (`id` inválido → `BAD_USER_INPUT`):**
  - Dado un `id` que no es un entero positivo (`""`, `"0"`, `"-3"`, `"abc"`), cuando se consulta `pedido(id)`, entonces Zod rechaza la entrada en el resolver devolviendo `extensions.code = "BAD_USER_INPUT"` y mensaje `"El id del pedido debe ser un número entero positivo."`.
- **CA-4 (Pedido inexistente → `NOT_FOUND`):**
  - Dado un `id` entero positivo que no existe en la base (ej. `"99999"`), cuando se consulta `pedido(id)`, entonces responde con `extensions.code = "NOT_FOUND"` y mensaje `"Pedido no encontrado."`.

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| `id` no es entero positivo | `BAD_USER_INPUT` | `"El id del pedido debe ser un número entero positivo."` |
| Pedido inexistente en BD | `NOT_FOUND` | `"Pedido no encontrado."` |

## 5. Seguridad y consideraciones

- **Acceso público acotado al `id`:** `pedido(id)` no exige login (`contexto.usuario` puede ser `null`), ya que conocer el identificador del pedido alcanza para consultar su estado; nunca expone datos de usuarios ni pedidos de otras mesas (el campo `Mesa.pedidos` se mantiene fuera hasta F6/Falla 30).
- **Validación con Zod en el resolver (`VAL-01`):** valida `id` como entero positivo antes de consultar PostgreSQL.
- **SQL parametrizado (`SQLI-01` / `SQLI-02`):** todas las consultas usan marcadores `$1`.
- **Sin `any` en TypeScript:** `codegen.ts` mapea el tipo padre `PedidoPadreGraphql` para tipar `Pedido.mesa` de forma estricta.
