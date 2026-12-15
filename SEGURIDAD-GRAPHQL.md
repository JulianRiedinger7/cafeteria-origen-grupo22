# Seguridad en GraphQL — Fallas 25 a 32

Reflexión de cada falla propia de GraphQL observada manualmente en `localhost`, corregida y cubierta con tests en `npm run test:seguridad`.

> **Formato obligatorio por falla:** qué es, cómo se observó, cómo se corrigió, qué test la cubre y qué cambiaría en un proyecto real.

---

## Falla 25 — Introspección abierta en producción
- **Qué es:** GraphQL incorpora meta-campos de introspección (`__schema`, `__type`) que permiten a cualquier cliente consultar la estructura completa del esquema (tipos, campos, mutaciones administrativas y nombres de argumentos), y Apollo Server 4 además sirve una *landing page* HTML interactiva (Apollo Sandbox en desarrollo o una página de aterrizaje con scripts de CDN y versión del runtime en producción) ante peticiones `GET /graphql` con `Accept: text/html`. Dejar introspección o interfaces interactivas abiertas en producción facilita el reconocimiento automático de la superficie de ataque (OWASP API9:2023 / A05:2021 Security Misconfiguration).
- **Cómo se observó en `localhost`:** Se levantó el servidor Express + Apollo Server 4 en `localhost` antes de aplicar correcciones y se probaron dos escenarios:
  1. Con `NODE_ENV=development` (valor por defecto y de `docker-compose.yml`): `POST /graphql` con `query IntrospeccionEsquema { __schema { queryType { name } mutationType { name } types { name kind } } }` respondió HTTP `200` listando todos los tipos (`Query`, `Mutation`, `Usuario`, `Rol`, `ReporteOrigen`); `POST /graphql` con `__type(name: "Mutation")` respondió HTTP `200` exponiendo `login`, `logout`, `cambiarRol` y `probarConexion` con todos sus argumentos; y `GET /graphql` con `Accept: text/html` respondió HTTP `200` (`text/html`, 3.524 bytes) con el Apollo Sandbox embebido.
  2. Con `NODE_ENV=production` (antes de corregir): `GET /graphql` con `Accept: text/html` seguía respondiendo HTTP `200` (`text/html`, 2.881 bytes) sirviendo `ApolloServerPluginLandingPageProductionDefault` con `<title>Apollo Server</title>` y scripts hacia el CDN revelando `@apollo/server@4.13.0`; `POST /graphql` con `__schema`/`__type` respondía en inglés filtrando tecnología y pistas de configuración (`"GraphQL introspection is not allowed by Apollo Server... To enable introspection, pass introspection: true to ApolloServer in production"`); y `esProduccion()` en `src/graphql/seguridad.ts` quedaba congelada al valor inicial de `config.nodeEnv`.
- **Cómo se corrigió:**
  1. En `src/graphql/seguridad.ts`, `esProduccion()` ahora evalúa dinámicamente `process.env.NODE_ENV === 'production'`, y `formatearError()` intercepta `extensions.validationErrorCode === 'INTROSPECTION_DISABLED'` para responder siempre `extensions.code = "BAD_USER_INPUT"` con el mensaje seguro en castellano `"La introspección de GraphQL está deshabilitada en este entorno."` sin revelar `"Apollo Server"` ni opciones internas.
  2. En `src/graphql/servidor.ts`, `crearServidorApollo(opciones?: OpcionesServidorApollo)` configura explícitamente `nodeEnv`, `introspection: !produccion` y registra `ApolloServerPluginLandingPageDisabled()` en producción (eliminando toda respuesta HTML de Sandbox/Playground/landing page en `GET /graphql`). Se mantiene `__typename` operativo en producción y la introspección habilitada en `development`/`test`.
- **Qué test la cubre:** `tests/seguridad-graphql.test.ts` (ejecutado por `npm run test:seguridad`), cubriendo `CA-1` (`esProduccion()` dinámico y bloqueo de `__schema`/`__type` con mensaje seguro), `CA-2` (`GET /graphql` con `Accept: text/html` devuelve HTTP `400` sin preflight o `406` con preflight y nunca `text/html`), `CA-3` (evasión vía `GET` con preflight y alias dentro de fragmentos) y `CA-4` (opción explícita `{ produccion }` y no regresión de `salud`, `__typename` e introspección en desarrollo).
- **Qué cambiaría en un proyecto real:** Además de desplegar siempre con `NODE_ENV=production` (y validar en CI/CD con una política *fail-closed* que la introspección quede desactivada por defecto salvo que una bandera dedicada de desarrollo la habilite explícitamente), se compartiría el contrato SDL mediante un registro de esquemas autenticado (por ejemplo Apollo GraphOS o artefactos internos de CI) en lugar de introspección pública, y se combinaría con desactivación de sugerencias (Falla 31), *Persisted Queries* (lista blanca de hashes de operaciones permitidas) y reglas de WAF.

## Falla 26 — Abuso de alias
- **Qué es:** En GraphQL los **alias** (`a1: campo`, `a2: campo`, …) permiten invocar el mismo campo o mutación decenas de veces dentro de **una sola petición HTTP `POST /graphql`**. Esto habilita dos vectores de abuso: (1) amplificación de carga CPU/SQL (DoS) al repetir resolvers costosos en un único request, y (2) evasión del *rate limiting* tradicional basado en cantidad de peticiones HTTP (`express-rate-limit`), empaquetando múltiples intentos de `Mutation.login` en un solo POST — además de que en nuestra migración a GraphQL `Mutation.login` no heredaba el rate limit del endpoint REST `/api/auth/login` (OWASP API4:2023 / API2:2023).
- **Cómo se observó en `localhost`:** Se levantó el servidor actual en `localhost` antes de corregir y se ejecutaron tres pruebas reales contra `POST /graphql`:
  1. `query AbusoAlias { a1: salud a2: salud ... a20: salud }` → respondió **HTTP `200`** devolviendo los **20 campos** en `data` y `0` errores (`obtenerReglasValidacion()` estaba vacío).
  2. `mutation FuerzaBrutaAlias { i1: login(usuario: "barista", contrasena: "clave-incorrecta-1") { id } ... i8: login(...) { id } }` → respondió **HTTP `200`**, no fue bloqueada en validación y ejecutó `i1` contra `bcrypt` y la base (el resto solo se cortó por propagación de tipo no nulo `Usuario!`, no por una regla de seguridad).
  3. 8 peticiones `POST /graphql` consecutivas con `Mutation.login` fallido contra `barista` → las **8 respondieron HTTP `200` con `UNAUTHENTICATED`** sin disparar nunca `TOO_MANY_REQUESTS`.
- **Cómo se corrigió:** Se aplicó una doble capa de defensa:
  1. **Validación AST previa a la ejecución (`crearReglaLimiteAlias()` en `src/graphql/seguridad.ts`, registrada en `obtenerReglasValidacion()`):** recorre cada operación expandiendo fragmentos *inline* y fragmentos nombrados por cada *spread* (con protección contra ciclos), rechazando con HTTP `400` y `extensions.code = "BAD_USER_INPUT"` cualquier operación que supere **5 alias efectivos** (`"La operación supera el máximo permitido de 5 alias."`) o que contenga **más de 1 invocación de `Mutation.login`** (`"Solo se permite un intento de inicio de sesión por operación."`) antes de tocar `bcrypt` o la BD.
  2. **Rate limit contado por intento de login (`src/services/rate-limit-login.service.ts` integrado en `Mutation.login` en `src/graphql/resolvers/mutation.resolver.ts`):** contabiliza intentos fallidos en una ventana deslizante de **15 minutos** con tope de **5 fallos** tanto por **cuenta normalizada** (frena ataques distribuidos multi-IP) como por **IP real** desde `req.ip` / `req.socket.remoteAddress` (frena *password spraying* sin confiar en `X-Forwarded-For` falsificable). Al alcanzarse el límite, devuelve `extensions.code = "TOO_MANY_REQUESTS"` sin ejecutar `usuarios.autenticar()`, mientras que los logins válidos no consumen cupo.
- **Qué test la cubre:**
  - `tests/seguridad-graphql.test.ts` (`CA-1` límite de 5 alias directos y rechazo de 6/20, `CA-2` alias en fragmentos *inline*, fragmentos nombrados repetidos y campos anidados, `CA-3` rechazo de múltiples `Mutation.login` por alias o fragmentos sin invocar `usuarios.autenticar`).
  - `tests/seguridad-graphql-login.test.ts` (archivo aislado dentro de `npm run test:seguridad` para que el bloqueo no afecte a las demás suites; cubre `CA-4` bloqueo al 6.º intento por cuenta vía HTTP, *password spraying* por IP y ataque distribuido multi-IP, y `CA-5` expiración tras 15 minutos y no regresión en logins válidos).
- **Qué cambiaría en un proyecto real:** Reemplazar el `Map` en memoria por un almacén compartido y atómico como **Redis** (con scripts Lua o `INCR`/`ZREMRANGEBYSCORE` + `EXPIRE`) para que el límite funcione de forma consistente entre múltiples réplicas/contenedores y sobreviva reinicios; configurar correctamente `app.set('trust proxy', ...)` según la topología real del balanceador/reverse proxy; sumar retrasos progresivos (*exponential backoff*), alertas de anomalías/SIEM, MFA para cuentas administrativas (`ADMIN`) y combinar el límite de alias con análisis de complejidad/costo (Falla 28) y *Persisted Queries*.

## Falla 27 — Consultas profundas
- **Qué es:** ...
- **Cómo se observó en `localhost`:** ...
- **Cómo se corrigió:** ...
- **Qué test la cubre:** ...
- **Qué cambiaría en un proyecto real:** ...

## Falla 28 — Consultas costosas
- **Qué es:** ...
- **Cómo se observó en `localhost`:** ...
- **Cómo se corrigió:** ...
- **Qué test la cubre:** ...
- **Qué cambiaría en un proyecto real:** ...

## Falla 29 - Batching sin límite

- **Qué es:** El batching HTTP permite enviar varias operaciones GraphQL en un mismo `POST /graphql` como un arreglo JSON. Sin limite expícito, una sola peticion puede multiplicar el trabajo del servidor (amplificacion de CPU/DB), facilitando DoS y evasion de controles por request (OWASP API4:2023 Unrestricted Resource Consumption / A05:2021 Security Misconfiguration).

- **Cómo se observó en `localhost`:** Se envio a `http://localhost:3000/graphql` un `POST` con body arreglo de 2 operaciones (`[{ "query": "query A { salud }" }, { "query": "query B { salud }" }]`). Antes de declararlo explicitamente, Apollo rechazaba con HTTP 400 y mensaje nativo en ingles `Operation batching disabled.`; la politica no estaba configurada en `crearServidorApollo()` (quedaba un TODO) y no había mensaje controlado en castellano.

- **Cómo se corrigió:** Se configuró explícitamente `allowBatchedHttpRequests: false` en `ApolloServer` (`src/graphql/servidor.ts`) y se mapeó el error nativo a un mensaje controlado en `src/graphql/seguridad.ts`: `BAD_USER_INPUT` + `"No se permite enviar múltiples operaciones GraphQL en una misma petición."` (sin filtrar el mensaje interno en ingl+es). No se cambió el esquema SDL.

- **Qué test la cubre:** `tests/seguridad-graphql.test.ts` ? "Seguridad GraphQL - Falla 29 (Batching de operaciones sin límite)": CA-1 rechaza batch en producción con mensaje controlado; CA-2 rechaza batch en no producción; CA-3 confirma no regresión (operación unica responde 200 con `data.salud`).

- **Qué cambiaría en un proyecto real:** Si hubiera clientes que requieren batching, habilitarlo con máximo estricto (p. ej. 5 operaciones por POST), costo/profundidad por operaci+on y rate limit por operación; adem?s monitorear rechazos y complementar con límite de body (Falla 32), alias (26), profundidad (27) y costo (28).



## Falla 30 — Autorización por campo ausente
- **Qué es:** ...
- **Cómo se observó en `localhost`:** ...
- **Cómo se corrigió:** ...
- **Qué test la cubre:** ...
- **Qué cambiaría en un proyecto real:** ...

## Falla 31 — Mensajes que filtran el esquema
- **Qué es:** Incluso con la introspección deshabilitada en producción (Falla 25), el motor GraphQL (`graphql-js`) emite mensajes detallados de validación y de coerción de variables con sugerencias automáticas (*"Did you mean ...?"*) que revelan nombres exactos de queries, mutaciones administrativas, argumentos obligatorios, tipos y valores de enums. Herramientas automatizadas (como *Clairvoyance*) aprovechan esas sugerencias y mensajes de error para reconstruir gran parte del esquema por fuerza bruta de nombres (OWASP API9:2023 / A05:2021 Security Misconfiguration).
- **Cómo se observó en `localhost`:** Se levantó el servidor actual en `localhost` con `NODE_ENV=production` (con Falla 25 ya corregida) y se enviaron 6 peticiones `POST /graphql` con errores tipográficos deliberados:
  1. `query TypoCampo { usuarioss { id } }` → HTTP `400`: `"Cannot query field \"usuarioss\" on type \"Query\". Did you mean \"usuarios\"?"` (reveló la query admin `usuarios`).
  2. `mutation TypoMutacion { cambiarRo(usuarioId: "1", rol: ADMIN) { id } }` → HTTP `400`: `"Cannot query field \"cambiarRo\" on type \"Mutation\". Did you mean \"cambiarRol\"?"` (reveló `cambiarRol`).
  3. `mutation TypoArgumento { probarConexion(hostt: "127.0.0.1") }` → HTTP `400`: devolvió `"Unknown argument \"hostt\" on field \"Mutation.probarConexion\". Did you mean \"host\"?"` y además `"Field \"probarConexion\" argument \"host\" of type \"String!\" is required, but it was not provided."` (reveló el argumento `host` y su tipo `String!`).
  4. `query TypoTipo { ... on Usuari { id } }` → HTTP `400`: `"Unknown type \"Usuari\". Did you mean \"Usuario\"?"`.
  5. `mutation TypoEnumLiteral { cambiarRol(usuarioId: "1", rol: ADMINN) { id } }` → HTTP `400`: `"Value \"ADMINN\" does not exist in \"Rol\" enum. Did you mean the enum value \"ADMIN\"?"`.
  6. `mutation TypoEnumVariable($r: Rol!) { cambiarRol(usuarioId: "1", rol: $r) { id } }` con `variables: { r: "ADMINN" }` → HTTP `200`: `"Variable \"$r\" got invalid value \"ADMINN\"; Value \"ADMINN\" does not exist in \"Rol\" enum. Did you mean the enum value \"ADMIN\"?"` (se demostró en TDD que `ApolloServerPluginDisableSuggestions()` solo no cubría este caso porque únicamente actúa en `validationDidStart`, antes de la coerción de variables).
- **Cómo se corrigió:** Se aplicó defensa en dos capas en producción (manteniendo las sugerencias útiles en `development`/`test`):
  1. En `src/graphql/servidor.ts`, `crearServidorApollo()` activa `hideSchemaDetailsFromClientErrors: produccion`, registra `ApolloServerPluginDisableSuggestions()` en `plugins` cuando `produccion === true` y conecta `formatError: crearFormateadorError({ produccion })`.
  2. En `src/graphql/seguridad.ts`, `crearFormateadorError({ produccion })` reemplaza en producción todos los errores de validación/sintaxis GraphQL (`CODIGOS_GRAPHQL_CLIENTE`) no controlados por `"La consulta GraphQL no es válida."` (`BAD_USER_INPUT`), y sanitiza también los errores de coerción de variables o sugerencias residuales en `BAD_USER_INPUT` por `"Los parámetros enviados en la operación no son válidos."` (sin `"Did you mean"`, sin nombres de tipos/enums/argumentos y sin reflejar la entrada), preservando intactos los mensajes en castellano de las reglas propias marcadas con `esErrorControlado: true` (Fallas 25 y 26) y de validaciones Zod / autorización.
- **Qué test la cubre:** `tests/seguridad-graphql.test.ts` (ejecutado por `npm run test:seguridad`), bloque `Falla 31`, cubriendo `CA-1` (typos en `Query`, `Mutation`, argumentos + requeridos, tipos y enums literales en producción), `CA-2` (preservación de mensajes en castellano de Falla 25, Falla 26, Zod y autorización en producción), `CA-3` (coerción de variables con enum y tipo inválido en producción) y `CA-4` (conservación de sugerencias `Did you mean` en desarrollo/test).
- **Qué cambiaría en un proyecto real:** Además de desactivar sugerencias y normalizar errores de esquema en producción, se registrarían los errores originales completos en logs estructurados con `requestId` para depuración interna (sin enviarlos al cliente), se utilizarían *Persisted Queries* (solo aceptar hashes de operaciones pre-aprobadas en build/CI, eliminando por completo la posibilidad de enviar consultas arbitrarias con typos) y se monitorizarían picos de errores `BAD_USER_INPUT` / validación en el WAF o SIEM para detectar escaneos automatizados de esquema como *Clairvoyance*.

## Falla 32 — Tamaño de petición sin límite
- **Qué es:** ...
- **Cómo se observó en `localhost`:** ...
- **Cómo se corrigió:** ...
- **Qué test la cubre:** ...
- **Qué cambiaría en un proyecto real:** ...
