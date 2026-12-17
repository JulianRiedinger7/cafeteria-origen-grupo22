# Plan técnico 005 — Seguir un pedido (`Query.pedido(id)` y `Pedido.mesa`)

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/graphql/resolvers/pedido.resolver.ts` — resolver de campo `Pedido.mesa` (y preparado para F10).
- `tests/resolvers/seguir-pedido.resolver.test.ts` — tests de `Query.pedido(id)` y `Pedido.mesa` con `server.executeOperation` cubriendo `CA-1` a `CA-4`.
- `tests/integracion/seguir-pedido-graphql.test.ts` — test de integración HTTP vía `POST /graphql` sin cookie de sesión (`CA-1`, `CA-2`, `CA-4`).

### Archivos modificados
- `src/graphql/schema.graphql` — agregar `pedido(id: ID!): Pedido` dentro de `type Query`.
- `codegen.ts` — registrar `mappers: { Pedido: '../mappers/pedido.mapper#PedidoPadreGraphql' }` para tipar el padre de `Pedido.mesa` sin `any`.
- `src/graphql/generados/resolvers-types.ts` — regenerado con `npm run codegen`.
- `src/graphql/mappers/pedido.mapper.ts` — definir `PedidoPadreGraphql` (incluyendo `mesaId: number | null` y `mesa?: MesaGraphql | null`).
- `src/graphql/resolvers/index.ts` — registrar `...pedidoResolvers`.
- `src/graphql/resolvers/query.resolver.ts` — agregar el resolver delgado `pedido` con validación Zod y `errorNoEncontrado`.
- `src/services/pedidos.service.ts` — agregar `obtenerPedidoPorId(id)` y `obtenerMesaPorId(mesaId)` con SQL parametrizado, manteniendo intacto `obtenerConItems()` del TP4.

## 2. Diseño detallado

### Validación con Zod (`src/graphql/resolvers/query.resolver.ts`)
- `esquemaIdPedido`: `id` con `.string().trim().regex(/^[1-9]\d*$/, 'El id del pedido debe ser un número entero positivo.').transform(Number)`.

### Resolvers
- `Query.pedido(_parent, args)`:
  1. Valida `args` con `validarConZod(esquemaIdPedido, args)`.
  2. Llama a `pedidos.obtenerPedidoPorId(id)`.
  3. Si devuelve `null`, lanza `errorNoEncontrado('Pedido no encontrado.')` (`NOT_FOUND`).
  4. Mapea a `PedidoPadreGraphql` con `mapearPedidoPadreGraphql`.
- `Pedido.mesa(parent)`:
  1. Si `parent.mesa !== undefined`, devuelve `parent.mesa` (ya resuelta en `crearPedido`).
  2. Si `parent.mesaId === null`, devuelve `null` sin consultar BD.
  3. Consulta `pedidos.obtenerMesaPorId(parent.mesaId)` y mapea con `mapearMesaGraphql`.

### Servicios y base de datos
- `obtenerPedidoPorId(id: number)`:
  - Consulta `SELECT * FROM pedidos WHERE id = $1`.
  - Consulta `SELECT pi.*, pr.* ... FROM pedido_items pi JOIN productos pr ON pr.id = pi.producto_id WHERE pi.pedido_id = $1 ORDER BY pi.id` (una sola consulta para ítems + productos del pedido).
  - Calcula `subtotal = Math.round(Number(pi.precio_unitario)) * pi.cantidad` y `precio = calcularPrecio(pr)`.
- `obtenerMesaPorId(id: number)`:
  - Consulta `SELECT id, numero FROM mesas WHERE id = $1`.

## 3. Riesgos de seguridad

- **SQL Injection:** consultas parametrizadas con `$1`.
- **Filtración de errores:** `id` inválido devuelve `BAD_USER_INPUT` y pedido inexistente `NOT_FOUND`, nunca `INTERNAL_SERVER_ERROR`.
- **Falla 30:** `Mesa` aún no expone `pedidos`; se mantiene aislada la consulta al pedido puntual por `id`.
