# Plan técnico 019 — Cliente GraphQL compartido y migración del panel de administración

## 1. Archivos a crear o modificar

- **Frontend compartido (nuevo):** `src/public/js/graphql.js`
- **Frontend panel admin (modificados):**
  - `src/public/admin.html`
  - `src/public/js/admin.js`
- **Tests (nuevos):**
  - `tests/unit/graphql-client.test.ts` (pruebas unitarias de `CA-1` y `CA-2`)
  - `tests/integracion/graphql-client.test.ts` (prueba de integración real HTTP contra `POST /graphql` de `CA-3`)
  - `tests/unit/admin-frontend.test.ts` (pruebas de comportamiento, HTML/CSP y seguridad XSS/GraphQL de `CA-4`, `CA-5` y `CA-6`)

## 2. Diseño detallado

### Cliente `src/public/js/graphql.js`
- Módulo UMD liviano (sin dependencias externas, compatible con `<script src="/js/graphql.js">` bajo CSP `script-src 'self'` y también importable en Vitest vía `module.exports`).
- API pública expuesta en `window.OrigenGraphQL`:
  - `ErrorGraphQL(mensaje, detalles)`: hereda de `Error` y expone `name = 'ErrorGraphQL'`, `message`, `code`, `status`, `errores`.
  - `crearCliente(opciones)`: fábrica que acepta `{ endpoint = '/graphql', fetchFn = globalThis.fetch, headersExtra }`, devolviendo `{ ejecutar(operacion, variables) }`.
  - `ejecutar(operacion, variables)`: atajo del cliente por defecto hacia `'/graphql'`.
- Validación previa en cliente:
  - Exige `operacion` objeto con `operationName` (string no vacío) y `query` (string no vacío).
  - Exige que `variables` sea `undefined`, `null` o un objeto plano (rechaza arrays o primitivos).
- Procesamiento de respuesta:
  - Envía siempre `method: 'POST'`, `credentials: 'same-origin'`, `headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Apollo-Require-Preflight': 'true' }` y `body: JSON.stringify({ operationName, query, variables: variables || {} })`.
  - Lee JSON con tolerancia a respuestas no JSON (ej. 413/502).
  - Si `Array.isArray(json.errors) && json.errors.length > 0`: rechaza siempre con `ErrorGraphQL` (incluso cuando `res.status === 200`), extrayendo el mensaje del primer error y `extensions.code`.
  - Si `!res.ok`: rechaza con `ErrorGraphQL` (`PAYLOAD_TOO_LARGE` en `413`, o `HTTP_ERROR` con mensaje seguro en castellano).
  - Si `fetch` lanza error de red: rechaza con `ErrorGraphQL('Error de conexión con el servidor.', { code: 'NETWORK_ERROR', status: 0, errores: [] })`.

### Panel de administración (`src/public/admin.html` y `src/public/js/admin.js`)
- En `admin.html`:
  - Cargar `<script src="/js/graphql.js"></script>` entre `/js/csrf.js` y `/js/admin.js`.
  - Pestaña **Reportes**: reemplazar el input de texto `reporte-variedad` por filtros `Desde` (`#reporte-desde`, `type="date"`), `Hasta` (`#reporte-hasta`, `type="date"`) y botón `#btn-reporte-origen`.
  - Pestaña **Usuarios**: agregar `<p class="form-feedback" id="usuarios-feedback"></p>`.
  - Pestaña **Herramientas**: reemplazar "Diagnóstico del servidor" (`/_diagnostico`) por "Estado del servicio GraphQL" (`#btn-salud-graphql` / `#salida-salud`).
- En `admin.js`:
  - Declarar todas las operaciones como constantes nombradas al inicio del módulo:
    - `OP_YO`: `query Yo { yo { id usuario rol nombre } }`
    - `OP_LOGIN`: `mutation Login($usuario: String!, $contrasena: String!) { login(usuario: $usuario, contrasena: $contrasena) { id usuario rol nombre } }`
    - `OP_LOGOUT`: `mutation Logout { logout }`
    - `OP_DATOS_PANEL_ADMIN`: `query DatosPanelAdmin { usuarios { id usuario rol nombre } reportePorOrigen { origen unidades facturado } }`
    - `OP_USUARIOS`: `query Usuarios { usuarios { id usuario rol nombre } }`
    - `OP_CAMBIAR_ROL`: `mutation CambiarRol($usuarioId: ID!, $rol: Rol!) { cambiarRol(usuarioId: $usuarioId, rol: $rol) { id usuario rol nombre } }`
    - `OP_REPORTE_POR_ORIGEN`: `query ReportePorOrigen($desde: String, $hasta: String) { reportePorOrigen(desde: $desde, hasta: $hasta) { origen unidades facturado } }`
    - `OP_PROBAR_CONEXION`: `mutation ProbarConexion($host: String!) { probarConexion(host: $host) }`
    - `OP_SALUD`: `query Salud { salud }`
  - Eliminar por completo `setHtml()` / `insertAdjacentHTML()` y construir toda tabla, cabecera, select, KPI y mensaje con helpers seguros basados en `document.createElement`, `textContent` y `replaceChildren`.
  - Control de acceso en UI: solo muestra `#vista-panel` cuando `usuario && usuario.rol === 'ADMIN'`; si hay sesión activa con otro rol (`BARISTA`, `MOZO`, `CLIENTE`), muestra el aviso de acceso restringido y un botón en `#admin-user` para cerrar sesión.
  - Cambiar `subirArchivo` de `/admin/subir-archivo` a `/admin/imagenes` (vía `OrigenCsrf.api('/admin/imagenes', ...)`).
  - Mantener en un bloque separado y documentado con `TODO (Integrante 2 / 3)` las funciones temporales de pedidos/productos/contraseña que aún no tienen operación GraphQL en `dev`, renderizando también sus tablas con `createElement`/`textContent`.

### Riesgos de seguridad cubiertos
- **XSS (Fallas 5, 6, 7 TP4):** eliminación total de `insertAdjacentHTML` / `innerHTML`.
- **Inyección GraphQL:** operaciones estáticas con variables separadas.
- **CSRF (Falla 8 TP4 + Apollo):** `Apollo-Require-Preflight` + `application/json` en `/graphql`, y `X-CSRF-Token` en `/api/admin/imagenes` con invalidación tras `login`/`logout`.
- **Autorización y escalada (Fallas 18, 19 TP4):** control de rol `ADMIN` en UI + propagación de `FORBIDDEN` del servidor en `cambiarRol`.
- **Exposición de secretos (Falla 21 TP4):** eliminación de `/api/_diagnostico` del panel.
- **Inyección de comandos (Falla 20 TP4):** `probarConexion` exclusivamente vía `Mutation.probarConexion`.
- **Subida segura de archivos (Falla 10 TP4):** `POST /api/admin/imagenes`.
