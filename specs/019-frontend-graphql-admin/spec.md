# Spec 019 — Cliente GraphQL compartido (`public/js/graphql.js`) y migración del panel de administración (`admin.html` / `admin.js`)

- **Rama:** `feat/frontend-graphql-admin`
- **Responsable:** Integrante 1 (Julián)
- **Revisor:** Equipo (revisión en PR hacia `dev`)
- **Estado:** Borrador (pendiente de aprobación antes de implementar)

## 1. Resumen y objetivo

Construir el cliente GraphQL compartido del frontend (`src/public/js/graphql.js`) —reutilizable por `admin.html`/`admin.js`, `index.html`/`app.js` (Integrante 2) y `barra.html` (Integrante 3)— y migrar el panel de administración (`src/public/admin.html` y `src/public/js/admin.js`) para que:

1. Todas las operaciones de sesión y administración ya disponibles en el esquema (`yo`, `login`, `logout`, `usuarios`, `cambiarRol`, `reportePorOrigen`, `probarConexion`, `salud`) consuman `POST /graphql` mediante operaciones nombradas constantes y `variables` (sin inyección GraphQL).
2. La carga inicial del panel combine `usuarios` y `reportePorOrigen` en una única operación GraphQL (`DatosPanelAdmin`), reduciendo round-trips y eliminando los *waterfalls* duplicados de reportes.
3. La subida de imágenes consuma la única ruta REST de escritura permitida (`POST /api/admin/imagenes`) con protección anti-CSRF.
4. Todo el renderizado del DOM en `admin.js` utilice exclusivamente `document.createElement` / `textContent` (eliminando `insertAdjacentHTML` / `innerHTML` y mitigando XSS de DOM, reflejado y almacenado).

> **Nota de coordinación entre carriles:** las pestañas del panel que dependen de queries/mutaciones de Integrante 2 (catálogo CRUD) e Integrante 3 (listado y estados de pedidos) mantienen compatibilidad temporal claramente marcada con comentarios `TODO` hasta que esas operaciones se integren en `dev`.

## 2. Fragmento de esquema SDL

No agrega ni modifica `src/graphql/schema.graphql`. Consume el contrato ya implementado en las specs `001`, `008` y `009`:

```graphql
# Operaciones existentes consumidas por admin.js vía POST /graphql:
# Query.salud: String!
# Query.yo: Usuario
# Query.usuarios: [Usuario!]!
# Query.reportePorOrigen(desde: String, hasta: String): [ReporteOrigen!]!
# Mutation.login(usuario: String!, contrasena: String!): Usuario!
# Mutation.logout: Boolean!
# Mutation.cambiarRol(usuarioId: ID!, rol: Rol!): Usuario!
# Mutation.probarConexion(host: String!): Boolean!
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Cliente `src/public/js/graphql.js`: transporte seguro por `POST /graphql`):**
  - Dado el módulo `src/public/js/graphql.js` (expuesto en navegador como `window.OrigenGraphQL` y utilizable en tests con inyección de `fetch` vía `crearCliente`), cuando se invoca `ejecutar(operacion, variables)` con una operación nombrada `{ operationName, query }` y un objeto plano `variables`, entonces realiza una petición `POST /graphql` con `credentials: 'same-origin'`, cabeceras `Content-Type: application/json`, `Accept: application/json` y `Apollo-Require-Preflight: true`, cuerpo JSON `{ operationName, query, variables }` y resuelve con `json.data`.
  - Cuando `operacion` no posee `operationName` válido o `query` no vacío, o cuando `variables` no es un objeto plano (ni `undefined`/`null`), entonces rechaza inmediatamente con `ErrorGraphQL` (`code = "BAD_USER_INPUT"`) sin invocar `fetch`.

- **CA-2 (Cliente `src/public/js/graphql.js`: manejo de errores en HTTP `200`, HTTP `4xx`/`5xx` y red):**
  - Dado que el servidor responde HTTP `200 OK` con un arreglo `errors` no vacío (por ejemplo `UNAUTHENTICATED`, `FORBIDDEN`, `BAD_USER_INPUT`, `TOO_MANY_REQUESTS` o `NOT_FOUND`), cuando `ejecutar` procesa la respuesta, entonces **rechaza** con una instancia de `ErrorGraphQL` que expone `message` (mensaje del servidor en castellano), `code` (`extensions.code`), `status` (`200`) y `errores` (arreglo completo).
  - Dado que el servidor responde HTTP `400`/`413`/`500` (con cuerpo GraphQL JSON o respuesta no JSON) o falla `fetch` por error de red, cuando `ejecutar` procesa el fallo, entonces rechaza con `ErrorGraphQL` con mensaje seguro en castellano y código normalizado (`BAD_USER_INPUT`, `PAYLOAD_TOO_LARGE`, `HTTP_ERROR` o `NETWORK_ERROR`).

- **CA-3 (Integración real de `graphql.js` contra `POST /graphql`):**
  - Dado el servidor real Express + Apollo Server escuchando en un puerto efímero de `127.0.0.1`, cuando `OrigenGraphQL.crearCliente` ejecuta `Query.salud`, `Mutation.login` (con credenciales válidas y luego con credenciales inválidas) y `Query.yo` reenviando la cookie `sid`, entonces el flujo completo funciona punta a punta y propaga `ErrorGraphQL` con `code = "UNAUTHENTICATED"` en el login inválido.

- **CA-4 (Migración de `admin.html` y `admin.js`: carga de scripts, sesión GraphQL y restricción por rol `ADMIN`):**
  - Dado `src/public/admin.html` servido por Express, cuando se inspecciona el HTML, entonces carga `<script src="/js/graphql.js"></script>` antes de `<script src="/js/admin.js"></script>`, expone los filtros de fecha `#reporte-desde` / `#reporte-hasta` con botón `#btn-reporte-origen`, el contenedor `#usuarios-feedback` y el bloque `#btn-salud-graphql` / `#salida-salud`, sin ningún `<script>` inline ni atributos `on*` (compatible con CSP `script-src 'self'`).
  - Dado `src/public/js/admin.js`, cuando inicializa (`Yo`), inicia sesión (`Login`) o cierra sesión (`Logout`), entonces invoca exclusivamente `OrigenGraphQL.ejecutar` con operaciones nombradas constantes y `variables` (sin llamadas a `/api/auth/*`), invalida el token CSRF en caché al cambiar la sesión, y si el usuario autenticado tiene un rol distinto de `ADMIN` mantiene oculto `#vista-panel`, informa `"Acceso restringido: el panel requiere rol ADMIN."` y ofrece botón para cerrar sesión.

- **CA-5 (Migración de `admin.js`: administración por GraphQL y subida de imágenes por `POST /api/admin/imagenes`):**
  - Dado un usuario `ADMIN` autenticado en el panel:
    1. La carga inicial del panel ejecuta **una sola operación GraphQL** (`DatosPanelAdmin`) que trae `usuarios` y `reportePorOrigen` en conjunto, poblando la tabla de usuarios, los KPIs de reporte y la tabla de ventas por origen.
    2. Al cambiar el rol de un usuario, invoca `Mutation.cambiarRol` con `{ usuarioId, rol }` usando los valores del enum `Rol` (`CLIENTE`, `MOZO`, `BARISTA`, `ADMIN`); si el servidor rechaza (ej. auto-cambio de rol con `FORBIDDEN`), muestra el mensaje en `#usuarios-feedback` y recarga la lista para restaurar la selección.
    3. Al consultar el reporte por origen, invoca `Query.reportePorOrigen` con `{ desde, hasta }` (`null` si los campos están vacíos) y muestra la tabla (`origen`, `unidades`, `facturado`) o el mensaje de error en `#reporte-feedback`.
    4. Al probar conexión, invoca `Mutation.probarConexion` con `{ host }` y muestra el resultado o error en `#salida-conexion`; al verificar estado del servidor, invoca `Query.salud` y muestra el resultado en `#salida-salud` (sin llamadas a `/api/admin/probar-conexion` ni `/api/_diagnostico`).
    5. Al subir una imagen, envía `POST /api/admin/imagenes` (eliminando `/api/admin/subir-archivo`) con `{ nombre, contenidoBase64 }` y token anti-CSRF.

- **CA-6 (Seguridad en el cliente: cero XSS y cero inyección GraphQL):**
  - Dado `src/public/js/graphql.js` y `src/public/js/admin.js`, cuando se auditan estáticamente y se renderizan datos/errores con payloads XSS (`<img src=x onerror=alert(1)>`, `<script>alert(1)</script>`), entonces:
    - No existen ocurrencias de `innerHTML`, `outerHTML` ni `insertAdjacentHTML` en ambos archivos (todo el DOM se construye con `document.createElement` y `textContent`).
    - No existe ningún uso de `exec(` que viole `CMD-01`.
    - Todas las operaciones GraphQL son constantes estáticas que pasan entradas del usuario únicamente mediante `variables`.
    - `npm run check:security` (37/37) y `npm run test:seguridad` permanecen en verde.

## 4. Casos de error

| Escenario | `ErrorGraphQL.code` / HTTP | Mensaje esperado (castellano) |
|---|---|---|
| Operación GraphQL inválida o `variables` no objeto | `BAD_USER_INPUT` (cliente) | `"La operación GraphQL o sus variables no son válidas."` |
| Credenciales incorrectas en `Login` | `UNAUTHENTICATED` (HTTP `200`) | `"Usuario o contraseña incorrectos."` |
| Fuerza bruta en `Login` (Falla 26) | `TOO_MANY_REQUESTS` (HTTP `200`) | `"Demasiados intentos. Esperá unos minutos antes de volver a intentar."` |
| Usuario autenticado no `ADMIN` intenta abrir el panel | UI / `FORBIDDEN` | `"Acceso restringido: el panel requiere rol ADMIN."` |
| Admin intenta cambiar su propio rol | `FORBIDDEN` (HTTP `200`) | `"No podés cambiar tu propio rol."` |
| Rango de fechas inválido en `reportePorOrigen` | `BAD_USER_INPUT` (HTTP `200`) | Mensaje devuelto por el servidor |
| Host fuera de lista blanca en `probarConexion` | `BAD_USER_INPUT` (HTTP `200`) | `"Host no permitido."` |
| Respuesta HTTP `413` (body > límite, Falla 32) | `PAYLOAD_TOO_LARGE` (HTTP `413`) | `"La petición supera el tamaño máximo permitido."` |
| Fallo de conectividad / `fetch` rechazado | `NETWORK_ERROR` | `"Error de conexión con el servidor."` |

## 5. Seguridad y consideraciones

- **Sin inyección GraphQL:** operaciones declaradas como constantes estáticas con `operationName`; todo valor del usuario viaja exclusivamente por `variables`.
- **Sin XSS (Fallas 5–7 TP4):** erradicación total de `innerHTML` e `insertAdjacentHTML` en `admin.js`, reemplazados por `document.createElement` + `textContent` + `replaceChildren`.
- **CSRF (Falla 8 TP4 + Apollo `csrfPrevention`):** `POST /graphql` envía `Content-Type: application/json`, `Apollo-Require-Preflight: true` y cookie `sid` (`HttpOnly`, `SameSite=Lax`); `POST /api/admin/imagenes` continúa enviando `X-CSRF-Token` vía `OrigenCsrf.api`, invalidando el caché CSRF tras `login`/`logout`.
- **CSP estricta (`script-src 'self'`):** cero scripts inline ni atributos `onclick`/`onchange` en `admin.html`.
- **Compatibilidad con `check:security` (`CMD-01`, `XSS-01`):** no usar identificadores `exec(...)` ni `innerHTML` en `src/public/js/`.
