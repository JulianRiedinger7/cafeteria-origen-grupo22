# Sesión 01 — Especificación SDD (Spec-Kit · Catálogo, `calcularPrecio`, Reseñas, Fallas 29/32 y Migración Cliente)

- **Fecha:** 2026-12-14 a 2026-12-17
- **Integrante:** Integrante 2 (Matías)
- **Agentes de IA:** Antigravity / OpenCode (`Co-Authored-By`)
- **Alcance:** Especificaciones del carril del Integrante 2 siguiendo `AGENTS.md` y `specs/_plantilla/`:
  - **Spec 002:** Catálogo y filtros en GraphQL (`specs/002-catalogo-filtros/`, commit `bdf6b77`)
  - **Spec 003:** Calcular precio de producto `calcularPrecio()` (`specs/003-CalcularPrecio/`, commits `5e8302e` y `99a3a4e`)
  - **Spec 007:** Reseñas y utilidades de test `resetear` / `sembrar` (`specs/007-Resenias/`, commits `dc0ecbb` y `4ef2de1`)
  - **Spec 014:** Falla 29 — Batching de operaciones sin límite explícito (`specs/014-falla-29-batching/`, commits `5e4ffac` y `01170fa`)
  - **Spec 015:** Falla 32 — Tamaño de body sin límite e integración CSRF/sesión (`specs/015-falla-32-tamano-body-csrf-sesion/`, commits `f2a587b` y `7990459`)
  - **Spec 020:** Migración `index.html` / `app.js` al cliente GraphQL compartido y E2E del cliente (`specs/020-migracion-index-app-e2e/`, commit `177d491`)
- **Metodología aplicada:** Lectura de reglas (`AGENTS.md`, `specs/_plantilla/`, código del dominio existente) → redacción de `spec.md`, `plan.md` y `tasks.md` → revisión y ajuste de especificación antes de implementar TDD incremental.

---

## Parte 1 — Spec 002: Catálogo y filtros en GraphQL (`specs/002-catalogo-filtros/`)

### Turno 1 · Objetivo de especificación

> Redactar la especificación Spec-Kit completa para la **Funcionalidad 2 (Catálogo y filtros en GraphQL)** tomando como referencia `AGENTS.md`, `specs/_plantilla/`, `src/catalogo.ts`, `src/services/catalogo.service.ts` y `src/graphql/schema.graphql`, sin implementar todavía resolvers ni modificar tests.

### Turno 1 · Resultado de especificación (commit `bdf6b77`)

1. **Alineación con el dominio existente:**
   - Se reutiliza `src/services/catalogo.service.ts` (consultas SQL parametrizadas `$1, $2, ...`) y `calcularPrecio()` de `src/catalogo.ts` sin duplicar fórmulas de precio.
   - Se conservan temporalmente las rutas REST (`GET /api/productos`, `GET /api/productos/variedades`, `GET /api/productos/:id`) hasta completar la migración del frontend (`spec 020`), para mantener en verde la suite heredada del TP4.

2. **Contrato SDL definido (`spec.md`):**
   - `enum TipoProducto { ESPRESSO FILTRADO PASTELERIA }`
   - `type Producto` con `id: ID!`, `nombre: String!`, `tipo: TipoProducto!`, `variedad: String`, `tamano: String`, `gramos: Int`, `precioBase: Int!`, `precioPorGramo: Int!`, `precio: Int!`, `descripcion: String!`, `activo: Boolean!`.
   - `Query.productos(tipo: TipoProducto, variedad: String, q: String): [Producto!]!`
   - `Query.producto(id: ID!): Producto!`
   - `Query.variedades: [String!]!`

3. **Criterios de aceptación definidos (`CA-1` a `CA-6`):**
   - **CA-1:** `Query.productos` sin filtros devuelve los 20 productos activos (`activo = true`) ordenados por `tipo, variedad NULLS FIRST, id` con `precio` calculado por `calcularPrecio()`.
   - **CA-2:** `Query.productos(tipo: ...)` filtra exactamente por `ESPRESSO`, `FILTRADO` o `PASTELERIA`.
   - **CA-3:** Filtros por `variedad`, búsqueda parcial case-insensitive `q` (`ILIKE`), combinación de filtros y resistencia a payloads de inyección SQL (ej. `"' OR '1'='1"` devuelto como `[]` literal sin errores).
   - **CA-4:** `Query.producto(id)` devuelve el producto activo o error con `extensions.code = "NOT_FOUND"` (`"Producto no encontrado."`) si no existe o está inactivo.
   - **CA-5:** Validación con Zod en el resolver (`esquemaIdProducto` y `esquemaFiltrosCatalogo`): rechaza `id` no entero positivo, `variedad` o `q` vacíos/espacios o fuera de longitud (`60` y `100` caracteres) con `BAD_USER_INPUT`.
   - **CA-6:** `Query.variedades` devuelve las variedades distintas no nulas de productos activos ordenadas alfabéticamente (`["Brasil", "Colombia", "Etiopía"]`).

4. **Plan técnico (`plan.md`) y tareas (`tasks.md`):**
   - Se diseñó `src/graphql/mappers/producto.mapper.ts` para convertir `TipoProducto` de BD a enum GraphQL y redondear `NUMERIC(10, 2)` a enteros.
   - Se organizaron las tareas en 6 ciclos incrementales (`CA-1` a `CA-6`) de `test: ... (rojo)` → `feat: ... (verde)` en `tests/resolvers/catalogo.resolver.test.ts` y `tests/integracion/catalogo-graphql.test.ts`.
   - Commit de especificación: `bdf6b77` (`spec: 002 catalogo y filtros - Co-Authored-By: Antigravity`).

---

## Parte 2 — Revisión de especificaciones posteriores (`003-CalcularPrecio`, `007-Resenias`, `014-falla-29`, `015-falla-32` y `020-migracion-index-app-e2e`)

Durante el desarrollo de las siguientes specs del carril, la etapa de observación empírica y revisión produjo definiciones y ajustes clave directamente en la documentación SDD:

1. **Formalización de dominio sin duplicar esquema en `specs/003-CalcularPrecio/` (commits `5e8302e` → `99a3a4e`):**
   - La spec fijó `calcularPrecio()` en `src/catalogo.ts` como fuente de verdad única del servidor (`gramos * precioPorGramo + precioBase`), reutilizada en `Producto.precio` (Spec 002) y en totales de pedidos (Spec 004), sin agregar queries/mutations nuevas al SDL.
   - Se definieron cinco criterios (`CA-1` a `CA-5`): cafés espresso/filtrado, pastelería con precio fijo (`gramos = null`), conversión segura de `NUMERIC` en formato string sin concatenación, normalización de valores nulos/ausentes para evitar `NaN`/`Infinity` y consistencia con el catálogo GraphQL, cubiertos en `tests/unit/calcular-precio.test.ts` (`99a3a4e`).

2. **Ajuste de responsabilidad y alcance en `specs/007-Resenias/` (commits `dc0ecbb` → `4ef2de1`):**
   - El borrador inicial dejaba indefinidos los campos `Responsable`/`Revisor` en `spec.md` y ambiguo el módulo donde vivían `resetearDatosPrueba()` / `sembrarDatosPrueba()` en `plan.md` (`"src/inicializar.ts o src/services/* (según convenga)"`).
   - En la revisión (`4ef2de1`) se fijó `Responsable: Integrante 2`, `Revisor: Integrante 1` y se concretó `src/inicializar.ts` como único módulo para `resetearDatosPrueba()` y `sembrarDatosPrueba()`.

3. **Observación empírica y especificación de la Falla 29 en `specs/014-falla-29-batching/` (commits `5e4ffac` → `01170fa`):**
   - Al probar un arreglo JSON de 2 operaciones contra `POST /graphql` en `localhost` antes de corregir, Apollo devolvía HTTP `400` con el mensaje nativo en inglés `"Operation batching disabled."` (y en producción el formateador lo convertía en genérico), quedando un `TODO (Falla 29)` sin política declarada en `crearServidorApollo()`.
   - En `specs/014-falla-29-batching/` (`5e4ffac`) se especificó `CA-1` a `CA-3`: declarar explícitamente `allowBatchedHttpRequests: false` en `src/graphql/servidor.ts` (sin cambios en `schema.graphql`), interceptar el error nativo en `src/graphql/seguridad.ts` para responder `BAD_USER_INPUT` en castellano sin filtrar inglés interno tanto en producción como en desarrollo/test, y confirmar la no regresión en operaciones individuales.
   - Al completar la implementación y los tests, el commit `01170fa` documentó la Falla 29 en `SEGURIDAD-GRAPHQL.md`.

4. **Observación empírica previa y actualización de estado en `specs/015-falla-32-tamano-body-csrf-sesion/` (commits `f2a587b` → `7990459`):**
   - Antes de editar código, se verificó en `localhost` que `POST /graphql` aceptaba cuerpos mayores a 100 KB (`express.json({ limit: '1mb' })`) y no pasaba por `verificarCsrf`.
   - La spec fijó HTTP `413` (`PAYLOAD_TOO_LARGE`) para cuerpos > 100 KB, HTTP `403` (`CSRF_INVALID` / `CSRF_ORIGIN_INVALID`) para CSRF y renovación de token tras `login` (`anon` → `sid:<nuevo>`).
   - Al cerrar la verificación, el commit `7990459` actualizó el estado de `specs/015-falla-32-tamano-body-csrf-sesion/spec.md` a `Implementado` y documentó `GET /api/csrf-token` en `README.md`.

5. **Especificación de migración cliente y E2E en `specs/020-migracion-index-app-e2e/` (commit `177d491`):**
   - Alineó `src/public/index.html` y `src/public/js/app.js` con el contrato GraphQL ya existente (`DatosCatalogo`, `CrearPedido` con `NuevoPedidoInput`, `Resenas`, `CrearResena`) vía `window.OrigenGraphQL` sin modificar `schema.graphql`.
   - Definió `CA-1` a `CA-6` cubriendo DOM sin `innerHTML`, manejo de errores en castellano, carga ordenada de scripts sin JS inline y verificación E2E en `tests/e2e/cliente-pedido.spec.ts` comprobando ausencia de peticiones a endpoints REST legacy.
