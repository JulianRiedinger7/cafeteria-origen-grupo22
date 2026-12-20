# Tareas 004 — Crear pedido (`Mutation.crearPedido`)

> Orden obligatorio SDD → TDD incremental (baby steps):
> primero aprobar esta spec (`spec:`), luego repetir `test: ... CA-X (rojo)` → `feat: ... CA-X (verde)` por cada criterio.

- [x] **T0 (Spec):** Crear `specs/004-crear-pedido/{spec.md,plan.md,tasks.md}` → commit `spec: 004 crearPedido` y esperar aprobación antes de implementar.
- [x] **Ciclo 1 (`CA-1` · Crear pedido con `mesaId`, estado `PENDIENTE` y total calculado):**
  - Test en rojo: `tests/resolvers/crear-pedido.resolver.test.ts` (`CA-1: crea un pedido con mesaId válido en estado PENDIENTE y total calculado por la API`).
  - Implementación en verde: actualizar `src/graphql/schema.graphql`, correr `npm run codegen`, implementar `crearPedido` en `src/services/pedidos.service.ts`, `src/graphql/mappers/pedido.mapper.ts` y `Mutation.crearPedido` en `src/graphql/resolvers/mutation.resolver.ts`.
- [x] **Ciclo 2 (`CA-2` · Pedido sin `mesaId` para retirar en barra):**
  - Test en rojo: `tests/resolvers/crear-pedido.resolver.test.ts` (`CA-2: crea un pedido sin mesaId devolviendo mesa null y total calculado`).
  - Implementación en verde: asegurar manejo de `mesaId` ausente/`null` tanto en Zod como en servicio y mapper.
- [x] **Ciclo 3 (`CA-3` · Validación Zod en el resolver → `BAD_USER_INPUT`):**
  - Tests en rojo: `tests/unit/pedido-validacion.test.ts` y `tests/resolvers/crear-pedido.resolver.test.ts` (`CA-3: rechaza items vacíos o > 20, cantidad fuera de 1..20 o no entera, productoId/mesaId inválidos con BAD_USER_INPUT`).
  - Implementación en verde: completar esquemas Zod exportados e integrados con `validarConZod` en `Mutation.crearPedido`.
- [x] **Ciclo 4 (`CA-4` y `CA-5` · Mesa o producto inexistente/inactivo → `BAD_USER_INPUT` e integración HTTP):**
  - Tests en rojo: `tests/resolvers/crear-pedido.resolver.test.ts` (`CA-4: rechaza mesa inexistente con BAD_USER_INPUT`, `CA-5: rechaza producto inexistente o inactivo con BAD_USER_INPUT sin crear pedido parcial`) y `tests/integracion/crear-pedido-graphql.test.ts` (`CA-1`, `CA-2`, `CA-4` vía `POST /graphql`).
  - Implementación en verde: validar existencia de mesa y productos activos antes de persistir, mapeando errores de dominio a `errorEntradaInvalida`.
- [x] **Verificación final:** correr `npm run codegen`, `npm run typecheck`, `npm test` (y verificar secuencialmente si el paralelismo satura hooks), `npm run test:seguridad` y `npm run check:security` en verde; marcar tareas y abrir PR hacia `dev` sin squash.
