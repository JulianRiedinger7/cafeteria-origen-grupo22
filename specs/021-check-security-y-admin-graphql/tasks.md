# Tareas 021 — Adaptación de `check-security.ts` a GraphQL y cierre de migración de `admin.html` / `admin.js`

> Orden obligatorio SDD → TDD incremental (baby steps):
> primero aprobar y commitear `spec:`, luego repetir `test: ... CA-X (rojo)` → `feat: ... CA-X (verde)` por cada bloque cohesivo.

- [x] **T0 (Spec):** Crear rama `feat/021-check-security-y-admin-graphql` desde `dev` y redactar `specs/021-check-security-y-admin-graphql/{spec.md,plan.md,tasks.md}` → commit `spec: 021 adaptar check-security a graphql y cierre admin.js`. Esperar aprobación antes de implementar.

- [x] **Ciclo 1 (`CA-1`, `CA-2` y `CA-3` · Adaptación de `scripts/check-security.ts` a GraphQL):**
  - *Test en rojo:* crear `tests/unit/check-security.test.ts` cubriendo `CA-1` (preservación de controles TP4 + controles `GQL-01`..`GQL-10` para Fallas 25–32 en verde), `CA-2` (`GQL-11` cero `any`, `GQL-12` Zod/DataLoader/cliente GraphQL, ampliación de rutas TP4 y pruebas negativas con archivos temporales que confirman detección real) y `CA-3` (ejecución CLI `check-security.ts` con salida `0`, sección `SEGURIDAD GRAPHQL` y `49/49` críticos). Confirmar fallo → commit `test: 021 check-security controles graphql CA-1 CA-2 CA-3 (rojo)`.
  - *Implementación en verde:* adaptar `scripts/check-security.ts` exportando `CONTROLES`/`evaluar`/`evaluarTodos` y agregando la categoría `Seguridad GraphQL` + rutas ampliadas. Confirmar `npm run typecheck`, `npm test` y `npm run check:security` → commit `feat: 021 check-security adaptado a graphql CA-1 CA-2 CA-3 (verde)`.

- [x] **Ciclo 2 (`CA-4` · Migración de pedidos y cambio de estado en `admin.html` / `admin.js`):**
  - *Test en rojo:* crear `tests/unit/admin-integracion-graphql.test.ts` cubriendo `CA-4` (`#pedidos-feedback` y enlace `/barra.html` en `admin.html` sin violar CSP; `cargarPedidos()` usando `PedidosAdmin` sin `GET /api/pedidos`; `cambiarEstado()` usando `CambiarEstadoPedido` con variables `{ id, estado }` sin `PATCH /api/pedidos/:id/estado`; manejo de error `BAD_USER_INPUT` en `#pedidos-feedback` sin `alert()` y recarga de tabla). Confirmar fallo → commit `test: 021 migracion pedidos admin a graphql CA-4 (rojo)`.
  - *Implementación en verde:* actualizar `src/public/admin.html` y migrar `cargarPedidos()` / `renderTablaPedidos()` / `cambiarEstado()` en `src/public/js/admin.js`. Confirmar `npm run typecheck` y `npm test` (incluyendo `tests/unit/admin-frontend.test.ts` intacto) → commit `feat: 021 migracion pedidos admin a graphql CA-4 (verde)`.

- [x] **Ciclo 3 (`CA-5` · Migración del listado de productos en `admin.js` y limpieza de `TODO`):**
  - *Test en rojo:* ampliar `tests/unit/admin-integracion-graphql.test.ts` cubriendo `CA-5` (`cargarProductos()` usando `ProductosAdmin` sin `GET /api/productos`, feedback de error en `#producto-feedback`, payloads XSS literales en pedidos/productos y ausencia de `TODO (Integrante 2 / 3)` o rutas `/pedidos` y `/productos` en `admin.js`). Confirmar fallo → commit `test: 021 migracion productos admin a graphql CA-5 (rojo)`.
  - *Implementación en verde:* migrar `cargarProductos()` a `OP_PRODUCTOS_ADMIN` y limpiar los comentarios `TODO` en `src/public/js/admin.js`. Confirmar `npm run typecheck` y `npm test` → commit `feat: 021 migracion productos admin a graphql CA-5 (verde)`.

- [x] **T4 (Verificación final y cierre de tareas):**
  - Ejecutar `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad`, `npm run check:security` (`49/49`) y `npm run test:e2e`.
  - Marcar tareas completadas en `specs/021-check-security-y-admin-graphql/tasks.md`.
