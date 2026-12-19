# Spec 006 — Cola de la barra (`Query.pedidos` y `Mutation.cambiarEstadoPedido`)

- **Rama:** `feat/006-cola-barra`
- **Responsable:** Integrante 3 (Clara)
- **Revisor:** Integrante 2
- **Estado:** Implementada

## 1. Resumen y objetivo

Implementar la **Funcionalidad 6** del TP Final: exponer la consulta `pedidos(mesaId: Int, estado: EstadoPedido): [Pedido!]!` y la mutación `cambiarEstadoPedido(id: ID!, estado: EstadoPedido!): Pedido!` en `POST /graphql` para gestionar la cola de preparación de la barra.

- `Query.pedidos` está reservada al personal (`BARISTA`, `MOZO`, `ADMIN`) y permite filtrar opcionalmente por `mesaId` y `estado`.
- `Mutation.cambiarEstadoPedido` está reservada a `BARISTA` y `ADMIN`, y hace cumplir la máquina de estados del pedido: `PENDIENTE → EN_PREPARACION → LISTO → ENTREGADO`, y `CANCELADO` únicamente desde `PENDIENTE`.
- También se incorpora `Mesa.pedidos(estado: EstadoPedido): [Pedido!]!` en el esquema (cuya autorización por campo se observará y endurecerá en la Falla 30).

## 2. Fragmento de esquema SDL

Se actualiza `type Mesa`, `type Query` y `type Mutation` en `src/graphql/schema.graphql`:

```graphql
type Mesa {
  id: ID!
  numero: Int!
  pedidos(estado: EstadoPedido): [Pedido!]!
}

extend type Query { # integrado dentro de type Query
  """Lista pedidos filtrando opcionalmente por mesaId y estado (solo BARISTA, MOZO, ADMIN)."""
  pedidos(mesaId: Int, estado: EstadoPedido): [Pedido!]!
}

extend type Mutation { # integrado dentro de type Mutation, antes de resetear/sembrar
  """Avanza o cancela el estado de un pedido según las transiciones válidas (solo BARISTA, ADMIN)."""
  cambiarEstadoPedido(id: ID!, estado: EstadoPedido!): Pedido!
}
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Autorización de `Query.pedidos`):**
  - Dado un contexto anónimo, cuando consulta `pedidos`, entonces responde con `extensions.code = "UNAUTHENTICATED"`.
  - Dado un contexto autenticado con rol `cliente`, cuando consulta `pedidos`, entonces responde con `extensions.code = "FORBIDDEN"`.
  - Dado un contexto con rol `barista`, `mozo` o `admin`, cuando consulta `pedidos`, entonces devuelve la lista de pedidos sin errores de autorización.
- **CA-2 (`Query.pedidos` filtra por `mesaId` y `estado` y valida `mesaId` con Zod):**
  - Dado pedidos existentes en distintos estados y mesas, cuando un usuario autorizado consulta `pedidos(estado: PENDIENTE)` o `pedidos(mesaId: 4)` o combinados `pedidos(mesaId: 4, estado: EN_PREPARACION)`, entonces devuelve únicamente los pedidos que coinciden con los filtros (ordenados por `id ASC` como cola FIFO) con sus `items` y `mesa`.
  - Dado un `mesaId` no entero positivo (`0`, `-2`), cuando se consulta `pedidos`, entonces Zod rechaza con `extensions.code = "BAD_USER_INPUT"`.
- **CA-3 (Autorización de `Mutation.cambiarEstadoPedido`):**
  - Dado un contexto anónimo, cuando ejecuta `cambiarEstadoPedido`, entonces responde con `extensions.code = "UNAUTHENTICATED"`.
  - Dado un contexto autenticado con rol `cliente` o `mozo`, cuando ejecuta `cambiarEstadoPedido`, entonces responde con `extensions.code = "FORBIDDEN"` y no modifica el estado en la BD.
  - Dado un contexto con rol `barista` o `admin`, cuando ejecuta `cambiarEstadoPedido` con una transición válida, entonces actualiza el estado en la BD y devuelve el `Pedido` actualizado.
- **CA-4 (Transiciones válidas de estado):**
  - Dado un pedido en `PENDIENTE`, cuando `barista` o `admin` lo pasa a `EN_PREPARACION`, luego a `LISTO` y luego a `ENTREGADO`, entonces cada paso persiste el nuevo estado y devuelve el pedido actualizado.
  - Dado un pedido en `PENDIENTE`, cuando `barista` o `admin` lo pasa a `CANCELADO`, entonces persiste `CANCELADO` y devuelve el pedido actualizado.
- **CA-5 (Transiciones inválidas, `id` inválido y pedido inexistente):**
  - Dado un pedido en `PENDIENTE`, cuando se intenta pasarlo directamente a `LISTO` o `ENTREGADO`; o dado un pedido en `EN_PREPARACION`, `LISTO`, `ENTREGADO` o `CANCELADO`, cuando se intenta pasarlo a `CANCELADO`, retrocederlo o cambiarlo fuera del flujo permitido (o repetir el mismo estado), entonces responde con `extensions.code = "BAD_USER_INPUT"` y mensaje claro en castellano, sin modificar la BD.
  - Dado un `id` inválido (`""`, `"0"`, `"abc"`), entonces Zod rechaza con `BAD_USER_INPUT`.
  - Dado un `id` entero positivo inexistente (`"99999"`), entonces responde con `NOT_FOUND` (`"Pedido no encontrado."`).

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| Sin sesión en `pedidos` o `cambiarEstadoPedido` | `UNAUTHENTICATED` | `"Necesitás iniciar sesión para realizar esta operación."` |
| Rol `cliente` en `pedidos`, o `cliente`/`mozo` en `cambiarEstadoPedido` | `FORBIDDEN` | `"No tenés permisos suficientes para realizar esta operación."` |
| `mesaId` no entero positivo en `pedidos` | `BAD_USER_INPUT` | `"El id de la mesa debe ser un número entero positivo."` |
| `id` no entero positivo en `cambiarEstadoPedido` | `BAD_USER_INPUT` | `"El id del pedido debe ser un número entero positivo."` |
| Transición de estado inválida | `BAD_USER_INPUT` | `"Transición de estado inválida: no se puede pasar de <ACTUAL> a <NUEVO>."` |
| Pedido inexistente en `cambiarEstadoPedido` | `NOT_FOUND` | `"Pedido no encontrado."` |

## 5. Seguridad y consideraciones

- **Autorización por resolver (`AUTH-14` / Falla 18 TP4):** `exigirRol(contexto, ['barista', 'mozo', 'admin'])` en `Query.pedidos` y `exigirRol(contexto, ['barista', 'admin'])` en `Mutation.cambiarEstadoPedido` antes de cualquier acceso a BD.
- **Validación de máquina de estados (`VAL-03`):** mapa explícito de transiciones permitidas en `src/services/pedidos.service.ts` (y función pura exportada `esTransicionEstadoValida` testeable unitariamente).
- **SQL parametrizado (`SQLI-01` / `SQLI-02`):** todos los filtros de `listarPedidos` y `cambiarEstadoPedido` usan marcadores `$1, $2, ...`.
- **Nota sobre `Mesa.pedidos` (Falla 30):** el campo `Mesa.pedidos` se agrega en el SDL para completar el grafo, y su control de autorización por campo se especificará, observará en `localhost` y corregirá en la rama dedicada de la Falla 30.
