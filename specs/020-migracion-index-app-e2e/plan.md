# Plan técnico 020 — Migración `index.html` / `app.js` al cliente GraphQL compartido y E2E del cliente

## 1. Archivos a crear o modificar

- **Esquema SDL:** sin cambios (usa `Mutation.crearPedido(input: NuevoPedidoInput!)` ya definido en `src/graphql/schema.graphql`).
- **Resolvers/servicios:** sin cambios de negocio; reutilizar `mutation.resolver.ts` + `pedidos.service.crearPedido` + `mapearPedidoGraphql`.
- **Frontend:** `src/public/index.html`, `src/public/js/app.js`; reutilizar `src/public/js/graphql.js` y `src/public/js/csrf.js`.
- **Tests unitarios frontend:** `tests/unit/app-frontend.test.ts` (nuevo o ampliado) para CA-1..CA-5 con carga de `app.js` en VM/jsdom mínimo (patrón de `admin-frontend.test.ts`).
- **Tests E2E:** `tests/e2e/cliente-pedido.spec.ts` y actualizar `tests/e2e/README.md`.
- **Documentación:** `README.md`, `REST-VS-GRAPHQL.md`.

## 2. Diseño detallado

### Frontend (CA-1)

- `app.js` obtiene `ejecutar` desde `window.OrigenGraphQL.crearCliente()` (o `OrigenGraphQL.ejecutar`).
- Constantes nombradas:
  - `CREAR_PEDIDO_MUTATION = { operationName: 'CrearPedido', query: 'mutation CrearPedido($input: NuevoPedidoInput!) { crearPedido(input: $input) { id estado total creadoEn mesa { id numero } items { cantidad subtotal producto { id nombre precio } } } }' }`
- `enviarPedido`:
  - arma `items` desde `estado.carrito`: `productoId` como string del id, `cantidad` como entero.
  - lee `#pedido-mesa`: si es número entero positivo => `mesaId: Number(valor)`; si vacío => `mesaId: null`.
  - ejecuta `ejecutar(CREAR_PEDIDO_MUTATION, { input: { mesaId, items } })`.
  - en éxito: feedback con `pedido.id` y `money(pedido.total)`; incluye mesa si `pedido.mesa?.numero`; limpia carrito y resetea form.
  - en error: muestra `err.message` (ErrorGraphQL ya trae mensaje castellano) y conserva carrito.

### Seguridad

- Sin interpolación GraphQL: solo `variables`.
- CSRF manejado por `graphql.js`; `app.js` no llama a `OrigenCsrf.api` para `/pedidos`.
- Sin `innerHTML`/`insertAdjacentHTML`/`setHtml`/`raw`.

### TDD / rojo esperado

- CA-1 rojo porque `app.js` actual hace `postJSON('/pedidos', { mesa, cliente, items... })` y no usa `CrearPedido`/`NuevoPedidoInput`.
- Los tests de CA-2..CA-6 seguirán rojos hasta sus implementaciones respectivas; cada uno debe afirmar comportamiento nuevo (no el REST actual).

## 3. Verificación

- `npm test -- tests/unit/app-frontend.test.ts`
- luego suite completa según AGENTS.
