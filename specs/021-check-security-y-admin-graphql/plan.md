# Plan técnico 021 — Adaptación de `check-security.ts` a GraphQL y cierre de migración de `admin.html` / `admin.js`

## 1. Archivos a crear o modificar

- **Checklist de seguridad estático (modificado):**
  - `scripts/check-security.ts`
- **Frontend panel admin (modificados):**
  - `src/public/admin.html`
  - `src/public/js/admin.js`
- **Tests (nuevos, sin modificar tests existentes):**
  - `tests/unit/check-security.test.ts` (cubre `CA-1`, `CA-2` y `CA-3`)
  - `tests/unit/admin-integracion-graphql.test.ts` (cubre `CA-4` y `CA-5`)

## 2. Diseño detallado

### 2.1 Adaptación de `scripts/check-security.ts`
- **Soporte de múltiples patrones obligatorios (opcional):** agregar `patronesRequeridos?: RegExp[]` en `Control` (o reglas atómicas bien definidas) para validar controles compuestos (por ejemplo, que `src/graphql/servidor.ts` tenga a la vez `introspection` y `ApolloServerPluginLandingPageDisabled`, o que `src/app.ts` tenga `100kb`, `verificarCsrf` y bloqueo de `mutation` por `GET`).
- **Exclusión limpia de archivos generados:** en `listarArchivos()` saltar `node_modules` y permitir excluir subcarpetas mediante `excepcionRuta?: RegExp` (ej. `generados` para el control `GQL-11` de prohibición de `any`).
- **Actualización de controles TP4 existentes (conservando los 37 críticos):**
  - `SQLI-01`: `['src/services', 'src/routes', 'src/graphql']`.
  - `XSS-02`: `['src/routes', 'src/middleware', 'src/graphql']`.
  - `VAL-04` y `VAL-05`: `['src/routes/imagenes.routes.ts', 'src/routes/admin.routes.ts']`.
  - `VAL-06`: `['src/middleware/errores.ts', 'src/app.ts', 'src/graphql/seguridad.ts']`.
  - `AUTH-11` y `AUTH-12`: `['src/routes/auth.routes.ts', 'src/graphql/resolvers/mutation.resolver.ts']`.
  - `AUTH-14`: `['src/routes/admin.routes.ts', 'src/graphql/resolvers']` con patrón `/requiereRol\s*\(|exigirRol\s*\(/`.
  - `CMD-02` y `CMD-03`: `['src/services/conexion.service.ts', 'src/routes/admin.routes.ts']`.
- **Nueva categoría `Seguridad GraphQL` (12 controles críticos `GQL-01`..`GQL-12` → total `49` críticos):**
  - `GQL-01` (Falla 25): `src/graphql/servidor.ts` contiene `introspection` condicionado a producción y `ApolloServerPluginLandingPageDisabled`.
  - `GQL-02` (Falla 26a): `src/graphql/seguridad.ts` implementa y registra `crearReglaLimiteAlias`.
  - `GQL-03` (Falla 26b): `src/graphql/resolvers/mutation.resolver.ts` aplica `estaBloqueadoLogin` / `registrarIntentoFallidoLogin` por intento de login.
  - `GQL-04` (Falla 27): `src/graphql/seguridad.ts` importa y aplica `depthLimit` con `MAX_PROFUNDIDAD_OPERACION`.
  - `GQL-05` (Falla 28): `src/graphql/seguridad.ts` implementa `crearReglaLimiteCosto` y `MAX_LIMIT_PAGINACION`.
  - `GQL-06` (Falla 29): `src/graphql/servidor.ts` declara explícitamente `allowBatchedHttpRequests: false`.
  - `GQL-07` (Falla 30): `src/graphql/resolvers/mesa.resolver.ts` verifica autorización por campo con `exigirRol(`.
  - `GQL-08` (Falla 31): `src/graphql/servidor.ts` configura `ApolloServerPluginDisableSuggestions` y `hideSchemaDetailsFromClientErrors`.
  - `GQL-09` (Falla 32): `src/app.ts` aplica `express.json({ limit: '100kb' })`, `verificarCsrf` en `/graphql` y bloquea mutaciones vía `GET`.
  - `GQL-10` (Apollo hardening): `src/graphql/servidor.ts` configura `csrfPrevention: true` e `includeStacktraceInErrorResponses: false`.
  - `GQL-11` (TypeScript estricto): `src/` (excluyendo `src/graphql/generados`) no contiene anotaciones ni casts `: any`, `as any`, `<any>`.
  - `GQL-12` (Arquitectura GraphQL segura): `src/graphql/resolvers` usa `validarConZod`, `src/graphql/loaders.ts` instancia `DataLoader` por petición y `src/public/js/graphql.js` envía `Apollo-Require-Preflight` y `X-CSRF-Token` con `operationName`.
- **Exportaciones para testabilidad:**
  - Exportar `CONTROLES`, `evaluar`, `evaluarTodos`, `type Control`, `type Resultado`.
  - Invocar `imprimir()` solo cuando el script es ejecutado directamente (`esEjecucionDirecta()` comparando `process.argv[1]` contra `__filename`).

### 2.2 Cierre de migración de `admin.html` y `admin.js`
- **`src/public/admin.html`:**
  - En `.panel-actions`: agregar `<a class="btn btn-ghost" href="/barra.html">Cola de barra</a>`.
  - En `data-panel="pedidos"`: agregar `<p class="form-feedback" id="pedidos-feedback"></p>`.
- **`src/public/js/admin.js`:**
  - Agregar operaciones constantes nombradas:
    - `OP_PEDIDOS_ADMIN`: `query PedidosAdmin { pedidos { id estado total creadoEn mesa { id numero } } }`
    - `OP_CAMBIAR_ESTADO_PEDIDO`: `mutation CambiarEstadoPedido($id: ID!, $estado: EstadoPedido!) { cambiarEstadoPedido(id: $id, estado: $estado) { id estado } }`
    - `OP_PRODUCTOS_ADMIN`: `query ProductosAdmin { productos { id nombre tipo variedad precio } }`
  - Reemplazar `ESTADOS_PEDIDO_TEMPORAL` por `ESTADOS_PEDIDO_GRAPHQL = ['PENDIENTE', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'CANCELADO']`.
  - Migrar `cargarPedidos()` y `renderTablaPedidos()` al formato GraphQL (`p.mesa ? 'Mesa ' + p.mesa.numero : 'Barra'`, `p.estado`, `p.total`, `p.creadoEn`), eliminando la columna `Cliente` obsoleta del REST y mostrando errores en `#pedidos-feedback`.
  - Migrar `cambiarEstado()` a `gql(OP_CAMBIAR_ESTADO_PEDIDO, { id, estado })`, reemplazando `alert()` por `feedback($('#pedidos-feedback'), ...)` y recargando pedidos tras éxito o error.
  - Migrar `cargarProductos()` a `gql(OP_PRODUCTOS_ADMIN)` con manejo de error en `#producto-feedback`.
  - Eliminar los comentarios `TODO (Integrante 2 / 3)` y documentar brevemente que el alta/edición/borrado de productos y el cambio de contraseña permanecen sobre rutas REST legacy del TP4 (fuera de las 10 funcionalidades del esquema GraphQL).

### 2.3 Riesgos de seguridad
- Mantener cero usos de `exec(` en `src/` (`CMD-01`) y cero `innerHTML`/`outerHTML`/`insertAdjacentHTML` en `src/public/js/` (`XSS-01`).
- Garantizar que los controles de `scripts/check-security.ts` realmente fallen ante regresiones (validado en `CA-2` con archivos temporales en `os.tmpdir()`).
- Preservar compatibilidad con `tests/unit/admin-frontend.test.ts` (no modificar ningún test existente).
