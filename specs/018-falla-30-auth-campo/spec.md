# Spec 018 — Falla 30: Autorización por campo en `Mesa.pedidos`

- **Rama:** `fix/falla-30-auth-campo`
- **Responsable:** Integrante 3 (Clara)
- **Revisor:** Integrante 2
- **Estado:** Implementada

## 1. Resumen y objetivo

Corregir la **Falla 30** (*Autorización por campo ausente*, OWASP API1:2023 / API5:2023 *Broken Object/Function Level Authorization*): aunque `Query.pedidos` exige rol `BARISTA`, `MOZO` o `ADMIN`, la query pública `Query.pedido(id)` permite navegar a `Pedido.mesa` y desde allí al campo anidado `Mesa.pedidos`. Sin control de autorización en el resolver de campo `Mesa.pedidos`, cualquier usuario anónimo o `cliente` puede consultar todos los pedidos de la mesa con solo conocer un `id` de pedido.

La corrección consiste en exigir `exigirRol(contexto, ['barista', 'mozo', 'admin'])` dentro de `Mesa.pedidos` en `src/graphql/resolvers/mesa.resolver.ts`, manteniendo público el acceso a `pedido(id)` y `Pedido.mesa { id numero }`.

## 2. Fragmento de esquema SDL

No requiere cambios en `src/graphql/schema.graphql`.

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Anónimo bloqueado en `pedido { mesa { pedidos } }` → `UNAUTHENTICATED`):**
  - Dado pedidos existentes en una mesa (ej. mesa `4`), cuando un usuario anónimo ejecuta `POST /graphql` consultando `pedido(id: $id) { id mesa { numero pedidos { id estado total } } }`, entonces `Mesa.pedidos` rechaza con `extensions.code = "UNAUTHENTICATED"` y no devuelve la lista de pedidos de la mesa.
- **CA-2 (Rol `cliente` bloqueado en `Mesa.pedidos` → `FORBIDDEN`):**
  - Dado un usuario autenticado con rol `cliente`, cuando consulta `pedido(id: $id) { id mesa { pedidos { id } } }`, entonces `Mesa.pedidos` rechaza con `extensions.code = "FORBIDDEN"`.
- **CA-3 (Personal autorizado accede a `Mesa.pedidos` y anónimo sigue viendo `Pedido.mesa { id numero }`):**
  - Dado un usuario con rol `barista`, `mozo` o `admin`, cuando consulta `pedido(id: $id) { id mesa { numero pedidos { id estado } } }`, entonces obtiene la lista de pedidos de esa mesa sin errores.
  - Dado un usuario anónimo que consulta `pedido(id: $id) { id estado mesa { id numero } }` (sin pedir `pedidos`), entonces responde sin errores manteniendo la Funcionalidad 5.

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| Anónimo solicita `Mesa.pedidos` | `UNAUTHENTICATED` | `"Necesitás iniciar sesión para realizar esta operación."` |
| Rol `cliente` solicita `Mesa.pedidos` | `FORBIDDEN` | `"No tenés permisos suficientes para realizar esta operación."` |

## 5. Seguridad y consideraciones

- **Autorización por campo (`exigirRol`):** se valida al inicio del resolver `Mesa.pedidos`, antes de consultar `pedidos.service.ts`.
- **Documentación:** al cerrar, completar `## Falla 30 — Autorización por campo ausente` en `SEGURIDAD-GRAPHQL.md`.
