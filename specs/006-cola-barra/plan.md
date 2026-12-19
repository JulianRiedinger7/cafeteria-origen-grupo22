# Plan técnico 006 — Cola de la barra (`Query.pedidos` y `Mutation.cambiarEstadoPedido`)

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/graphql/resolvers/mesa.resolver.ts` — resolver de campo `Mesa.pedidos(estado)` (conectado a `pedidos.listarPedidos({ mesaId: Number(parent.id), estado })`).
- `tests/unit/pedido-transiciones.test.ts` — tests unitarios de `esTransicionEstadoValida` (`CA-4`, `CA-5`).
- `tests/resolvers/cola-barra.resolver.test.ts` — tests de `Query.pedidos` y `Mutation.cambiarEstadoPedido` con `server.executeOperation` cubriendo roles (`anon`, `cliente`, `mozo`, `barista`, `admin`), filtros y transiciones (`CA-1` a `CA-5`).
- `tests/integracion/cola-barra-graphql.test.ts` — test de integración HTTP vía `POST /graphql` con cookie de sesión `sid` de barista (`CA-1` a `CA-5`).

### Archivos modificados
- `src/graphql/schema.graphql` — agregar `Mesa.pedidos(estado: EstadoPedido): [Pedido!]!`, `Query.pedidos(mesaId: Int, estado: EstadoPedido): [Pedido!]!` y `Mutation.cambiarEstadoPedido(id: ID!, estado: EstadoPedido!): Pedido!`.
- `src/graphql/generados/resolvers-types.ts` — regenerado con `npm run codegen`.
- `src/graphql/resolvers/index.ts` — registrar `...mesaResolvers`.
- `src/graphql/resolvers/query.resolver.ts` — agregar `pedidos` con `exigirRol(contexto, ['barista', 'mozo', 'admin'])` y validación Zod de `mesaId`.
- `src/graphql/resolvers/mutation.resolver.ts` — agregar `cambiarEstadoPedido` con `exigirRol(contexto, ['barista', 'admin'])`, validación Zod de `id` y manejo de `ErrorEntradaPedido` / `ErrorPedidoNoEncontrado`.
- `src/services/pedidos.service.ts` — agregar `TRANSICIONES_VALIDAS`, `esTransicionEstadoValida()`, `ErrorPedidoNoEncontrado`, `listarPedidos({ mesaId, estado })` y `cambiarEstadoPedido(id, nuevoEstado)` con SQL parametrizado.

## 2. Diseño detallado

### Máquina de estados (`src/services/pedidos.service.ts`)
```ts
export const TRANSICIONES_VALIDAS: Readonly<Record<EstadoPedidoDominio, readonly EstadoPedidoDominio[]>> = {
  PENDIENTE: ['EN_PREPARACION', 'CANCELADO'],
  EN_PREPARACION: ['LISTO'],
  LISTO: ['ENTREGADO'],
  ENTREGADO: [],
  CANCELADO: [],
};
```
- `esTransicionEstadoValida(actual, nuevo)`: consulta `TRANSICIONES_VALIDAS[actual]?.includes(nuevo) ?? false`.
- `cambiarEstadoPedido(id, nuevoEstado)`:
  1. Busca el pedido actual (`SELECT * FROM pedidos WHERE id = $1`). Si no existe, lanza `ErrorPedidoNoEncontrado('Pedido no encontrado.')`.
  2. Verifica `esTransicionEstadoValida(pedido.estado, nuevoEstado)`. Si es `false`, lanza `ErrorEntradaPedido(\`Transición de estado inválida: no se puede pasar de ${pedido.estado} a ${nuevoEstado}.\`)`.
  3. Ejecuta `UPDATE pedidos SET estado = $1 WHERE id = $2 RETURNING *` y devuelve el `PedidoDetalle` completo (con sus ítems).

### Listado (`listarPedidos`)
- Construye condiciones parametrizadas `$1, $2` para `mesa_id` y `estado`, ordenando `ORDER BY id ASC`.
- Carga los ítems de los pedidos obtenidos en una consulta agrupada `WHERE pi.pedido_id = ANY($1::int[])` para no multiplicar innecesariamente consultas de ítems ya desde F6.

## 3. Riesgos de seguridad

- **Autorización por rol:** `Query.pedidos` (`barista`, `mozo`, `admin`) y `Mutation.cambiarEstadoPedido` (`barista`, `admin`) verifican rol al inicio del resolver.
- **SQL Injection:** consultas 100% parametrizadas (`$1, $2, ...`).
- **Transiciones arbitrarias:** bloqueadas en servidor mediante lista blanca `TRANSICIONES_VALIDAS`.
