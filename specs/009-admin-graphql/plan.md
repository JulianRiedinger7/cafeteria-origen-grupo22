# Plan técnico 009 — Administración en GraphQL y ruta REST de imágenes

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/services/conexion.service.ts` — lista blanca `HOSTS_PERMITIDOS` y `probarConexion(host): Promise<boolean>` usando `spawn('ping', [flag, '1', host], { shell: false })` con timeout seguro (multiplataforma Windows/Linux).
- `src/routes/imagenes.routes.ts` — router REST dedicado para `POST /api/admin/imagenes` con `requiereSesion`, `requiereRol('admin')`, `express.json({ limit: '3mb' })` y las validaciones de extensión, magic bytes MIME, 2 MB, UUID y path traversal del TP4 (exportando el handler para mantener `/api/admin/subir-archivo` operativo mientras sigan vigentes los tests REST del TP4).
- `tests/resolvers/admin.resolver.test.ts` — tests de resolvers con `server.executeOperation` cubriendo `CA-1` a `CA-5` en los 4 contextos de rol (`anónimo`, `cliente`, `barista`, `admin`).
- `tests/integracion/imagenes-rest.test.ts` — tests HTTP con Supertest sobre `POST /api/admin/imagenes` cubriendo `CA-6`.

### Archivos modificados
- `src/graphql/schema.graphql` — agregar `type ReporteOrigen`, `Query.usuarios`, `Query.reportePorOrigen`, `Mutation.cambiarRol` y `Mutation.probarConexion`.
- `src/graphql/generados/resolvers-types.ts` — regenerado con `npm run codegen`.
- `src/services/reportes.service.ts` — agregar `reportePorOrigen({ desde?, hasta? }): Promise<ReporteOrigenFila[]>` con SQL parametrizado.
- `src/graphql/resolvers/query.resolver.ts` — agregar resolvers `Query.usuarios` y `Query.reportePorOrigen`.
- `src/graphql/resolvers/mutation.resolver.ts` — agregar resolvers `Mutation.cambiarRol` y `Mutation.probarConexion`.
- `src/routes/admin.routes.ts` — reutilizar el handler de `imagenes.routes.ts` para evitar duplicación.
- `src/app.ts` — excluir `/api/admin/imagenes` del `jsonGlobal` y montar `imagenesRoutes` en `/api/admin/imagenes`.

## 2. Diseño detallado

### Validaciones Zod en resolvers
- **`cambiarRol`:** `usuarioId` string numérico entero positivo (`Number.isInteger(n) && n > 0`), `rol` enum GraphQL validado por el esquema y mapeado con `rolGraphqlADb`.
- **`reportePorOrigen`:** `desde` y `hasta` opcionales; si se envían, deben cumplir formato ISO 8601 válido (`YYYY-MM-DD` o timestamp ISO parseable por `Date.parse`). Si ambos existen, `Date.parse(desde) <= Date.parse(hasta)`. Si `hasta` es fecha sola (`YYYY-MM-DD`), se normaliza al fin del día (`T23:59:59.999Z`) para incluir pedidos de esa jornada.
- **`probarConexion`:** `host` string trimmed incluido en `HOSTS_PERMITIDOS` (`['127.0.0.1', 'localhost', 'db', 'proveedor.origen.com']`).

### Servicios
- **`usuarios.listar()` / `usuarios.actualizar(id, { rol })`:** reutilizados tal cual desde `src/services/usuarios.service.ts`.
- **`reportes.reportePorOrigen(filtros)`:** agrega `JOIN pedidos p ON p.id = pi.pedido_id` con `WHERE pr.variedad IS NOT NULL AND p.estado <> 'CANCELADO'` y filtros parametrizados opcionales `p.creado_en >= $1::timestamptz` / `p.creado_en <= $2::timestamptz`, agrupando por `pr.variedad`.
- **`conexion.probarConexion(host)`:** valida contra `HOSTS_PERMITIDOS` (doble defensa en el servicio además de Zod en el resolver) y ejecuta `spawn('ping', [flagCantidad, '1', host], { shell: false })` devolviendo `true` si finaliza con código `0` y `false` en caso contrario o timeout.

### Ruta REST de imágenes (`POST /api/admin/imagenes`)
- `scripts/check-security.ts` verifica `VAL-04` y `VAL-05` sobre `src/routes/admin.routes.ts`, por lo que al mover la lógica principal a `imagenes.routes.ts` se verifica que `npm run check:security` siga en **37/37** (actualizando o manteniendo las referencias limpias sin bajar ningún control).
