# Plan técnico 002 — Catálogo y filtros en GraphQL

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/graphql/mappers/producto.mapper.ts` — mapeo tipado entre `TipoProducto` de BD (`'espresso' | 'filtrado' | 'pasteleria'`) y `TipoProducto` GraphQL (`ESPRESSO | FILTRADO | PASTELERIA`), más `mapearProductoGraphql(producto: ProductoConPrecio)`.
- `tests/resolvers/catalogo.resolver.test.ts` — tests de resolvers con `server.executeOperation` cubriendo `CA-1` a `CA-6` (caso feliz, filtros combinados, SQLi literal, `NOT_FOUND` y `BAD_USER_INPUT`).
- `tests/integracion/catalogo-graphql.test.ts` — test de integración HTTP vía `POST /graphql` con Supertest verificando serialización JSON, cálculo de precios y códigos de error.

### Archivos modificados
- `src/graphql/schema.graphql` — agregar `enum TipoProducto`, `type Producto` y las queries `productos`, `producto` y `variedades` dentro de `type Query`.
- `src/graphql/generados/resolvers-types.ts` — regenerado automáticamente con `npm run codegen`.
- `src/graphql/resolvers/query.resolver.ts` — agregar los resolvers delgados `productos`, `producto` y `variedades` con validación Zod.
- `src/services/catalogo.service.ts` — revisar `obtener(id)` / `variedades()` para asegurar filtro `activo = true` en consultas públicas del catálogo (o agregar `obtenerActivo(id)` si el admin necesita leer inactivos en `009`/`CRUD`).

## 2. Diseño detallado

### Validaciones con Zod (en `src/graphql/resolvers/query.resolver.ts`)
- **`esquemaFiltrosCatalogo`:**
  - `tipo`: opcional/nullable (`z.nativeEnum(TipoProductoGraphql).nullish()` o mapeado luego con `tipoProductoGraphqlADb`).
  - `variedad`: `z.string().trim().min(1, 'El filtro de variedad no puede estar vacío.').max(60, 'El filtro de variedad no puede superar los 60 caracteres.').nullish()`.
  - `q`: `z.string().trim().min(1, 'El término de búsqueda no puede estar vacío.').max(100, 'El término de búsqueda no puede superar los 100 caracteres.').nullish()`.
- **`esquemaIdProducto`:**
  - `id`: `z.string().trim().regex(/^[1-9]\d*$/, 'El id del producto debe ser un número entero positivo.').transform((v) => Number(v))`.

### Resolvers delgados
- **`Query.productos(_parent, args)`:**
  1. Valida `args` con `validarConZod(esquemaFiltrosCatalogo, args)`.
  2. Convierte `tipo` usando `tipoProductoGraphqlADb` si está definido.
  3. Llama a `catalogo.listar({ tipo, variedad: entrada.variedad ?? undefined, q: entrada.q ?? undefined })`.
  4. Mapea cada fila con `mapearProductoGraphql`.
- **`Query.producto(_parent, args)`:**
  1. Valida `{ id }` con `validarConZod(esquemaIdProducto, args)`.
  2. Consulta el producto activo en `catalogo.service.ts`; si es `null` o `activo === false`, lanza `errorNoEncontrado('Producto no encontrado.')`.
  3. Devuelve `mapearProductoGraphql(producto)`.
- **`Query.variedades()`:**
  1. Delega en `catalogo.variedades()` (filtrando `activo = true AND variedad IS NOT NULL ORDER BY variedad`).

### Mapper (`src/graphql/mappers/producto.mapper.ts`)
- Convierte `precio_base` y `precio_por_gramo` (`number | string` proveniente de `NUMERIC(10, 2)`) mediante `Math.round(Number(...))` y expone `precio: Math.round(producto.precio)`.
- Garantiza `descripcion: producto.descripcion ?? ''`.

### Servicios y base de datos
- Se reutiliza íntegramente `src/services/catalogo.service.ts` y `calcularPrecio()` de `src/catalogo.ts`, manteniendo las consultas SQL parametrizadas (`$1, $2, ...`) y sin tocar las rutas REST hasta la migración de frontend.

## 3. Riesgos de seguridad

- **Inyección SQL (Falla 2 TP4):** cubierta por consultas parametrizadas (`$1, $2, ...`) en `catalogo.service.ts` + validación de tipo/longitud con Zod en el resolver.
- **XSS reflejado (Falla 5 TP4):** GraphQL no hace eco de parámetros de búsqueda ni refleja entrada del usuario en errores.
- **Exposición de productos dados de baja:** se filtra `activo = true` tanto en `productos` como en `producto(id)` y `variedades`.
- **Filtración de detalles de esquema (Falla 31):** errores inválidos en enum `TipoProducto` quedan cubiertos por el `formatError` ya existente en `src/graphql/seguridad.ts`.
