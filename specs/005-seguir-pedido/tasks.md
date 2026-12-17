# Tareas 005 — Seguir un pedido (`Query.pedido(id)` y `Pedido.mesa`)

> Orden obligatorio SDD → TDD incremental (baby steps):
> primero aprobar esta spec (`spec:`), luego repetir `test: ... CA-X (rojo)` → `feat: ... CA-X (verde)` por cada criterio.

- [ ] **T0 (Spec):** Crear `specs/005-seguir-pedido/{spec.md,plan.md,tasks.md}` → commit `spec: 005 seguirPedido` y esperar aprobación antes de implementar.
- [ ] **Ciclo 1 (`CA-1` · `Query.pedido(id)` público devuelve estado, ítems y total):**
  - Test en rojo: `tests/resolvers/seguir-pedido.resolver.test.ts` (`CA-1: usuario anónimo consulta pedido(id) y obtiene estado, ítems y total`).
  - Implementación en verde: agregar `pedido(id: ID!): Pedido` en `src/graphql/schema.graphql`, configurar mapper en `codegen.ts`, correr `npm run codegen`, implementar `obtenerPedidoPorId` en `src/services/pedidos.service.ts` y `Query.pedido` en `query.resolver.ts`.
- [ ] **Ciclo 2 (`CA-2` · `Pedido.mesa` tiene su propio resolver):**
  - Test en rojo: `tests/resolvers/seguir-pedido.resolver.test.ts` (`CA-2: Pedido.mesa resuelve la mesa solo cuando se solicita y devuelve null si no tiene mesa`).
  - Implementación en verde: agregar `obtenerMesaPorId` en `pedidos.service.ts`, crear `src/graphql/resolvers/pedido.resolver.ts` y registrarlo en `src/graphql/resolvers/index.ts`.
- [ ] **Ciclo 3 (`CA-3` y `CA-4` · `id` inválido → `BAD_USER_INPUT`, inexistente → `NOT_FOUND` e integración HTTP):**
  - Tests en rojo: `tests/resolvers/seguir-pedido.resolver.test.ts` (`CA-3`, `CA-4`) y `tests/integracion/seguir-pedido-graphql.test.ts` (`CA-1`, `CA-2`, `CA-4` vía `POST /graphql` sin sesión).
  - Implementación en verde: validar `id` con Zod (`esquemaIdPedido`) y lanzar `errorNoEncontrado('Pedido no encontrado.')` cuando no exista.
- [ ] **Verificación final:** ejecutar `npm run codegen`, `npm run typecheck`, `npx vitest run --no-file-parallelism`, `npm run test:seguridad` y `npm run check:security` en verde; marcar tareas y abrir PR hacia `dev` sin squash.
