# Tareas 016 — Falla 27: Límite de profundidad (máx. 6)

> Orden obligatorio SDD → TDD incremental:
> primero aprobar esta spec (`spec:`), luego escribir tests en rojo (`test: ... (rojo)`), luego implementar (`feat: ... (verde)`).

- [x] **T0 (Spec):** Crear `specs/016-falla-27-profundidad/{spec.md,plan.md,tasks.md}` → commit `spec: 016 falla 27 profundidad` y esperar aprobación antes de implementar.
- [x] **Ciclo 1 (`CA-1`, `CA-2`, `CA-3` · Regla `depthLimit(6)` y mensaje controlado):**
  - Tests en rojo: `tests/seguridad-graphql.test.ts` (`CA-1` profundidad > 6 rechazada con 400 / `BAD_USER_INPUT` y 0 SQL, `CA-2` evasión con fragmentos rechazada, `CA-3` profundidad <= 6 permitida).
  - Implementación en verde: integrar `depthLimit(MAX_PROFUNDIDAD_OPERACION)` en `obtenerReglasValidacion()` y normalizar el mensaje en `crearFormateadorError()` en `src/graphql/seguridad.ts`.
- [x] **Documentación y verificación final:** completar `Falla 27` en `SEGURIDAD-GRAPHQL.md`, ejecutar `npm run typecheck`, `npx vitest run --no-file-parallelism`, `npm run test:seguridad` y `npm run check:security` en verde; abrir PR hacia `dev` sin squash.
