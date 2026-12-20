# Plan técnico 020 — Pantalla de cola de la barra (`barra.html` y `public/js/barra.js`)

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/public/barra.html` — interfaz HTML de la cola de la barra (login + columnas `PENDIENTE` y `EN_PREPARACION`).
- `src/public/js/barra.js` — lógica cliente GraphQL usando exclusivamente `window.OrigenGraphQL.ejecutar`, polling cada 10 s y renderizado seguro con `textContent`.
- `tests/unit/barra-frontend.test.ts` — tests unitarios en `vm` + verificación de HTML servido por Express cubriendo `CA-1` a `CA-5`.

### Archivos modificados
- `src/public/css/styles.css` — agregar estilos mínimos para la grilla de columnas de la barra (`.barra-columns`, `.order-card`, `.order-items`). *(Opcional: reutilizando clases existentes `.card`, `.btn`, `.tag`.)*

## 2. Diseño detallado

- **Constantes de operación:** `OP_YO`, `OP_LOGIN`, `OP_LOGOUT`, `OP_COLA_BARRA`, `OP_CAMBIAR_ESTADO`, todas con `operationName` y `query` estáticas.
- **Polling:** `INTERVALO_POLLING_MS = 10000`, iniciado al entrar a `#vista-barra` y detenido en `cerrarSesion()`. Evita solapamientos con bandera `cargandoCola` si una recarga sigue en curso.
- **Renderizado seguro:** `crearNodo(tag, clase, texto)` asigna `el.textContent = String(texto)` para cualquier dato del servidor (`mesa.numero`, `item.producto.nombre`, `pedido.id`, mensajes de error).
