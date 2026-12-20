# Sesión 02 — Implementación TDD Incremental (Cola de Barra, DataLoader sin N+1, Fallas 27/28/30, `barra.html` y E2E)

- **Fecha:** 2026-12-19 a 2026-12-20
- **Integrante:** Integrante 3 (Clara)
- **Agente de IA:** Antigravity (`Co-Authored-By: Antigravity <noreply@google.com>`)
- **Alcance:** Implementación TDD (`test (rojo)` → `feat (verde)`) del carril del Integrante 3 siguiendo `AGENTS.md`:
  - **F4 y F5 (`crearPedido`, `pedido(id)` y `Pedido.mesa`)**
  - **F6 — Cola de la barra (`specs/006-cola-barra/`, PR `#53`):** commits `e236b8f` → `45be02e` → `936770f` → `4f85f3c` → `698c78c` → `f5777be` → `785af8c`
  - **F10 — DataLoader sin N+1 (`specs/010-sin-n-mas-uno/`, PR `#54`):** commits `fc5f19b` → `6d3dac1` → `19c616d` → `0cd77c7` → `87d74b9`
  - **Fallas de seguridad 27, 28 y 30 (PRs `#55`, `#56`, `#57`):** profundidad máx. 6, costo/paginación y autorización por campo en `Mesa.pedidos`
  - **Frontend `barra.html` / `barra.js` y E2E Playwright (PRs `#58`, `#59`):** commits `798df44` → `d54c8e6` → `5a76abb` y `2fe905d`
- **Metodología aplicada:** Por cada criterio de aceptación (`CA-X`), escribir primero el test en rojo referenciando el `CA-X` en el nombre, comprobar el fallo en Vitest, implementar el mínimo código tipado (sin `any` y con Zod en resolvers) para ponerlo en verde, y validar `npm run typecheck`, `npm run test:seguridad` y `npm run check:security`.

---

## Parte 1 — Ciclo TDD Incremental: F6 Cola de la barra (`feat/006-cola-barra-CZ`)

### Turno 1 · Tests en rojo para `CA-1` y `CA-2` (`45be02e`)

> Escribí únicamente los tests en rojo para `CA-1` (`Query.pedidos` restringido a `BARISTA`, `MOZO`, `ADMIN`) y `CA-2` (filtros por `mesaId` y `estado` con validación Zod) referenciando cada `CA` en el nombre del test, y ejecutalos para confirmar que fallan antes de implementar.

- **Resultado observado (rojo):**
  - Los tests en `tests/resolvers/pedido.resolver.test.ts` y `tests/integracion/cola-barra-graphql.test.ts` fallaron porque `Query.pedidos` aún no existía en el esquema ni en `src/graphql/resolvers/query.resolver.ts`.
  - Commit del usuario: `45be02e` (`test: 006 colaBarra CA-1 CA-2 (rojo)`).

### Turno 2 · Implementación mínima en verde para `CA-1` y `CA-2` (`936770f`)

- **Cambios realizados:**
  - Se agregó `pedidos(mesaId: ID, estado: EstadoPedido, limit: Int, offset: Int): [Pedido!]!` en `src/graphql/schema.graphql` y se ejecutó `npm run codegen`.
  - En `src/graphql/resolvers/query.resolver.ts`, se validaron `mesaId` y `estado` con Zod y se exigió rol `['barista', 'mozo', 'admin']` con `exigirRol(contexto, ...)`.
  - En `src/services/pedidos.service.ts`, se implementó la consulta SQL parametrizada (`$1, $2, ...`) ordenada por fecha/id.
- **Resultado observado (verde):** todos los tests de `CA-1` y `CA-2` pasaron sin romper F4/F5. Commit: `936770f`.

### Turnos 3 y 4 · Ciclos `CA-3`/`CA-4` (`cambiarEstadoPedido`) y `CA-5` (`Mesa.pedidos`)

- **Rojo (`4f85f3c`):** tests para transiciones válidas (`PENDIENTE → EN_PREPARACION → LISTO → ENTREGADO` y `CANCELADO` solo desde `PENDIENTE`) y rechazo de transiciones inválidas con `BAD_USER_INPUT`.
- **Verde (`698c78c`):** incorporación de `TRANSICIONES_VALIDAS` y `esTransicionEstadoValida` en `src/services/pedidos.service.ts` y `Mutation.cambiarEstadoPedido` restringida a `['barista', 'admin']`.
- **Rojo (`f5777be`) → Verde (`785af8c`):** resolver de campo `Mesa.pedidos` en `src/graphql/resolvers/mesa.resolver.ts`.

---

## Parte 2 — Ciclo TDD Incremental: F10 DataLoader sin N+1 (`feat/010-sin-n-mas-uno-CZ`)

### Turno 1 · Test en rojo de conteo de consultas SQL (`6d3dac1` y `0cd77c7`)

> Agregá el test de integración para `CA-1`, `CA-2` y `CA-3` con 20 pedidos y 40 ítems que cuente cuántas consultas SQL ejecuta GraphQL al resolver `pedidos { id mesa { id numero } items { id cantidad producto { id nombre } } }` y confirme que en la implementación actual supera el límite por N+1.

- **Resultado observado (rojo):**
  - El test en `tests/integracion/n-mas-uno-graphql.test.ts` falló porque `Pedido.mesa` e `ItemPedido.producto` disparaban consultas individuales por cada fila (superando ampliamente el máximo esperado de `<= 4` consultas SQL).

### Turno 2 · Implementación de DataLoaders por petición (`19c616d` y `87d74b9`)

- **Cambios realizados:**
  - En `src/services/pedidos.service.ts`, se agregaron funciones batch parametrizadas con `ANY($1::int[])` (`listarMesasPorIds`, `listarProductosPorIds`, `listarItemsPorPedidosIds`).
  - En `src/graphql/loaders.ts`, se instanciaron por petición `mesaPorId`, `productoPorId` e `itemsPorPedidoId`.
  - En `src/graphql/resolvers/pedido.resolver.ts` y `src/graphql/resolvers/itemPedido.resolver.ts`, se delegó la resolución de `Pedido.mesa`, `Pedido.items` e `ItemPedido.producto` a `contexto.loaders`.
- **Error detectado por verificación y corregido:**
  - Al ejecutar `npm run typecheck` y Vitest (`RolldownError`), se detectó que `src/services/pedidos.service.ts` tenía declaraciones duplicadas de funciones batch (`listarMesasPorIds`, `listarProductosPorIds`, `listarItemsPorPedidosIds`) producto de una edición previa.
  - Se eliminaron las duplicaciones dejando una única definición exportada por función y se volvió a verificar.
  - Este caso quedó registrado como **Entrada 4** en `USO-DE-IA.md`.
- **Verificación en verde:** `tests/integracion/n-mas-uno-graphql.test.ts` pasó ejecutando `<= 4` consultas SQL para 20 pedidos con sus mesas e ítems.

---

## Parte 3 — Fallas de seguridad 27, 28 y 30 en TDD

1. **Falla 27 (`0e17255` → `43bf0da`):**
   - Test en rojo verificando que una operación GraphQL con profundidad > 6 era aceptada.
   - Implementación con `depthLimit(MAX_PROFUNDIDAD_OPERACION)` (`6`) en `src/graphql/seguridad.ts` y normalización del error a `BAD_USER_INPUT` en castellano.
2. **Falla 28 (`ee660d0` → `f66bd58`):**
   - Tests en rojo para límite de costo (`500`) y tope de paginación (`limit` máximo `50`).
   - **Hallazgo crítico durante el ciclo TDD:** el primer intento devolvía `BAD_USER_INPUT` en lugar de `TOO_MANY_REQUESTS` porque `formatError` solo preservaba `extensions.code` de errores marcados con `codigoControlado`, y además las consultas sobre un objeto único (`pedido(id)`) multiplicaban innecesariamente el costo de lista. Se corrigió el marcador `codigoControlado` y el cálculo para objeto único (registrado como **Entrada 3** en `USO-DE-IA.md`).
3. **Falla 30 (`0a5ff5a` → `743986a`):**
   - Test en rojo comprobando que un usuario anónimo o cliente podía consultar `pedido(id) { mesa { pedidos { id total } } }`.
   - Corrección agregando `exigirRol(contexto, ['barista', 'mozo', 'admin'])` directamente en el resolver de campo `Mesa.pedidos`.

---

## Parte 4 — Frontend `barra.html` y E2E Playwright (`PR #58` y `PR #59`)

- **Frontend (`d54c8e6` → `5a76abb`):**
  - Se creó `src/public/barra.html` y `src/public/js/barra.js` usando exclusivamente `window.OrigenGraphQL.ejecutar(operacion, variables)` con una única consulta nombrada `ColaBarra` (alias `pendientes` y `enPreparacion`), polling cada 10 s y renderizado seguro con `textContent` / `createElement` (sin `innerHTML`).
- **E2E (`2fe905d`):**
  - En `tests/e2e/barra-cola.spec.ts`, el flujo reinicia/siembra con `resetear` y `sembrar`, inicia sesión como barista, verifica el pedido en la cola y avanza su estado hasta `LISTO`.
- **Verificación final en verde:**
  - `npm run typecheck` → 0 errores.
  - `npx vitest run --no-file-parallelism` → todas las suites funcionales en verde.
  - `npm run test:seguridad` → 5/5 archivos, 73/73 tests en verde.
  - `npm run check:security` → 37/37 controles críticos aprobados.
  - `npm run test:e2e` → 2/2 specs Playwright en verde (`barra-cola.spec.ts` y `cliente-pedido.spec.ts`).
