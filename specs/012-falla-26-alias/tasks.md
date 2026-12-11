# Tareas 012 — Falla 26: Abuso de alias y rate limit por intento de login

> Orden obligatorio SDD → TDD incremental (baby steps):
> commit `spec:`, luego `test: ... CA-X (rojo)` → `fix: ... CA-X (verde)` por cada ciclo.

- [x] **T0 (Spec):** Observar el abuso de alias y la falta de rate limit en `Mutation.login` sobre `localhost` y redactar `specs/012-falla-26-alias/{spec.md,plan.md,tasks.md}` → commit `spec: 012 falla 26 limite de alias y rate limit por intento de login`.
- [x] **Ciclo 1 (`CA-1` y `CA-2` · Regla de límite máximo de 5 alias directos, anidados y en fragmentos):**
  - Test en rojo: `tests/seguridad-graphql.test.ts` (`CA-1`: rechaza 6 y 20 alias con `BAD_USER_INPUT`, acepta 5 alias; `CA-2`: rechaza 6+ alias vía fragmentos *inline*, fragmentos nombrados repetidos y campos anidados). Confirmar fallo con `npm run test:seguridad` → commit `test: 012 falla 26 limite de alias por operacion CA-1 CA-2 (rojo)`.
  - Implementación en verde: agregar `crearReglaLimiteAlias()` (conteo de alias con expansión de fragmentos) y registrarla en `obtenerReglasValidacion()` en `src/graphql/seguridad.ts`. Verificar `npm run typecheck` y `npm run test:seguridad` → commit `fix: 012 falla 26 limite de alias por operacion CA-1 CA-2 (verde)`.
- [x] **Ciclo 2 (`CA-3` · Prohibir múltiples `Mutation.login` en una misma operación):**
  - Test en rojo: `tests/seguridad-graphql.test.ts` (`CA-3`: rechaza 2 alias de `login` y 2 `login` vía fragmentos sobre `Mutation` con `BAD_USER_INPUT` antes de ejecutar el resolver). Confirmar fallo con `npm run test:seguridad` → commit `test: 012 falla 26 bloqueo multiples login por operacion CA-3 (rojo)`.
  - Implementación en verde: agregar conteo de invocaciones de `Mutation.login` (`MAX_LOGIN_POR_OPERACION = 1`) en `crearReglaLimiteAlias()` (`src/graphql/seguridad.ts`). Verificar `npm run typecheck` y `npm run test:seguridad` → commit `fix: 012 falla 26 bloqueo multiples login por operacion CA-3 (verde)`.
- [x] **Ciclo 3 (`CA-4` y `CA-5` · Rate limit por intento fallido en `Mutation.login` por cuenta e IP en archivo aislado):**
  - Test en rojo: `tests/seguridad-graphql-login.test.ts` (`CA-4`: 5 fallos `UNAUTHENTICATED` y 6.º `TOO_MANY_REQUESTS` por cuenta, *password spraying* por IP y ataque distribuido multi-IP; `CA-5`: expiración tras 15 minutos y logins exitosos sin consumir cupo). Confirmar fallo con `npm run test:seguridad` → commit `test: 012 falla 26 rate limit por intento de login CA-4 CA-5 (rojo)`.
  - Implementación en verde: crear `src/services/rate-limit-login.service.ts` e integrarlo en `Mutation.login` (`src/graphql/resolvers/mutation.resolver.ts`). Verificar `npm run typecheck` y `npm run test:seguridad` → commit `fix: 012 falla 26 rate limit por intento de login CA-4 CA-5 (verde)`.
- [x] **T4 (Documentación):** Completar la sección de **Falla 26** en `SEGURIDAD-GRAPHQL.md` y marcar tareas completadas en `specs/012-falla-26-alias/tasks.md` → commit `docs: 012 reflexion falla 26 en SEGURIDAD-GRAPHQL y tareas completadas`.
- [x] **Verificación final:** `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad` y `npm run check:security` (37/37) en verde antes de abrir PR hacia `dev`.
