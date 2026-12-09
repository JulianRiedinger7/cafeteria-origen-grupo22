# Tareas 009 — Administración en GraphQL y ruta REST de imágenes

> Orden obligatorio SDD → TDD incremental (baby steps):
> commit `spec:`, luego `test CA-X (rojo)` → `feat CA-X (verde)` por cada criterio.

- [ ] **T0 (Spec):** Redactar `specs/009-admin-graphql/{spec.md,plan.md,tasks.md}` → commit `spec: 009 administracion usuarios cambiarRol reportePorOrigen probarConexion e imagenes`.
- [ ] **Ciclo 1 (`CA-1` · `Query.usuarios` solo `ADMIN`):**
  - Test en rojo: `tests/resolvers/admin.resolver.test.ts` (`CA-1: anónimo/cliente/barista/admin`).
  - Implementación en verde: `Query.usuarios` en `schema.graphql` + `npm run codegen` + `query.resolver.ts`.
- [ ] **Ciclo 2 (`CA-2` y `CA-3` · `Mutation.cambiarRol` y bloqueo de propio rol):**
  - Test en rojo: `tests/resolvers/admin.resolver.test.ts` (`CA-2` roles, validación Zod, `NOT_FOUND`, caso feliz; `CA-3` auto-cambio bloqueado con `FORBIDDEN`).
  - Implementación en verde: `Mutation.cambiarRol` en `schema.graphql` + `npm run codegen` + `mutation.resolver.ts`.
- [ ] **Ciclo 3 (`CA-4` · `Query.reportePorOrigen`):**
  - Test en rojo: `tests/resolvers/admin.resolver.test.ts` (`CA-4: roles, fechas inválidas/SQLi, agrupación con y sin rango`).
  - Implementación en verde: `type ReporteOrigen` + `Query.reportePorOrigen` en `schema.graphql` + `npm run codegen` + `reportes.service.ts` + `query.resolver.ts`.
- [ ] **Ciclo 4 (`CA-5` · `Mutation.probarConexion`):**
  - Test en rojo: `tests/resolvers/admin.resolver.test.ts` (`CA-5: roles, lista blanca / payloads de comandos → BAD_USER_INPUT, host permitido → boolean`).
  - Implementación en verde: `Mutation.probarConexion` en `schema.graphql` + `npm run codegen` + `src/services/conexion.service.ts` + `mutation.resolver.ts`.
- [ ] **Ciclo 5 (`CA-6` · Ruta REST `POST /api/admin/imagenes`):**
  - Test en rojo: `tests/integracion/imagenes-rest.test.ts` (`CA-6: auth, extensión prohibida, MIME falso, PNG válido`).
  - Implementación en verde: `src/routes/imagenes.routes.ts` montada en `POST /api/admin/imagenes` en `src/app.ts` y reutilizada en `admin.routes.ts`.
- [ ] **Verificación final:** `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad` y `npm run check:security` en verde.
