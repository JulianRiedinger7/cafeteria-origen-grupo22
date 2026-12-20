# Plan técnico 017 — Falla 28: Límite de costo y paginación con `limit` máximo

## 1. Archivos a crear o modificar

### Archivos modificados
- `src/graphql/schema.graphql`: agregar `limit: Int, offset: Int` a `Query.pedidos` y `Mesa.pedidos`.
- `src/graphql/generados/resolvers-types.ts`: regenerar con `npm run codegen`.
- `src/graphql/seguridad.ts`:
  - Exportar `MAX_COSTO_OPERACION = 500` y `MAX_LIMIT_PAGINACION = 50`.
  - Implementar `crearReglaLimiteCosto(maxCosto = MAX_COSTO_OPERACION): ValidationRule` expandiendo fragmentos (con protección anti-ciclos) y omitiendo meta-campos de introspección (`__schema`, `__type`).
  - Registrar `crearReglaLimiteCosto()` en `obtenerReglasValidacion()`.
- `src/graphql/resolvers/query.resolver.ts`: validar `limit` (1..50, default 50) y `offset` (≥ 0, default 0) con Zod en `esquemaFiltrosPedidos` y pasarlos a `listarPedidosSinDetalle`.
- `src/graphql/resolvers/mesa.resolver.ts`: validar `limit` y `offset` en `Mesa.pedidos` y pasarlos a `listarPedidosSinDetalle`.
- `src/services/pedidos.service.ts`: soportar `limit` y `offset` en `FiltrosPedidos` y `listarPedidosSinDetalle` usando `LIMIT $n` / `OFFSET $m` parametrizados.
- `tests/seguridad-graphql.test.ts`: agregar bloque `Falla 28` cubriendo `CA-1` a `CA-4`.
- `SEGURIDAD-GRAPHQL.md`: completar `## Falla 28 — Consultas costosas`.

## 2. Diseño de cálculo de costo

- Campos escalares/simples: costo base `1`.
- Campos de colección/relación:
  - `pedidos`, `productos`, `resenias`, `usuarios`, `reportePorOrigen`: multiplicador por defecto `10` (o valor de argumento `limit` si está presente como entero literal).
  - `items`: multiplicador `3`.
  - `mesa`, `producto`: multiplicador `2`.
- El costo de un `SelectionSet` es `Σ costo(campo)`, y para campos con `SelectionSet` hijo: `costo = multiplicador * (1 + costoHijos)`.
- Con `MAX_COSTO_OPERACION = 500`:
  - `PedidosConDetalle` (10 × (3 + 2 + 1 + 3×(2 + 2×(1+3)))) ≈ `240` ≤ 500 (✔).
  - 5 alias de `pedidos` con `items` + `producto` + `mesa`: `5 × 240 = 1200 > 500` (✘ `TOO_MANY_REQUESTS`).
  - `pedidos(limit: 500) { id }`: `500 × 2 = 1000 > 500` (✘ `TOO_MANY_REQUESTS`).
