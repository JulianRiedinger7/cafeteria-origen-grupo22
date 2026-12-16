# Tareas 015 — Falla 32: Tamaño de body sin límite e integración CSRF/sesión en GraphQL

> Orden obligatorio SDD → TDD incremental (baby steps):
> commit `spec:`, luego `test: ... CA-X (rojo)` → `fix: ... CA-X (verde)` por cada ciclo.

## T0 — Spec

- [ ] **T0 (Spec):** Observar en `localhost` el límite actual de body en `/graphql` y la ausencia de verificación CSRF en GraphQL; redactar `specs/015-falla-32-tamano-body-csrf-sesion/{spec.md,plan.md,tasks.md}`.
  - *Commit:* `spec: 015 falla 32 body limit e integracion csrf sesion`

## Ciclo 1 — `CA-1` (body > 100kb rechazado)

- [ ] **Test (rojo):** enviar `POST /graphql` con payload JSON > 100kb y esperar HTTP `413` + mensaje controlado en castellano + `extensions.code = "PAYLOAD_TOO_LARGE"` + sin detalles internos.
  - *Test:* `tests/seguridad-graphql.test.ts` (o `tests/integracion/graphql-seguridad-http.test.ts`).
  - *Commit test:* `test: 015 falla 32 rechaza body mayor a 100kb CA-1 (rojo)`
- [ ] **Implementación (verde):** bajar límite a `100kb` y manejar `entity.too.large` con respuesta controlada.
  - *Verificación:* `npm run typecheck && npm run test:seguridad`
  - *Commit fix:* `fix: 015 falla 32 limita body graphql a 100kb CA-1 (verde)`

## Ciclo 2 — `CA-2` (operación normal no regresiona)

- [ ] **Test (rojo/confirmación):** operación GraphQL válida pequeña responde `200` con `data`.
  - *Test:* mismo archivo de seguridad/integración.
  - *Commit test (si aplica):* `test: 015 falla 32 permite operacion normal CA-2 (rojo)`
- [ ] **Implementación (verde):** ajustar middleware/orden para no romper flujo válido.
  - *Commit fix (si aplica):* `fix: 015 falla 32 mantiene operacion normal CA-2 (verde)`

## Ciclo 3 — `CA-3` (CSRF requerido en POST /graphql)

- [ ] **Test (rojo):** `POST /graphql` con mutación sin `X-CSRF-Token` debe responder `403` con `code: "CSRF_INVALID"` y mensaje CSRF en castellano, sin ejecutar la mutación.
  - *Test:* `tests/seguridad-graphql.test.ts` / integración HTTP.
  - *Commit test:* `test: 015 falla 32 exige csrf en graphql CA-3 (rojo)`
- [ ] **Implementación (verde):** aplicar `verificarCsrf` a `/graphql` (métodos no seguros) con integración de sesión.
  - *Verificación:* `npm run typecheck && npm run test:seguridad`
  - *Commit fix:* `fix: 015 falla 32 integra csrf en graphql CA-3 (verde)`

## Ciclo 4 — `CA-4` (CSRF válido + sesión integrada)

- [ ] **Test (rojo):** obtener token CSRF, hacer login (o establecer sesión), enviar mutación GraphQL autenticada con cookie `sid` + `X-CSRF-Token`; esperar éxito y contexto de usuario correcto. Validar también caso anónimo con token válido. Validar que token anónimo previo al login queda inválido tras cambio de sesión y que el token nuevo ligado al `sid` funciona.
  - *Test:* `tests/integracion/sesion-graphql.test.ts` o nuevo test de integración.
  - *Commit test:* `test: 015 falla 32 valida csrf ligado a sesion CA-4 (rojo)`
- [ ] **Implementación (verde):** ajustar emisión/verificación de token para contexto `/graphql` y actualizar `src/public/js/graphql.js` para enviar token y reintentar 1 vez solo ante `CSRF_INVALID`.
  - *Verificación:* `npm run typecheck && npm test && npm run test:seguridad`
  - *Commit fix:* `fix: 015 falla 32 integra csrf sesion cliente graphql CA-4 (verde)`

## Ciclo 5 — `CA-5` (origen inválido / defensa en profundidad)

- [ ] **Test (rojo):** POST `/graphql` con `Origin` malicioso debe rechazarse por origen con `code: "CSRF_ORIGIN_INVALID"`.
  - *Commit test:* `test: 015 falla 32 rechaza origen invalido en graphql CA-5 (rojo)`
- [ ] **Implementación (verde):** confirmar cobertura con middleware CSRF/origen.
  - *Commit fix:* `fix: 015 falla 32 valida origen en graphql CA-5 (verde)`

## T6 — Docs

- [ ] **T6 (Docs):** Completar sección **Falla 32** en `SEGURIDAD-GRAPHQL.md` (qué es, observación local, corrección, test, mejora real) y actualizar `README.md` si cambió el flujo de CSRF en frontend.
  - *Commit:* `docs: 015 documenta falla 32 body limit y csrf sesion`

## Verificación final

- [ ] `npm run codegen && npm run typecheck && npm test && npm run test:seguridad && npm run check:security`

## Notas de implementación

- `npm run test:seguridad` levanta `tests/seguridad*.test.ts` (incluye `seguridad-graphql.test.ts`); los tests nuevos de CA deben quedar en ese patrón.
- `verificarCsrf` hoy devuelve `403` JSON plano (`{ error: ... }`); se mantiene forma JSON pero se agrega `code` identificable (`CSRF_INVALID` / `CSRF_ORIGIN_INVALID`) según `plan.md` para evitar ambigüedad y permitir política de reintento del cliente.
- No modificar tests existentes para que pasen: si la integración CSRF rompe alguno, ajustar la implementación/fixtures de setup (emitiendo token) solo donde el contrato lo exija y justificarlo en el PR.