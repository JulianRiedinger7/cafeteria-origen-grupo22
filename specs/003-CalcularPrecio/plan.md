# Plan técnico 003 — Calcular precio de producto

## 1. Archivos a crear o modificar

- **Dominio (existente, sin cambio esperado):** `src/catalogo.ts` — `calcularPrecio()` ya implementa la regla; solo se ajusta si un test rojo demuestra un caso borde no cubierto.
- **Tipos (existente):** `src/tipos.ts` — reutilizar `Numerico`/tipos de producto; sin `any`.
- **Tests unitarios (nuevo):** `tests/unit/calcular-precio.test.ts` — cubre CA-1..CA-4 con TDD incremental.
- **Sin cambios de esquema:** no se modifica `src/graphql/schema.graphql` ni se requiere `npm run codegen`.
- **Referencia de consistencia:** `tests/resolvers/catalogo.resolver.test.ts` y `tests/integracion/catalogo-graphql.test.ts` (002) ya verifican `precio` en GraphQL (CA-5 de trazabilidad).

## 2. Diseño detallado

### Función de dominio
- `calcularPrecio(producto: { gramos: number | null; precio_por_gramo: Numerico; precio_base: Numerico }): number`
- Fórmula: `gramos * precioPorGramo + precioBase`.
- Normalización: `Number(... || 0)` para tolerar `null/undefined` y `NUMERIC` string de PostgreSQL.
- Resultado: entero en pesos (number).

### Casos cubiertos por tests
- CA-1: cafés espresso/filtrado con gramaje y precio por gramo (tabla de consigna).
- CA-2: pastelería (`gramos = null`, `precio_por_gramo = 0`) devuelve `precio_base`.
- CA-3: `precio_base`/`precio_por_gramo` como strings numéricos (NUMERIC) no concatenan.
- CA-4: nulos/undefined no producen `NaN`/`Infinity`.

### Riesgos / seguridad
- No hay entrada GraphQL nueva ni SQL; riesgo principal es error de cálculo que afecte totales (impacta pedidos). Se mitiga con tests unitarios y reutilización de una sola función.
- No confiar en precio del cliente (la función se usa del lado servidor).

## 3. Verificación

- `npm test` (incluye nuevo unit test).
- `npm run typecheck`.
- `npm run test:seguridad` / `npm run check:security` (sin regresiones; no toca superficie de seguridad).
