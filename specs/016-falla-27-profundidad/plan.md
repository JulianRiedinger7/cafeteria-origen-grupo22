# Plan técnico 016 — Falla 27: Límite de profundidad (máx. 6)

## 1. Archivos a crear o modificar

### Archivos modificados
- `src/graphql/seguridad.ts`:
  - Exportar `MAX_PROFUNDIDAD_OPERACION = 6`.
  - Importar `depthLimit from 'graphql-depth-limit'` y agregar `depthLimit(MAX_PROFUNDIDAD_OPERACION)` dentro de `obtenerReglasValidacion()`.
  - En `crearFormateadorError()`, interceptar el error de `graphql-depth-limit` (`/exceeds maximum operation depth of \d+/i`) y devolver `extensions.code = "BAD_USER_INPUT"` con mensaje `"La consulta supera la profundidad máxima permitida (6)."` tanto en desarrollo como en producción.
- `tests/seguridad-graphql.test.ts`:
  - Agregar el bloque `Seguridad GraphQL · Falla 27 (Límite de profundidad)` cubriendo `CA-1`, `CA-2` y `CA-3`.
- `SEGURIDAD-GRAPHQL.md`:
  - Completar la sección `## Falla 27 — Consultas profundas` (qué es, cómo se observó en `localhost`, cómo se corrigió, qué test la cubre y qué cambiaría en un proyecto real).

## 2. Diseño detallado

- `obtenerReglasValidacion()` ya es consumido por `crearServidorApollo()` en `src/graphql/servidor.ts` (`validationRules: obtenerReglasValidacion()`).
- Al agregar `depthLimit(MAX_PROFUNDIDAD_OPERACION)`, toda operación enviada a `POST /graphql` o `server.executeOperation` valida su profundidad máxima (incluyendo fragmentos) antes de ejecutar resolvers.
- Se verifica con `db.contarConsultas()` o espía de servicio que una consulta profunda (> 6) dispara **0** consultas SQL.

## 3. Riesgos de seguridad

- **DoS por recursión cíclica (`Pedido.mesa` ↔ `Mesa.pedidos`):** mitigado en fase AST con tope estricto 6.
- **Evasión con fragmentos:** `graphql-depth-limit` resuelve `FragmentSpread` e `InlineFragment` al calcular la profundidad.
