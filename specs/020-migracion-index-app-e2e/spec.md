# Spec 020 — Migración `index.html` / `app.js` al cliente GraphQL compartido y E2E del cliente

- **Rama:** `feat/020-migracion-index-app-e2e` (desde `dev`)
- **Responsable:** Integrante 2
- **Revisor:** Integrante 1
- **Estado:** Borrador

## 1. Resumen y objetivo

Migrar el sitio público (`src/public/index.html` y `src/public/js/app.js`) para que deje de consumir las rutas REST `/api/productos`, `/api/productos/variedades`, `/api/pedidos` y `/api/comentarios`, y pase a usar exclusivamente `POST /graphql` a través del cliente compartido `window.OrigenGraphQL` (`src/public/js/graphql.js`, spec 019).

El recorrido del cliente queda cubierto punta a punta con Playwright en `tests/e2e/cliente-pedido.spec.ts`: cargar catálogo y orígenes, filtrar, armar carrito, enviar pedido y publicar una reseña. Como el esquema actual aún no expone la creación de pedidos, esta spec agrega la operación `Mutation.crearPedido` reutilizando `src/services/pedidos.service.ts` (sin duplicar lógica de negocio).

> **Alcance:** no se eliminan las rutas REST legacy en esta spec (las usa temporalmente `barra.html` y suites del TP4). El objetivo es que `app.js` ya no las invoque. La migración de `barra.html` pertenece al carril del Integrante 3.

## 2. Fragmento de esquema SDL

Agregar en `src/graphql/schema.graphql` y ejecutar `npm run codegen`:

```graphql
type PedidoItem {
  productoId: ID!
  nombre: String!
  cantidad: Int!
  precioUnitario: Int!
}

type Pedido {
  id: ID!
  mesa: String!
  cliente: String!
  estado: String!
  total: Int!
  items: [PedidoItem!]!
}

input ItemPedidoInput {
  productoId: ID!
  cantidad: Int!
}

extend type Mutation {
  """Crea un pedido público calculando el total en el servidor."""
  crearPedido(mesa: String!, cliente: String!, items: [ItemPedidoInput!]!): Pedido!
}
```

Operaciones ya existentes que consume `app.js` (sin modificar):

```graphql
# Query.productos(tipo: TipoProducto, variedad: String, q: String): [Producto!]!
# Query.variedades: [String!]!
# Query.resenias: [Resena!]!
# Mutation.crearResena(autor: String!, texto: String!, calificacion: Int!): Resena!
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Nueva operación `crearPedido`):**
  - Dado el esquema actual sin operaciones de pedido, cuando se agrega `Pedido`, `PedidoItem`, `ItemPedidoInput` y `Mutation.crearPedido`, entonces `npm run codegen` regenera `src/graphql/generados/resolvers-types.ts`, `npm run typecheck` pasa sin `any` y el resolver valida la entrada con Zod y delega en `pedidos.service.crear`.
  - Dado `{ mesa: "4", cliente: "Ana", items: [{ productoId: "1", cantidad: 2 }] }`, cuando se ejecuta `crearPedido`, entonces devuelve `id`, `mesa`, `cliente`, `estado: "abierto"`, `total` calculado por `calcularPrecio()` en servidor y `items` con `nombre` y `precioUnitario`, sin llamadas REST.

- **CA-2 (`index.html` + catálogo por GraphQL):**
  - Dado `src/public/index.html` servido por Express, cuando se inspecciona el HTML, entonces carga `/js/csrf.js`, luego `/js/graphql.js` y recién después `/js/app.js`, sin `<script>` inline ni atributos `on*`.
  - Dado `app.js` inicializado, cuando carga el menú, entonces ejecuta **una sola operación nombrada** `DatosCatalogo` que pide `productos(tipo, variedad, q)` y `variedades`, pasando los filtros únicamente por `variables`; mapea los chips `""|espresso|filtrado|pasteleria` a `null|ESPRESSO|FILTRADO|PASTELERIA`, puebla `#filtro-variedad` con el resultado de `variedades` y no emite peticiones a `/api/productos*`.

- **CA-3 (Carrito y pedido por GraphQL):**
  - Dado productos renderizados y items en `#carrito`, cuando se envía `#form-pedido` con mesa y cliente válidos, entonces `app.js` ejecuta la operación nombrada `CrearPedido` con `variables` (`mesa`, `cliente`, `items: [{ productoId, cantidad }]`), muestra en `#pedido-feedback` el mensaje `"¡Pedido #<id> recibido! Total <moneda>. Te atendemos en la mesa <mesa>."`, limpia el carrito y resetea el formulario.
  - Cuando el servidor devuelve `BAD_USER_INPUT` o `NOT_FOUND`, entonces muestra el mensaje en castellano en `#pedido-feedback` con `is-error` y conserva el carrito para corregirlo.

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
| `mesa` vacía o > 10 caracteres | `BAD_USER_INPUT` | `"La mesa debe tener entre 1 y 10 caracteres."` |
| `cliente` vacío o < 2 caracteres | `BAD_USER_INPUT` | `"El nombre del cliente debe tener entre 2 y 40 caracteres."` |
| Carrito vacío o más de 50 items | `BAD_USER_INPUT` | `"El pedido debe tener entre 1 y 50 items."` |
| `cantidad` 0, negativa, decimal o > 99 | `BAD_USER_INPUT` | `"La cantidad debe ser un entero entre 1 y 99."` |
| `productoId` inexistente o inactivo | `NOT_FOUND` | `"Uno de los productos del pedido no existe."` |
| Gateway devuelve HTTP `413` (Falla 32) | `PAYLOAD_TOO_LARGE` | `"La petición supera el tamaño máximo permitido."` |
| Falta o vence `X-CSRF-Token` (Falla 8) | `CSRF_INVALID` | `"Token anti-CSRF inválido o ausente."` |
| `Origin`/`Referer` no permitido (Falla 32) | `CSRF_ORIGIN_INVALID` | `"Origen de la petición no permitido."` |
| `fetch` rechazado por red | `NETWORK_ERROR` | `"Error de conexión con el servidor."` |
| Respuesta HTTP no `2xx` distinta de `413` | `HTTP_ERROR` | `"No se pudo completar la operación."` |

## 5. Seguridad y consideraciones

- **Sin inyección GraphQL:** las operaciones `DatosCatalogo`, `CrearPedido`, `Resenas` y `CrearResena` son constantes; el valor de los chips, búsqueda, mesa, cliente, items y reseña viaja solo por `variables`.
- **Sin XSS (Fallas 5–7 TP4):** eliminar `setHtml`, `raw` y `insertAdjacentHTML` de `app.js`; `npm run check:security` debe seguir en `37/37`.
- **CSRF (Falla 8 TP4 + spec 015):** `graphql.js` agrega `X-CSRF-Token` a `POST /graphql` y reintenta una sola vez ante `CSRF_INVALID`; `app.js` no accede a `window.OrigenCsrf.api` ni construye headers CSRF.
- **CSP:** `index.html` sin inline scripts ni handlers `onclick`/`onchange`, compatible con `script-src 'self'`.
- **Validación Zod en resolver:** `crearPedido` valida tipos y rangos antes de tocar la base; `calcularPrecio()` sigue siendo la única fuente del total (regla de negocio en servidor).
- **SQL parametrizado:** `pedidos.service.ts` usa `$1, $2, ...`; no se concatenan entradas del usuario.
- **Sin N+1:** `crearPedido` devuelve un solo pedido con sus items; no requiere DataLoaders. Si luego se agrega listado, usar `src/graphql/loaders.ts`.
- **Alcance ético:** la verificación E2E y de seguridad se ejecuta solo contra `localhost`.
