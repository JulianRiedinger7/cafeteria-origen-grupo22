# Tareas 003 — Calcular precio de producto

> Orden SDD -> TDD incremental: aprobar spec (`spec:`) y luego `test: ... CA-X (rojo)` -> `feat: ... CA-X (verde)` por criterio.

- [ ] **T0 (Spec):** Crear `specs/003-CalcularPrecio/{spec.md,plan.md,tasks.md}` y commit `spec: 003 calcular precio` (pedir revisión). *(archivos creados; commit pendiente de autorización)*
- [x] **Ciclo 1 (CA-1 — café espresso/filtrado):**
  - Test: `tests/unit/calcular-precio.test.ts` (`CA-1: calcula precio de café como gramos * precioPorGramo + precioBase`).
  - Implementación: `src/catalogo.ts` ya cumplía la regla; no requirió cambios.
- [x] **Ciclo 2 (CA-2 — pastelería/precio fijo):**
  - Test: `tests/unit/calcular-precio.test.ts` (`CA-2: calcula precio fijo de pastelería cuando no hay gramos`).
  - Implementación: sin cambios (ya cubierto).
- [x] **Ciclo 3 (CA-3 — NUMERIC/string):**
  - Test: `tests/unit/calcular-precio.test.ts` (`CA-3: calcula correctamente cuando precios vienen como string numérico`).
  - Implementación: sin cambios (ya cubierto).
- [x] **Ciclo 4 (CA-4 — nulos/ausentes):**
  - Test: `tests/unit/calcular-precio.test.ts` (`CA-4: normaliza valores nulos o ausentes sin producir NaN`).
  - Implementación: sin cambios (ya cubierto).
- [x] **Ciclo 5 (CA-5 — consistencia catálogo GraphQL):**
  - Test: `tests/unit/calcular-precio.test.ts` (`CA-5: calcula el precio correcto para los productos del catálogo sembrado`).
  - Consistencia GraphQL ya cubierta por tests de 002 (`Producto.precio`).
- [x] **Verificación final:** `npm run typecheck`, `npm test` (106/106), `npm run test:seguridad` (56/56), `npm run check:security` (37/37) en verde.
- [ ] **Cierre:** commit spec/tests (cuando autorices) y PR a `dev` (sin squash).
