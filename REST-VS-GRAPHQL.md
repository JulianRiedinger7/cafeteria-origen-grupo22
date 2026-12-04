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

### Después (API GraphQL — completar al finalizar la migración del frontend y `barra.html`)

- **Carga inicial de `/`:** _<medir con DevTools tras migrar `app.js` a `POST /graphql`>_
- **Pantalla de pedidos / cola de la barra (`barra.html`):** _<medir con DevTools: 1 sola consulta `POST /graphql` trayendo pedidos `PENDIENTE` y `EN_PREPARACION` con sus ítems y mesa>_
- **Panel de administración (`/admin.html`):** _<medir con DevTools tras migrar `admin.js`>_

### Análisis comparativo

_<Completar con los números finales antes vs. después: reducción de round-trips, eliminación de over-fetching y eliminación del 1+N en cliente.>_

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

- **Ganancias:** _<completar al cierre del TP: una sola petición para vistas compuestas (`barra.html`), cero over-fetching, contrato fuertemente tipado con SDL + Codegen, evolución de pantallas sin crear endpoints REST a medida.>_
- **Costos / pérdidas:** _<completar al cierre del TP: pérdida de caché HTTP nativa, complejidad adicional de seguridad (fallas 25–32: profundidad, costo, alias, batching, autorización por campo), necesidad de DataLoader para evitar N+1 en servidor y monitoreo más complejo por respuestas 200 con `errors`.>_
