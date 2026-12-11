# Sesión 03 — Seguridad en GraphQL (Fallas 25, 26 y 31)

- **Fecha:** 2026-12-10
- **Integrante:** Integrante 1 (Julián)
- **Agente de IA:** Antigravity (`Co-Authored-By: Antigravity <noreply@antigravity.dev>`)
- **ID de conversación:** `7be14e00-588f-4a21-bcf9-872a74016572`
- **Alcance:** Fallas de seguridad propias de GraphQL asignadas al Integrante 1:
  - **Falla 25:** Introspección y *landing page* abiertas en producción (`fix/falla-25-introspeccion`, PR #37 · `db53826`)
  - **Falla 26:** Abuso de alias y *rate limit* contado por intento de login (`fix/falla-26-alias`, PR #38 · `c4a9296`)
  - **Falla 31:** Mensajes que filtran el esquema y sugerencias `"Did you mean...?"` en producción (`fix/falla-31-sugerencias`, PR #39 · `4d7137f`)
- **Metodología aplicada:** Observación empírica en `localhost` → Spec-Kit (`spec:`) → TDD incremental criterio por criterio (`test: ... (rojo)` → `fix: ... (verde)`) → reflexión en `SEGURIDAD-GRAPHQL.md` (y registro crítico en `USO-DE-IA.md`) → PR revisado hacia `dev` sin *squash*.

---

## Parte 1 — Falla 25: Introspección y landing page abiertas en producción (`fix/falla-25-introspeccion`)

### Turno 1 · Usuario

> Vamos a trabajar las fallas nuevas de seguridad de GraphQL que me tocan como Integrante 1 (Julián):
> - Falla 25: Introspección abierta en producción (rama `fix/falla-25-introspeccion`)
> - Falla 26: Abuso de alias y rate limit contado por intento de login (rama `fix/falla-26-alias`)
> - Falla 31: Mensajes que filtran el esquema / sugerencias "¿Quisiste decir...?" en producción (rama `fix/falla-31-sugerencias`)
>
> Esta conversación la vamos a exportar al final a `docs/sesiones/03-seguridad.md`, así que mantené todo bien prolijo y trazable.
>
> Arranquemos con la Falla 25 (`fix/falla-25-introspeccion`): primero verificá el estado de `dev`, explicame cómo vamos a observar la introspección abierta en `localhost` y redactemos `specs/011-falla-25-introspeccion/`.

### Turno 1 · Agente (verificación de `dev`, observación en `localhost` y Spec 011)

1. **Verificación inicial de `dev` (`0af1843`):**
   - `git status`: rama `dev` limpia y sincronizada con `origin/dev`.
   - `npm run typecheck`: OK (0 errores).
   - `npm test`: 11 archivos · **69/69 tests en verde**.
   - `npm run test:seguridad`: 3 archivos · **29/29 tests en verde**.
   - `npm run check:security`: **37/37 controles críticos en verde**.
   - Se creó la rama `fix/falla-25-introspeccion` desde `dev`.

2. **Observación empírica en `localhost` (antes de corregir):**
   - **En `NODE_ENV=development` (valor por defecto / `docker-compose.yml`):**
     - `POST /graphql` con `query IntrospeccionEsquema { __schema { queryType { name } mutationType { name } types { name kind } } }` → **HTTP `200`**, devolvió el esquema completo (`Query`, `Mutation`, `Usuario`, `Rol`, `ReporteOrigen`, etc.) sin autenticación.
     - `POST /graphql` con `query IntrospeccionTipo { __type(name: "Mutation") { name fields { name args { name } } } }` → **HTTP `200`**, listó `login`, `logout`, `cambiarRol` y `probarConexion` con todos sus argumentos.
     - `GET /graphql` con `Accept: text/html` → **HTTP `200`** (`text/html`, 3.524 bytes) con el **Apollo Sandbox** embebido (`ApolloServerPluginLandingPageLocalDefault`).
   - **En `NODE_ENV=production` (antes de corregir):**
     - `GET /graphql` con `Accept: text/html` → **HTTP `200`** (`text/html`, 2.881 bytes) sirviendo `ApolloServerPluginLandingPageProductionDefault` (`<title>Apollo Server</title>`, scripts hacia el CDN de Apollo y versión `@apollo/server@4.13.0`).
     - `POST /graphql` con `__schema` / `__type` → **HTTP `400`** con el mensaje en inglés que filtra tecnología y pistas internas de configuración:
       ```json
       {"errors":[{"message":"GraphQL introspection is not allowed by Apollo Server, but the query contained __schema or __type. To enable introspection, pass introspection: true to ApolloServer in production","locations":[{"line":1,"column":30}],"extensions":{"code":"BAD_USER_INPUT"}}]}
       ```
     - Además, `esProduccion()` en `src/graphql/seguridad.ts` leía `config.nodeEnv` congelado al importar `src/config.ts`, y `src/graphql/servidor.ts` no configuraba explícitamente `introspection` ni `ApolloServerPluginLandingPageDisabled()`.

3. **Spec 011 creada y commiteada:**
   - Archivos: `specs/011-falla-25-introspeccion/{spec.md,plan.md,tasks.md}` con `CA-1` a `CA-4`.
   - Commit: `739109c` `spec: 011 falla 25 introspeccion y landing page en produccion`.

---

### Turno 2 · Usuario

> spec aprobado, podemos comenzar con el primer ciclo de TDD

### Turno 2 · Agente (TDD incremental, hallazgo de HTTP 406 y cierre de Falla 25)

1. **Ciclo 1 (`CA-1` y `CA-3` · detección dinámica, bloqueo de `__schema`/`__type`/alias/fragmentos/`GET` y mensaje seguro):**
   - **Rojo (`1646e55`):** se creó `tests/seguridad-graphql.test.ts` (incluido por `npm run test:seguridad`). Vitest confirmó **5/5 fallos**: `esProduccion()` devolvió `false` con `NODE_ENV=production` y Apollo filtró `"GraphQL introspection is not allowed by Apollo Server..."`.
   - **Verde (`45c08c2`):** `esProduccion()` pasó a evaluar `process.env.NODE_ENV === 'production'` dinámicamente, `formatearError()` interceptó `validationErrorCode === 'INTROSPECTION_DISABLED'` devolviendo `"La introspección de GraphQL está deshabilitada en este entorno."` (`BAD_USER_INPUT`), y `crearServidorApollo()` declaró `introspection: !produccion`. Vitest: **5/5 en verde** + `typecheck` OK.

2. **Ciclo 2 (`CA-2` · deshabilitar landing page / Sandbox) — Hallazgo crítico registrado en `USO-DE-IA.md`:**
   - **Rojo inicial (`6aa2d2f`):** se agregaron 2 tests para `GET /graphql` con `Accept: text/html` (sin y con `Apollo-Require-Preflight: true`), ambos esperando HTTP `400`. Vitest confirmó **2/2 fallos** (`expected 200 to be 400`).
   - **Desvío detectado al implementar `ApolloServerPluginLandingPageDisabled()`:** el primer test pasó (`400` por `csrfPrevention`), pero el segundo (con `Apollo-Require-Preflight: true` y `Accept: text/html`) falló con:
     ```text
     AssertionError: expected 406 to be 400
     ```
     Al inspeccionar `node_modules/@apollo/server/dist/cjs/runHttpQuery.js:147`, se comprobó que cuando pasa CSRF y no hay *landing page* HTML, Apollo Server 4 aplica negociación de contenido GraphQL-over-HTTP y responde **HTTP `406 Not Acceptable`** (al negarse a servir `text/html`).
   - **Corrección respetando la regla de `AGENTS.md` (no modificar un test para que pase):**
     1. Se revirtió la implementación sin commitear en `src/graphql/servidor.ts`.
     2. Primero se actualizó la especificación: `7d61e5c` `spec: 011 aclarar HTTP 406 en CA-2 para GET con Accept text/html y preflight`.
     3. Luego se ajustó el test y se verificó que **seguía fallando en rojo** contra el código sin corregir (`expected 200 to be 406`): `8bf8f1e` `test: 011 falla 25 ajustar expectativa HTTP 406 en CA-2 (rojo)`.
     4. Recién entonces se aplicó `ApolloServerPluginLandingPageDisabled()` en `src/graphql/servidor.ts`, pasando **7/7 en verde**: `2e403b6` `fix: 011 falla 25 landing page deshabilitada en produccion CA-2 (verde)`.

3. **Ciclo 3 (`CA-4` · opción explícita `{ produccion }` y no regresión):**
   - **Rojo (`7571ebe`):** se probaron `crearServidorApollo({ produccion: true })` bajo `NODE_ENV=test` (bloquea `__schema`, permite `salud` y `__typename`) y `crearServidorApollo({ produccion: false })` bajo `NODE_ENV=production` (mantiene `__schema` disponible en desarrollo). Vitest confirmó **2 fallos** (`expected 200 to be 400` y `expected 400 to be 200`).
   - **Verde (`1411d04`):** se agregó `OpcionesServidorApollo` y `nodeEnv` explícito en `src/graphql/servidor.ts`. Vitest: **9/9 en verde** + `typecheck` OK.

4. **Documentación y verificación final de Falla 25:**
   - Re-verificación en vivo en `localhost` con `NODE_ENV=production`: `__schema`, `__type` y `GET /graphql` (`Accept: text/html`) devolvieron `400` JSON sin HTML ni detalles internos.
   - Commit `0dcb975`: sección de Falla 25 en `SEGURIDAD-GRAPHQL.md`, **Entrada 2** en `USO-DE-IA.md` y tareas marcadas en `specs/011-falla-25-introspeccion/`.
   - Verificación completa: `codegen` OK · `typecheck` OK · `npm test` **69/69** · `npm run test:seguridad` **38/38** (4 archivos) · `npm run check:security` **37/37**.
   - PR #37 revisado y mergeado a `dev` sin *squash* (`db53826`).

---

## Parte 2 — Falla 26: Abuso de alias y rate limit por intento de login (`fix/falla-26-alias`)

### Turno 3 · Usuario

> La PR fue revisada y mergeada a dev. Podemos arrancar con la falla 26 de abuso de alias

### Turno 3 · Agente (sincronización de `dev`, observación en `localhost` y Spec 012)

1. Se actualizó `dev` (`db53826`) y se creó la rama `fix/falla-26-alias`.
2. **Observación empírica en `localhost` (antes de corregir):**
   - **20 alias en 1 POST (`query AbusoAlias { a1: salud ... a20: salud }`):** respondió **HTTP `200`**, 20 campos en `data` y `0` errores (`obtenerReglasValidacion()` devolvía `[]`).
   - **8 alias de `Mutation.login` en 1 POST (`mutation FuerzaBrutaAlias { i1: login(...) ... i8: login(...) }`):** respondió **HTTP `200`**, no fue bloqueada en validación y llegó a ejecutar `bcrypt`/BD sobre `i1` (los demás solo se cortaron por propagación de tipo no nulo `Usuario!`, no por una defensa explícita).
   - **8 peticiones HTTP consecutivas con `Mutation.login` fallido contra `barista`:** **8/8 devolvieron HTTP `200` con `UNAUTHENTICATED`** sin ningún `TOO_MANY_REQUESTS`, porque `express-rate-limit` del TP4 (`src/routes/auth.routes.ts`) protege únicamente la ruta REST `/api/auth/login`.
3. **Spec 012 creada y commiteada:**
   - Archivos: `specs/012-falla-26-alias/{spec.md,plan.md,tasks.md}` con `CA-1` a `CA-5`.
   - Commit: `bb1269d` `spec: 012 falla 26 limite de alias y rate limit por intento de login`.

---

### Turno 4 · Usuario

> spec revisado y aprobado. Comencemos con el primer ciclo de TDD

### Turno 4 · Agente (TDD incremental y cierre de Falla 26)

1. **Ciclo 1 (`CA-1` y `CA-2` · límite máximo de 5 alias efectivos por operación):**
   - **Rojo (`c15464e`):** tests en `tests/seguridad-graphql.test.ts` para 6 y 20 alias directos, 5 alias válidos, 6 alias en fragmento *inline*, fragmento nombrado de 2 alias propagado 3 veces (`...Bloque ...Bloque ...Bloque`) y alias anidados. Vitest confirmó **5 fallos** (`expected 200 to be 400`).
   - **Verde (`824769f`):** se implementó `crearReglaLimiteAlias()` en `src/graphql/seguridad.ts` con expansión de fragmentos y protección contra ciclos, registrada en `obtenerReglasValidacion()`. Vitest: **15/15 en verde** + `typecheck` OK.

2. **Ciclo 2 (`CA-3` · prohibir múltiples `Mutation.login` por operación):**
   - **Rojo (`37db302`):** tests verificando rechazo con HTTP `400` / `BAD_USER_INPUT` y 0 llamadas a `usuarios.autenticar` ante 2 alias de `login` y 2 `login` en fragmentos sobre `Mutation`. Vitest confirmó **2 fallos** (`expected 200 to be 400`).
   - **Verde (`4736b31`):** se agregó `MAX_LOGIN_POR_OPERACION = 1` dentro de `crearReglaLimiteAlias()`. Vitest: **17/17 en verde** + `typecheck` OK.

3. **Ciclo 3 (`CA-4` y `CA-5` · rate limit contado por intento fallido en `Mutation.login`):**
   - **Rojo (`b69de38`):** se creó el archivo aislado `tests/seguridad-graphql-login.test.ts` cubriendo bloqueo al 6.º intento por `POST /graphql` (sin invocar `usuarios.autenticar`), *password spraying* desde misma IP contra 6 usuarios distintos, ataque distribuido desde 6 IPs distintas contra la misma cuenta, desbloqueo tras ventana de 15 minutos y 7 logins válidos consecutivos sin consumo de cupo. Vitest confirmó **4 fallos** (los 4 escenarios de bloqueo no disparaban `TOO_MANY_REQUESTS`).
   - **Verde (`17401f8`):** se creó `src/services/rate-limit-login.service.ts` (ventana deslizante de 15 min, tope 5 fallos por `cuenta:<usuarioNormalizado>` y por `ip:<ip>`) y se integró en `Mutation.login` (`src/graphql/resolvers/mutation.resolver.ts`) leyendo la IP desde `req.ip` / `req.socket.remoteAddress` (sin confiar en `X-Forwarded-For`). Vitest: **5/5 en verde** + `typecheck` OK.

4. **Documentación y verificación final de Falla 26:**
   - Re-verificación en vivo en `localhost`: 20 alias sobre `salud` → HTTP `400 / BAD_USER_INPUT`; 8 alias de `login` → HTTP `400 / BAD_USER_INPUT` sin ejecutar resolvers; 8 POST separados → `#1`–`#5: UNAUTHENTICATED`, `#6`–`#8: TOO_MANY_REQUESTS`.
   - Commit `a3a10cf`: sección de Falla 26 en `SEGURIDAD-GRAPHQL.md` y tareas marcadas en `specs/012-falla-26-alias/`.
   - Verificación completa: `codegen` OK · `typecheck` OK · `npm test` **69/69** · `npm run test:seguridad` **51/51** (5 archivos) · `npm run check:security` **37/37**.
   - PR #38 revisado y mergeado a `dev` sin *squash* (`c4a9296`).

---

## Parte 3 — Falla 31: Mensajes que filtran el esquema y sugerencias en producción (`fix/falla-31-sugerencias`)

### Turno 5 · Usuario

> Ya revise y quedo mergeado el PR hacia dev. Podemos arrancar con la falla 31 de sugerencias

### Turno 5 · Agente (sincronización de `dev`, observación en `localhost` y Spec 013)

1. Se verificó `dev` en `c4a9296` y se creó la rama `fix/falla-31-sugerencias`.
2. **Inspección de Apollo Server 4 + observación empírica en `localhost` con `NODE_ENV=production` (con Falla 25 ya activa):**
   - Al revisar `node_modules/@apollo/server/dist/cjs/plugin/disableSuggestions/index.js` y `node_modules/graphql/utilities/coerceInputValue.js`, se descubrió que `ApolloServerPluginDisableSuggestions()` solo actúa en `validationDidStart` y **no intercepta errores de coerción de variables**.
   - Se probaron 6 payloads en `localhost` bajo `NODE_ENV=production`:
     1. `query { usuarioss { id } }` → HTTP `400`: `"Cannot query field \"usuarioss\" on type \"Query\". Did you mean \"usuarios\"?"`
     2. `mutation { cambiarRo(usuarioId: "1", rol: ADMIN) { id } }` → HTTP `400`: `"... Did you mean \"cambiarRol\"?"`
     3. `mutation { probarConexion(hostt: "127.0.0.1") }` → HTTP `400`: filtró `Did you mean "host"?` **y** `"Field \"probarConexion\" argument \"host\" of type \"String!\" is required, but it was not provided."`
     4. `query { ... on Usuari { id } }` → HTTP `400`: `"... Did you mean \"Usuario\"?"`
     5. `mutation { cambiarRol(usuarioId: "1", rol: ADMINN) { id } }` → HTTP `400`: `"... Did you mean the enum value \"ADMIN\"?"`
     6. `mutation ($r: Rol!) { cambiarRol(usuarioId: "1", rol: $r) { id } }` con `variables: { r: "ADMINN" }` → HTTP `200`: `"Variable \"$r\" got invalid value \"ADMINN\"; Value \"ADMINN\" does not exist in \"Rol\" enum. Did you mean the enum value \"ADMIN\"?"`
3. **Spec 013 creada y commiteada:**
   - Archivos: `specs/013-falla-31-sugerencias/{spec.md,plan.md,tasks.md}` con `CA-1` a `CA-4`.
   - Commit: `65cf175` `spec: 013 falla 31 desactivar sugerencias y fuga de esquema en produccion`.

---

### Turno 6 · Usuario

> spec revisada y aprobada. Podemos comenzar con el primer ciclo de TDD

### Turno 6 · Agente (TDD incremental y cierre de Falla 31)

1. **Ciclo 1 (`CA-1`, `CA-2` y `CA-4` · desactivar sugerencias y fugas de esquema en validación de producción sin regresiones):**
   - **Rojo (`15fd53a`):** tests en `tests/seguridad-graphql.test.ts` cubriendo los 5 typos de validación en producción (`CA-1`), preservación de mensajes controlados de Falla 25, Falla 26, Zod y autorización en producción (`CA-2`), y conservación de `Did you mean "usuarios"?` en desarrollo (`CA-4`). Vitest confirmó **2 fallos** en `CA-1` mostrando las fugas reales (`Did you mean "usuarios"?`, `Did you mean "host"?`).
   - **Verde (`89754f7`):** se configuraron `hideSchemaDetailsFromClientErrors: produccion`, `ApolloServerPluginDisableSuggestions()` y `formatError: crearFormateadorError({ produccion })` en `src/graphql/servidor.ts` y `src/graphql/seguridad.ts`, etiquetando los errores de `crearReglaLimiteAlias()` con `esErrorControlado: true`. Vitest: **21/21 en verde** + `typecheck` OK.

2. **Ciclo 2 (`CA-3` · sanitización de coerción de variables en producción):**
   - **Rojo (`2734b18`):** se agregó el test para `variables: { r: "ADMINN" }` y `variables: { r: 123 }` sobre `Rol!` en producción. Vitest confirmó **1 fallo en rojo** demostrando empíricamente que, **incluso con `ApolloServerPluginDisableSuggestions()` activo**, Apollo seguía devolviendo:
     ```text
     Received: "Variable "$r" got invalid value "ADMINN"; Value "ADMINN" does not exist in "Rol" enum. Did you mean the enum value "ADMIN"?"
     ```
   - **Verde (`81a3b01`):** se agregó `eliminarSugerenciasEsquema()` y la sanitización de coerción de variables (`PATRON_COERCION_VARIABLE` / `PATRON_SUGERENCIA_ESQUEMA`) en la rama `BAD_USER_INPUT` de `crearFormateadorError()` en producción. Vitest: **22/22 en verde** + `typecheck` OK.

3. **Documentación y verificación final de Falla 31:**
   - Re-verificación en vivo en `localhost` bajo `NODE_ENV=production`: las 6 pruebas devolvieron mensajes genéricos en castellano (`"La consulta GraphQL no es válida."` / `"Los parámetros enviados en la operación no son válidos."`) con `BAD_USER_INPUT`, sin `"Did you mean"` ni fuga de esquema.
   - Commit `3979755`: sección de Falla 31 en `SEGURIDAD-GRAPHQL.md` y tareas marcadas en `specs/013-falla-31-sugerencias/`.
   - Verificación completa: `codegen` OK · `typecheck` OK · `npm test` **69/69** · `npm run test:seguridad` **56/56** (5 archivos) · `npm run check:security` **37/37**.
   - PR #39 revisado y mergeado a `dev` sin *squash* (`4d7137f`).

---

## Resumen de trazabilidad final

| Falla | Rama | PR a `dev` (sin *squash*) | Spec | Tests agregados (`test:seguridad`) | Estado |
|---|---|---|---|---|---|
| **Falla 25** — Introspección y landing page en producción | `fix/falla-25-introspeccion` | PR #37 (`db53826`) | `specs/011-falla-25-introspeccion/` | `tests/seguridad-graphql.test.ts` (+9 → **38/38**) | Mergeada |
| **Falla 26** — Abuso de alias y rate limit por intento de login | `fix/falla-26-alias` | PR #38 (`c4a9296`) | `specs/012-falla-26-alias/` | `tests/seguridad-graphql.test.ts` (+8) y `tests/seguridad-graphql-login.test.ts` (+5 → **51/51**) | Mergeada |
| **Falla 31** — Mensajes que filtran el esquema y sugerencias | `fix/falla-31-sugerencias` | PR #39 (`4d7137f`) | `specs/013-falla-31-sugerencias/` | `tests/seguridad-graphql.test.ts` (+5 → **56/56**) | Mergeada |

- **Documentación actualizada:** `SEGURIDAD-GRAPHQL.md` (Fallas 25, 26 y 31), `USO-DE-IA.md` (Entrada 2 · Falla 25), `specs/011`–`013` y `docs/sesiones/03-seguridad.md`.
- **Controles finales en `dev`:** `npm run codegen` OK · `npm run typecheck` OK (0 `any`) · `npm test` 69/69 · `npm run test:seguridad` 56/56 · `npm run check:security` 37/37.
