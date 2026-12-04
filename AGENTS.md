# AGENTS.md — Cafetería Origen (GraphQL)

Guía de contexto y reglas obligatorias para todo agente de IA que colabore en este repositorio (TP Final · Programación IV · UTN FRBB).

## 1. Stack y arquitectura

- **Backend:** Node.js >= 20, Express 4, Apollo Server 4 (`@apollo/server` + `expressMiddleware`), `graphql` 16.
- **Lenguaje:** TypeScript con `"strict": true` y **prohibido el uso de `any`** (incluso en resolvers, tests y helpers).
- **Esquema y tipos:** `src/graphql/schema.graphql` es la única fuente de verdad (SDL). Tras cualquier cambio en el esquema, ejecutar `npm run codegen` para regenerar `src/graphql/generados/resolvers-types.ts`.
- **Estructura GraphQL obligatoria:**
  - `src/graphql/schema.graphql` — esquema SDL.
  - `src/graphql/resolvers/` — un archivo por tipo (`query.resolver.ts`, `mutation.resolver.ts`, `pedido.resolver.ts`, `mesa.resolver.ts`, `producto.resolver.ts`, etc.).
  - `src/graphql/contexto.ts` — usuario de la sesión (cookie `sid` del TP4) y DataLoaders creados por petición.
  - `src/graphql/loaders.ts` — DataLoaders para evitar N+1 (instanciados por request, nunca globales).
  - `src/graphql/seguridad.ts` — profundidad, costo, alias, sugerencias, `formatError` y helpers de autorización/errores.
  - `src/graphql/servidor.ts` — fábrica de `ApolloServer<ContextoGraphQL>`.
- **Dominio:** los resolvers son **delgados** (validan entrada con **Zod**, verifican autenticación/rol y delegan en `src/services/`). La lógica de negocio (`calcularPrecio()`, totales, consultas SQL) vive en `src/services/` y `src/catalogo.ts`.
- **Únicas rutas REST permitidas:** `GET /api/salud` (healthcheck de Docker) y `POST /api/admin/imagenes` (subida de imágenes con validaciones del TP4). Toda la demás funcionalidad vive en `POST /graphql` (mutaciones nunca por `GET`).
- **Base de datos:** PostgreSQL 16 en Docker; **PGlite en memoria** en `NODE_ENV=test` para que `npm test` corra sin Docker.
- **Testing:** Vitest (unitarios, resolvers con `server.executeOperation`, integración HTTP con Supertest, seguridad) y Playwright (E2E en `tests/e2e/`).

## 2. Metodología obligatoria: SDD → TDD

Este proyecto usa **Spec-Kit** (`specs/NNN-nombre/` con `spec.md`, `plan.md` y `tasks.md`).

### Flujo por cada funcionalidad (10 funcionalidades + fallas 25 a 32)
Cada funcionalidad o falla se desarrolla en su propia rama siguiendo **estrictamente** este orden de commits:

1. `spec: <funcionalidad>` — crear `specs/NNN-nombre/{spec.md,plan.md,tasks.md}` con:
   - Criterios de aceptación numerados (`CA-1`, `CA-2`, ...) en formato *Dado / Cuando / Entonces*.
   - Fragmento de SDL que agrega o modifica.
   - Casos de error con su `extensions.code`.
   - Diseño (resolvers, servicios, loaders, validaciones Zod y riesgos de seguridad).
   - Tareas chicas, cada una con el test que la cubre.
   - **Esperar revisión antes de implementar.**
2. **Ciclos incrementales de TDD (baby steps) por criterio o unidad mínima** — **NO** escribir todos los tests en rojo de golpe y después toda la implementación junta. Repetir por cada criterio (`CA-X`) o bloque cohesivo mínimo:
   - `test: <funcionalidad> CA-X (rojo)` — escribir el test de ese criterio referenciando su código en el nombre (ej.: `CA-3: rechaza cantidad 0 con BAD_USER_INPUT`) y confirmar que **falla** antes de implementar.
   - `feat: <funcionalidad> CA-X (verde)` — escribir la implementación mínima que pone ese test en **verde** (sin romper los anteriores) y pasar `npm run codegen` (si cambió el SDL) y `npm run typecheck`.
   - `refactor: <funcionalidad>` — solo si hace falta limpiar código manteniendo todo en verde.

### Regla innegociable sobre tests
> **El agente NO puede modificar un test para que pase.**
> Si un test está mal planteado o contradice el comportamiento esperado, **primero se corrige la especificación** en un commit propio (`spec: ...`), luego se actualiza el test y recién después se implementa el código.

### Commits y Pull Requests
- **Flujo de ramas:** todas las ramas de funcionalidad o falla salen de `dev` y se integran a `dev` mediante Pull Request revisado por otro integrante. Al finalizar el trabajo se mergea `dev` en `master`/`main`.
- Todo commit generado o co-autorado por un agente debe incluir el trailer `Co-Authored-By:` del agente correspondiente.
- Nunca hacer *squash* que destruya la secuencia `spec` → `test (rojo)` → `feat (verde)` (ni en los PRs a `dev` ni en el merge final a `master`/`main`).
- Nunca borrar tests del TP4 sin justificar explícitamente en el PR por qué dejan de aplicar.

## 3. Reglas de errores y validación

- Toda mutación valida su entrada con **Zod** dentro del resolver. Un error de Zod se transforma en `BAD_USER_INPUT` con mensaje claro en castellano.
- Códigos válidos en `extensions.code`:
  - `BAD_USER_INPUT` (equivalente 400)
  - `NOT_FOUND` (equivalente 404)
  - `UNAUTHENTICATED` (equivalente 401)
  - `FORBIDDEN` (equivalente 403)
  - `TOO_MANY_REQUESTS` (equivalente 429)
  - `INTERNAL_SERVER_ERROR` (equivalente 500, genérico, nunca stack trace ni SQL)
- Ningún error esperado (los 5 primeros) puede terminar como `INTERNAL_SERVER_ERROR`.
- `message` siempre en castellano y apto para mostrarse tal cual al cliente (sin reflejar entrada sin escapar ni detalles internos).

## 4. Reglas de seguridad (TP4 + Fallas 25 a 32)

- **SQL parametrizado siempre:** jamás concatenar ni interpolar entrada del usuario en consultas SQL (`$1, $2, ...`).
- **Sin inyección GraphQL en el cliente:** todas las operaciones del frontend van nombradas como constantes y pasan datos únicamente por `variables`.
- **Sin XSS:** jamás usar `innerHTML` con datos del servidor/usuario; renderizar siempre con `textContent` / `createElement`.
- **CSRF:** `csrfPrevention: true` en Apollo Server + cookie de sesión `httpOnly`, `sameSite: 'lax'`, `secure` en producción.
- **Sin inyección de comandos:** `probarConexion` valida el host contra lista blanca y usa `spawn` con `{ shell: false }`.
- **Autorización por resolver y por campo (Falla 30):** verificar sesión/rol en cada query, mutación y **campo sensible** (ej. `Mesa.pedidos`). Nunca confiar solo en la query raíz ni en el frontend.
- **Límites obligatorios de GraphQL:**
  - **Falla 25:** `introspection: false` en `NODE_ENV=production`, sin Sandbox ni Playground.
  - **Falla 26:** límite de alias por operación y rate limit contado **por intento de login** (no por request HTTP).
  - **Falla 27:** límite de profundidad máximo 6 (`graphql-depth-limit`).
  - **Falla 28:** límite de costo/complejidad por operación y paginación con `limit` máximo.
  - **Falla 29:** batching deshabilitado (o máximo 5 operaciones por POST).
  - **Falla 31:** desactivar sugerencias de esquema (*"Did you mean..."*) en producción.
  - **Falla 32:** límite de tamaño del body en `/graphql` (ej. `100kb`).
- **Entorno de test:** las mutaciones `resetear` y `sembrar` existen únicamente con `NODE_ENV=test` y nunca se incluyen en el esquema de producción.
- **Alcance ético:** toda verificación de seguridad se hace exclusivamente contra `localhost`; nunca escribir scripts que automaticen ataques contra terceros.

## 5. Comandos de verificación

Antes de abrir o actualizar un PR, verificar:
- `npm run codegen`
- `npm run typecheck`
- `npm test` (debe correr sin Docker)
- `npm run test:seguridad`
- `npm run check:security`
