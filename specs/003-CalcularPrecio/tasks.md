# Tareas 003 — Calcular precio de producto

> Orden SDD -> TDD incremental: aprobar spec (`spec:`) y luego `test: ... CA-X (rojo)` -> `feat: ... CA-X (verde)` por criterio.

- [x] **T0 (Spec):** Crear `specs/003-CalcularPrecio/{spec.md,plan.md,tasks.md}` y commit `spec: 003 calcular precio` (pedir revisión).
- [ ] **Ciclo 1 (CA-1 — café espresso/filtrado):**
  - Test en rojo: `tests/unit/calcular-precio.test.ts` (`CA-1: calcula precio de café como gramos * precioPorGramo + precioBase`).
  - Implementación en verde: ajustar `src/catalogo.ts` solo si el test expone un fallo (no esperado).
- [ ] **Ciclo 2 (CA-2 — pastelería/precio fijo):**
  - Test en rojo: `tests/unit/calcular-precio.test.ts` (`CA-2: calcula precio fijo de pastelería cuando no hay gramos`).
  - Implementación en verde: ajuste mínimo en `src/catalogo.ts` solo si hace falta.
- [ ] **Ciclo 3 (CA-3 — NUMERIC/string):**
  - Test en rojo: `tests/unit/calcular-precio.test.ts` (`CA-3: calcula correctamente cuando precios vienen como string numérico`).
  - Implementación en verde: ajuste mínimo en `src/catalogo.ts` solo si hace falta.
- [ ] **Ciclo 4 (CA-4 — nulos/ausentes):**
  - Test en rojo: `tests/unit/calcular-precio.test.ts` (`CA-4: normaliza valores nulos o ausentes sin producir NaN`).
  - Implementación en verde: ajuste mínimo en `src/catalogo.ts` solo si hace falta.
- [ ] **Ciclo 5 (CA-5 — consistencia catálogo GraphQL):**
  - Verificación (sin duplicar lógica): confirmar que tests de 002 cubren `precio` en GraphQL; agregar/ajustar test solo si falta cobertura real (con ciclo rojo/verde si aplica).
- [ ] **Verificación final:** `npm run typecheck`, `npm test`, `npm run test:seguridad`, `npm run check:security`; marcar checklist y PR a `dev` (sin squash).
