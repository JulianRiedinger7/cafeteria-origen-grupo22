# Spec 021 — Adaptación de `check-security.ts` a GraphQL y cierre de migración de `admin.html` / `admin.js`

- **Rama:** `feat/021-check-security-y-admin-graphql`
- **Responsable:** Integrante 1 (Julián)
- **Revisor:** Equipo (revisión en PR hacia `dev`)
- **Estado:** Implementada (verificada con TDD)

## 1. Resumen y objetivo

Completar los últimos pendientes asignados al **Integrante 1** en `docs/GUIA-EQUIPO.md`:

1. **Adaptar el checklist estático [`scripts/check-security.ts`](../../scripts/check-security.ts) a la arquitectura GraphQL:**
   - Conservar intactos los 37 controles críticos heredados del TP4 (ampliando sus rutas objetivo a `src/graphql`, `src/routes/imagenes.routes.ts` y `src/services/conexion.service.ts` donde corresponde).
   - Agregar la categoría **Seguridad GraphQL** (`GQL-01` a `GQL-12`) que verifica estáticamente todas las defensas obligatorias de `AGENTS.md` y de las **Fallas 25 a 32** (introspección/landing page, límite de alias y rate limit por intento de login, profundidad máxima, límite de costo y paginación, batching deshabilitado, autorización por campo en `Mesa.pedidos`, sugerencias deshabilitadas, límite de body `100kb` + CSRF + bloqueo de mutaciones por `GET`, `csrfPrevention`/`includeStacktraceInErrorResponses`, ausencia de `any` en `src/`, validación Zod + DataLoader y cliente GraphQL seguro en el frontend).
   - Exponer funciones puras/exportables (`CONTROLES`, `evaluar`, `evaluarTodos`) sin ejecutar la salida CLI al importarse en tests, manteniendo intacta la ejecución por consola (`npm run check:security`).

2. **Cerrar los `TODO (Integrante 2 / 3)` pendientes en [`src/public/js/admin.js`](../../src/public/js/admin.js) y [`src/public/admin.html`](../../src/public/admin.html):**
   - Ahora que `Query.pedidos`, `Mutation.cambiarEstadoPedido` (Integrante 3) y `Query.productos` (Integrante 2) están integrados en `dev`, migrar `cargarPedidos()`, `cambiarEstado()` y `cargarProductos()` al cliente compartido `OrigenGraphQL.ejecutar` usando operaciones nombradas constantes y `variables`.
   - Alinear los estados de pedidos del panel con el enum `EstadoPedido` de GraphQL (`PENDIENTE`, `EN_PREPARACION`, `LISTO`, `ENTREGADO`, `CANCELADO`) para que los pedidos creados desde `index.html` y gestionados en `barra.html` se visualicen y actualicen de forma consistente también desde `admin.html`.
   - Agregar `#pedidos-feedback` en `admin.html` para mostrar errores de transición o permisos sin `alert()`, y un enlace de navegación a `/barra.html` respetando CSP estricta (`script-src 'self'`).

## 2. Fragmento de esquema SDL

No agrega ni modifica `src/graphql/schema.graphql`. Consume el contrato ya existente en `dev`:

```graphql
# Operaciones ya existentes consumidas por admin.js vía POST /graphql:
# Query.pedidos(mesaId: Int, estado: EstadoPedido, limit: Int, offset: Int): [Pedido!]!
# Mutation.cambiarEstadoPedido(id: ID!, estado: EstadoPedido!): Pedido!
# Query.productos(tipo: TipoProducto, variedad: String, q: String): [Producto!]!
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Controles estáticos de Fallas GraphQL 25–32 en `scripts/check-security.ts`):**
  - Dado el módulo `scripts/check-security.ts`, cuando se importan `CONTROLES` y `evaluarTodos()`, entonces:
    1. Se conservan los 37 controles críticos originales del TP4 y todos pasan.
    2. Existen controles críticos dedicados en la categoría `Seguridad GraphQL` cubriendo las **Fallas 25 a 32** (`GQL-01` a `GQL-10`):
       - `GQL-01`: Introspección deshabilitada en producción y `ApolloServerPluginLandingPageDisabled` (Falla 25).
       - `GQL-02`: Límite de alias por operación (`crearReglaLimiteAlias`, Falla 26).
       - `GQL-03`: Rate limit por intento de login en `Mutation.login` (Falla 26).
       - `GQL-04`: Límite de profundidad máximo 6 con `graphql-depth-limit` (Falla 27).
       - `GQL-05`: Límite de costo/complejidad (`crearReglaLimiteCosto`) y paginación acotada (`MAX_LIMIT_PAGINACION`, Falla 28).
       - `GQL-06`: Batching HTTP deshabilitado explícitamente (`allowBatchedHttpRequests: false`, Falla 29).
       - `GQL-07`: Autorización por campo en `Mesa.pedidos` (`exigirRol`, Falla 30).
       - `GQL-08`: Sugerencias y detalles de esquema deshabilitados en producción (`ApolloServerPluginDisableSuggestions` + `hideSchemaDetailsFromClientErrors`, Falla 31).
       - `GQL-09`: Límite de tamaño de body `100kb`, protección CSRF (`verificarCsrf`) y bloqueo de mutaciones por `GET` en `/graphql` (Falla 32).
       - `GQL-10`: Apollo Server configurado con `csrfPrevention: true` e `includeStacktraceInErrorResponses: false`.
    3. Todos los controles críticos (TP4 + GraphQL) pasan en el repositorio actual (`criticosFallados === 0`).

- **CA-2 (Controles de calidad/arquitectura segura GraphQL y detección real de regresiones en `check-security.ts`):**
  - Dado `scripts/check-security.ts`:
    1. Incluye controles críticos adicionales sobre la arquitectura GraphQL:
       - `GQL-11`: Ausencia de uso de `any` (`: any`, `as any`, `<any>`) en `src/` (excluyendo código generado en `src/graphql/generados`).
       - `GQL-12`: Validación Zod en resolvers (`validarConZod`), DataLoaders por petición (`DataLoader` en `src/graphql/loaders.ts`) y cliente frontend seguro (`Apollo-Require-Preflight` y `X-CSRF-Token` en `src/public/js/graphql.js`).
    2. Amplía controles existentes para cubrir la capa nueva (`SQLI-01` y `XSS-02` incluyen `src/graphql`; `VAL-04`/`VAL-05` incluyen `src/routes/imagenes.routes.ts`; `CMD-02`/`CMD-03` incluyen `src/services/conexion.service.ts`; `AUTH-11`/`AUTH-12`/`AUTH-14` incluyen `src/graphql/resolvers`).
    3. Al evaluar un archivo temporal vulnerable contra las reglas (`GQL-06` sin `allowBatchedHttpRequests: false`, `GQL-07` sin `exigirRol`, `GQL-11` con `: any`), `evaluar()` reporta `ok: false` (sin falsos positivos).

- **CA-3 (Ejecución CLI `npm run check:security` en verde):**
  - Dado el script ejecutado por CLI (`node --import tsx scripts/check-security.ts`), cuando finaliza contra el código actual, entonces termina con código de salida `0`, imprime la sección `SEGURIDAD GRAPHQL` junto a las 7 categorías del TP4 y reporta el total actualizado de controles críticos cubiertos (`49/49`).

- **CA-4 (Migración de pedidos en `admin.html` y `admin.js` a `Query.pedidos` y `Mutation.cambiarEstadoPedido`):**
  - Dado `src/public/admin.html`, incluye `<p class="form-feedback" id="pedidos-feedback"></p>` y enlace a `/barra.html`, manteniendo cero scripts inline ni atributos `on*`.
  - Dado un administrador autenticado en `admin.js`:
    1. Al cargar el panel, `cargarPedidos()` invoca `OrigenGraphQL.ejecutar` con la operación nombrada constante `PedidosAdmin` (`Query.pedidos`), sin llamar a `GET /api/pedidos`, y renderiza tanto `#tabla-pedidos` como `#tabla-ultimos` mostrando la mesa (`Mesa N` o `Barra`), estado GraphQL (`PENDIENTE`, `EN_PREPARACION`, `LISTO`, `ENTREGADO`, `CANCELADO`), total y fecha con `createElement`/`textContent`.
    2. Al cambiar el selector de estado `.sel-estado`, `cambiarEstado()` invoca `OrigenGraphQL.ejecutar` con `CambiarEstadoPedido` y variables `{ id, estado }` (sin llamar a `PATCH /api/pedidos/:id/estado`).
    3. Si la transición falla (ej. `BAD_USER_INPUT` por transición no permitida), muestra el mensaje del servidor en `#pedidos-feedback` sin usar `alert()` y recarga los pedidos para restaurar el estado real.

- **CA-5 (Migración del listado de catálogo en `admin.js` a `Query.productos` y cero XSS / `TODO` obsoletos):**
  - Dado un administrador autenticado en `admin.js`:
    1. Al cargar el panel, `cargarProductos()` invoca `OrigenGraphQL.ejecutar` con la operación nombrada constante `ProductosAdmin` (`Query.productos`), sin llamar a `GET /api/productos`, poblando `#tabla-productos` con `createElement`/`textContent`.
    2. Si `ProductosAdmin` devuelve error, informa en `#producto-feedback`.
    3. Payloads XSS en nombre/variedad de producto o en errores de pedidos/productos se renderizan literalmente como texto (cero nodos `<img>`/`<script>`, cero `innerHTML`/`insertAdjacentHTML`), y no quedan comentarios `TODO (Integrante 2 / 3)` ni llamadas a `GET /api/pedidos`, `PATCH /api/pedidos/:id/estado` o `GET /api/productos` en `admin.js`.

## 4. Casos de error

| Escenario | Código / Comportamiento | Mensaje esperado (castellano) |
|---|---|---|
| Control crítico violado en `scripts/check-security.ts` | `process.exitCode = 1` / `evaluar().ok === false` | Detalle del archivo, línea y acción correctiva en castellano |
| Error al listar pedidos (`PedidosAdmin`) | `ErrorGraphQL` (`UNAUTHENTICATED` / `FORBIDDEN` / `INTERNAL_SERVER_ERROR`) | Muestra mensaje del servidor en `#pedidos-feedback` |
| Transición inválida en `CambiarEstadoPedido` | `BAD_USER_INPUT` (HTTP `200`) | Muestra mensaje del servidor en `#pedidos-feedback` y recarga la tabla |
| Error al listar productos (`ProductosAdmin`) | `ErrorGraphQL` | Muestra mensaje del servidor en `#producto-feedback` |

## 5. Seguridad y consideraciones

- **Sin `any`:** tanto `scripts/check-security.ts` como todos los nuevos tests respetan `"strict": true` y cero `any` (verificado por `GQL-11` y `npm run typecheck`).
- **Sin inyección de comandos (`CMD-01`):** `scripts/check-security.ts` solo analiza archivos estáticamente con `fs` y `RegExp`; nunca ejecuta comandos ni usa `exec(`.
- **Sin inyección GraphQL ni XSS en `admin.js`:** `OP_PEDIDOS_ADMIN`, `OP_CAMBIAR_ESTADO_PEDIDO` y `OP_PRODUCTOS_ADMIN` son constantes estáticas con `variables`; todo el DOM usa `document.createElement` / `textContent` / `replaceChildren`.
- **Respeto de presupuesto de costo (Falla 28):** `PedidosAdmin` y `ProductosAdmin` mantienen un costo estimado muy inferior al límite `500` (`80` y `60` respectivamente).
- **Compatibilidad hacia atrás:** todos los tests existentes en `tests/unit/admin-frontend.test.ts` deben continuar pasando sin modificarse.
