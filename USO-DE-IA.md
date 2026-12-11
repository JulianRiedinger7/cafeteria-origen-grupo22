# Bitácora de uso crítico de agentes de IA

Registro de al menos **5 entradas** donde el agente produjo código incorrecto, incompleto o inseguro, cómo se detectó y cómo se corrigió. **Al menos 2 entradas deben corresponder a las fallas nuevas de GraphQL (25 a 32).**

---

## Entrada 1 — Base de datos en memoria (PGlite) rompió `CMD-01` y corría como superusuario (Setup / Seguridad TP4)

- **Integrante:** Integrante 1 (Julián)
- **Fecha:** 2026-12-04
- **Qué se le pidió al agente:** Configurar `src/db.ts` con PGlite en memoria para que `npm test` y `npm run test:seguridad` corrieran en Vitest sin necesitar Docker.
- **Qué devolvió el agente:** En una primera versión de `src/db.ts`, el agente inicializó el esquema llamando a `cliente.exec(esquemaSql)` y dejó la instancia en memoria ejecutando consultas con el usuario por defecto de PostgreSQL (`postgres`, que es superusuario).
- **Qué estaba mal o era inseguro:**
  1. Usar `.exec(...)` disparó el control estático `CMD-01` (que prohíbe `exec(` en `src/` por riesgo de inyección de comandos), bajando el checklist de 37/37 a 36/37.
  2. Correr los tests en memoria como superusuario `postgres` violaba el principio de mínimos privilegios del TP4 (fallaba la verificación de `rolsuper = false` en `tests/seguridad.test.ts`) y habría ocultado errores reales de permisos del usuario `origen_app`.
- **Cómo se detectó (test o revisión de PR):** Al ejecutar `npm run check:security` (reportó `✘ CMD-01` en `src/db.ts:61`) y al revisar `tests/seguridad.test.ts` (línea 232, verificación de superusuario) antes de migrar la suite.
- **Cómo se corrigió:** Se reemplazó `cliente.exec()` por un divisor de sentencias ejecutadas con `cliente.query(...)` y se creó el rol `origen_app` con permisos mínimos seguido de `SET ROLE origen_app` al inicializar PGlite. Con eso `npm run check:security` volvió a 37/37 y `npm run test:seguridad` pasó 29/29 sin Docker.

---

## Entrada 2 — Expectativa HTTP incorrecta (`400` en lugar de `406`) al deshabilitar la landing page en Apollo Server 4 (Falla 25)

- **Integrante:** Integrante 1 (Julián)
- **Fecha:** 2026-12-10
- **Qué se le pidió al agente:** Redactar la especificación Spec-Kit (`specs/011-falla-25-introspeccion/`) y ejecutar TDD incremental para deshabilitar introspección y *landing page* en producción (Falla 25).
- **Qué devolvió el agente:** En `CA-2` de `specs/011-falla-25-introspeccion/spec.md` y en el test inicial en rojo (`6aa2d2f`), el agente asumió que al instalar `ApolloServerPluginLandingPageDisabled()`, una petición `GET /graphql` con `Accept: text/html` y cabecera `Apollo-Require-Preflight: true` respondería HTTP `400` (*Bad Request*).
- **Qué estaba mal o era incompleto:** El agente leyó parcialmente el flujo de `ApolloServer.js` y pasó por alto la negociación de contenido GraphQL-over-HTTP en `runHttpQuery.js`: sin cabecera de preflight, `csrfPrevention` rechaza primero con HTTP `400`; pero cuando el cliente sí envía `Apollo-Require-Preflight: true` junto con `Accept: text/html` (sin aceptar `application/json`), Apollo Server 4 comprueba que no hay *landing page* HTML disponible y responde **HTTP `406 Not Acceptable`** (comportamiento más estricto y conforme a HTTP/RFC 9110).
- **Cómo se detectó (test o revisión de PR):** Al implementar `ApolloServerPluginLandingPageDisabled()` en el Ciclo 2 de TDD y ejecutar `npx vitest run --config vitest.seguridad.config.mts tests/seguridad-graphql.test.ts`, que falló con `AssertionError: expected 406 to be 400`.
- **Cómo se corrigió:** Respetando la regla de `AGENTS.md` (*nunca modificar un test para que pase*), se revirtió el cambio sin commitear en `src/graphql/servidor.ts`, primero se corrigió `CA-2` en `specs/011-falla-25-introspeccion/{spec.md,tasks.md}` (`7d61e5c`), luego se actualizó el test confirmando que seguía fallando en rojo contra el código sin corregir (`expected 200 to be 406`, `8bf8f1e`) y recién después se reimplementó `ApolloServerPluginLandingPageDisabled()` pasando 7/7 en verde (`2e403b6`).
