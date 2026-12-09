# Spec 009 — Administración en GraphQL y ruta REST de imágenes

- **Rama:** `feat/009-admin-graphql`
- **Responsable:** Integrante 1
- **Revisor:** Equipo (revisión en PR hacia `dev`)
- **Estado:** Aprobada para implementación incremental (TDD)

## 1. Resumen y objetivo

Implementar la Funcionalidad 9 del TP Final (**Administración**) en GraphQL (`usuarios`, `cambiarRol`, `reportePorOrigen` y `probarConexion`), exigiendo el rol `ADMIN` en cada resolver, impidiendo que un usuario se cambie su propio rol (Falla 19 del TP4), evitando inyección de comandos con lista blanca y `spawn(..., { shell: false })` (Falla 20 del TP4) y manteniendo SQL parametrizado en reportes (Falla 4 del TP4).

Además, dejar expuesta la única ruta REST funcional que se conserva en el TP Final: **`POST /api/admin/imagenes`**, conservando todas las validaciones del TP4 (sesión `admin`, CSRF, lista blanca de extensiones, magic bytes MIME, límite de 2 MB, nombre UUID aleatorio y control de path traversal).

## 2. Fragmento de esquema SDL

Se agregan en `src/graphql/schema.graphql`:

```graphql
type ReporteOrigen {
  origen: String!
  unidades: Int!
  facturado: Int!
}

extend type Query { # (integrado en type Query)
  """Lista todos los usuarios del sistema (solo ADMIN)."""
  usuarios: [Usuario!]!

  """Agrupa unidades vendidas y facturación por origen de café (solo ADMIN)."""
  reportePorOrigen(desde: String, hasta: String): [ReporteOrigen!]!
}

extend type Mutation { # (integrado en type Mutation)
  """Cambia el rol de otro usuario (solo ADMIN; no permite auto-modificarse)."""
  cambiarRol(usuarioId: ID!, rol: Rol!): Usuario!

  """Verifica conectividad contra un host de la lista blanca sin shell (solo ADMIN)."""
  probarConexion(host: String!): Boolean!
}
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (`Query.usuarios` restringida a `ADMIN`):**
  - Dado un contexto anónimo, cuando se consulta `query Usuarios { usuarios { id usuario rol } }`, entonces responde con `extensions.code = "UNAUTHENTICATED"`.
  - Dado un contexto autenticado con rol `cliente`, `barista` o `mozo`, cuando se consulta `usuarios`, entonces responde con `extensions.code = "FORBIDDEN"`.
  - Dado un contexto `admin`, cuando se consulta `usuarios`, entonces devuelve la lista completa de `Usuario` (con `rol` mapeado al enum GraphQL) sin exponer contraseñas.
- **CA-2 (`Mutation.cambiarRol` autorizada solo a `ADMIN` y validación de entrada):**
  - Dado un contexto anónimo o con rol no `admin` (`cliente`, `barista`, `mozo`), cuando invoca `cambiarRol`, entonces responde con `UNAUTHENTICATED` o `FORBIDDEN` respectivamente y no modifica la base de datos.
  - Dado un `admin` que envía un `usuarioId` inválido (ej. `"abc"` o `"0"`), entonces responde con `BAD_USER_INPUT`.
  - Dado un `admin` que envía un `usuarioId` inexistente (ej. `"999999"`), entonces responde con `NOT_FOUND`.
  - Dado un `admin` que cambia el rol de otro usuario existente (ej. de `cliente` a `barista`), entonces devuelve el `Usuario` actualizado y el cambio queda persistido en la base de datos.
- **CA-3 (Un usuario no puede cambiarse su propio rol — Falla 19 TP4):**
  - Dado un usuario `admin` autenticado con `id = X`, cuando ejecuta `cambiarRol(usuarioId: X, rol: CLIENTE)`, entonces rechaza la operación con `extensions.code = "FORBIDDEN"`, mensaje `"No podés cambiar tu propio rol."` y su rol en la base permanece intacto.
- **CA-4 (`Query.reportePorOrigen(desde, hasta)` solo `ADMIN` con fechas validadas y SQL parametrizado):**
  - Dado un contexto anónimo o no `admin`, cuando consulta `reportePorOrigen`, entonces responde con `UNAUTHENTICATED` o `FORBIDDEN`.
  - Dado un `admin` que envía `desde` o `hasta` con formato inválido (ej. `"fecha-mala"` o payload SQL `"2026-01-01'; DROP TABLE pedidos--"`), o donde `desde > hasta`, entonces responde con `BAD_USER_INPUT`.
  - Dado un `admin` con pedidos registrados en la base, cuando consulta `reportePorOrigen` sin filtros o con rango `desde`/`hasta` ISO 8601, entonces devuelve las filas `[ReporteOrigen!]` agrupadas por origen (`Colombia`, `Etiopía`, `Brasil`) con `unidades` y `facturado` enteros, excluyendo pedidos en estado `CANCELADO` y respetando el rango de fechas.
- **CA-5 (`Mutation.probarConexion(host)` solo `ADMIN`, lista blanca y sin shell — Falla 20 TP4):**
  - Dado un contexto anónimo o no `admin`, cuando ejecuta `probarConexion`, entonces responde con `UNAUTHENTICATED` o `FORBIDDEN`.
  - Dado un `admin` que envía un host fuera de la lista blanca (`127.0.0.1`, `localhost`, `db`, `proveedor.origen.com`) o un payload de inyección de comandos (`"127.0.0.1; echo INYECCION"`, `"127.0.0.1 && id"`), entonces rechaza la operación con `BAD_USER_INPUT` (`"Host no permitido."`) sin invocar ningún proceso.
  - Dado un `admin` que envía un host permitido (`"127.0.0.1"`), entonces ejecuta `ping` mediante `spawn` con `{ shell: false }` y devuelve un booleano (`true` si responde).
- **CA-6 (Ruta REST única `POST /api/admin/imagenes` con validaciones del TP4):**
  - Dado una petición a `POST /api/admin/imagenes` sin sesión o con rol `cliente`, entonces responde `401` o `403`.
  - Dado un `admin` autenticado con token anti-CSRF válido:
    - si intenta subir una extensión prohibida (ej. `.html`, `.js`) o contenido que no coincide con los magic bytes de la extensión (ej. texto plano renombrado a `.png`), responde `400`;
    - si sube una imagen PNG válida dentro del límite de 2 MB, la guarda en `uploads/` con nombre aleatorio UUID y responde `200` con `{ mensaje, url, bytes }`.

## 4. Casos de error

| Escenario | `extensions.code` / HTTP | Mensaje esperado (castellano) |
|---|---|---|
| Sin sesión en operaciones admin | `UNAUTHENTICATED` / `401` | `"Necesitás iniciar sesión para realizar esta operación."` |
| Rol distinto de `admin` | `FORBIDDEN` / `403` | `"No tenés permisos suficientes para realizar esta operación."` |
| Admin intenta cambiar su propio rol | `FORBIDDEN` | `"No podés cambiar tu propio rol."` |
| `usuarioId` no entero positivo | `BAD_USER_INPUT` | `"El id de usuario debe ser un entero positivo."` |
| Usuario objetivo inexistente | `NOT_FOUND` | `"Usuario no encontrado."` |
| Fecha `desde`/`hasta` inválida o rango invertido | `BAD_USER_INPUT` | `"Fecha inválida. Usá formato ISO 8601 (ej. 2026-12-01)."` / `"La fecha 'desde' no puede ser posterior a 'hasta'."` |
| Host fuera de lista blanca / payload de comandos | `BAD_USER_INPUT` | `"Host no permitido."` |
| Imagen con extensión/MIME/tamaño inválido | HTTP `400` | Mensajes validados del TP4 |

## 5. Seguridad y consideraciones

- **Autorización por resolver (Fallas 18–19):** todos los resolvers de `009` invocan `exigirRol(contexto, ['admin'])` como primera acción.
- **Sin escalada ni auto-degradación (Falla 19):** `cambiarRol` compara `idObjetivo === adminActual.id` antes de tocar la BD.
- **Sin inyección de comandos (Falla 20):** validación estricta de lista blanca con Zod + `spawn('ping', [flag, '1', host], { shell: false })` en `src/services/conexion.service.ts` (compatible con Windows `-n` y Linux `-c`).
- **SQL parametrizado (Falla 4):** `reportes.reportePorOrigen` usa únicamente marcadores `$1, $2` para fechas.
- **Subida de archivos segura (Falla 10):** `POST /api/admin/imagenes` queda fuera de GraphQL manteniendo extensión, magic bytes, límite 2 MB, UUID y `path.resolve`.
