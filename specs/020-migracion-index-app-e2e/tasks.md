# Tareas 020 — Migración `index.html` / `app.js` al cliente GraphQL compartido y E2E del cliente

> Orden obligatorio SDD → TDD incremental (baby steps):
> primero aprobar y commitear `spec:`, luego repetir `test: ... CA-X (rojo)` → `feat: ... CA-X (verde)` por cada bloque cohesivo.
> No modificar un test para que pase: si contradice la spec, se corrige primero la spec en commit propio.

- [ ] **T0 (Spec):** Redactar `specs/020-migracion-index-app-e2e/{spec.md,plan.md,tasks.md}` → commit `spec: 020 migracion index app e2e`. Esperar aprobación en PR antes de implementar.

- [ ] **Ciclo 1 (`CA-1` · `Mutation.crearPedido`):**
  - *Test en rojo:* `tests/resolvers/pedido.resolver.test.ts` con `server.executeOperation` cubriendo caso feliz, Zod inválido (`BAD_USER_INPUT`), producto inexistente (`NOT_FOUND`) y total calculado por servidor. Confirmar fallo → commit `test: 020 crearPedido CA-1 (rojo)`.
  - *Implementación en verde:* ampliar `src/graphql/schema.graphql`, `npm run codegen`, resolver delgado en `mutation.resolver.ts` + mapeo en `pedido.resolver.ts`, delegando en `pedidos.service.crear`. Verificar `npm run typecheck` y `npm test` → commit `feat: 020 crearPedido CA-1 (verde)`.

- [ ] **Ciclo 2 (`CA-2` · `index.html` y catálogo por GraphQL):**
  - *Test en rojo:* ampliar `tests/unit/app-frontend.test.ts` verificando orden de scripts (`csrf.js` → `graphql.js` → `app.js`), ausencia de inline/`on*`, operación `DatosCatalogo` con `variables` y mapeo de chips a enum. Confirmar fallo → commit `test: 020 catalogo graphql CA-2 (rojo)`.
  - *Implementación en verde:* actualizar `src/public/index.html` y reemplazar en `app.js` `api('/productos')` y `/productos/variedades` por `OrigenGraphQL.ejecutar(DatosCatalogo, variables)`. Verificar `npm test` → commit `feat: 020 catalogo graphql CA-2 (verde)`.

- [ ] **Ciclo 3 (`CA-3` · carrito y pedido por GraphQL):**
  - *Test en rojo:* ampliar `tests/unit/app-frontend.test.ts` cubriendo `CrearPedido`, normalización de `mesa`/`cliente`/`items`, mensaje de confirmación, limpieza de carrito y conservación del carrito ante `BAD_USER_INPUT`/`NOT_FOUND`. Confirmar fallo → commit `test: 020 pedido graphql CA-3 (rojo)`.
  - *Implementación en verde:* cambiar `enviarPedido` en `app.js` para usar `CrearPedido` y `ErrorGraphQL`; eliminar `postJSON('/pedidos', ...)`. Verificar `npm test` → commit `feat: 020 pedido graphql CA-3 (verde)`.

- [ ] **Ciclo 4 (`CA-4` · reseñas por GraphQL):**
  - *Test en rojo:* ampliar `tests/unit/app-frontend.test.ts` cubriendo `Resenas`, `CrearResena`, renderizado de autor/estrellas/texto y flujo error → feedback → recarga. Confirmar fallo → commit `test: 020 resenas graphql CA-4 (rojo)`.
  - *Implementación en verde:* migrar `cargarReseñas` y `enviarReseña` en `app.js`, eliminando `/api/comentarios`. Verificar `npm test` → commit `feat: 020 resenas graphql CA-4 (verde)`.

- [ ] **Ciclo 5 (`CA-5` · seguridad del cliente):**
  - *Test en rojo:* ampliar `tests/unit/app-frontend.test.ts` con auditoría estática (sin `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `setHtml`, `raw`, ni `on*`) y render literal de payloads XSS; verificar que `graphql.js` gestiona CSRF y que `app.js` no usa `OrigenCsrf.api`. Confirmar fallo → commit `test: 020 seguridad cliente sin xss ni inyeccion CA-5 (rojo)`.
  - *Implementación en verde:* refactorizar `renderCarrito`, `renderErrorProductos` y `cargarReseñas` con `createElement`/`textContent`/`replaceChildren`; centralizar operaciones como constantes. Verificar `npm run check:security` (`37/37`) y `npm test` → commit `feat: 020 seguridad cliente sin xss ni inyeccion CA-5 (verde)`.

- [ ] **Ciclo 6 (`CA-6` · E2E del recorrido cliente):**
  - *Test en rojo:* crear `tests/e2e/cliente-pedido.spec.ts` con `resetear`/`sembrar` por GraphQL, recorrido filtrar → agregar → enviar pedido → publicar reseña y `page.on('request')` sin rutas REST legacy. Confirmar fallo → commit `test: 020 e2e cliente pedido CA-6 (rojo)`.
  - *Implementación en verde:* ajustar selectores/estados y documentar `tests/e2e/README.md`. Servidor local con `NODE_ENV=test` en `http://localhost:8080`; instalar navegador con `npx playwright install chromium` si falta. Verificar `npm run test:e2e` → commit `feat: 020 e2e cliente pedido CA-6 (verde)`.

- [ ] **T7 (Verificación final y documentación):** `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad`, `npm run check:security` (37/37), `npm run test:e2e`; actualizar `README.md`, `REST-VS-GRAPHQL.md`, marcar checkboxes y reflexión en `SEGURIDAD-GRAPHQL.md` si aplica. Commit `docs: 020 migracion cliente publico`.
