# Spec 002 — Catálogo y filtros en GraphQL

- **Rama:** `Feat/Catalogos-filtros-ML` (convención sugerida: `feat/002-catalogo-filtros`)
- **Responsable:** Integrante 2
- **Revisor:** Integrante 1
- **Estado:** Implementado

## 1. Resumen y objetivo

Exponer el catálogo de la cafetería a través de GraphQL mediante las queries públicas `productos`, `producto` y `variedades` (Funcionalidad 2 del TP Final), reemplazando progresivamente a `GET /api/productos`, `GET /api/productos/variedades` y `GET /api/productos/:id`.

Los resolvers deben ser delgados: validan las entradas con **Zod**, delegan la lógica de consulta en `src/services/catalogo.service.ts` (SQL parametrizado) y reutilizan el cálculo de precio de `calcularPrecio()` en `src/catalogo.ts` (coordinado con la Funcionalidad 3). Las rutas REST actuales se mantienen operativas temporalmente hasta completar la migración del frontend (`index.html`/`app.js`, `admin.js`) para no romper la suite heredada del TP4.

## 2. Fragmento de esquema SDL

Se integra en `src/graphql/schema.graphql` (dentro de `type Query` y como tipos/enums del dominio):

```graphql
enum TipoProducto {
  ESPRESSO
  FILTRADO
  PASTELERIA
}

type Producto {
  id: ID!
  nombre: String!
  tipo: TipoProducto!
  variedad: String
  tamano: String
  gramos: Int
  precioBase: Int!
  precioPorGramo: Int!
  precio: Int!
  descripcion: String!
  activo: Boolean!
}

# Integrado en type Query
extend type Query {
  """Lista productos activos del catálogo aplicando filtros opcionales."""
  productos(tipo: TipoProducto, variedad: String, q: String): [Producto!]!

  """Obtiene un producto activo del catálogo por su identificador."""
  producto(id: ID!): Producto!

  """Lista las variedades (orígenes) disponibles ordenadas alfabéticamente."""
  variedades: [String!]!
}
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (`Query.productos` sin filtros):**
  - Dado el catálogo sembrado (20 productos activos + eventuales productos inactivos), cuando se ejecuta `query Catalogo { productos { id nombre tipo variedad tamano gramos precioBase precioPorGramo precio descripcion activo } }` sin argumentos, entonces devuelve exactamente los productos con `activo = true`, ordenados por `tipo, variedad NULLS FIRST, id`, con `precio = gramos * precioPorGramo + precioBase` calculado por `calcularPrecio()`.
- **CA-2 (`Query.productos` filtrado por `tipo`):**
  - Dado el catálogo sembrado, cuando se consulta `productos(tipo: ESPRESSO)` (o `FILTRADO` / `PASTELERIA`), entonces devuelve únicamente los productos activos de ese tipo (9 espressos, 9 filtrados o 2 de pastelería).
- **CA-3 (`Query.productos` filtrado por `variedad`, búsqueda `q` y combinación de filtros):**
  - Dado el catálogo sembrado, cuando se consulta `productos(variedad: "Colombia")`, entonces devuelve los productos activos de esa variedad exacta (6 productos).
  - Cuando se consulta `productos(q: "avellana")` (o en mayúsculas/minúsculas mixtas), entonces filtra por coincidencia parcial case-insensitive (`ILIKE`) en `nombre` o `descripcion`.
  - Cuando se combinan `tipo`, `variedad` y `q`, entonces se aplican todos los filtros en conjunto; y si se envía un payload de inyección SQL en `q` o `variedad` (ej. `"' OR '1'='1"`), la consulta parametrizada lo trata como texto literal y devuelve `[]` sin exponer datos ni fallar.
- **CA-4 (`Query.producto(id)` existente, inexistente e inactivo):**
  - Dado un producto activo con `id` existente, cuando se consulta `producto(id: "<id>")`, entonces devuelve el `Producto` completo con su `precio` calculado.
  - Dado un `id` entero positivo inexistente (ej. `"99999"`) o correspondiente a un producto inactivo (`activo = false`), cuando se consulta `producto(id)`, entonces responde con `extensions.code = "NOT_FOUND"` y mensaje `"Producto no encontrado."`.
- **CA-5 (Validación de argumentos y rechazo con `BAD_USER_INPUT`):**
  - Dado un `id` inválido en `producto(id)` (no entero, `"0"`, negativo o texto como `"abc"`), cuando se consulta, entonces Zod rechaza la entrada con `extensions.code = "BAD_USER_INPUT"` y mensaje `"El id del producto debe ser un número entero positivo."`.
  - Dado un filtro `variedad` o `q` presente pero vacío/solo espacios (`""`, `"   "`) o que supera su longitud máxima (`variedad` > 60 caracteres, `q` > 100 caracteres), cuando se consulta `productos`, entonces Zod rechaza la entrada con `extensions.code = "BAD_USER_INPUT"` y mensaje claro en castellano.
  - Dado un valor inválido para el enum `tipo` (ej. `tipo: CAFE`), cuando se consulta `productos`, entonces la validación del esquema GraphQL rechaza la operación con `extensions.code = "BAD_USER_INPUT"` sin ejecutar el resolver.
- **CA-6 (`Query.variedades`):**
  - Dado el catálogo sembrado, cuando se consulta `query Variedades { variedades }`, entonces devuelve la lista de variedades distintas no nulas de productos activos ordenadas alfabéticamente (`["Brasil", "Colombia", "Etiopía"]`).

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| `id` no es entero positivo en `producto(id)` | `BAD_USER_INPUT` | `"El id del producto debe ser un número entero positivo."` |
| `variedad` vacía (solo espacios) cuando se envía | `BAD_USER_INPUT` | `"El filtro de variedad no puede estar vacío."` |
| `variedad` supera 60 caracteres | `BAD_USER_INPUT` | `"El filtro de variedad no puede superar los 60 caracteres."` |
| `q` vacío (solo espacios) cuando se envía | `BAD_USER_INPUT` | `"El término de búsqueda no puede estar vacío."` |
| `q` supera 100 caracteres | `BAD_USER_INPUT` | `"El término de búsqueda no puede superar los 100 caracteres."` |
| Valor inválido para `enum TipoProducto` | `BAD_USER_INPUT` | Error de validación GraphQL (sanitizado en producción por Falla 31) |
| Producto inexistente o inactivo en `producto(id)` | `NOT_FOUND` | `"Producto no encontrado."` |

## 5. Seguridad y consideraciones

- **Acceso público de solo lectura:** `productos`, `producto` y `variedades` son queries públicas del menú (no requieren sesión ni rol), pero exponen exclusivamente productos activos (`activo = true`) sin revelar información interna.
- **Validación estricta con Zod:** toda entrada recibida en resolvers se valida con `validarConZod()` antes de consultar la base de datos (`id` entero positivo, `trim`, longitudes máximas y rechazo de strings vacíos explícitos).
- **Prevención de inyección SQL (Falla 2 del TP4):** `src/services/catalogo.service.ts` utiliza únicamente consultas SQL parametrizadas (`$1, $2, ...`), nunca interpolación de cadenas.
- **Prevención de XSS reflejado (Falla 5 del TP4):** las respuestas GraphQL no devuelven eco HTML de los filtros ni reflejan entradas inválidas en mensajes de error.
- **Sin `any` en TypeScript:** tipos generados desde `schema.graphql` mediante `npm run codegen` y mapeados explícitamente en `src/graphql/mappers/producto.mapper.ts`.
