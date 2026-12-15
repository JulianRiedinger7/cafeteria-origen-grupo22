# Tareas 007 — Reseñas (GraphQL) y utilidades de test

> Orden SDD -> TDD incremental: spec aprobada, luego `test: ... CA-X (rojo)` -> `feat: ... CA-X (verde)` por criterio.

- [x] **T0 (Spec):** Crear `specs/007-Resenias/{spec.md,plan.md,tasks.md}` y commit `spec: 007 resenias graphql`.
- [x] **Ciclo 1 (CA-1 — listar reseñas):**
  - Test rojo: `tests/resolvers/resenias.resolver.test.ts` (`CA-1: lista reseñas públicas ordenadas de la más nueva a la más vieja`).
  - Verde: schema `Resena`/`resenias`, mapper, resolver query, codegen.
- [ ] **Ciclo 2 (CA-2 — crear reseña válida):**
  - Test rojo: `tests/resolvers/resenias.resolver.test.ts` (`CA-2: crea una reseña válida y la devuelve`).
  - Verde: mutation `crearResena` + validación Zod + servicio.
- [ ] **Ciclo 3 (CA-3 — validación crearResena):**
  - Test rojo: `tests/resolvers/resenias.resolver.test.ts` (`CA-3: rechaza reseña inválida con BAD_USER_INPUT`).
  - Verde: reglas Zod/mensajes.
- [ ] **Ciclo 4 (CA-4 — eliminar reseña ADMIN):**
  - Test rojo: `tests/resolvers/resenias.resolver.test.ts` (`CA-4: elimina reseña solo ADMIN y rechaza anónimo/no-admin`).
  - Verde: mutation `eliminarResena` + `exigirRol`.
- [ ] **Ciclo 5 (CA-5 — eliminar inexistente/id inválido):**
  - Test rojo: `tests/resolvers/resenias.resolver.test.ts` (`CA-5: eliminarResena responde NOT_FOUND o BAD_USER_INPUT según caso`).
  - Verde: manejo id inválido/inexistente.
- [ ] **Ciclo 6 (CA-6 — resetear/sembrar solo test):**
  - Test rojo: `tests/resolvers/resenias.resolver.test.ts` (o integración) (`CA-6: resetear y sembrar funcionan en test y no están disponibles en producción`).
  - Verde: mutaciones condicionales `NODE_ENV=test` + helpers de reset/seed.
- [ ] **Cierre:** `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad`, `npm run check:security`, actualizar checklist, PR a `dev`.
