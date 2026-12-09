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
