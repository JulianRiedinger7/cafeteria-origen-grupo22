# Plan técnico 018 — Falla 30: Autorización por campo en `Mesa.pedidos`

## 1. Archivos a crear o modificar

### Archivos modificados
- `src/graphql/resolvers/mesa.resolver.ts`: invocar `exigirRol(contexto, ['barista', 'mozo', 'admin'])` como primera línea dentro de `Mesa.pedidos`.
- `tests/seguridad-graphql.test.ts`: agregar bloque `Falla 30` cubriendo `CA-1`, `CA-2` y `CA-3` (anónimo, `cliente`, `barista` y no regresión de `pedido { mesa { id numero } }`).
- `SEGURIDAD-GRAPHQL.md`: completar `## Falla 30 — Autorización por campo ausente`.

## 2. Riesgos de seguridad

- **Evasión vía relaciones bidireccionales:** al proteger `Mesa.pedidos` directamente en su resolver de campo, cualquier camino del grafo (`Query.pedido → mesa → pedidos`, `Mutation.crearPedido → mesa → pedidos`, etc.) queda cubierto de forma uniforme.
