# Guía de trabajo del equipo — TP Final (GraphQL + SDD + TDD)

Guía rápida para que los 3 integrantes trabajemos en paralelo sin pisarnos y cumpliendo todos los puntos de la rúbrica (base + agentes).

---

## 1. Primer arranque después de bajar `dev` (con `feat/setup-graphql` ya mergeado)

```bash
git pull
npm ci
npm run typecheck
npm test                  # corre en Vitest + PGlite SIN necesitar Docker
npm run test:seguridad    # batería de seguridad (también corre sin Docker)
npm run check:security    # checklist estático (debe dar 37/37)
```

Para levantar la app real con Docker (PostgreSQL 16 + Express):

```bash
# Si tenías un volumen viejo del TP4, recrealo una vez para crear la tabla `mesas`:
docker compose down -v
docker compose up -d --build
```

Para correr los tests E2E más adelante (solo la primera vez):

```bash
npx playwright install chromium
npm run test:e2e
```

---

## 2. Spec-Kit: ¿hay que instalar algo extra?

Elegimos **Spec-Kit** (`specs/NNN-nombre/` con `spec.md`, `plan.md` y `tasks.md`).

- **No es obligatorio instalar nada extra en `package.json`:** el repo ya trae [AGENTS.md](../AGENTS.md), [CLAUDE.md](../CLAUDE.md) y las plantillas en [specs/_plantilla/](../specs/_plantilla/spec.md), que funcionan con **cualquier agente** (Claude Code, OpenCode, Antigravity, Cursor, Codex).
- **Opcional (si usás Claude Code u OpenCode y querés los slash commands `/speckit.*`):** podés instalar la CLI oficial de GitHub Spec-Kit en tu máquina:
  ```bash
  uv tool install specify-cli --from git+https://github.com/github/spec-kit.git
  ```
  *(No hace falta commitear carpetas personales del IDE si usamos las plantillas de `specs/`; lo que evalúa la rúbrica son las carpetas `specs/NNN-nombre/{spec.md,plan.md,tasks.md}` y los entregables de IA.)*

---

## 3. Flujo obligatorio por cada funcionalidad o falla (SDD → TDD)

Aplica a las **10 funcionalidades** de GraphQL y a las **fallas nuevas 25 a 32**.

### Paso 1 — Rama nueva y especificación (`spec:`)
1. Creá tu rama desde `dev` (todos los PRs se integran a `dev`, y al finalizar el TP se mergea `dev` → `master`/`main`):
   - Funcionalidad: `git checkout dev && git pull && git checkout -b feat/NNN-nombre` (ej. `feat/002-catalogo-filtros`)
   - Falla nueva: `git checkout dev && git pull && git checkout -b fix/falla-XX-nombre` (ej. `fix/falla-27-profundidad`)
2. Copiá `specs/_plantilla/` a `specs/NNN-nombre/` y completá `spec.md`, `plan.md` y `tasks.md`.
   - Criterios de aceptación numerados (`CA-1`, `CA-2`...) en formato *Dado / Cuando / Entonces*.
   - Fragmento de SDL que se agrega o cambia.
   - Tabla de casos de error con `extensions.code`.
   - Diseño (resolvers, servicios, loaders, Zod y seguridad) y tareas chicas con su test.
3. Si es una **falla 25 a 32**, primero **observala a mano en `localhost`** antes de corregirla y anotá cómo se reprodujo para [SEGURIDAD-GRAPHQL.md](../SEGURIDAD-GRAPHQL.md).
4. Commiteá la spec y pedí revisión a un compañero en el PR **antes de escribir código**:
   ```bash
   git add specs/NNN-nombre/
   git commit -m "spec: NNN <funcionalidad>" -m "Co-Authored-By: <Agente>"
   ```

### Paso 2 — Tests en rojo (`test: ... (rojo)`)
1. Escribí los tests cubriendo **cada criterio de aceptación**, nombrando su código en el título del test:
   - Ejemplo: `test('CA-3: rechaza cantidad 0 con BAD_USER_INPUT', ...)`
2. Corré `npm test` (o `npm run test:seguridad`) y **verificá que los tests nuevos fallen**.
3. Commiteá el rojo:
   ```bash
   git commit -m "test: NNN <funcionalidad> (rojo)" -m "Co-Authored-By: <Agente>"
   ```

### Paso 3 — Implementación mínima en verde (`feat: ... (verde)`)
1. Actualizá `src/graphql/schema.graphql` y corré `npm run codegen`.
2. Implementá el código mínimo (resolvers delgados + Zod + chequeo de rol + llamada a `src/services/`), **sin `any`** y **sin modificar los tests para hacerlos pasar**.
   > **Regla obligatoria:** si un test está mal planteado, primero corregí la spec en un commit `spec: ...`, luego el test y recién después la implementación.
3. Verificá todo en verde:
   ```bash
   npm run codegen
   npm run typecheck
   npm test
   npm run test:seguridad
   npm run check:security
   ```
4. Commiteá el verde:
   ```bash
   git commit -m "feat: NNN <funcionalidad> (verde)" -m "Co-Authored-By: <Agente>"
   ```

### Paso 4 — Refactor (opcional) y PR revisado
- Si hace falta limpiar código sin cambiar comportamiento: `refactor: NNN <funcionalidad>`.
- Abrí el PR **hacia `dev`** y pedí revisión de otro integrante.
- **No hacer squash** al mergear a `dev` (ni en el merge final de `dev` a `master`/`main`): el historial debe conservar visible la secuencia `spec:` → `test: (rojo)` → `feat: (verde)`.

---

## 4. Prompts sugeridos para trabajar con el agente

- **Para redactar la spec:**
  > *"Leé AGENTS.md y specs/_plantilla/. Redactá `specs/NNN-nombre/{spec.md,plan.md,tasks.md}` para <funcionalidad>. No escribas todavía código ni tests."*
- **Para los tests en rojo:**
  > *"Leé `specs/NNN-nombre/` y escribí solo los tests cubriendo CA-1..CA-N referenciando el código CA-X en cada test. Confirmá que fallen y no implementes todavía el código."*
- **Para implementar en verde:**
  > *"Implementá el código mínimo para pasar los tests de `specs/NNN-nombre/` respetando AGENTS.md (sin `any`, resolvers delgados con Zod, SQL parametrizado). No modifiques los tests."*

---

## 5. Entregables de IA que debemos completar EN EL MOMENTO (no al final)

1. **`docs/sesiones/`:** exportar al menos **3 sesiones reales** (`/export` en Claude Code o `/share` en OpenCode):
   - 1 de especificación (SDD)
   - 1 de implementación con TDD
   - 1 de seguridad (fallas 25–32)
2. **[USO-DE-IA.md](../USO-DE-IA.md):** anotar cada vez que el agente se equivoque o genere código inseguro (**mínimo 5 entradas**, al menos 2 sobre fallas 25–32).
3. **[SEGURIDAD-GRAPHQL.md](../SEGURIDAD-GRAPHQL.md):** al cerrar cada falla 25–32, completar inmediatamente su sección (*qué es, cómo se observó, cómo se corrigió, qué test la cubre, qué cambiaría en un proyecto real*).
4. **Trailers en commits:** todo commit generado con ayuda de IA debe incluir `Co-Authored-By:`.

---

## 6. Reparto sugerido entre los 3 integrantes

| Carril | Funcionalidades Backend | Fallas nuevas (25–32) | Frontend & E2E | Docs / IA |
|---|---|---|---|---|
| **Integrante 1** | 1 (Endpoint `/graphql` + helpers), 8 (Sesión), 9 (Admin) + `POST /api/admin/imagenes` | 25 (Introspección), 26 (Alias + rate limit), 31 (Sugerencias) | `public/js/graphql.js` + migración `admin.html`/`admin.js` | Sesión Seguridad + 2 entradas `USO-DE-IA.md` + adaptar `check-security.ts` |
| **Integrante 2** | 2 (Catálogo + filtros), 3 (`calcularPrecio()`), 7 (Reseñas), `resetear`/`sembrar` en test | 29 (Batching), 32 (Tamaño body) + integración CSRF/sesión | Migración `index.html`/`app.js` + E2E cliente | Sesión Especificación + 2 entradas `USO-DE-IA.md` + `README.md` |
| **Integrante 3** | 4 (`crearPedido`), 5 (`pedido`), 6 (Cola + transiciones), 10 (DataLoader + contador SQL) | 27 (Profundidad), 28 (Costo/paginación), 30 (Auth por campo `Mesa.pedidos`) | Pantalla nueva `barra.html` (polling 10s) + E2E barista | Sesión TDD + 1–2 entradas `USO-DE-IA.md` + completar `REST-VS-GRAPHQL.md` |

**Revisión cruzada de PRs:** Integrante 1 revisa a 2 · Integrante 2 revisa a 3 · Integrante 3 revisa a 1.
