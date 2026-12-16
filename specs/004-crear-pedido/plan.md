# Plan técnico 004 — Crear pedido (`Mutation.crearPedido`)

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/graphql/mappers/pedido.mapper.ts` — mapeo tipado de `EstadoPedido` (BD ↔ GraphQL), `Mesa` y `Pedido` (con sus `ItemPedido` y `Producto` ya mapeados con `mapearProductoGraphql`).
- `tests/unit/pedido-validacion.test.ts` — tests unitarios de los esquemas Zod de `crearPedido` (`CA-3`).
- `tests/resolvers/crear-pedido.resolver.test.ts` — tests del resolver `Mutation.crearPedido` con `server.executeOperation` cubriendo `CA-1` a `CA-5`.
- `tests/integracion/crear-pedido-graphql.test.ts` — test de integración HTTP contra `POST /graphql` (con CSRF) verificando `CA-1`, `CA-2` y rechazo `BAD_USER_INPUT`.

### Archivos modificados
- `src/graphql/schema.graphql` — agregar `enum EstadoPedido`, `type Mesa`, `type ItemPedido`, `type Pedido`, `input ItemPedidoInput`, `input NuevoPedidoInput` y `Mutation.crearPedido` (manteniendo intacto el bloque `resetear` / `sembrar` al final de `Mutation`).
- `src/graphql/generados/resolvers-types.ts` — regenerado con `npm run codegen`.
- `src/graphql/resolvers/mutation.resolver.ts` — agregar el resolver delgado `crearPedido` con validación Zod y delegación en `pedidos.service.ts`.
- `src/services/pedidos.service.ts` — agregar `crearPedido()` (y helper `ErrorValidacionPedido` o resultado tipado) sin modificar la firma ni comportamiento de `crear()`, `listar()`, `obtenerConItems()` ni `cambiarEstado()` que aún usan las rutas REST del TP4.

## 2. Diseño detallado

### Validaciones con Zod (exportadas para unit tests y usadas en `mutation.resolver.ts`)
- `esquemaItemPedidoInput`:
  - `productoId`: `z.string().trim().regex(/^[1-9]\d*$/, 'El id del producto debe ser un número entero positivo.').transform(Number)`
  - `cantidad`: `z.number({ error: 'La cantidad debe ser un número entero entre 1 y 20.' }).int('La cantidad debe ser un número entero entre 1 y 20.').min(1, 'La cantidad debe ser un número entero entre 1 y 20.').max(20, 'La cantidad debe ser un número entero entre 1 y 20.')`
- `esquemaNuevoPedidoInput`:
  - `mesaId`: `z.number({ error: 'El id de la mesa debe ser un número entero positivo.' }).int('El id de la mesa debe ser un número entero positivo.').positive('El id de la mesa debe ser un número entero positivo.').nullish()`
  - `items`: `z.array(esquemaItemPedidoInput).min(1, 'El pedido debe incluir al menos un ítem.').max(20, 'El pedido no puede superar los 20 ítems.')`

### Resolver delgado (`Mutation.crearPedido`)
1. Valida `args.input` con `validarConZod(esquemaNuevoPedidoInput, args.input)`.
2. Llama a `pedidos.crearPedido({ mesaId: entrada.mesaId ?? null, items: entrada.items })`.
3. Si el servicio indica mesa inexistente o producto inexistente/inactivo, lanza `errorEntradaInvalida(mensaje)` (`BAD_USER_INPUT`).
4. Mapea la respuesta con `mapearPedidoGraphql`.

### Servicio y base de datos (`src/services/pedidos.service.ts`)
1. Si `mesaId !== null`, consulta `SELECT id, numero FROM mesas WHERE id = $1`. Si no existe, devuelve/lanza error controlado de entrada inválida (`"La mesa indicada no existe."`) antes de insertar.
2. Obtiene los IDs únicos de productos solicitados y ejecuta una sola consulta parametrizada `SELECT * FROM productos WHERE id = ANY($1::int[]) AND activo = true`.
3. Verifica que cada `productoId` pedido exista en el mapa resultante; si falta alguno, devuelve/lanza error controlado (`"Uno o más productos no existen o no están disponibles."`) antes de insertar nada.
4. Para cada ítem calcula `precioUnitario = Math.round(calcularPrecio(producto))` y `subtotal = precioUnitario * item.cantidad`, y suma `total`.
5. Inserta en `pedidos (mesa, mesa_id, cliente, estado, total)` con estado `'PENDIENTE'`, `mesa = mesa ? String(mesa.numero) : null`, `mesa_id = mesa ? mesa.id : null`.
6. Inserta todos los renglones en `pedido_items (pedido_id, producto_id, cantidad, precio_unitario)` usando consulta parametrizada por `UNNEST($1::int[], $2::int[], $3::int[], $4::numeric[])` (una sola consulta SQL, sin interpolación de cadenas).
7. Devuelve el objeto `PedidoCreadoDetalle` completo con `pedido`, `mesa` y los `items` con su `ProductoConPrecio` y `subtotal`.

## 3. Riesgos de seguridad

- **Inyección SQL (`SQLI-01` / `SQLI-02`):** sin interpolación en SQL; uso exclusivo de `$1, $2, ...` y `ANY($1::int[])` / `UNNEST(...)`.
- **Validación de cantidades e IDs (Falla 9 TP4):** doble barrera (Zod en resolver + validación de existencia/estado activo en servicio antes de persistir).
- **Exposición de errores (Falla 22 TP4):** errores esperados siempre vía `errorEntradaInvalida` (`BAD_USER_INPUT`); nunca `INTERNAL_SERVER_ERROR` ni stack traces.
- **Compatibilidad con `servidor.ts`:** mantener el bloque `MUTACIONES_SOLO_TEST` (`resetear` y `sembrar`) exactamente intacto al final de `type Mutation` en `schema.graphql`.
