# Tareas 017 — Falla 28: Límite de costo y paginación con `limit` máximo

> Orden obligatorio SDD → TDD incremental:
> primero aprobar esta spec (`spec:`), luego escribir tests en rojo (`test: ... (rojo)`), luego implementar (`feat: ... (verde)`).

- [ ] **T0 (Spec):** Crear `specs/017-falla-28-costo/{spec.md,plan.md,tasks.md}` → commit `spec: 017 falla 28 costo` y esperar aprobación antes de implementar.
- [ ] **Ciclo 1 (`CA-1`, `CA-2`, `CA-3`, `CA-4` · Costo AST y paginación `limit` máximo 50):**
  - Tests en rojo: `tests/seguridad-graphql.test.ts` (`CA-1` costo > 500 → `TOO_MANY_REQUESTS` sin ejecutar resolvers, `CA-2` costo con fragmentos, `CA-3` paginación `limit`/`offset` y rechazo `limit > 50` con `BAD_USER_INPUT`, `CA-4` no regresión).
  - Implementación en verde: actualizar `schema.graphql` + `npm run codegen`, agregar `crearReglaLimiteCosto()` en `src/graphql/seguridad.ts`, paginación con Zod en `query.resolver.ts` / `mesa.resolver.ts` y `LIMIT`/`OFFSET` en `pedidos.service.ts`.
- [ ] **Documentación y verificación final:** completar `Falla 28` en `SEGURIDAD-GRAPHQL.md`, ejecutar `npm run typecheck`, `npm run test:seguridad`, `npm run check:security` y `npx vitest run --no-file-parallelism` en verde; abrir PR hacia `dev` sin squash.
