# Spec 003 — Calcular precio de producto

- **Rama:** `feat/003-calcular-precio`
- **Responsable:** Integrante 2
- **Revisor:** Integrante 1
- **Estado:** Borrador

## 1. Resumen y objetivo

Formalizar y asegurar la regla de negocio de cálculo de precio de la cafetería (Funcionalidad 3 del TP Final), centralizada en `calcularPrecio()` (`src/catalogo.ts`) y reutilizada por el catálogo/GraphQL.

Regla (consigna): `precio = gramos * precioPorGramo + precioBase`.
- Espresso: `precioBase = 2500`; tamaños Pocillo 18g / Mediano 27g / Taza grande 36g.
- Filtrado: `precioBase = 3200`; tamaños Pocillo 6g / Mediano 15g / Taza grande 25g.
- Precio por gramo por origen: Brasil 140 / Colombia 180 / Etiopía 240.
- Pastelería: precio fijo (`precioBase`, sin gramos ni precio por gramo).

No se expone una mutation/query nueva: el precio se entrega en `Producto.precio` (definido en `002-catalogo-filtros`) y será la base para el total de pedidos (funcionalidad posterior).

## 2. Fragmento de esquema SDL

Sin cambios al esquema SDL. Se reutiliza el campo existente:

```graphql
type Producto {
  # ...campos existentes (spec 002)
  precioBase: Int!
  precioPorGramo: Int!
  precio: Int! # calculado por la regla de negocio (no persistido como fuente de verdad)
}
```

No requiere `npm run codegen` salvo que se modifique `schema.graphql` (no previsto).

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1 (café espresso/filtrado):** Dado un producto de café con `gramos`, `precio_por_gramo` y `precio_base` válidos, cuando se calcula el precio, entonces devuelve `gramos * precio_por_gramo + precio_base` (ej.: Espresso Pocillo Brasil 18*140+2500=5020; Filtrado Taza grande Etiopía 25*240+3200=9200).
- **CA-2 (pastelería/precio fijo):** Dado un producto con `gramos = null` y `precio_por_gramo = 0`, cuando se calcula el precio, entonces devuelve `precio_base` (ej.: Muffin 2500; Torta selva negra 4200).
- **CA-3 (valores numéricos como string/NUMERIC):** Dado un producto cuyos `precio_base`/`precio_por_gramo` llegan como string numérico (como retorna PostgreSQL `NUMERIC`), cuando se calcula el precio, entonces el resultado es un `number` entero correcto (sin concatenación de strings).
- **CA-4 (valores nulos/ausentes en cálculo):** Dado un producto con `gramos`, `precio_por_gramo` o `precio_base` nulos/indefinidos, cuando se calcula el precio, entonces los trata como `0` y devuelve un `number` finito (no `NaN`, no `Infinity`).
- **CA-5 (consistencia con catálogo GraphQL):** Dado el catálogo sembrado, cuando se consultan productos por GraphQL, entonces el campo `precio` coincide con `calcularPrecio()` para cada producto (consistencia ya cubierta por 002; se referencia, no se duplica lógica).

## 4. Casos de error

Esta funcionalidad no expone entrada GraphQL nueva; la validación de entradas de producto corresponde al CRUD/admin (funcionalidades posteriores). Casos borde internos:

| Escenario | Comportamiento esperado |
|---|---|
| `gramos = null` (pastelería) | Se calcula como 0; precio = `precio_base`. |
| `precio_por_gramo`/`precio_base` como string NUMERIC | Se convierte con `Number()`; resultado numérico correcto. |
| Valores nulos/undefined en campos numéricos | Se normalizan a 0; no se produce `NaN`. |

No aplica `BAD_USER_INPUT`/`NOT_FOUND` propios (no hay resolver nuevo).

## 5. Seguridad y consideraciones

- **Fuente de verdad única:** el precio se calcula en servidor (`calcularPrecio`), nunca se confía en un precio enviado por el cliente.
- **Sin SQL/entrada externa directa:** función pura de dominio; no recibe input de usuario sin pasar por validaciones de capas superiores.
- **Tipos estrictos:** sin `any`; usar `Numerico`/tipos existentes de `src/tipos.ts`.
- **Coordinación con 002/004:** 002 ya expone `precio` calculado en GraphQL; 004 (pedidos) deberá reutilizar `calcularPrecio()` para totales, evitando duplicar la fórmula.
