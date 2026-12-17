# Plan técnico 020 — Migración `index.html` / `app.js` al cliente GraphQL compartido y E2E del cliente

## 1. Archivos a crear o modificar

- **Esquema SDL:** `src/graphql/schema.graphql` → agregar `Pedido`, `PedidoItem`, `ItemPedidoInput` y `Mutation.crearPedido`; ejecutar `npm run codegen`.
- **Resolvers:** `src/graphql/resolvers/mutation.resolver.ts` (campo `crearPedido`) y `src/graphql/resolvers/pedido.resolver.ts` (mapeo de `Pedido.items` desde `precio_unitario`/`producto_nombre`).
- **Servicios / Dominio:** reutilizar `src/services/pedidos.service.ts` (`crear`) y `src/catalogo.ts` (`calcularPrecio`); no crear lógica de totales en el resolver.
- **Validaciones Zod:** en el propio resolver de `crearPedido` (o `src/graphql/validacion/pedido.schema.ts` si se extrae), con mensajes en castellano y `extensions.code = "BAD_USER_INPUT"`.
- **Loaders:** no aplica para `crearPedido` (un solo pedido). Si se agrega listado de pedidos en otra spec, usar `src/graphql/loaders.ts` con `WHERE pedido_id = ANY($1)`.
- **Frontend:** `src/public/index.html`, `src/public/js/app.js`; reutilizar `src/public/js/graphql.js` y `src/public/js/csrf.js` sin duplicar transporte.
- **Tests unitarios:** `tests/unit/app-frontend.test.ts` (auditoría estática/HTML y operaciones nombradas) y `tests/resolvers/pedido.resolver.test.ts` (crearPedido con `server.executeOperation`).
- **Tests E2E:** `tests/e2e/cliente-pedido.spec.ts` (nuevo) y actualizar `tests/e2e/README.md`.
- **Documentación:** `README.md` y `REST-VS-GRAPHQL.md` (el sitio público ya no consume las rutas REST legacy).

## 2. Diseño detallado

### Resolvers

- `Mutation.crearPedido`:
  1. Valida con Zod: `mesa` (1..10), `cliente` (2..40), `items` (1..50), `productoId` entero positivo, `cantidad` entero 1..99. Error de Zod → `GraphQLError` con `extensions.code = "BAD_USER_INPUT"` y mensaje castellano.
  2. Verifica cada `productoId` con una consulta parametrizada; si no existe o `activo = false`, lanza `NOT_FOUND` con `"Uno de los productos del pedido no existe."`.
  3. Convierte `productoId` de `ID!` a `number` y delega en `pedidos.crear({ mesa, cliente, items })`.
  4. Mapea el resultado de `src/tipos.ts` al SDL: `id: String(pedido.id)`, `total: Number(pedido.total)`, `mesa`/`cliente` normalizados a `String`, `estado` tal cual, e `items` con `productoId: String(item.producto_id)`, `nombre: item.producto_nombre`, `cantidad` y `precioUnitario: Number(item.precio_unitario)`.
- No requiere sesión ni rol (es una mutación pública); la protección HTTP es `csrfPrevention: true` + `verificarCsrf` ya aplicado en `src/app.ts` y cubierto por la spec 015.
- Los campos de `Producto` y `Resena` siguen con sus resolvers actuales; `app.js` solo cambia el transporte.

### Servicios y base de datos

- `pedidos.service.crear` ya calcula el total con `calcularPrecio()` e inserta con SQL parametrizado (`$1..$4`). No se modifica su lógica de negocio.
- La validación nueva vive en el resolver (capa de entrada), no en el servicio, para mantener los tests del TP4 existentes.
- `Query.productos`, `Query.variedades`, `Query.resenias` y `Mutation.crearResena` ya están implementados y se consumen sin cambios de servidor.

### Frontend

- `index.html` carga en este orden: `/js/csrf.js`, `/js/graphql.js`, `/js/app.js`. Sin scripts inline ni atributos `on*`.
- `app.js` crea un único cliente con `OrigenGraphQL.crearCliente()` y define constantes:
  - `DatosCatalogo` → `query DatosCatalogo($tipo: TipoProducto, $variedad: String, $q: String) { productos(...) { ... } variedades }`.
  - `CrearPedido` → `mutation CrearPedido($mesa: String!, $cliente: String!, $items: [ItemPedidoInput!]!) { crearPedido(...) { ... } }`.
  - `Resenas` → `query Resenas { resenias { id autor texto calificacion creadoEn } }`.
  - `CrearResena` → `mutation CrearResena($autor: String!, $texto: String!, $calificacion: Int!) { crearResena(...) { ... } }`.
- Se eliminan `postJSON`, `api(urlCatalogo())`, `urlCatalogo`, `setHtml`, `raw` y `escaparHtml`. Los items del carrito siguen en `localStorage` con la clave `origen.carrito`.
- Renderizado: `crearNodo()` + `replaceChildren()` para catálogo, carrito, resumen y reseñas; mensajes de feedback siempre por `textContent`.

### E2E (Playwright)

- `tests/e2e/cliente-pedido.spec.ts` usa `baseURL` de `playwright.config.ts` (`http://localhost:8080`) y un servidor levantado con `NODE_ENV=test`.
- Antes de cada test ejecuta `resetear` y `sembrar` por `POST /graphql` con `OrigenGraphQL`/helper GraphQL del lado del test (nunca por REST).
- Registra `page.on('request')` y falla si aparece `/api/productos`, `/api/pedidos`, `/api/comentarios` o `/api/auth/*`.
- Verifica filtros, carrito, confirmación de pedido y reseña publicada con selectores ya presentes en `index.html` (`#productos-grid`, `#carrito`, `#pedido-feedback`, `#lista-resenas`).

### Riesgos de seguridad

- **XSS:** mitigado con `createElement`/`textContent`; el payload se valida con test E2E y con `npm run check:security` (37/37).
- **Inyección GraphQL:** mitigada con operaciones constantes + `variables`; la búsqueda del usuario nunca se interpola en la query.
- **CSRF:** `graphql.js` envía `X-CSRF-Token` y reintenta una vez ante `CSRF_INVALID`; no reintenta `CSRF_ORIGIN_INVALID`. `app.js` no manipula tokens.
- **Validación de negocio en cliente insuficiente:** el resolver valida de nuevo con Zod; el total siempre lo calcula el servidor.
- **Regresión REST:** `barra.html` y tests del TP4 pueden seguir usando rutas legacy; se documenta la compatibilidad temporal en `REST-VS-GRAPHQL.md`.

## 3. Secuencia SDD / TDD

1. `spec: 020 migracion index app e2e` → esperar revisión.
2. Por cada `CA-X`: `test: 020 ... CA-X (rojo)` → `feat: 020 ... CA-X (verde)` (uses `feat:`, no `fix:`).
3. Verificación final: `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad`, `npm run check:security` y `npm run test:e2e`.
