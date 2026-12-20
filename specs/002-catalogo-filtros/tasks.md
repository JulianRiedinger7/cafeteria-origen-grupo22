# Tareas 002 — Catálogo y filtros en GraphQL

> Orden obligatorio SDD → TDD incremental (baby steps):
> primero aprobar esta spec (`spec:`), luego repetir `test: ... CA-X (rojo)` → `feat: ... CA-X (verde)` por cada criterio.

- [x] **T0 (Spec):** Completar `specs/002-catalogo-filtros/{spec.md,plan.md,tasks.md}`, exportar sesión de especificación en `docs/sesiones/01-especificacion.md` → commit `spec: 002 catalogo y filtros` y pedir revisión a Integrante 1.
- [x] **Ciclo 1 (`CA-1` · `Query.productos` sin filtros y precio calculado):**
  - Test en rojo: `tests/resolvers/catalogo.resolver.test.ts` (`CA-1: lista los 20 productos activos con precio calculado y orden del catálogo`).
  - Implementación en verde: agregar `enum TipoProducto`, `type Producto`, `Query.productos` en `src/graphql/schema.graphql` + `npm run codegen` + `src/graphql/mappers/producto.mapper.ts` + `Query.productos` en `query.resolver.ts`.
- [x] **Ciclo 2 (`CA-2` · Filtro por `tipo`):**
  - Test en rojo: `tests/resolvers/catalogo.resolver.test.ts` (`CA-2: filtra productos por tipo ESPRESSO, FILTRADO y PASTELERIA`).
  - Implementación en verde: mapear argumento `tipo` con `tipoProductoGraphqlADb` hacia `catalogo.listar`.
- [x] **Ciclo 3 (`CA-3` · Filtros `variedad`, `q`, combinación y resistencia a SQLi):**
  - Test en rojo: `tests/resolvers/catalogo.resolver.test.ts` (`CA-3: filtra por variedad exacta, búsqueda q case-insensitive, combinación de filtros y payload SQLi seguro`).
  - Implementación en verde: pasar `variedad` y `q` validados hacia `catalogo.listar`.
- [x] **Ciclo 4 (`CA-4` · `Query.producto(id)` existente, inexistente e inactivo):**
  - Test en rojo: `tests/resolvers/catalogo.resolver.test.ts` (`CA-4: devuelve producto activo por id y NOT_FOUND para id inexistente o inactivo`).
  - Implementación en verde: agregar `producto(id: ID!): Producto!` en `schema.graphql` + `npm run codegen` + resolver `Query.producto` devolviendo `errorNoEncontrado('Producto no encontrado.')` cuando no exista o esté inactivo.
- [x] **Ciclo 5 (`CA-5` · Validaciones Zod y enum GraphQL con `BAD_USER_INPUT`):**
  - Test en rojo: `tests/resolvers/catalogo.resolver.test.ts` (`CA-5: rechaza id inválido, variedad/q vacíos o fuera de límite y enum tipo inválido con BAD_USER_INPUT`).
  - Implementación en verde: agregar `esquemaIdProducto` y `esquemaFiltrosCatalogo` con `validarConZod()` en `query.resolver.ts`.
- [x] **Ciclo 6 (`CA-6` · `Query.variedades` e integración HTTP):**
  - Test en rojo: `tests/resolvers/catalogo.resolver.test.ts` (`CA-6: devuelve variedades distintas ordenadas de productos activos`) + `tests/integracion/catalogo-graphql.test.ts` (`CA-1`..`CA-6` vía `POST /graphql`).
  - Implementación en verde: agregar `variedades: [String!]!` en `schema.graphql` + `npm run codegen` + `Query.variedades` en `query.resolver.ts` filtrando productos activos.
- [x] **Verificación final:** ejecutar `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad` y `npm run check:security` en verde; actualizar esta lista y abrir PR hacia `dev` sin squash.
