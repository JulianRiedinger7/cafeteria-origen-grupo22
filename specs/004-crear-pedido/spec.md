# Spec 004 — Crear pedido (`Mutation.crearPedido`)

- **Rama:** `feat/004-cread-pedido-CZ`
- **Responsable:** Integrante 3 (Clara)
- **Revisor:** Integrante 2
- **Estado:** Implementada

## 1. Resumen y objetivo

Implementar la **Funcionalidad 4** del TP Final: exponer la mutación pública `crearPedido(input: NuevoPedidoInput!): Pedido!` en `POST /graphql` para registrar pedidos de clientes en mesa o para retirar en barra.

La mutación valida toda la entrada con **Zod** dentro del resolver (de 1 a 20 ítems, cantidades enteras entre 1 y 20, `mesaId` opcional entero positivo, `productoId` entero positivo), delega la creación en `src/services/pedidos.service.ts` reutilizando `calcularPrecio()` de `src/catalogo.ts` como única fuente de verdad para precios y totales, fija el estado inicial en `PENDIENTE` y rechaza mesas o productos inexistentes/inactivos con `extensions.code = "BAD_USER_INPUT"`.

> **Alcance:** En esta iteración `Mesa` expone `{ id, numero }` (el campo `Mesa.pedidos` y su control de autorización corresponden a F6 y Falla 30). Las funciones existentes de `src/services/pedidos.service.ts` consumidas por las rutas REST heredadas del TP4 se conservan intactas para no romper la suite existente hasta completar la migración del frontend.

## 2. Fragmento de esquema SDL

Se agrega en `src/graphql/schema.graphql` (y se regeneran tipos con `npm run codegen`):

```graphql
enum EstadoPedido {
  PENDIENTE
  EN_PREPARACION
  LISTO
  ENTREGADO
  CANCELADO
}

type Mesa {
  id: ID!
  numero: Int!
}

type ItemPedido {
  producto: Producto!
  cantidad: Int!
  subtotal: Int!
}

type Pedido {
  id: ID!
  mesa: Mesa
  estado: EstadoPedido!
  items: [ItemPedido!]!
  total: Int!
  creadoEn: String!
}

input ItemPedidoInput {
  productoId: ID!
  cantidad: Int!
}

input NuevoPedidoInput {
  mesaId: Int
  items: [ItemPedidoInput!]!
}

extend type Mutation { # integrado dentro de type Mutation, antes de resetear/sembrar
  """Crea un pedido nuevo con estado inicial PENDIENTE y total calculado por el servidor."""
  crearPedido(input: NuevoPedidoInput!): Pedido!
}
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Creación de pedido con `mesaId` existente, estado `PENDIENTE` y total calculado por la API):**
  - Dado el catálogo (20 productos activos) y las mesas (1..12) sembrados, cuando un cliente (anónimo o autenticado) ejecuta `mutation CrearPedido($input: NuevoPedidoInput!)` con `mesaId: 4` e ítems válidos (ej. 2 × Espresso Mediano Colombia y 1 × Muffin de chocolate), entonces:
    - persiste el pedido en la base con `mesa_id = 4`, `estado = 'PENDIENTE'` y `total = 17220` (`2 * 7360 + 2500`), junto con sus renglones en `pedido_items`;
    - devuelve `Pedido` con `id` no vacío, `estado: PENDIENTE`, `mesa: { id, numero: 4 }`, `items` con `producto` (y su `precio`), `cantidad`, `subtotal = precio * cantidad`, `total = 17220` y `creadoEn` en formato ISO 8601.
- **CA-2 (Creación de pedido sin `mesaId` para retirar en la barra):**
  - Dado el catálogo sembrado, cuando se ejecuta `crearPedido` omitiendo `mesaId` o enviando `mesaId: null` con ítems válidos (de 1 a 20 ítems, cantidades de 1 a 20), entonces persiste el pedido en estado `PENDIENTE` con `mesa_id = null` y devuelve `mesa: null` y el `total` calculado por `calcularPrecio()`.
- **CA-3 (Validación de entrada con Zod en el resolver → `BAD_USER_INPUT`):**
  - Dado un `input` con datos inválidos:
    - `items` vacío (`[]`) o con más de 20 ítems (`21` ítems);
    - `cantidad` igual a `0`, negativa (`-1`), mayor a `20` (`21`) o no entera;
    - `productoId` inválido (`""`, `"0"`, `"-2"`, `"abc"`);
    - `mesaId` no positivo cuando se informa (`0`, `-1`),
  - cuando se ejecuta `crearPedido`, entonces Zod rechaza la entrada en el resolver devolviendo `extensions.code = "BAD_USER_INPUT"` y un mensaje claro en castellano, sin insertar filas en `pedidos` ni `pedido_items`.
- **CA-4 (Mesa inexistente → `BAD_USER_INPUT`):**
  - Dado un `mesaId` entero positivo que no existe en `mesas` (ej. `9999`), cuando se ejecuta `crearPedido`, entonces responde con `extensions.code = "BAD_USER_INPUT"` y mensaje `"La mesa indicada no existe."`, sin insertar nada en la base de datos.
- **CA-5 (Producto inexistente o inactivo → `BAD_USER_INPUT`, sin inserciones parciales):**
  - Dado un `productoId` entero positivo inexistente (ej. `"99999"`) o correspondiente a un producto con `activo = false` (incluso combinado con otro ítem válido en el mismo pedido), cuando se ejecuta `crearPedido`, entonces responde con `extensions.code = "BAD_USER_INPUT"` y mensaje `"Uno o más productos no existen o no están disponibles."`, sin crear ningún registro en `pedidos` ni `pedido_items`.

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| `items` vacío (`[]`) | `BAD_USER_INPUT` | `"El pedido debe incluir al menos un ítem."` |
| `items` con más de 20 elementos | `BAD_USER_INPUT` | `"El pedido no puede superar los 20 ítems."` |
| `cantidad` fuera de `1..20` o no entera | `BAD_USER_INPUT` | `"La cantidad debe ser un número entero entre 1 y 20."` |
| `productoId` no entero positivo | `BAD_USER_INPUT` | `"El id del producto debe ser un número entero positivo."` |
| `mesaId` no entero positivo | `BAD_USER_INPUT` | `"El id de la mesa debe ser un número entero positivo."` |
| Mesa inexistente en BD | `BAD_USER_INPUT` | `"La mesa indicada no existe."` |
| Producto inexistente o `activo = false` | `BAD_USER_INPUT` | `"Uno o más productos no existen o no están disponibles."` |

## 5. Seguridad y consideraciones

- **Validación estricta con Zod en el resolver (Falla 9 TP4):** previene totales negativos, cantidades decimales o `0`, desbordes de ítems (DoS lógico) y valores no enteros.
- **Integridad de precios en servidor:** el cliente solo envía `productoId` y `cantidad`; `precioUnitario`, `subtotal` y `total` se calculan exclusivamente en el servidor mediante `calcularPrecio()`.
- **SQL parametrizado (Fallas 1–4 TP4):** todas las consultas en `src/services/pedidos.service.ts` usan marcadores `$1, $2, ...` sin interpolación de cadenas.
- **Operación pública controlada + CSRF:** `crearPedido` no requiere login (el cliente en sala puede enviar su pedido), pero pasa por `verificarCsrf` y `csrfPrevention: true` en `POST /graphql`.
- **Sin `any` en TypeScript:** tipos generados con `npm run codegen` y mappers tipados en `src/graphql/mappers/pedido.mapper.ts`.
