# Tareas 020 — Migración `index.html` / `app.js` al cliente GraphQL compartido y E2E del cliente

> Orden obligatorio SDD → TDD incremental (baby steps):
> primero aprobar y commitear `spec:`, luego repetir `test: ... CA-X (rojo)` → `feat: ... CA-X (verde)` por cada bloque cohesivo.
> No modificar un test para que pase: si contradice la spec, se corrige primero la spec en commit propio.

- [x] **T0 (Spec):** Redactar `specs/020-migracion-index-app-e2e/{spec.md,plan.md,tasks.md}` (alineado al contrato real de `crearPedido`). Commit `spec:` pendiente de revisión/aprobación.

- [ ] **Ciclo 1 (`CA-1` · pedido por GraphQL con contrato real):**
  - *Test en rojo:* crear `tests/unit/app-frontend.test.ts` con CA-1: al enviar `#form-pedido`, `app.js` llama `OrigenGraphQL` con operación `CrearPedido` y variables `{ input: { mesaId, items:[{productoId,cantidad}] } }`; no llama `POST /api/pedidos`; muestra confirmación con `id/total/mesa` y limpia carrito. Confirmar fallo → commit `test: 020 pedido graphql CA-1 (rojo)`.
  - *Implementación en verde:* migrar `enviarPedido` en `src/public/js/app.js` al cliente GraphQL + contrato real. Verificar `npm test` y `npm run typecheck` → commit `feat: 020 pedido graphql CA-1 (verde)`.

- [ ] **Ciclo 2 (`CA-2` · `index.html` y catálogo por GraphQL):**
  - *Test en rojo:* ampliar `tests/unit/app-frontend.test.ts` verificando orden de scripts, ausencia de inline/`on*`, operación `DatosCatalogo` con `variables` y mapeo de chips a enum. Confirmar fallo → commit `test: 020 catalogo graphql CA-2 (rojo)`.
  - *Implementación en verde:* actualizar `index.html` y migrar catálogo/variedades en `app.js`. Commit `feat:`.

- [ ] **Ciclo 3 (`CA-3` · carrito y errores):**
  - *Test en rojo:* carrito/localStorage y manejo de `ErrorGraphQL` conservando carrito. Commit `test:`.
  - *Implementación en verde:* ajustar render/estado/feedback. Commit `feat:`.

- [ ] **Ciclo 4 (`CA-4` · reseñas por GraphQL):**
  - *Test en rojo:* `Resenas` + `CrearResena` por GraphQL, sin `/api/comentarios`. Commit `test:`.
  - *Implementación en verde:* migrar reseñas en `app.js`. Commit `feat:`.

- [ ] **Ciclo 5 (`CA-5` · seguridad del cliente):**
  - *Test en rojo:* auditoría estática sin `innerHTML`/`insertAdjacentHTML`/`setHtml`/`raw` y payload XSS literal. Commit `test:`.
  - *Implementación en verde:* refactor DOM seguro. Commit `feat:`.

- [ ] **Ciclo 6 (`CA-6` · E2E):**
  - *Test en rojo:* `tests/e2e/cliente-pedido.spec.ts` con resetear/sembrar, recorrido completo y sin requests REST legacy. Commit `test:`.
  - *Implementación en verde:* ajustes + docs E2E. Commit `feat:`.

- [ ] **T7 (Verificación final):** `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad`, `npm run check:security`, `npm run test:e2e`; actualizar docs.
