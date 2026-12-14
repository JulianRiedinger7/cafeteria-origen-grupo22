# Plan técnico NNN — <Nombre de la funcionalidad o falla>

## 1. Archivos a crear o modificar

- **Esquema SDL:** `src/graphql/schema.graphql` (+ regenerar tipos con `npm run codegen`).
- **Resolvers:** `src/graphql/resolvers/<tipo>.resolver.ts`
- **Servicios / Dominio:** `src/services/<servicio>.service.ts` (reutilizando lógica existente).
- **Loaders (si aplica):** `src/graphql/loaders.ts`
- **Validaciones Zod:** `src/graphql/validacion/<modulo>.schema.ts` (o en el resolver).
- **Seguridad (si aplica):** `src/graphql/seguridad.ts`
- **Frontend (si aplica):** `src/public/js/...`

## 2. Diseño detallado

### Resolvers
- Qué valida con Zod.
- Qué rol/sesión verifica (`exigirSesion` / `exigirRol`).
- A qué función de `src/services/` delega.

### Servicios y base de datos
- Consultas SQL parametrizadas (`$1, $2, ...`) y manejo de casos borde.

### DataLoaders (si aplica)
- Clave de batching y consulta SQL agrupada (`WHERE id = ANY($1)`).

### Riesgos de seguridad
- Qué fallas del TP4 (1–24) o nuevas (25–32) tocan esta funcionalidad y cómo quedan cubiertas.
