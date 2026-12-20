# Plan técnico 015 — Falla 32: tamaño de body sin límite e integración CSRF/sesión en GraphQL

## 1. Archivos a crear o modificar

| Área | Archivo | Cambio esperado |
| --- | --- | --- |
| HTTP/Express | `src/app.ts` | Límite `100kb` en `/graphql`, manejador `entity.too.large`, integración CSRF en `/graphql`. |
| CSRF | `src/middleware/csrf.ts` | Reusar verificación; agregar código de error identificable para distinguir token inválido de origen inválido. |
| Contexto/sesión GraphQL | `src/graphql/contexto.ts` | Sin cambio funcional esperado; se valida integración real con cookie `sid`. |
| Frontend | `src/public/js/graphql.js` | Enviar `X-CSRF-Token` en POST y reintentar 1 vez solo ante CSRF inválido. |
| Tests | `tests/seguridad-graphql.test.ts` y/o `tests/integracion/sesion-graphql.test.ts` | Casos de seguridad/integración HTTP con Supertest según convención existente. |
| Docs | `SEGURIDAD-GRAPHQL.md` | Documentar Falla 32. |
| Docs | `README.md` | Solo si cambia el flujo visible. |
| Esquema | `src/graphql/schema.graphql` | Sin cambios (no requiere `codegen`). |

## 2. Diseño detallado

### 2.1 Orden de middlewares en `/graphql` (decisión cerrada)

Orden:

1. `express.json({ limit: '100kb' })`
2. `verificarCsrf`
3. Guardas HTTP existentes de `/graphql` (ej. rechazo de mutation por GET)
4. `expressMiddleware` (Apollo)
5. Manejador de error de parseo/tamaño (`entity.too.large`, `entity.parse.failed`) para `/graphql`

**Decisiones:**

- **`verificarCsrf` va después de `express.json()`.** `src/middleware/csrf.ts` lee `X-CSRF-Token` (header), cookie `sid` y además tiene fallback a `req.body._csrf` / `req.query._csrf`. Como puede leer el body, el parseo debe ocurrir antes.
- **El límite de tamaño va primero** para cortar payloads sobredimensionados antes de trabajo adicional.
- **El manejador de `entity.too.large` va inmediatamente después del parser** (middleware de error Express `(err, req, res, next)`) para responder `413` controlado y evitar que caiga al manejador genérico.
- **`verificarCsrf` corre antes de Apollo** para rechazar barato requests no autenticados por CSRF sin ejecutar resolvers.
- **No se separa un "origin-check antes del parseo".** El middleware actual ya valida origen y token juntos; mantenerlo en una sola pieza reduce riesgo de regresión. (Optimización posible en proyecto real, no necesaria aquí.)

### 2.2 Límite de body y respuesta 413 (decisión cerrada)

- Configurar `express.json({ limit: '100kb' })` en `/graphql` (reemplaza `1mb`).
- Cuando el body supera el límite (`err?.type === 'entity.too.large'` o `err?.status === 413`), responder:

**HTTP:** `413`

**Body JSON (formato cerrado, compatible con cliente GraphQL):**

```json
{
  "errors": [
    {
      "message": "La petición supera el tamaño máximo permitido.",
      "extensions": { "code": "PAYLOAD_TOO_LARGE" }
    }
  ]
}
```

**Decisiones:**

- **Código:** usar `PAYLOAD_TOO_LARGE` (no `BAD_USER_INPUT`) para no mezclar validación de negocio/entrada con error de transporte/tamaño. Es un código de extensión explícito y estable para tests/cliente.
- **No incluir** stack trace, nombre de librería, límite numérico interno en bytes ni reflejar el payload recibido.
- **No delegar** este caso al formateador GraphQL genérico.

### 2.3 Integración CSRF/sesión en GraphQL (decisión cerrada)

- Aplicar `verificarCsrf` al `POST /graphql` (métodos no seguros). `GET/HEAD/OPTIONS` siguen exentos de token de escritura por diseño del middleware.
- El token se emite por `GET /api/csrf-token` (`emitirTokenCsrf`), firmado con HMAC y ligado al contexto de sesión:
  - anónimo: contexto `anon`
  - autenticado: contexto `sid:<id>` (cookie `sid` HttpOnly, SameSite=Lax).
- El contexto GraphQL sigue resolviendo usuario con `obtenerSesion(req)` desde cookie `sid` (`crearContexto()`); no se confía en identidad enviada por el cliente.
- Defensa en profundidad que se mantiene: `csrfPrevention: true` en Apollo, `Apollo-Require-Preflight: true` en cliente, `SameSite=Lax`, verificación de origen en CSRF.

**Flujo de sesión (cerrado para tests/implementación):**

1. Cliente anónimo pide `GET /api/csrf-token` → recibe token ligado a `anon` + cookie `csrf`.
2. Cliente envía mutation `login` por `POST /graphql` con `X-CSRF-Token` anónimo válido y `credentials: same-origin` → CSRF pasa; resolver autentica y `crearSesion()` regenera `sid`.
3. Como el contexto CSRF cambia (`anon` → `sid:<nuevo>`), el token anónimo deja de ser válido para siguientes mutaciones autenticadas. El cliente debe pedir nuevo token (`GET /api/csrf-token`) tras login/cambio de sesión.
4. Mutaciones autenticadas (logout, admin, etc.) usan cookie `sid` + token CSRF ligado a ese `sid`.
5. `logout` destruye sesión y limpia cookie `sid`; siguiente token debe corresponder al nuevo contexto (`anon`).

### 2.4 Respuestas CSRF y política de reintento del cliente (decisión cerrada)

`verificarCsrf` hoy responde `403` JSON plano. Se mantiene forma JSON (middleware HTTP previo a GraphQL) pero se agrega `code` identificable:

- **Token ausente/inválido:**
  ```json
  { "error": "Token anti-CSRF inválido o ausente.", "code": "CSRF_INVALID" }
  ```
- **Origen inválido:**
  ```json
  { "error": "Origen de la petición no permitido.", "code": "CSRF_ORIGIN_INVALID" }
  ```

**Decisión de reintento (frontend `graphql.js`):**

- Reintentar **solo 1 vez** cuando la respuesta es HTTP `403` y `code === "CSRF_INVALID"`.
- Antes del reintento: invalidar/forzar refresco de token (`OrigenCsrf.obtenerToken(true)` o equivalente) y repetir la misma operación.
- **No reintentar** en `CSRF_ORIGIN_INVALID` (problema de origen/configuración, no token vencido).
- **No reintentar** en `403` de autorización GraphQL (`FORBIDDEN` llega como error GraphQL con `extensions.code`, normalmente en respuesta GraphQL, no como `code: CSRF_INVALID` del middleware). Esto evita bucles/reintentos inútiles.
- El cliente distingue por: estado HTTP + campo `code` del JSON plano del middleware; los errores de autorización de resolvers se distinguen por `extensions.code` en `errors[]`.

## 3. Casos de prueba (concretos)

### Seguridad/HTTP GraphQL (Falla 32)

- **CA-1 — tamaño exacto/límite:**
  - Body JSON válido de `102400` bytes (100kb) con operación válida + CSRF válido + preflight: **no** devuelve `413` (pasa a GraphQL; responde `200`/`400` según operación, pero no por tamaño).
  - Body JSON válido de `102401` bytes (100kb+1): responde `413` con `extensions.code = "PAYLOAD_TOO_LARGE"`, mensaje exacto en castellano, sin stack trace y sin reflejar el payload.
- **CA-1 — payload grande:** body muy superior a 100kb también devuelve `413` controlado.

### CSRF/sesión en `/graphql`

- **CA-3 — POST sin token:** `POST /graphql` mutation sin `X-CSRF-Token` → `403`, `code: "CSRF_INVALID"`, mensaje castellano; el resolver no se ejecuta.
- **CA-3 — token inválido:** token aleatorio/malformado → `403 CSRF_INVALID`.
- **CA-4 — token de otra sesión:** token emitido para sesión A usado con cookie `sid` de sesión B → `403 CSRF_INVALID`.
- **CA-4 — token válido:** token emitido para el mismo contexto de sesión + cookie `sid` válida → mutación ejecuta.
- **CA-4 — login anónimo con token anónimo funciona:** obtener token anónimo, ejecutar `login` por GraphQL con ese token → `200` con datos de usuario y `Set-Cookie: sid=...`.
- **CA-4 — token anónimo reutilizado tras login es rechazado:** tras login exitoso (sesión cambia), reusar token anónimo en mutation autenticada siguiente → `403 CSRF_INVALID`; al pedir token nuevo ligado al `sid` funciona.
- **CA-5 — origen inválido:** `POST /graphql` con `Origin` externo → `403` `code: "CSRF_ORIGIN_INVALID"`, sin ejecutar mutación.
- **No regresión GET:** `GET /graphql` con query válida (y preflight/comportamiento actual esperado) sigue comportándose como antes; no exige token CSRF de escritura. Mutation por GET sigue rechazada (comportamiento existente).
- **No regresión operación válida:** POST con body pequeño, preflight, CSRF válido y sesión válida responde `200` con `data`.

## 4. Riesgos y compatibilidad

- **Riesgo de regresión:** agregar CSRF a `/graphql` puede romper tests/clientes que postean sin token. Mitigar actualizando cliente GraphQL y helpers de tests para obtener/enviar token CSRF cuando corresponda (sin debilitar la aserción de seguridad).
- **No cambiar contrato de auth:** `UNAUTHENTICATED`/`FORBIDDEN` siguen siendo errores GraphQL de resolvers; CSRF es rechazo HTTP previo.
- **Invariantes:** sin `any`, SQL parametrizado intacto, mensajes en castellano.
- **Alcance:** verificación solo contra localhost/Supertest.

## 5. Verificación

- `npm run typecheck`
- `npm test`
- `npm run test:seguridad`
- `npm run check:security`
- Manual local: payload `100kb+1` rechazado; POST sin CSRF rechazado; login GraphQL con token anónimo + mutación autenticada con token de sesión + logout funcionan.