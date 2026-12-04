# Tareas NNN — <Nombre de la funcionalidad o falla>

> Orden obligatorio: primero aprobar esta spec (`spec:`), luego escribir tests en rojo (`test: ... (rojo)`), luego implementar (`feat: ... (verde)`).

- [ ] **T1:** Actualizar `src/graphql/schema.graphql` y ejecutar `npm run codegen`.
  - *Verificación:* `npm run typecheck` sin errores ni `any`.
- [ ] **T2:** Escribir tests unitarios de validación Zod / helpers (`CA-1`, `CA-2`).
  - *Test:* `tests/unit/<modulo>.test.ts`
- [ ] **T3:** Escribir tests de resolvers con `server.executeOperation` cubriendo caso feliz, errores con `extensions.code` y contextos de rol (`CA-1`..`CA-N`).
  - *Test:* `tests/resolvers/<modulo>.test.ts`
- [ ] **T4:** Escribir tests de integración HTTP / seguridad (si aplica).
  - *Test:* `tests/integracion/<modulo>.test.ts` o `tests/seguridad-graphql.test.ts`
- [ ] **T5:** Implementar servicio/resolver/loader hasta dejar toda la suite en verde (`npm test`, `npm run test:seguridad`, `npm run check:security`).
- [ ] **T6:** Refactorizar si hace falta y documentar ejemplo de operación en `README.md` (y reflexión en `SEGURIDAD-GRAPHQL.md` si es una falla 25–32).
