# Spec 020 — Migración `index.html` / `app.js` al cliente GraphQL compartido y E2E del cliente

- **Rama:** `feat/020-migracion-index-app-e2e` (desde `dev`)
- **Responsable:** Integrante 2
- **Revisor:** Equipo (revisión en PR hacia `dev`)
- **Estado:** Incorporado

## 1. Resumen y objetivo

Migrar el sitio público (`src/public/index.html` y `src/public/js/app.js`) para que deje de consumir las rutas REST `/api/productos`, `/api/productos/variedades`, `/api/pedidos` y `/api/comentarios`, y pase a usar exclusivamente `POST /graphql` a través del cliente compartido `window.OrigenGraphQL` (`src/public/js/graphql.js`, spec 019).

El recorrido del cliente queda cubierto punta a punta con Playwright en `tests/e2e/cliente-pedido.spec.ts`: cargar catálogo y orígenes, filtrar, armar carrito, enviar pedido y publicar una reseña.

> **Alineación con esquema real:** esta spec usa el contrato GraphQL ya existente. `crearPedido` se consume como `mutation CrearPedido($input: NuevoPedidoInput!) { crearPedido(input: $input) { ... } }` (`mesaId` opcional, `items[].productoId`, `items[].cantidad`), y la respuesta incluye `id`, `estado`, `total`, `creadoEn`, `mesa { id numero }`, `items { cantidad subtotal producto { id nombre precio } }`. No se cambia el esquema ni se duplica lógica de negocio.
> **Alcance:** no se eliminan las rutas REST legacy en esta spec (las usa temporalmente `barra.html` y suites del TP4). El objetivo es que `app.js` ya no las invoque. La migración de `barra.html` pertenece al carril del Integrante 3.

## 2. Fragmento de esquema SDL

No se modifica `src/graphql/schema.graphql`. Operaciones consumidas (contrato existente):

```graphql
# Query.productos(tipo: TipoProducto, variedad: String, q: String): [Producto!]!
# Query.variedades: [String!]!
# Query.resenias: [Resena!]!
# Mutation.crearResena(autor: String!, texto: String!, calificacion: Int!): Resena!
# Mutation.crearPedido(input: NuevoPedidoInput!): Pedido!

input NuevoPedidoInput {
  mesaId: Int
  items: [ItemPedidoInput!]!
}

input ItemPedidoInput {
  productoId: ID!
  cantidad: Int!
}

type Pedido {
  id: ID!
  mesa: Mesa
  estado: EstadoPedido!
  items: [ItemPedido!]!
  total: Int!
  creadoEn: String!
}
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Pedido por GraphQL con contrato real):**
  - Dado `src/public/js/app.js` migrado, cuando se envía `#form-pedido` con al menos un item, entonces ejecuta la operación nombrada `CrearPedido` con `variables: { input: { mesaId, items } }` (sin `mesa`/`cliente` como strings del REST legacy) usando `OrigenGraphQL.ejecutar`.
  - Dado el input, cuando el usuario ingresa mesa numérica, entonces `mesaId` se envía como entero positivo; si la mesa está vacía, se envía `mesaId: null` (retiro en barra). Cada item se envía como `{ productoId: String(id), cantidad: Number(cantidad) }`.
  - Dado el pedido creado por el servidor, cuando la mutación responde, entonces el frontend muestra en `#pedido-feedback` el id y total devueltos (`data.crearPedido.id`, `data.crearPedido.total`) y menciona la mesa cuando `crearPedido.mesa.numero` existe; limpia el carrito y resetea el formulario.

- **CA-2 (`index.html` + catálogo por GraphQL):**
  - Dado `src/public/index.html` servido por Express, cuando se inspecciona el HTML, entonces carga `/js/csrf.js`, luego `/js/graphql.js` y recién después `/js/app.js`, sin `<script>` inline ni atributos `on*`.
  - Dado `app.js` inicializado, cuando carga el menú, entonces ejecuta **una sola operación nombrada** `DatosCatalogo` que pide `productos(tipo, variedad, q)` y `variedades`, pasando los filtros únicamente por `variables`; mapea los chips `""|espresso|filtrado|pasteleria` a `null|ESPRESSO|FILTRADO|PASTELERIA`, puebla `#filtro-variedad` con el resultado de `variedades` y no emite peticiones a `/api/productos*`.

- **CA-3 (Carrito y errores de pedido):**
  - Dado productos renderizados y items en `#carrito`, cuando el usuario agrega/quita/cambia cantidad, entonces el estado del carrito y `localStorage` (`origen.carrito`) se actualizan y el resumen refleja subtotal/total local.
  - Cuando el servidor devuelve `BAD_USER_INPUT` o `ErrorGraphQL`, entonces muestra el mensaje en castellano en `#pedido-feedback` con `is-error` y conserva el carrito para corregirlo.

- **CA-4 (Reseñas por GraphQL):**
  - Dado el sitio cargado, cuando se listan reseñas, entonces ejecuta la operación nombrada `Resenas` (`Query.resenias`) y renderiza autor, estrellas y texto; no llama a `/api/comentarios`.
  - Cuando se envía `#form-resena`, entonces ejecuta `CrearResena` con `variables` (`autor`, `texto`, `calificacion`), muestra error o confirmación según `ErrorGraphQL`, vuelve a ejecutar `Resenas` y resetea el formulario.

- **CA-5 (Seguridad del cliente):**
  - Dado `src/public/js/app.js`, cuando se audita estáticamente, entonces no existen `innerHTML`, `outerHTML`, `insertAdjacentHTML` ni helpers que construyan HTML por concatenación (`setHtml`, `raw`); todo el DOM se crea con `document.createElement`, `textContent` y `replaceChildren`.
  - Dado un payload XSS (`<img src=x onerror=alert(1)>`, `<script>alert(1)</script>`) en producto, reseña o mensaje de error, cuando se renderiza en el navegador, entonces aparece como texto literal y no se ejecuta código.
  - Dado el cliente `graphql.js`, cuando se envían las operaciones de esta spec, entonces son constantes estáticas con `operationName` y todos los datos del usuario viajan por `variables`; el token CSRF lo gestiona `graphql.js` (`GET /api/csrf-token` → `X-CSRF-Token`), sin lógica CSRF duplicada en `app.js`.

- **CA-6 (E2E del recorrido cliente):**
  - Dado el servidor Express + Apollo en `http://localhost:8080` con `NODE_ENV=test` y `resetear`/`sembrar` ejecutadas vía GraphQL antes del test, cuando Playwright abre `/`, filtra por tipo y origen, agrega dos productos, envía el pedido y publica una reseña, entonces ve el catálogo filtrado, el carrito actualizado, el confirmado `"¡Pedido #... recibido!"` y la reseña en `#lista-resenas`.
  - Durante el recorrido, cuando se inspecciona `page.on('request')`, entonces no existen peticiones del cliente a `/api/productos`, `/api/pedidos`, `/api/comentarios` ni `/api/auth/*`; todas las mutaciones van por `POST /graphql`.

## 4. Casos de error

| Escenario | `extensions.code` / `ErrorGraphQL.code` | Mensaje esperado (castellano) |
|---|---|---|
| Input de pedido inválido (Zod/schema actual) | `BAD_USER_INPUT` | Mensaje de validación en castellano devuelto por el servidor |
| Producto inexistente/inactivo en pedido | `BAD_USER_INPUT` | `"Uno o más productos no existen o no están disponibles."` (o mensaje actual del resolver) |
| Mesa inexistente | `BAD_USER_INPUT` | `"La mesa indicada no existe."` |
| Gateway devuelve HTTP `413` (Falla 32) | `PAYLOAD_TOO_LARGE` | `"La petición supera el tamaño máximo permitido."` |
| Falta o vence `X-CSRF-Token` (Falla 8) | `CSRF_INVALID` | `"Token anti-CSRF inválido o ausente."` |
| `Origin`/`Referer` no permitido (Falla 32) | `CSRF_ORIGIN_INVALID` | `"Origen de la petición no permitido."` |
| `fetch` rechazado por red | `NETWORK_ERROR` | `"Error de conexión con el servidor."` |
| Respuesta HTTP no `2xx` distinta de `413` | `HTTP_ERROR` | `"No se pudo completar la operación."` |

## 5. Seguridad y consideraciones

- **Sin inyección GraphQL:** las operaciones `DatosCatalogo`, `CrearPedido`, `Resenas` y `CrearResena` son constantes; el valor de los chips, búsqueda, mesa, items y reseña viaja solo por `variables`.
- **Sin XSS (Fallas 5–7 TP4):** eliminar `setHtml`, `raw` y `insertAdjacentHTML` de `app.js`; `npm run check:security` debe seguir en `37/37`.
- **CSRF (Falla 8 TP4 + spec 015):** `graphql.js` envía `X-CSRF-Token` y reintenta una vez ante `CSRF_INVALID`; `app.js` no accede a `window.OrigenCsrf.api` ni construye headers CSRF.
- **CSP:** `index.html` sin inline scripts ni handlers `onclick`/`onchange`, compatible con `script-src 'self'`.
- **Contrato real:** el frontend se adapta al esquema existente (`NuevoPedidoInput`/`mesaId`); no se cambia `schema.graphql` ni se relaja la validación del resolver.
- **SQL parametrizado / negocio:** el resolver existente valida con Zod y delega en `pedidos.service.crearPedido` + `calcularPrecio()`.
- **Alcance ético:** la verificación E2E y de seguridad se ejecuta solo contra `localhost`.
