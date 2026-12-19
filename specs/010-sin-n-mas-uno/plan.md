# Plan técnico 010 — Sin N+1 con DataLoader (`mesas`, `items` y `productos`)

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/graphql/resolvers/itemPedido.resolver.ts` — resolver de campo `ItemPedido.producto` usando `contexto.loaders.productoPorId.load(parent.productoId)`.
- `tests/unit/loaders.test.ts` — tests unitarios de `crearLoaders()` verificando batching en 1 SQL por entidad, deduplicación, orden de resultados y aislamiento entre instancias (`CA-1`).
- `tests/integracion/n-mas-uno-graphql.test.ts` — test de integración HTTP contra `POST /graphql` con 20 pedidos (40 ítems y mesas) midiendo consultas SQL con `db.contarConsultas()` (`CA-2`, `CA-3`).

### Archivos modificados
- `codegen.ts` — agregar mapper `ItemPedido: '../mappers/pedido.mapper#ItemPedidoPadreGraphql'`.
- `src/graphql/generados/resolvers-types.ts` — regenerado con `npm run codegen`.
- `src/graphql/loaders.ts` — definir `Loaders` y `crearLoaders()` con `mesaPorId`, `productoPorId` e `itemsPorPedidoId`.
- `src/services/pedidos.service.ts` — agregar `obtenerMesasPorIds(ids)`, `obtenerProductosPorIds(ids)`, `obtenerItemsPorPedidosIds(pedidoIds)` y `listarPedidosSinDetalle(filtros)` (que consulta solo `pedidos` en 1 SQL para que los loaders resuelvan el resto bajo demanda).
- `src/graphql/mappers/pedido.mapper.ts` — agregar `ItemPedidoPadreGraphql` (`productoId`, `producto?`, `cantidad`, `subtotal`) y `mapearPedidoBaseGraphql`.
- `src/graphql/resolvers/pedido.resolver.ts` — `Pedido.mesa` usa `contexto.loaders.mesaPorId.load(parent.mesaId)` y `Pedido.items` usa `contexto.loaders.itemsPorPedidoId.load(Number(parent.id))`.
- `src/graphql/resolvers/query.resolver.ts` — `Query.pedidos` usa `pedidos.listarPedidosSinDetalle(...)` + `mapearPedidoBaseGraphql`.
- `src/graphql/resolvers/mesa.resolver.ts` — `Mesa.pedidos` usa `pedidos.listarPedidosSinDetalle(...)` + `mapearPedidoBaseGraphql`.
- `src/graphql/resolvers/index.ts` — registrar `...itemPedidoResolvers`.

## 2. Diseño detallado

### `DataLoader` (`src/graphql/loaders.ts`)
- `mesaPorId`: `new DataLoader<number, Mesa | null>(async (ids) => { ... })` → 1 SQL `SELECT id, numero FROM mesas WHERE id = ANY($1::int[])`, mapeado por `id` manteniendo el orden exacto de `ids`.
- `productoPorId`: `new DataLoader<number, ProductoConPrecio | null>(async (ids) => { ... })` → 1 SQL `SELECT * FROM productos WHERE id = ANY($1::int[])`, calcula `calcularPrecio()` y mapea por `id`.
- `itemsPorPedidoId`: `new DataLoader<number, PedidoItemBase[]>(async (pedidoIds) => { ... })` → 1 SQL `SELECT id, pedido_id, producto_id, cantidad, precio_unitario FROM pedido_items WHERE pedido_id = ANY($1::int[]) ORDER BY id`, agrupado en `Map<number, PedidoItemBase[]>`.

### Conteo de consultas SQL
- Con 20 pedidos (con mesa e ítems):
  1. `SELECT * FROM pedidos ...` (1)
  2. `SELECT ... FROM pedido_items WHERE pedido_id = ANY($1::int[]) ...` (1)
  3. `SELECT id, numero FROM mesas WHERE id = ANY($1::int[])` (1)
  4. `SELECT * FROM productos WHERE id = ANY($1::int[])` (1)
  Total = **4 consultas SQL** (en lugar de 81 con N+1).

## 3. Riesgos de seguridad

- **Caché entre peticiones:** garantizado porque `crearLoaders()` se ejecuta una vez por request dentro de `crearContexto()`.
- **SQL Injection:** consultas con `ANY($1::int[])`.
