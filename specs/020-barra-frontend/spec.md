# Spec 020 — Pantalla de cola de la barra (`barra.html` y `public/js/barra.js`)

- **Rama:** `feat/020-barra-frontend`
- **Responsable:** Integrante 3 (Clara)
- **Revisor:** Integrante 2
- **Estado:** Implementada

## 1. Resumen y objetivo

Construir la pantalla operativa de la barra (`src/public/barra.html` y `src/public/js/barra.js`) para que el personal de barra (`BARISTA` o `ADMIN`) visualice en tiempo real los pedidos `PENDIENTE` y `EN_PREPARACION` con su mesa y sus ítems en **una sola consulta GraphQL**, pueda avanzar o cancelar su estado con un clic y reciba actualizaciones automáticas cada **10 segundos**.

Toda comunicación con la API pasa exclusivamente por `window.OrigenGraphQL.ejecutar(operacion, variables)` de `src/public/js/graphql.js` (sin `fetch` directo ni inyección GraphQL), y todo el renderizado del DOM utiliza `document.createElement` y `textContent` (sin `innerHTML`).

## 2. Fragmento de esquema SDL y operaciones cliente

No modifica `src/graphql/schema.graphql`. Consume las siguientes operaciones nombradas constantes en `src/public/js/barra.js`:

```graphql
query Yo {
  yo { id usuario rol nombre }
}

mutation Login($usuario: String!, $contrasena: String!) {
  login(usuario: $usuario, contrasena: $contrasena) { id usuario rol nombre }
}

mutation Logout {
  logout
}

query ColaBarra {
  pendientes: pedidos(estado: PENDIENTE) {
    id
    estado
    creadoEn
    mesa { numero }
    items {
      cantidad
      producto { nombre }
    }
  }
  enPreparacion: pedidos(estado: EN_PREPARACION) {
    id
    estado
    creadoEn
    mesa { numero }
    items {
      cantidad
      producto { nombre }
    }
  }
}

mutation CambiarEstadoPedido($id: ID!, $estado: EstadoPedido!) {
  cambiarEstadoPedido(id: $id, estado: $estado) {
    id
    estado
  }
}
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (Estructura HTML segura y carga de módulos en `barra.html`):**
  - Dado `src/public/barra.html` servido por Express, cuando se inspecciona el HTML, entonces carga `/js/csrf.js`, `/js/graphql.js` y `/js/barra.js` en ese orden, expone el formulario de login `#form-login`, la vista de cola `#vista-barra` (`#lista-pendientes` y `#lista-en-preparacion`) y el feedback `#barra-feedback`, sin `<script>` inline ni atributos `on*` (compatible con CSP `script-src 'self'`).
- **CA-2 (Autenticación y control de rol `BARISTA`/`ADMIN` en cliente):**
  - Dado `src/public/js/barra.js`:
    - al iniciar consulta `OP_YO`; si no hay sesión muestra `#vista-login`, y si la sesión pertenece a un rol sin permiso (`CLIENTE` o `MOZO`) mantiene oculto `#vista-barra`, muestra `"Acceso restringido: la cola de la barra requiere rol BARISTA o ADMIN."` con `textContent` y habilita cerrar sesión;
    - al enviar `#form-login`, invoca `OP_LOGIN` con `variables: { usuario, contrasena }`, invalida el token CSRF en caché y, si es `BARISTA` o `ADMIN`, muestra `#vista-barra`.
- **CA-3 (Carga de `PENDIENTE` y `EN_PREPARACION` en una sola consulta y polling cada 10 s):**
  - Dado un usuario `BARISTA` o `ADMIN` activo, cuando carga la cola, entonces ejecuta **una única llamada** `OP_COLA_BARRA` (`pendientes` y `enPreparacion` con `mesa { numero }` e `items { cantidad producto { nombre } }`) pidiendo únicamente los campos necesarios, y programa `setInterval(..., 10000)` para refrescar la cola automáticamente cada 10 segundos (limpiando el intervalo al cerrar sesión).
- **CA-4 (Botones para avanzar estado y manejo seguro de errores):**
  - Dado pedidos en `PENDIENTE` y `EN_PREPARACION` renderizados en tarjetas:
    - cada pedido `PENDIENTE` ofrece botón para pasar a `EN_PREPARACION` (`"Pasar a preparación"`) y botón `"Cancelar"` (`CANCELADO`);
    - cada pedido `EN_PREPARACION` ofrece botón para pasar a `LISTO` (`"Marcar listo"`);
    - al hacer clic, invoca `OP_CAMBIAR_ESTADO` pasando `{ id, estado }` por `variables` y recarga la cola; si el servidor responde error GraphQL (incluso con HTTP 200), lo muestra en `#barra-feedback` usando `textContent` sin perder la vista.
- **CA-5 (Seguridad en cliente: cero `fetch`, cero `innerHTML`, cero inyección GraphQL):**
  - Dado `src/public/js/barra.js`, no contiene ninguna llamada a `fetch(`, `innerHTML`, `outerHTML`, `insertAdjacentHTML` ni `exec(`, y `npm run check:security` (37/37) + `npm run test:seguridad` permanecen en verde.

## 4. Casos de error

| Escenario | Comportamiento en UI |
|---|---|
| Credenciales inválidas en login | Muestra el `message` de `ErrorGraphQL` en `#login-feedback` con `textContent` |
| Rol `CLIENTE` o `MOZO` | Oculta `#vista-barra` y muestra aviso de acceso restringido con `textContent` |
| Error GraphQL al cargar cola o avanzar estado | Muestra el mensaje en `#barra-feedback` con `textContent` sin romper el polling ni la pantalla |

## 5. Seguridad y consideraciones

- **Sin `fetch` directo:** todo tráfico de API usa `window.OrigenGraphQL.ejecutar`.
- **Sin XSS (`XSS-01`):** construcción de nodos exclusivamente con `document.createElement` + `textContent` + `replaceChildren`.
- **Dentro de los límites de Fallas 26, 27 y 28:** `OP_COLA_BARRA` usa 2 alias (≤ 5), profundidad 3 (≤ 6) y costo ~360 (≤ 500).
