# Tareas 014 — Falla 29: Batching de operaciones sin límite explícito

> Orden obligatorio SDD → TDD incremental (baby steps):
> commit `spec:`, luego `test: ... CA-X (rojo)` → `fix: ... CA-X (verde)` por cada ciclo.

- [ ] **T0 (Spec):** Observar batching en `localhost` y redactar `specs/014-falla-29-batching/{spec.md,plan.md,tasks.md}` → commit `spec: 014 falla 29 batching deshabilitado`.
- [ ] **Ciclo 1 (`CA-1` y `CA-2` — batching rechazado con mensaje controlado en prod y dev/test):**
  - Test en rojo: `tests/seguridad-graphql.test.ts` (`CA-1`: batch de 2 operaciones en producción devuelve 400 + `BAD_USER_INPUT` + mensaje en castellano sin "Operation batching disabled"; `CA-2`: idem en modo no producción). Confirmar fallo con `npm run test:seguridad` → commit `test: 014 falla 29 batching rechazado CA-1 CA-2 (rojo)`.
  - Implementación en verde: agregar `allowBatchedHttpRequests: false` en `src/graphql/servidor.ts` y mapear el error nativo a mensaje controlado en castellano en `src/graphql/seguridad.ts`. Verificar `npm run typecheck` y `npm run test:seguridad` → commit `fix: 014 falla 29 batching rechazado CA-1 CA-2 (verde)`.
- [ ] **Ciclo 2 (`CA-3` — no regresión operación única):**
  - Test en rojo (si no queda cubierto): `tests/seguridad-graphql.test.ts` (`CA-3`: operación única `salud` responde 200 con data). Confirmar/ajustar → commit `test: 014 falla 29 no regresion operacion unica CA-3 (rojo)` solo si falla.
  - Verde: ajustar si hiciera falta. `npm run typecheck` y `npm run test:seguridad`.
- [ ] **T4 (Documentación):** Completar sección **Falla 29** en `SEGURIDAD-GRAPHQL.md` y marcar tareas → commit `docs: 014 reflexion falla 29 en SEGURIDAD-GRAPHQL y tareas`.
- [ ] **Verificación final:** `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad`, `npm run check:security`.
