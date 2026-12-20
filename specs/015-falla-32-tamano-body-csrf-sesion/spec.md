# Spec 015 — Falla 32: Tamaño de body sin límite e integración CSRF/sesión en GraphQL

- **Rama:** `fix/falla-32-tamano-body-csrf-sesion`
- **Responsable:** Integrante 2
- **Revisor:** Integrante 1
- **Estado:** Implementado

## 1. Resumen y objetivo

Corregir la **Falla 32** (*tamaño de petición sin límite*, OWASP API4:2023 Unrestricted Resource Consumption / A05:2021 Security Misconfiguration) e integrar de forma consistente la protección **CSRF + sesión** en el endpoint GraphQL.

### Observación previa en `localhost` (antes de corregir)

1. **Body sin límite efectivo en `/graphql`:** `src/app.ts` monta `POST /graphql` con `express.json({ limit: '1mb' })` y además existe un `TODO (Falla 32)`. Un cliente puede enviar un body JSON grande (o profundamente pesado) para forzar parseo/costo de memoria en un único request.
2. **CSRF/sesión desalineados en GraphQL:** `/api/*` exige token anti-CSRF (`verificarCsrf`, token firmado y ligado al contexto de sesión `sid` en `src/middleware/csrf.ts`), pero `/graphql` no pasa por ese middleware. La sesión sí se lee en `crearContexto()` (`src/graphql/contexto.ts` → `obtenerSesion(req)`), y Apollo ya tiene `csrfPrevention: true` + el frontend envía `Apollo-Require-Preflight: true`; sin embargo falta una integración explícita y verificable de CSRF/sesión para operaciones GraphQL que cambian estado.

**Objetivo:**

- Limitar el body de `/graphql` a **100kb** y rechazar payloads sobredimensionados con respuesta controlada en castellano (sin stack trace ni detalles internos).
- Integrar CSRF en `/graphql` reutilizando el mecanismo existente (token emitido por `GET /api/csrf-token`, firmado y ligado a `sid`), de modo que las operaciones HTTP no seguras sobre GraphQL queden protegidas por sesión + token/origen, manteniendo compatibilidad con el flujo de sesión (`sid` HttpOnly, SameSite=Lax).
- No romper operaciones legítimas pequeñas (`query`/`mutation` autenticadas con token válido).

## 2. Fragmento de esquema SDL

Esta falla es de configuración de transporte/seguridad del servidor; **no agrega ni modifica tipos, queries ni mutations** en `src/graphql/schema.graphql`.

```graphql
# Sin cambios en src/graphql/schema.graphql.
# Se endurece /graphql (body limit) y se integra CSRF/sesión en la capa HTTP/contexto.
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Body > 100kb rechazado):** Dado el endpoint `POST /graphql`, cuando un cliente envía un body JSON válido de más de 100kb (por ejemplo una query/variable con padding que supere 100kb), entonces el servidor responde HTTP `413` con cuerpo JSON controlado en castellano indicando que la petición supera el tamaño máximo permitido, con `extensions.code = "PAYLOAD_TOO_LARGE"`, y sin exponer stack trace, SQL ni detalles internos.
- **CA-2 (Body <= 100kb permitido / no regresión):** Dado el endpoint `POST /graphql`, cuando un cliente envía una operación GraphQL válida de tamaño normal (< 100kb) con preflight y CSRF válido, entonces la operación se procesa normalmente (HTTP `200` con `data` esperada, sin errores).
- **CA-3 (CSRF requerido en operaciones no seguras de GraphQL):** Dado un cliente sin token CSRF válido (ausente o incorrecto), cuando envía `POST /graphql` con una mutación (operación que cambia estado), entonces el servidor rechaza la petición con HTTP `403` y mensaje claro en castellano (`"Token anti-CSRF inválido o ausente."`) con `code: "CSRF_INVALID"`, sin ejecutar el resolver de la mutación.
- **CA-4 (CSRF válido + sesión integrada):** Dado un usuario autenticado con cookie `sid` válida y un token CSRF emitido para ese contexto de sesión, cuando envía `POST /graphql` con una mutación protegida (login/logout o una mutación que exija sesión) incluyendo `X-CSRF-Token` válido y la cookie `sid`, entonces la petición pasa la validación CSRF, el contexto GraphQL resuelve la sesión del usuario y la mutación se ejecuta correctamente. Tras login (cambio de contexto `anon` → `sid:<nuevo>`), el token anónimo previo deja de ser válido y el cliente debe obtener uno nuevo ligado al `sid`.
- **CA-5 (Origen inválido / defensa en profundidad):** Dado un `POST /graphql` con origen (`Origin`/`Referer`) que no coincide con el host, cuando se intenta ejecutar una operación no segura, entonces se rechaza con HTTP `403`, `code: "CSRF_ORIGIN_INVALID"` y mensaje en castellano, coherente con la política CSRF existente. Las peticiones seguras de lectura (`GET/OPTIONS` según política definida) no exigen token de escritura, pero no deben permitir mutaciones por GET (ya cubierto) ni evadir el límite de body.

## 4. Casos de error

| Escenario | HTTP / código | Mensaje esperado (castellano) |
| --- | --- | --- |
| Body JSON de `/graphql` > 100kb | `413` / `extensions.code = "PAYLOAD_TOO_LARGE"` | `"La petición supera el tamaño máximo permitido."` |
| `POST /graphql` sin token CSRF o token inválido | `403` / `code: "CSRF_INVALID"` | `"Token anti-CSRF inválido o ausente."` |
| `POST /graphql` con `Origin`/`Referer` de otro host | `403` / `code: "CSRF_ORIGIN_INVALID"` | `"Origen de la petición no permitido."` |
| Token CSRF de otra sesión (contexto `sid` distinto) | `403` / `code: "CSRF_INVALID"` | `"Token anti-CSRF inválido o ausente."` |
| Operación GraphQL válida, tamaño normal, CSRF y sesión válidos | `200` / sin `errors` | Respuesta GraphQL normal (`data`) |

## 5. Seguridad y consideraciones

- **Límite de body (Falla 32):** usar `express.json({ limit: '100kb' })` en `/graphql` (reemplazando `1mb`) y manejador explícito de `entity.too.large` para devolver JSON controlado en castellano; no reflejar el body.
- **CSRF + sesión (integración):** reutilizar `emitirTokenCsrf`/`verificarCsrf` (`src/middleware/csrf.ts`), cuyo token ya está firmado y ligado al contexto `sid` (cookie). Aplicar verificación a `/graphql` para métodos no seguros (`POST`). Mantener `csrfPrevention: true` de Apollo como defensa en profundidad.
- **Sesión:** `crearContexto()` sigue leyendo `sid` con `obtenerSesion()`; el test debe probar el flujo real cookie `sid` + token CSRF + mutación GraphQL.
- **Frontend:** actualizar `src/public/js/graphql.js` para enviar `X-CSRF-Token` obtenido de `/api/csrf-token` en requests POST a `/graphql`, sin interpolar entrada en la query (solo variables). Reintentar 1 sola vez ante `403` + `code: "CSRF_INVALID"`; no reintentar en `CSRF_ORIGIN_INVALID` ni en `FORBIDDEN` GraphQL.
- **No romper contrato existente:** `/api/auth/login` sigue exento de token CSRF según diseño actual; `login` por GraphQL exige token (se usa token anónimo emitido antes del login y se renueva tras cambio de sesión).
- **SQL/validación:** sin cambios de SQL; sin `any`; errores esperados no terminan como `INTERNAL_SERVER_ERROR`.
- **Alcance ético:** verificación manual/automatizada solo contra localhost.