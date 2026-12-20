# Tareas 020 — Pantalla de cola de la barra (`barra.html` y `public/js/barra.js`)

> Orden obligatorio SDD → TDD incremental:
> primero aprobar esta spec (`spec:`), luego escribir tests en rojo (`test: ... (rojo)`), luego implementar (`feat: ... (verde)`).

- [x] **T0 (Spec):** Crear `specs/020-barra-frontend/{spec.md,plan.md,tasks.md}` → commit `spec: 020 barraFrontend` y esperar aprobación antes de implementar.
- [x] **Ciclo 1 (`CA-1`..`CA-5` · `barra.html`, `barra.js` y tests unitarios):**
  - Tests en rojo: `tests/unit/barra-frontend.test.ts` (`CA-1` HTML + CSP, `CA-2` login/rol, `CA-3` consulta única `ColaBarra` + polling 10 s, `CA-4` botones avanzar estado + errores con `textContent`, `CA-5` cero `fetch`/`innerHTML`).
  - Implementación en verde: crear `src/public/barra.html`, `src/public/js/barra.js` y estilos mínimos en `src/public/css/styles.css`.
- [x] **Verificación final:** ejecutar `npm run typecheck`, `npx vitest run --no-file-parallelism`, `npm run test:seguridad` y `npm run check:security` en verde; abrir PR hacia `dev` sin squash.
