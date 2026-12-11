# Spec 012 — Falla 26: Abuso de alias y rate limit por intento de login

- **Rama:** `fix/falla-26-alias`
- **Responsable:** Integrante 1 (Julián)
- **Revisor:** Equipo (revisión en PR hacia `dev`)
- **Estado:** Borrador (pendiente de aprobación antes de implementar)

## 1. Resumen y objetivo

Corregir la **Falla 26 de seguridad en GraphQL** (*Abuso de alias y evasión de rate limit en login*, OWASP API4:2023 Unrestricted Resource Consumption / API2:2023 Broken Authentication):

1. **Límite de alias por operación (`crearReglaLimiteAlias`):** incorporar una regla de validación de GraphQL en `obtenerReglasValidacion()` (`src/graphql/seguridad.ts`) que rechace antes de la ejecución cualquier operación que supere el máximo permitido de **5 alias** (contando alias directos, anidados, en fragmentos *inline* y en fragmentos nombrados expandidos por cada *spread*).
2. **Prohibición de múltiples `login` en una misma operación:** dentro de la misma regla de validación, rechazar cualquier mutación que invoque `Mutation.login` más de **1 vez** por operación (incluyendo vía alias o fragmentos), impidiendo empaquetar múltiples pruebas de contraseña en una sola petición HTTP.
3. **Rate limit contado por intento de login (no por request HTTP):** implementar un servicio de ventana deslizante (`src/services/rate-limit-login.service.ts`) invocado desde el resolver `Mutation.login` que contabilice intentos fallidos **por cuenta normalizada y por IP del cliente** (máximo **5 intentos fallidos** en una ventana de **15 minutos**), respondiendo con `extensions.code = "TOO_MANY_REQUESTS"` antes de ejecutar `bcrypt.compare` / consultas a la base.

### Observación previa en `localhost` (antes de corregir)

Se levantó el servidor Express + Apollo Server 4 actual en `localhost` (con la base inicializada en memoria) y se enviaron tres pruebas HTTP reales contra `POST /graphql`:

1. **Amplificación por alias en `Query` (`20 alias` en 1 sola petición HTTP):**
   - Petición: `POST /graphql` con `query AbusoAlias { a1: salud a2: salud ... a20: salud }`
   - **Resultado:** HTTP `200 OK`, devolvió los **20 campos** en `data` y `0` errores (`obtenerReglasValidacion()` devolvía `[]`). Un atacante puede multiplicar $N\times$ el trabajo de cualquier consulta en un único POST.
2. **Múltiples alias de `Mutation.login` en 1 sola petición HTTP (`8 alias`):**
   - Petición: `POST /graphql` con `mutation FuerzaBrutaAlias { i1: login(usuario: "barista", contrasena: "clave-incorrecta-1") { id } ... i8: login(...) { id } }`
   - **Resultado:** HTTP `200 OK`, **no fue rechazada en validación**; el servidor aceptó la operación con 8 alias de `login` y ejecutó `i1` contra `bcrypt` y la base (el resto se cortó únicamente por propagación de tipo no nulo `Usuario!` en `graphql-js`, no por una defensa de seguridad; ante un campo *nullable* o si los primeros intentos no lanzan excepción, todos los alias se ejecutarían en un único POST).
3. **Fuerza bruta por intentos repetidos contra `Mutation.login` (`8` POST consecutivos):**
   - Petición: 8 envíos consecutivos de `mutation Login($u: String!, $c: String!) { login(usuario: $u, contrasena: $c) { id } }` contra `barista` con contraseñas incorrectas.
   - **Resultado:** **los 8 intentos respondieron HTTP `200` con `UNAUTHENTICATED`** sin ningún bloqueo `TOO_MANY_REQUESTS`, porque `express-rate-limit` del TP4 protege solo el endpoint REST `/api/auth/login` y no cubre `Mutation.login` en `/graphql`.

## 2. Fragmento de esquema SDL

Esta falla agrega una regla de validación AST y un control de rate limit en el resolver de `login`; **no modifica `src/graphql/schema.graphql`**.

```graphql
# Sin cambios en src/graphql/schema.graphql.
# Protege todas las operaciones (Query y Mutation) y específicamente Mutation.login.
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X` (los de alias en `tests/seguridad-graphql.test.ts` y los de fuerza bruta en el archivo aislado `tests/seguridad-graphql-login.test.ts`, ambos ejecutados por `npm run test:seguridad`).

- **CA-1 (Límite máximo de 5 alias por operación en validación):**
  - Dado el servidor GraphQL con `obtenerReglasValidacion()`, cuando un cliente envía una operación con **6 o más alias** (por ejemplo 6 o 20 alias sobre `salud`), entonces el servidor rechaza la operación en fase de validación (HTTP `400`) sin ejecutar resolvers, devolviendo `extensions.code = "BAD_USER_INPUT"` y el mensaje en castellano `"La operación supera el máximo permitido de 5 alias."`.
  - Dado el mismo servidor, cuando un cliente envía una operación legítima con **hasta 5 alias** (por ejemplo `a1: salud ... a5: salud`), entonces responde HTTP `200` con los 5 campos y sin `errors`.
- **CA-2 (Conteo de alias en fragmentos *inline*, fragmentos nombrados repetidos y alias anidados):**
  - Dado el servidor GraphQL, cuando un cliente intenta evadir el límite de alias distribuyendo 6 o más alias dentro de fragmentos *inline* (`... on Query`), fragmentos nombrados propagados múltiples veces (`...F ...F ...F` donde `F` define 2 alias) o campos anidados, entonces el servidor rechaza la operación en fase de validación con `extensions.code = "BAD_USER_INPUT"` y el mensaje `"La operación supera el máximo permitido de 5 alias."`.
- **CA-3 (Bloqueo de múltiples intentos de `Mutation.login` en una misma operación):**
  - Dado el servidor GraphQL, cuando un cliente envía una mutación que invoca `login` **2 o más veces** mediante alias (incluso estando por debajo del límite general de 5 alias, por ejemplo `i1: login(...) i2: login(...)`, o mediante fragmentos sobre `Mutation`), entonces el servidor rechaza la operación en validación (HTTP `400`) con `extensions.code = "BAD_USER_INPUT"` y el mensaje `"Solo se permite un intento de inicio de sesión por operación."`, sin invocar el resolver `login` ni `bcrypt`.
- **CA-4 (Rate limit contado por intento fallido en `Mutation.login` por cuenta y por IP):**
  - Dado un usuario existente en `tests/seguridad-graphql-login.test.ts`, cuando se realizan **5 intentos fallidos** de `Mutation.login` contra esa cuenta, los primeros 5 responden `UNAUTHENTICATED` (`"Usuario o contraseña incorrectos."`); cuando se realiza el **6.º intento** (con contraseña incorrecta o incluso correcta dentro de la ventana de 15 minutos), entonces responde con `extensions.code = "TOO_MANY_REQUESTS"` y mensaje `"Demasiados intentos. Esperá unos minutos antes de volver a intentar."` sin verificar la contraseña.
  - Dado un mismo cliente (misma IP) intentando con **5 usuarios distintos** (*password spraying*) y luego un **6.º usuario distinto**, entonces el 6.º intento es rechazado con `TOO_MANY_REQUESTS`.
  - Dado un ataque distribuido contra la **misma cuenta desde IPs distintas**, tras 5 intentos fallidos, el 6.º intento desde una nueva IP también es rechazado con `TOO_MANY_REQUESTS`.
- **CA-5 (Expiración de ventana y ausencia de regresiones en logins legítimos):**
  - Dado el servicio de rate limit de login con ventana deslizante de 15 minutos, cuando transcurre la ventana de bloqueo sin nuevos fallos, entonces el usuario vuelve a poder autenticarse normalmente.
  - Dado un cliente que inicia sesión correctamente con credenciales válidas repetidas veces (sin fallos previos), entonces sus logins exitosos no consumen el cupo de fallos ni disparan `TOO_MANY_REQUESTS`.

## 4. Casos de error

| Escenario | HTTP / `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| Operación con más de 5 alias (directos, anidados o en fragmentos) | `400` / `BAD_USER_INPUT` | `"La operación supera el máximo permitido de 5 alias."` |
| Operación con 2 o más invocaciones de `Mutation.login` | `400` / `BAD_USER_INPUT` | `"Solo se permite un intento de inicio de sesión por operación."` |
| Intento de `Mutation.login` con credenciales inválidas (intentos 1 a 5) | `200` / `UNAUTHENTICATED` | `"Usuario o contraseña incorrectos."` |
| 6.º intento de `Mutation.login` dentro de 15 min (misma cuenta o misma IP) | `200` / `TOO_MANY_REQUESTS` | `"Demasiados intentos. Esperá unos minutos antes de volver a intentar."` |

## 5. Seguridad y consideraciones

- **Doble capa de defensa (Falla 26):**
  1. Validación AST previa a la ejecución (`crearReglaLimiteAlias`) que impide tanto la amplificación general por alias (`> 5`) como la multiplexación de `login` (`> 1` por operación), evitando consumo innecesario de CPU/SQL/`bcrypt`.
  2. Rate limit en el dominio/resolver de `Mutation.login` (`src/services/rate-limit-login.service.ts`) contado **por intento** con ventana deslizante de 15 minutos, aplicando límites independientes por **cuenta normalizada** (frena ataques distribuidos multi-IP) y por **IP real** desde `req.ip` / `req.socket.remoteAddress` (frena *password spraying* sin confiar en cabeceras `X-Forwarded-For` falsificables).
- **Aislamiento de tests de fuerza bruta:** los tests que agotan el rate limit de `Mutation.login` viven en `tests/seguridad-graphql-login.test.ts` (ejecutado en un worker aislado por `npm run test:seguridad`), evitando bloquear el resto de las suites.
- **Sin `any` ni regresiones:** tipado estricto en TypeScript y compatibilidad total con `tests/resolvers/sesion.resolver.test.ts` (4 fallos sobre cuentas distintas sin `req`), `tests/integracion/sesion-graphql.test.ts` y la batería TP4 (`npm run check:security` en 37/37).
