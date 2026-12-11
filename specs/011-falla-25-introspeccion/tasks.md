# Tareas 011 — Falla 25: Introspección y landing page abiertas en producción

> Orden obligatorio SDD → TDD incremental (baby steps):
> commit `spec:`, luego `test: ... CA-X (rojo)` → `fix: ... CA-X (verde)` por cada ciclo.

- [x] **T0 (Spec):** Observar la vulnerabilidad en `localhost` y redactar `specs/011-falla-25-introspeccion/{spec.md,plan.md,tasks.md}` → commit `spec: 011 falla 25 introspeccion y landing page en produccion`.
- [x] **Ciclo 1 (`CA-1` y `CA-3` · Detección dinámica de producción, bloqueo de `__schema`/`__type`/alias/fragmentos/`GET` y mensaje seguro en castellano):**
  - Test en rojo: `tests/seguridad-graphql.test.ts` (`CA-1`: `esProduccion()` dinámico + `__schema` y `__type` con mensaje seguro en castellano sin `"Apollo Server"`; `CA-3`: evasión vía `GET` con preflight y vía alias + fragmento). Confirmar fallo con `npm run test:seguridad` → commit `test: 011 falla 25 bloqueo introspeccion y mensaje seguro CA-1 CA-3 (rojo)`.
  - Implementación en verde: actualizar `esProduccion()` y `formatearError()` en `src/graphql/seguridad.ts` + `introspection: !produccion` en `src/graphql/servidor.ts`. Verificar `npm run typecheck` y `npm run test:seguridad` → commit `fix: 011 falla 25 bloqueo introspeccion y mensaje seguro CA-1 CA-3 (verde)`.
- [x] **Ciclo 2 (`CA-2` · Deshabilitar landing page / Apollo Sandbox / Playground en producción):**
  - Test en rojo: `tests/seguridad-graphql.test.ts` (`CA-2`: `GET /graphql` con `Accept: text/html` debe responder HTTP `400` sin preflight o HTTP `406` con `Apollo-Require-Preflight: true`, y nunca `text/html` ni `"Apollo Server"`). Confirmar fallo con `npm run test:seguridad` → commit `test: 011 falla 25 landing page deshabilitada en produccion CA-2 (rojo)` (y ajuste vía `spec:` → `test: (rojo)` para HTTP `406`).
  - Implementación en verde: registrar `ApolloServerPluginLandingPageDisabled()` en `src/graphql/servidor.ts` cuando `produccion` es `true`. Verificar `npm run typecheck` y `npm run test:seguridad` → commit `fix: 011 falla 25 landing page deshabilitada en produccion CA-2 (verde)`.
- [x] **Ciclo 3 (`CA-4` · Opción explícita `produccion` en `crearServidorApollo` y pruebas de no regresión):**
  - Test en rojo: `tests/seguridad-graphql.test.ts` (`CA-4`: `crearServidorApollo({ produccion: true })` bloquea `__schema` y permite `salud` + `__typename` incluso bajo `NODE_ENV=test`; `crearServidorApollo({ produccion: false })` permite `__schema`). Confirmar fallo con `npm run test:seguridad` → commit `test: 011 falla 25 opcion produccion y no regresion CA-4 (rojo)`.
  - Implementación en verde: agregar `OpcionesServidorApollo` (`{ produccion?: boolean }`) y `nodeEnv` explícito en `src/graphql/servidor.ts`. Verificar `npm run typecheck` y `npm run test:seguridad` → commit `fix: 011 falla 25 opcion produccion y no regresion CA-4 (verde)`.
- [x] **T4 (Documentación):** Completar la sección de **Falla 25** en `SEGURIDAD-GRAPHQL.md`, registrar Entrada 2 en `USO-DE-IA.md` y marcar tareas completadas en `specs/011-falla-25-introspeccion/tasks.md` → commit `docs: 011 reflexion falla 25 en SEGURIDAD-GRAPHQL, USO-DE-IA y tareas`.
- [x] **Verificación final:** `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad` y `npm run check:security` (37/37) en verde antes de abrir PR hacia `dev`.
