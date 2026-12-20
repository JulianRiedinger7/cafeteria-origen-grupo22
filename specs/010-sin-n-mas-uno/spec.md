# Spec 010 — Sin N+1 con DataLoader (`mesas`, `items` y `productos`)

- **Rama:** `feat/010-sin-n-mas-uno`
- **Responsable:** Integrante 3 (Clara)
- **Revisor:** Integrante 2
- **Estado:** Implementada

## 1. Resumen y objetivo

Implementar la **Funcionalidad 10** del TP Final: eliminar el problema de consultas N+1 en GraphQL utilizando `DataLoader` (`dataloader` 2.2.3) instanciado por petición en `src/graphql/loaders.ts` y conectado desde `src/graphql/contexto.ts`.

En concreto, una consulta que traiga **20 pedidos con sus ítems, sus productos y sus mesas** (por ejemplo desde `Query.pedidos`) debe agrupar las lecturas de `pedido_items`, `productos` y `mesas` mediante `WHERE id = ANY($1::int[])` en lugar de disparar una consulta SQL por pedido o por ítem. Un test de integración HTTP con `POST /graphql` contará las consultas SQL ejecutadas mediante `db.contarConsultas()` para demostrarlo.

## 2. Fragmento de esquema SDL

No agrega ni modifica campos en `src/graphql/schema.graphql`: optimiza la resolución de `Pedido.mesa`, `Pedido.items` y `ItemPedido.producto` sobre el contrato existente.

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (`DataLoader` para mesas, ítems y productos instanciados por petición):**
  - Dado `crearLoaders()` en `src/graphql/loaders.ts`, cuando se crean loaders para dos peticiones distintas (`crearContexto`), entonces cada petición recibe sus propias instancias frescas de `mesaPorId`, `productoPorId` y `itemsPorPedidoId` (nunca compartidas globalmente).
  - Cuando se solicitan múltiples IDs en el mismo tick, cada loader agrupa y deduplica las claves en **1 única consulta SQL** parametrizada (`ANY($1::int[])`) preservando el orden de claves y devolviendo `null` (o `[]` en `itemsPorPedidoId`) para IDs inexistentes.
- **CA-2 (20 pedidos con sus ítems, productos y mesas sin N+1 vía `POST /graphql`):**
  - Dado 20 pedidos sembrados en la base (con 2 ítems cada uno —40 ítems en total— y mesas asignadas), cuando un usuario autorizado (`barista`) ejecuta `POST /graphql` con `Query.pedidos` pidiendo `id`, `estado`, `total`, `mesa { id numero }` e `items { cantidad subtotal producto { id nombre precio } }`, entonces:
    - devuelve los 20 pedidos con todos sus ítems, productos (precio calculado) y mesas correctos;
    - la cantidad total de consultas SQL contadas por `db.contarConsultas()` es **≤ 4** (`pedidos` + `pedido_items` + `productos` + `mesas`), nunca proporcional a 20 ni a 40.
- **CA-3 (Carga bajo demanda y aislamiento de caché entre peticiones):**
  - Dado los mismos 20 pedidos, cuando la consulta pide solo `pedidos { id estado total }` sin `mesa` ni `items`, entonces ejecuta **1 sola consulta SQL**.
  - Dado dos peticiones HTTP consecutivas donde entre la primera y la segunda cambia el estado o dato de una entidad en BD, la segunda petición no devuelve datos cacheados obsoletos de la primera.

## 4. Casos de error

| Escenario | `extensions.code` | Comportamiento esperado |
|---|---|---|
| `mesaId` es `null` en un pedido | — | `Pedido.mesa` devuelve `null` sin invocar `mesaPorId.load` |
| Pedido sin ítems | — | `itemsPorPedidoId` devuelve `[]` |
| Referencia inexistente en loader | — | `mesaPorId` / `productoPorId` devuelve `null` respetando la cardinalidad exigida por `DataLoader` |

## 5. Seguridad y consideraciones

- **Aislamiento entre usuarios y peticiones (`loaders` por request):** `crearLoaders()` se invoca exclusivamente dentro de `crearContexto()` por petición HTTP (y en cada `contextValue` de test), evitando fugas de datos cacheados entre roles distintos.
- **SQL parametrizado (`SQLI-01` / `SQLI-02`):** todas las funciones batch (`obtenerMesasPorIds`, `obtenerProductosPorIds`, `obtenerItemsPorPedidosIds`) usan `ANY($1::int[])`.
- **Sin `any` en TypeScript:** `codegen.ts` mapea `ItemPedidoPadreGraphql` y `PedidoPadreGraphql` con `items?: ItemPedidoPadreGraphql[]` tipados estrictamente.
