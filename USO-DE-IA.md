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

---

## Entrada 3 — Código de error sobreescrito y multiplicador excesivo en límite de costo (Falla 28)

- **Integrante:** Integrante 3 (Clara)
- **Fecha:** 2026-12-20
- **Qué se le pidió al agente:** Implementar la regla AST de límite de costo (`crearReglaLimiteCosto(500)`) en `src/graphql/seguridad.ts` para rechazar consultas costosas con `extensions.code = "TOO_MANY_REQUESTS"` antes de ejecutar resolvers, sin romper las consultas legítimas existentes.
- **Qué devolvió el agente:**
  1. En `crearReglaLimiteCosto`, el agente reportó el `GraphQLError` con `extensions: { code: 'TOO_MANY_REQUESTS', esErrorControlado: true }`, pero `crearFormateadorError()` tenía hardcodeado `extensions: { code: 'BAD_USER_INPUT' }` para todo error de validación marcado con `esErrorControlado: true`.
  2. Además, asignó multiplicador `2` a campos de objeto único (`mesa`, `producto`), elevando el costo de la consulta válida de profundidad 6 (`ConsultaProfundidadPermitida` de Falla 27) por encima de `500`.
- **Qué estaba mal o era incompleto:** Las consultas costosas terminaban devolviendo `BAD_USER_INPUT` en lugar de `TOO_MANY_REQUESTS`, y una consulta válida de profundidad 6 quedaba bloqueada por costo.
- **Cómo se detectó (test o revisión de PR):** Al correr `npm run test:seguridad` (`tests/seguridad-graphql.test.ts`): `Falla 28 CA-1/CA-2` falló con `AssertionError: expected { code: 'BAD_USER_INPUT' } to deeply equal { code: 'TOO_MANY_REQUESTS' }`, y `Falla 27 CA-3` falló con `expected 400 to be 200`.
- **Cómo se corrigió:** Se agregó `codigoControlado: 'TOO_MANY_REQUESTS'` en las extensiones del error de `crearReglaLimiteCosto` y se actualizó `crearFormateadorError()` para preservar `codigoControlado`; y se dejó multiplicador `1` para objetos únicos (reservando multiplicadores `10`/`3` para listas como `pedidos` e `items`), pasando `70/70` en `npm run test:seguridad`.

---

## Entrada 4 — Exportaciones duplicadas en `pedidos.service.ts` al agregar batching de DataLoader (F10)

- **Integrante:** Integrante 3 (Clara)
- **Fecha:** 2026-12-19
- **Qué se le pidió al agente:** Agregar las funciones batch `obtenerMesasPorIds`, `obtenerProductosPorIds` y `obtenerItemsPorPedidosIds` en `src/services/pedidos.service.ts` para conectarlas con `DataLoader` en `src/graphql/loaders.ts`.
- **Qué devolvió el agente:** Al editar `src/services/pedidos.service.ts` usando un bloque `Target` corto que coincidía exactamente con el cierre de dos funciones distintas (`obtenerPedidoPorId` y `cambiarEstadoPedido`), la herramienta aplicó el reemplazo dos veces y duplicó las tres funciones exportadas en el archivo.
- **Qué estaba mal:** El archivo dejó de compilar y falló al importarse en Vitest.
- **Cómo se detectó (test o revisión de PR):** Al ejecutar `npm run typecheck` (`TS2323: Cannot redeclare exported variable`) y `npx vitest run tests/unit/loaders.test.ts` (`RolldownError: Duplicated export`).
- **Cómo se corrigió:** Se eliminó el bloque duplicado en `src/services/pedidos.service.ts` usando un contexto único de líneas vecinas, tras lo cual `npm run typecheck` pasó con `0` errores y `tests/unit/loaders.test.ts` pasó `2/2`.

---

## Entrada 5 — Corrupción UTF-8 y edición colateral de tests existentes al implementar bloqueo de batching (Falla 29)

- **Integrante:** Integrante 2 (Matías)
- **Fecha:** 2026-12-15 / 2026-12-16
- **Qué se le pidió al agente:** Implementar la mitigación de la **Falla 29** (`specs/014-falla-29-batching/`, rama `Feat/BAtching-Vuln-014-29-ML`): configurar `allowBatchedHttpRequests: false` en `crearServidorApollo()` y devolver en `formatError` un error controlado en castellano con `extensions.code = "BAD_USER_INPUT"`.
- **Qué devolvió el agente:** En los commits `736b9a1` y `1a5ed36`, el agente introdujo el mensaje `MENSAJE_BATCHING_DESHABILITADO` con caracteres UTF-8 corruptos (`'No se permite enviar m?ltiples operaciones GraphQL en una misma petici?n.'`) en `src/graphql/seguridad.ts` y en el bloque de Falla 29 de `tests/seguridad-graphql.test.ts`, y además reescribió otros bloques previos de `tests/seguridad-graphql.test.ts` alterando tildes/caracteres (convirtiéndolos en mojibake `Ã³`, `Ã¡`, `Â·`).
- **Qué estaba mal o era incompleto:**
  1. Devolver mensajes al cliente con signos `?` en lugar de tildes válidas rompe la calidad del contrato de error en castellano exigido en `AGENTS.md`.
  2. La edición del agente modificó codificación y títulos en bloques de tests ya aprobados (Fallas 25, 26 y 31) sin relación con la tarea de Falla 29.
- **Cómo se detectó (test o revisión de PR):** Al revisar los diffs de `tests/seguridad-graphql.test.ts` y `src/graphql/seguridad.ts` durante la integración de la rama siguiente (`015-falla-32-tamano-body-csrf-sesion`).
- **Cómo se corrigió:** En el commit `044b240` se restauró la codificación UTF-8 correcta en los bloques afectados de `tests/seguridad-graphql.test.ts` (Fallas 25, 26 y 31), y en la rama de pulido final (`chore/pulido-final-entrega`) se completó la corrección coordinada alineando primero el test con `specs/014-falla-29-batching/spec.md` (en rojo) y luego corrigiendo `MENSAJE_BATCHING_DESHABILITADO` en `src/graphql/seguridad.ts` (en verde).

---

## Entrada 6 — `resetearDatosPrueba()` sin `RESTART IDENTITY` bajo rol restringido y aserciones rígidas en E2E (Spec 020)

- **Integrante:** Integrante 2 (Matías)
- **Fecha:** 2026-12-17
- **Qué se le pidió al agente:** Escribir el recorrido E2E del cliente en `tests/e2e/cliente-pedido.spec.ts` (`CA-6` de `specs/020-migracion-index-app-e2e/`) usando las mutaciones `resetear` y `sembrar` en `beforeEach` para dejar la base en estado determinista.
- **Qué devolvió el agente:** En `04c829e`, el agente generó el test llenando `#pedido-mesa` con `'4'` y validando textos exactos (`'recibido!'`, `'El carrito está vacío.'`), mientras que `resetearDatosPrueba()` en `src/inicializar.ts` ejecutaba seis `DELETE FROM ...` independientes sin reiniciar las secuencias de PostgreSQL/PGlite.
- **Qué estaba mal o era incorrecto:**
  1. Con `DELETE FROM ...`, los IDs autoincrementales de `mesas`, `productos` y `pedidos` seguían incrementándose entre ejecuciones en lugar de reiniciarse de forma determinista desde `1`.
  2. Además, en `NODE_ENV=test`, PGlite/PostgreSQL opera bajo el rol de mínimos privilegios `origen_app`, que no tiene permisos para ejecutar `TRUNCATE ... RESTART IDENTITY CASCADE` sin cambiar temporalmente de rol (`RESET ROLE` / `SET ROLE origen_app`).
  3. El test E2E fallaba por aserciones rígidas contra el texto real renderizado por `app.js`.
- **Cómo se detectó (test o revisión de PR):** Al ejecutar el recorrido E2E real con Playwright (`npm run test:e2e`) contra el servidor en `localhost:8080` con `NODE_ENV=test`.
- **Cómo se corrigió:** En el commit `8d62e91` se reemplazaron los `DELETE` de `resetearDatosPrueba()` en `src/inicializar.ts` por `RESET ROLE` → `TRUNCATE TABLE pedido_items, pedidos, comentarios, mesas, productos, usuarios RESTART IDENTITY CASCADE` → `SET ROLE origen_app`, y se ajustó `tests/e2e/cliente-pedido.spec.ts` para usar la mesa `'1'` y aserciones acordes al comportamiento real del flujo cliente.
