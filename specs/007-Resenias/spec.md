# Spec 007 — Reseñas (GraphQL) y utilidades de test (`resetear`/`sembrar`)

- **Rama:** `feat/007-resenias-graphql`
- **Responsable:** Integrante 2
- **Revisor:** Integrante 1
- **Estado:** Implementado

## 1. Resumen y objetivo

Exponer las reseñas de la cafetería por GraphQL (Funcionalidad 7) y agregar las mutaciones de soporte de testing `resetear` y `sembrar`, disponibles **únicamente** cuando `NODE_ENV=test`.

Actualmente las reseñas existen vía REST (`GET/POST/DELETE /api/comentarios`) y tabla `comentarios` (`id`, `autor`, `texto`, `calificacion`, `creado_en`). La migración a GraphQL debe:
- permitir listar reseñas públicamente;
- permitir crear una reseña con validación estricta;
- permitir eliminar una reseña solo a un usuario ADMIN (corrige la falla de autorización ausente del REST legado);
- mantener el REST operativo hasta migrar el frontend.

`resetear`/`sembrar` son utilidades para tests E2E/integración: limpian/restauran datos deterministas. No deben existir en el esquema de producción.

## 2. Fragmento de esquema SDL

```graphql
type Resena {
  id: ID!
  autor: String!
  texto: String!
  calificacion: Int!
  creadoEn: String!
}

extend type Query {
  """Lista reseñas públicas, de la más nueva a la más vieja."""
  resenias: [Resena!]!
}

extend type Mutation {
  """Crea una reseña pública validando autor, texto y calificación."""
  crearResena(autor: String!, texto: String!, calificacion: Int!): Resena!

  """Elimina una reseña por id (solo ADMIN)."""
  eliminarResena(id: ID!): Resena!

  # Solo disponibles cuando NODE_ENV=test (no se incluyen en producción)
  """[TEST] Elimina datos de negocio para dejar la base en estado limpio."""
  resetear: Boolean!

  """[TEST] Carga datos iniciales deterministas para pruebas."""
  sembrar: Boolean!
}
```

> `resetear` y `sembrar` se agregan al SDL/tipos solo en entorno de test (p. ej. esquema condicional o `buildSchema` separado). En producción el esquema no las expone.

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (listar reseñas públicas):** Dado que existen reseñas en la base, cuando se ejecuta `query Resenias { resenias { id autor texto calificacion creadoEn } }` sin autenticación, entonces responde con la lista completa ordenada de la más nueva a la más vieja (`id DESC`) y sin errores.
- **CA-2 (crear reseña válida):** Dado un usuario no autenticado (o cualquiera), cuando ejecuta `mutation CrearResena` con `autor` (2-40, trim), `texto` (3-280, trim) y `calificacion` (entero 1..5), entonces crea la reseña, responde con la `Resena` creada (incluyendo `id` y `creadoEn`) y queda visible en `resenias`.
- **CA-3 (validación de creación):** Dado un input inválido (autor/texto vacíos o fuera de longitud, calificación fuera de 1..5, no entera, o tipos inválidos), cuando se ejecuta `crearResena`, entonces responde `BAD_USER_INPUT` con mensaje claro en castellano y no inserta la reseña.
- **CA-4 (eliminar reseña requiere ADMIN):** Dado una reseña existente, cuando un usuario ADMIN ejecuta `eliminarResena(id)`, entonces la reseña se elimina y responde con la reseña eliminada. Cuando la ejecuta un usuario autenticado sin rol ADMIN o un usuario anónimo, entonces responde `FORBIDDEN`/`UNAUTHENTICATED` según corresponda y la reseña no se elimina.
- **CA-5 (eliminar reseña inexistente/id inválido):** Dado un id inexistente, cuando ADMIN ejecuta `eliminarResena(id)`, entonces responde `NOT_FOUND` con mensaje en castellano. Dado un id inválido (no entero positivo), entonces responde `BAD_USER_INPUT`.
- **CA-6 (resetear/sembrar solo en test):** Dado `NODE_ENV=test`, cuando se ejecutan `mutation Resetear` y `mutation Sembrar`, entonces `resetear` deja las tablas de negocio en estado limpio y `sembrar` restaura los datos iniciales deterministas (usuarios/semillas necesarias y catálogo) permitiendo tests aislados. Dado un servidor en modo producción (`NODE_ENV=production`), cuando se intenta ejecutar `resetear` o `sembrar`, entonces la operación no está disponible (no existe en el esquema / es rechazada) y no modifica datos.

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| `autor` vacío o fuera de longitud (2..40) | `BAD_USER_INPUT` | Mensaje claro sobre autor (ej. "El autor debe tener entre 2 y 40 caracteres.") |
| `texto` vacío o fuera de longitud (3..280) | `BAD_USER_INPUT` | Mensaje claro sobre texto (ej. "El texto debe tener entre 3 y 280 caracteres.") |
| `calificacion` fuera de 1..5 o no entera | `BAD_USER_INPUT` | Mensaje claro sobre calificación (ej. "La calificación debe ser un número entero entre 1 y 5.") |
| `id` de reseña inválido (no entero positivo) | `BAD_USER_INPUT` | `"El id de la reseña debe ser un número entero positivo."` |
| Reseña inexistente al eliminar | `NOT_FOUND` | `"Reseña no encontrada."` |
| Eliminar reseña sin sesión | `UNAUTHENTICATED` | `"Necesitás iniciar sesión para realizar esta operación."` |
| Eliminar reseña con rol no ADMIN | `FORBIDDEN` | `"No tenés permisos suficientes para realizar esta operación."` |
| Error inesperado DB | `INTERNAL_SERVER_ERROR` | `"Error interno del servidor."` (sin detalles internos) |

## 5. Seguridad y consideraciones

- **XSS almacenado (Falla 6 TP4):** no reflejar/inyectar HTML; GraphQL devuelve datos como texto. El frontend debe renderizar con `textContent` (ya aplicado en `app.js`), nunca `innerHTML`.
- **Validación (Zod):** trim + longitudes + rango de calificación en resolver antes de llamar al servicio.
- **Autorización (Falla 30 / control de rol):** `eliminarResena` exige sesión y rol ADMIN en el resolver (no confiar en frontend). `crearResena` y `resenias` son públicas.
- **SQL parametrizado:** reutilizar/ajustar `comentarios.service.ts` con consultas parametrizadas (`$1...`), sin concatenación.
- **CSRF:** mutaciones por `POST /graphql` con `csrfPrevention` ya activo.
- **`resetear`/`sembrar`:** expuestas solo con `NODE_ENV=test`; nunca en producción; no aceptar parámetros peligrosos; usar solo para datos locales de prueba.
- **Sin `any`:** tipos GraphQL generados por codegen.
