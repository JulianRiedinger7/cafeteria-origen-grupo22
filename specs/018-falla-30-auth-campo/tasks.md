# Tareas 018 — Falla 30: Autorización por campo en `Mesa.pedidos`

> Orden obligatorio SDD → TDD incremental:
> primero aprobar esta spec (`spec:`), luego escribir tests en rojo (`test: ... (rojo)`), luego implementar (`feat: ... (verde)`).

- [ ] **T0 (Spec):** Crear `specs/018-falla-30-auth-campo/{spec.md,plan.md,tasks.md}` → commit `spec: 018 falla 30 auth campo` y esperar aprobación antes de implementar.
- [ ] **Ciclo 1 (`CA-1`, `CA-2`, `CA-3` · `exigirRol` en `Mesa.pedidos`):**
  - Tests en rojo: `tests/seguridad-graphql.test.ts` (`CA-1` anónimo → `UNAUTHENTICATED`, `CA-2` cliente → `FORBIDDEN`, `CA-3` barista accede y anónimo sigue viendo `mesa { id numero }`).
  - Implementación en verde: agregar `exigirRol(contexto, ['barista', 'mozo', 'admin'])` en `src/graphql/resolvers/mesa.resolver.ts`.
- [ ] **Documentación y verificación final:** completar `Falla 30` en `SEGURIDAD-GRAPHQL.md`, ejecutar `npm run typecheck`, `npm run test:seguridad`, `npm run check:security` y `npx vitest run --no-file-parallelism` en verde; abrir PR hacia `dev` sin squash.
