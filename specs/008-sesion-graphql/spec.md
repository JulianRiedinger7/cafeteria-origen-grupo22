# Spec 008 — Sesión en GraphQL (`login`, `logout`, `yo`)

- **Rama:** `feat/008-sesion-graphql`
- **Responsable:** Integrante 1
- **Revisor:** Equipo (revisión en PR hacia `dev`)
- **Estado:** Aprobada para implementación incremental (TDD)

## 1. Resumen y objetivo

Migrar la gestión de autenticación y sesión del TP4 (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/yo`) a la API GraphQL (Funcionalidad 8 del TP Final), reutilizando `src/services/usuarios.service.ts` (consultas parametrizadas + `bcryptjs`) y `src/middleware/sesion.ts` (cookie `sid` con `HttpOnly`, `SameSite=Lax`, `Secure` en producción, `randomUUID()`, regeneración de sesión y vencimiento por inactividad/absoluto).

> **Alcance respecto a Falla 26:** el límite de alias y el rate limiting por intento de login contra fuerza bruta en GraphQL se observan, especifican y corrigen en su propia spec (`fix/falla-26-alias`), manteniendo aquí toda la seguridad del TP4 (SQL parametrizado, bcrypt, mensaje genérico sin enumeración de usuarios, cookie segura e invalidación en servidor).

## 2. Fragmento de esquema SDL

Se agregan en `src/graphql/schema.graphql`:

```graphql
enum Rol {
  ADMIN
  BARISTA
  MOZO
  CLIENTE
}

type Usuario {
  id: ID!
  usuario: String!
  rol: Rol!
  nombre: String
}

extend type Query { # (integrado en type Query)
  """Devuelve el usuario autenticado de la sesión actual o null si es anónimo."""
  yo: Usuario
}

type Mutation {
  """Inicia sesión, crea la sesión en servidor y envía la cookie sid."""
  login(usuario: String!, contrasena: String!): Usuario!

  """Invalida la sesión en el servidor y limpia la cookie sid."""
  logout: Boolean!
}
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (`Query.yo` devuelve usuario actual o `null`):**
  - Dado un contexto sin sesión (`usuario: null`), cuando se ejecuta `query Yo { yo { id usuario rol } }`, entonces responde `{ yo: null }` sin errores.
  - Dado un contexto con usuario autenticado (ej. rol `barista`), cuando se ejecuta `query Yo { yo { id usuario rol nombre } }`, entonces devuelve el usuario con `id` en string, `usuario` igual a `username` y `rol` mapeado al enum GraphQL (`BARISTA`).
- **CA-2 (Validación de entrada con Zod en `login` → `BAD_USER_INPUT`):**
  - Dado la mutación `login(usuario, contrasena)`, cuando `usuario` está vacío (o solo espacios) o `contrasena` está vacía, entonces rechaza la operación con `extensions.code = "BAD_USER_INPUT"` y mensaje claro en castellano, sin consultar la base de datos.
- **CA-3 (Credenciales inválidas e inyección SQL en `login` sin enumeración — Fallas 1 y 17 TP4):**
  - Dado un usuario existente en la base con contraseña hasheada con `bcrypt`, cuando se intenta `login` con contraseña incorrecta, o con un usuario inexistente, o con un payload de inyección SQL (`"' OR 1=1 --"`, `"admin'--"`), entonces rechaza todos los casos con `extensions.code = "UNAUTHENTICATED"` y **exactamente el mismo mensaje genérico** (`"Usuario o contraseña incorrectos."`), sin reflejar el texto ingresado.
- **CA-4 (`login` exitoso devuelve `Usuario` y emite cookie de sesión `sid` segura punta a punta):**
  - Dado un usuario válido en la base, cuando se envía `POST /graphql` con `mutation Login($usuario: String!, $contrasena: String!)`, entonces:
    - devuelve `{ data: { login: { id, usuario, rol } } }` sin exponer la contraseña;
    - responde con `Set-Cookie: sid=...` incluyendo `HttpOnly` y `SameSite=Lax`;
    - al realizar luego `POST /graphql` con `query Yo` enviando esa misma cookie, devuelve el usuario autenticado.
- **CA-5 (`logout` invalida la sesión en el servidor y limpia la cookie `sid` — Falla 16 TP4):**
  - Dado un cliente con sesión activa (cookie `sid` obtenida vía `login`), cuando ejecuta `mutation Logout { logout }`, entonces responde `{ data: { logout: true } }`, envía cabecera limpiando la cookie `sid`, elimina la sesión del almacén en memoria del servidor, y una consulta posterior `query Yo` (incluso reenviando manualmente la cookie `sid` anterior) devuelve `{ yo: null }`.
  - Dado un cliente anónimo sin sesión, cuando ejecuta `mutation Logout { logout }`, entonces responde `{ data: { logout: true } }` de forma idempotente sin errores.

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| `usuario` vacío o solo espacios | `BAD_USER_INPUT` | `"El usuario es obligatorio."` |
| `contrasena` vacía | `BAD_USER_INPUT` | `"La contraseña es obligatoria."` |
| Usuario inexistente | `UNAUTHENTICATED` | `"Usuario o contraseña incorrectos."` |
| Contraseña incorrecta | `UNAUTHENTICATED` | `"Usuario o contraseña incorrectos."` |
| Payload SQLi en `usuario` | `UNAUTHENTICATED` | `"Usuario o contraseña incorrectos."` |

## 5. Seguridad y consideraciones

- **Sin enumeración de usuarios (Falla 17 TP4):** el mensaje y el código `UNAUTHENTICATED` son idénticos tanto si el usuario no existe como si falla la contraseña.
- **Sin exposición de credenciales:** el tipo GraphQL `Usuario` nunca incluye el campo `password`.
- **SQL parametrizado y bcrypt (Fallas 1 y 11 TP4):** se delega en `usuarios.autenticar(usuario, contrasena)`.
- **Cookie segura e invalidación en servidor (Fallas 13, 14, 15, 16 TP4):** se reutiliza `crearSesion(req, res, usuarioSesion)` y `destruirSesion(req)` + `res.clearCookie('sid', { path: '/' })`.
- **Sin `any`:** tipos generados con `npm run codegen` y mapeador tipado para `Rol` (`'admin' | 'barista' | 'mozo' | 'cliente'` ↔ `Rol`).
