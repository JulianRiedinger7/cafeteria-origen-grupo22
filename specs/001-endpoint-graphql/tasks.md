# Tareas 001 — Endpoint GraphQL único y helpers base de seguridad

> Orden obligatorio SDD → TDD incremental (baby steps):
> primero commit `spec:`, y luego un ciclo `test (rojo)` → `feat (verde)` (y `refactor:` si aplica) por cada criterio o unidad mínima.

- [ ] **T0 (Spec):** Redactar `specs/001-endpoint-graphql/{spec.md,plan.md,tasks.md}` → commit `spec: 001 endpoint graphql y helpers base`.
- [ ] **Ciclo 1 (`CA-6` · Validación Zod):**
  - Test en rojo: `tests/unit/seguridad-graphql.test.ts` (`CA-6: validarConZod ...`).
  - Implementación en verde: `src/graphql/seguridad.ts` (códigos, fábricas de error y `validarConZod`).
- [ ] **Ciclo 2 (`CA-7` · Control de sesión y roles):**
  - Test en rojo: `tests/unit/seguridad-graphql.test.ts` (`CA-7: exigirSesion / exigirRol ...`).
  - Implementación en verde: `src/graphql/loaders.ts`, tipos base en `src/graphql/contexto.ts`, `exigirSesion` y `exigirRol` en `src/graphql/seguridad.ts`.
- [ ] **Ciclo 3 (`CA-8` · `formatearError` sin stack trace):**
  - Test en rojo: `tests/unit/seguridad-graphql.test.ts` (`CA-8: formatearError ...`).
  - Implementación en verde: `formatearError` en `src/graphql/seguridad.ts`.
- [ ] **Ciclo 4 (`CA-5` · Contexto HTTP y DataLoaders por petición):**
  - Test en rojo: `tests/integracion/graphql-endpoint.test.ts` (`CA-5: crearContexto ...`).
  - Implementación en verde: `crearContexto` en `src/graphql/contexto.ts`.
- [ ] **Ciclo 5 (`CA-4` · Esquema SDL, codegen y `server.executeOperation`):**
  - Test en rojo: `tests/resolvers/salud.resolver.test.ts` (`CA-4: Query Salud ...`).
  - Implementación en verde: `src/graphql/schema.graphql`, `npm run codegen`, `src/graphql/resolvers/query.resolver.ts`, `src/graphql/resolvers/index.ts`, `src/graphql/servidor.ts`.
- [ ] **Ciclo 6 (`CA-1`, `CA-2`, `CA-3`, `CA-9` · Montaje HTTP `POST /graphql`):**
  - Test en rojo: `tests/integracion/graphql-endpoint.test.ts` (`CA-1`, `CA-2`, `CA-3`, `CA-9`).
  - Implementación en verde: montar `/graphql` en `src/app.ts` e invocar `inicializarGraphql()` en `src/server.ts`.
- [ ] **Verificación final:** `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad` y `npm run check:security` en verde.
