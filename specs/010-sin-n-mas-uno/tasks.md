# Tareas 010 — Sin N+1 con DataLoader (`mesas`, `items` y `productos`)

> Orden obligatorio SDD → TDD incremental (baby steps):
> primero aprobar esta spec (`spec:`), luego repetir `test: ... CA-X (rojo)` → `feat: ... CA-X (verde)` por cada criterio.

- [x] **T0 (Spec):** Crear `specs/010-sin-n-mas-uno/{spec.md,plan.md,tasks.md}` → commit `spec: 010 sinNMasUno` y esperar aprobación antes de implementar.
- [x] **Ciclo 1 (`CA-1` · `DataLoader` para mesas, ítems y productos en `loaders.ts`):**
  - Test en rojo: `tests/unit/loaders.test.ts` (`CA-1: agrupa y deduplica consultas de mesas, productos e ítems en 1 SQL por entidad y aísla caché por instancia`).
  - Implementación en verde: agregar funciones batch en `src/services/pedidos.service.ts` y crear `mesaPorId`, `productoPorId` e `itemsPorPedidoId` en `src/graphql/loaders.ts`.
- [x] **Ciclo 2 (`CA-2` y `CA-3` · Integración `POST /graphql` con 20 pedidos y conteo SQL):**
  - Test en rojo: `tests/integracion/n-mas-uno-graphql.test.ts` (`CA-2: consulta 20 pedidos con sus ítems, productos y mesas en <= 4 consultas SQL`, `CA-3: consulta sin campos anidados ejecuta 1 SQL y no comparte caché entre requests`).
  - Implementación en verde: actualizar `codegen.ts`, `npm run codegen`, `pedido.mapper.ts`, `pedido.resolver.ts`, `itemPedido.resolver.ts`, `query.resolver.ts`, `mesa.resolver.ts` e `index.ts`.
- [x] **Verificación final:** ejecutar `npm run codegen`, `npm run typecheck`, `npx vitest run --no-file-parallelism`, `npm run test:seguridad` y `npm run check:security` en verde; marcar tareas y abrir PR hacia `dev` sin squash.
