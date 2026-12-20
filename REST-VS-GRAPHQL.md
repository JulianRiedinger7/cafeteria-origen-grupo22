# REST vs. GraphQL — Balance de la migración

Resumen de lo que el grupo ganó y lo que perdió al migrar Cafetería Origen de REST a GraphQL.

---

## 1. Cantidad de peticiones de la pantalla de pedidos y el sitio (medido con DevTools)

### Antes (API REST del TP4 — medición real sobre `http://localhost:8080`)

Medición tomada sobre la versión REST con el frontend del TP4 funcionando (0 errores de consola, 20 productos en catálogo, sin compresión HTTP):

#### a) Sitio público (`/` — menú, carrito, pedido y reseñas)
- **Carga inicial de `/`:** **7 peticiones HTTP totales** (49.868 B de cuerpo), de las cuales **3 son llamadas a la API REST** (5.887 B):

| # | Método y endpoint | Tipo | Estado | Tamaño cuerpo | Observación |
|---|---|---|---|---:|---|
| 1 | `GET /api/productos` | `fetch` | `200 OK` | 5.793 B | **Over-fetching:** devuelve los 20 productos con todos los campos (`precio_base`, `precio_por_gramo`, `gramos`, `activo`) aunque el menú no los muestra |
| 2 | `GET /api/comentarios` | `fetch` | `200 OK` | 18 B | Lista de reseñas |
| 3 | `GET /api/csrf-token` | `fetch` | `200 OK` | 76 B | Solicitud extra solo para obtener token anti-CSRF |

- **Enviar un pedido desde el carrito:** **1 petición** (`POST /api/pedidos`, 116 B enviados → `201 Created`, 386 B recibidos).

#### b) Panel de administración (`/admin.html` — pestaña Resumen y Pedidos)
- **Carga inicial sin sesión:** **5 peticiones totales** (4 recursos estáticos + **1 petición API**: `GET /api/auth/yo` → `401 Unauthorized`, 39 B).
- **Al iniciar sesión y abrir el panel (`cargarTodo()` en `admin.js`):** dispara **10 peticiones `/api/*`** (11 contando `POST /api/auth/login`), incluyendo **2 waterfalls encadenados de 3 llamadas** y **2 endpoints duplicados** (`facturacion` y `mas-vendido` se piden dos veces):
  1. `GET /api/csrf-token`
  2. `GET /api/reportes/facturacion` *(resumen)*
  3. `GET /api/reportes/mas-vendido` *(resumen, encadenada)*
  4. `GET /api/reportes/cantidad-vendida` *(resumen, encadenada)*
  5. `GET /api/pedidos` *(lista de pedidos — **no incluye los ítems**)*
  6. `GET /api/productos`
  7. `GET /api/reportes/facturacion` *(reportes — duplicada)*
  8. `GET /api/reportes/ticket-promedio` *(reportes, encadenada)*
  9. `GET /api/reportes/mas-vendido` *(reportes — duplicada y encadenada)*
  10. `GET /api/admin/usuarios`
- **Cambiar el estado de un pedido:** **2 peticiones** (`PATCH /api/pedidos/:id/estado` + `GET /api/pedidos` para refrescar la tabla).
- **Limitación clave en la pantalla de pedidos con detalle (cola de barra):** como `GET /api/pedidos` devuelve solo la cabecera del pedido sin sus `items`, mostrar $N$ pedidos con sus ítems y mesa en REST requeriría **$1 + N$ peticiones HTTP** (`1 × GET /api/pedidos` + `N × GET /api/pedidos/:id`, por ejemplo **21 peticiones** para 20 pedidos).

### Después (API GraphQL — medido sobre `POST /graphql`)

- **Pantalla de pedidos / cola de la barra (`barra.html`):**
  - **Carga de la cola completa (`PENDIENTE` + `EN_PREPARACION` con mesa e ítems):** **1 sola petición `POST /graphql`** (`operationName: "ColaBarra"` usando los alias `pendientes` y `enPreparacion`), trayendo únicamente `id`, `estado`, `creadoEn`, `mesa { numero }` e `items { cantidad producto { nombre } }` (sin `total`, `gramos`, `precioBase`, `precioPorGramo`, `descripcion` ni `activo`).
  - **Avanzar el estado de un pedido:** **1 mutación** `POST /graphql` (`CambiarEstadoPedido`) + **1 consulta** `ColaBarra` para refrescar ambas columnas (y polling automático cada `10 s` en una sola petición).
  - **En el servidor (sin N+1):** gracias a `DataLoader` (`mesaPorId`, `itemsPorPedidoId`, `productoPorId`), resolver **20 pedidos con sus 40 ítems, productos y mesas** dispara **≤ 4 consultas SQL** en lugar de **22+** sin batching.

### Análisis comparativo (antes vs. después en la pantalla de pedidos)

| Escenario | REST (TP4) | GraphQL (TP Final) | Mejora |
|---|---:|---:|---|
| Mostrar $N = 20$ pedidos con ítems y mesa | $1 + 20 = \mathbf{21}$ peticiones HTTP (`GET /api/pedidos` + `20 × GET /api/pedidos/:id`) | **1** petición HTTP (`POST /graphql` `ColaBarra`) | **−95% de round-trips** |
| Campos por producto en cola de barra | Objeto completo (`precio_base`, `precio_por_gramo`, `gramos`, `descripcion`, `activo`) | Solo `nombre` | **Cero over-fetching** |
| Consultas SQL para 20 pedidos con detalle | Múltiples consultas por pedido/mesa | **≤ 4** consultas SQL (`DataLoader`) | **Sin N+1 en servidor** |

---

## 2. Caché HTTP

- **Qué teníamos en REST:** los endpoints `GET` (`/api/productos`, `/api/productos/:id`, `/api/comentarios`) pueden aprovechar caché HTTP estándar del navegador, proxies y CDN (`Cache-Control`, `ETag`, `304 Not Modified`, como se vio en `/js/csrf.js` y `/css/styles.css`).
- **Qué cambió con GraphQL:** al concentrarse todas las operaciones en `POST /graphql`, la caché HTTP nativa por URL deja de funcionar automáticamente; cualquier estrategia de caché pasa a requerir caché en el cliente (normalizada), *Persisted Queries* por `GET` o caché a nivel de aplicación/resolvers.

---

## 3. Códigos de estado HTTP y manejo de errores

- **Qué teníamos en REST:** el código HTTP comunicaba directamente el resultado (`200`, `201`, `400`, `401`, `403`, `404`, `429`, `500`), lo que facilita métricas en proxies, balanceadores y `resp.ok` en el cliente.
- **Qué cambió con GraphQL:** los errores de dominio y autorización viajan habitualmente dentro de una respuesta HTTP `200 OK` en el arreglo `errors[]` con `extensions.code` (`BAD_USER_INPUT`, `NOT_FOUND`, `UNAUTHENTICATED`, `FORBIDDEN`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`). El cliente (`public/js/graphql.js`) debe revisar `json.errors` siempre y el monitoreo requiere inspeccionar el cuerpo o logs de Apollo Server.

---

## 4. Subida de archivos (`POST /api/admin/imagenes`)

- **Por qué se mantuvo como ruta REST:** GraphQL está diseñado para consultas y mutaciones JSON tipadas. Subir binarios por GraphQL (multipart spec o Base64 dentro de JSON) agranda el tamaño de los payloads, choca con el límite estricto de body en `/graphql` (Falla 32, 100 KB) y abre vectores extra de DoS/CSRF. Mantener `POST /api/admin/imagenes` como única ruta REST reutiliza las validaciones de extensión, magic bytes MIME, tamaño máximo y nombre aleatorio del TP4 sin comprometer `/graphql`.

---

## 5. Conclusión general (qué se ganó y qué se perdió)

- **Ganancias:** una sola petición HTTP para vistas compuestas (`barra.html` redujo $1+N$ llamadas a `1` consulta `ColaBarra`), cero *over-fetching* al pedir únicamente los campos necesarios por pantalla, contrato fuertemente tipado con SDL + GraphQL Code Generator y evolución de nuevas vistas sin crear endpoints REST a medida.
- **Costos / pérdidas:** pérdida de caché HTTP nativa por URL en `POST /graphql`, mayor superficie de seguridad específica a controlar (Fallas 25–32: introspección, alias, profundidad ≤ 6, costo ≤ 500, batching, autorización por campo en `Mesa.pedidos`, sugerencias y tamaño de body), necesidad de `DataLoader` para evitar N+1 en servidor y monitoreo más complejo al viajar los errores esperados en `errors[]` dentro de HTTP `200 OK`.
