# Plan técnico 007 — Reseñas (GraphQL) y utilidades de test

## 1. Archivos a crear o modificar

- `src/graphql/schema.graphql` — agregar `type Resena`, `Query.resenias`, `Mutation.crearResena`, `Mutation.eliminarResena` y (condicionado a test) `resetear`/`sembrar`.
- `src/graphql/generados/resolvers-types.ts` — regenerar con `npm run codegen`.
- `src/graphql/resolvers/query.resolver.ts` — resolver `resenias`.
- `src/graphql/resolvers/mutation.resolver.ts` — resolvers `crearResena`, `eliminarResena`, `resetear`, `sembrar` (test-only).
- `src/graphql/mappers/resena.mapper.ts` (nuevo) — mapear fila `Comentario` DB -> `Resena` GraphQL (fechas a ISO string, ids string).
- `src/services/comentarios.service.ts` — reutilizar; ajustar tipos/validaciones mínimas si hace falta (sin romper REST).
- `src/inicializar.ts` o `src/services/*` (según convenga) — helper `resetearDatosPrueba()` / `sembrarDatosPrueba()` usado por mutaciones test-only.
- `src/graphql/seguridad.ts` / helpers existentes — `validarConZod`, `exigirRol`.
- Tests: `tests/resolvers/resenias.resolver.test.ts` (nuevo), opcional integración HTTP GraphQL.

## 2. Diseño detallado

### Validación (Zod, en resolver)
- `crearResena`: `autor` string trim min 2 max 40; `texto` string trim min 3 max 280; `calificacion` number int min 1 max 5.
- `eliminarResena`: `id` entero positivo (reutilizar patrón de `esquemaIdEnteroPositivo`).

### Resolvers
- `Query.resenias`: público, delega en `comentarios.listar()`, mapea con `mapearResenaGraphql`.
- `Mutation.crearResena`: valida Zod, delega en `comentarios.crear()`, mapea resultado.
- `Mutation.eliminarResena`: `exigirRol(contexto, ['admin'])`, valida id, delega en `comentarios.eliminar()`, si null => `NOT_FOUND`.
- `Mutation.resetear`/`sembrar`: solo disponibles en `NODE_ENV=test`; ejecutan limpieza/seed determinista. En producción no se exponen.

### Servicio/DB
- SQL parametrizado existente. `listar` orden `id DESC`. `eliminar` retorna fila eliminada o null.
- `resetear`: truncar tablas de negocio relevantes (ej. pedido_items, pedidos, comentarios, etc.) y/o reiniciar estado necesario sin tocar esquema; respetar FKs.
- `sembrar`: invocar inicialización determinista (catalogo/usuarios/mesas) idempotente.

### Riesgos de seguridad
- Falla 6 (XSS almacenado): salida como datos; frontend no usa innerHTML.
- Falla 30 (auth por resolver): `eliminarResena` chequea ADMIN.
- SQLi: parametrizado.
- Exposición de utilidades test: `resetear/sembrar` condicionadas a `NODE_ENV=test`.

## 3. Verificación

- `npm run codegen`
- `npm run typecheck`
- `npm test`
- `npm run test:seguridad`
- `npm run check:security`
