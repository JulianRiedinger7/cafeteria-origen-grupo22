# Tareas 006 — Cola de la barra (`Query.pedidos` y `Mutation.cambiarEstadoPedido`)

> Orden obligatorio SDD → TDD incremental (baby steps):
> primero aprobar esta spec (`spec:`), luego repetir `test: ... CA-X (rojo)` → `feat: ... CA-X (verde)` por cada criterio.

- [ ] **T0 (Spec):** Crear `specs/006-cola-barra/{spec.md,plan.md,tasks.md}` → commit `spec: 006 colaBarra` y esperar aprobación antes de implementar.
- [ ] **Ciclo 1 (`CA-1` y `CA-2` · `Query.pedidos(mesaId, estado)` con autorización y filtros):**
  - Test en rojo: `tests/resolvers/cola-barra.resolver.test.ts` (`CA-1` roles `anon`, `cliente`, `barista`, `mozo`, `admin` y `CA-2` filtros `mesaId`, `estado` y `mesaId` inválido).
  - Implementación en verde: actualizar `src/graphql/schema.graphql`, correr `npm run codegen`, implementar `listarPedidos` en `src/services/pedidos.service.ts`, `Query.pedidos` en `query.resolver.ts` y `src/graphql/resolvers/mesa.resolver.ts`.
- [ ] **Ciclo 2 (`CA-3` y `CA-4` · `Mutation.cambiarEstadoPedido` con autorización y transiciones válidas):**
  - Tests en rojo: `tests/unit/pedido-transiciones.test.ts` (`CA-4`) y `tests/resolvers/cola-barra.resolver.test.ts` (`CA-3` roles, `CA-4` `PENDIENTE → EN_PREPARACION → LISTO → ENTREGADO` y `PENDIENTE → CANCELADO`).
  - Implementación en verde: `TRANSICIONES_VALIDAS`, `esTransicionEstadoValida()`, `cambiarEstadoPedido()` en `src/services/pedidos.service.ts` y `Mutation.cambiarEstadoPedido` en `mutation.resolver.ts`.
- [ ] **Ciclo 3 (`CA-5` · Transiciones inválidas, `id` inválido, `NOT_FOUND` e integración HTTP):**
  - Tests en rojo: `tests/unit/pedido-transiciones.test.ts` (`CA-5`), `tests/resolvers/cola-barra.resolver.test.ts` (`CA-5`) y `tests/integracion/cola-barra-graphql.test.ts`.
  - Implementación en verde: validar `id` con Zod, lanzar `ErrorEntradaPedido` en transiciones inválidas y `ErrorPedidoNoEncontrado` → `NOT_FOUND` cuando el pedido no existe.
- [ ] **Verificación final:** ejecutar `npm run codegen`, `npm run typecheck`, `npx vitest run --no-file-parallelism`, `npm run test:seguridad` y `npm run check:security` en verde; marcar tareas y abrir PR hacia `dev` sin squash.
