# Plan técnico 008 — Sesión en GraphQL (`login`, `logout`, `yo`)

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/graphql/mappers/usuario.mapper.ts` — mapeo tipado entre `Rol` de BD (`'admin' | 'barista' | 'mozo' | 'cliente'`) y `Rol` GraphQL (`ADMIN | BARISTA | MOZO | CLIENTE`), más `mapearUsuarioGraphql()`.
- `src/graphql/resolvers/mutation.resolver.ts` — resolvers delgados de `Mutation.login` y `Mutation.logout` con validación Zod (`esquemaLogin`).
- `tests/resolvers/sesion.resolver.test.ts` — tests de resolvers con `server.executeOperation` cubriendo `CA-1`, `CA-2`, `CA-3`, `CA-4` y `CA-5`.
- `tests/integracion/sesion-graphql.test.ts` — tests HTTP con Supertest contra `POST /graphql` cubriendo el ciclo completo de cookie `sid` (`login` → `yo` → `logout` → `yo` con cookie vieja) para `CA-4` y `CA-5`.

### Archivos modificados
- `src/graphql/schema.graphql` — agregar `enum Rol`, `type Usuario`, `Query.yo` y `type Mutation` (`login`, `logout`).
- `src/graphql/generados/resolvers-types.ts` — regenerado con `npm run codegen`.
- `src/graphql/resolvers/query.resolver.ts` — agregar resolver `Query.yo`.
- `src/graphql/resolvers/index.ts` — registrar `mutationResolvers`.

## 2. Diseño detallado

### Validación con Zod (`esquemaLogin`)
```ts
const esquemaLogin = z.object({
  usuario: z
    .string()
    .trim()
    .min(1, 'El usuario es obligatorio.')
    .max(60, 'El usuario no puede superar los 60 caracteres.'),
  contrasena: z
    .string()
    .min(1, 'La contraseña es obligatoria.')
    .max(200, 'La contraseña no puede superar los 200 caracteres.'),
});
```

### Resolvers delgados
- **`Query.yo(_, _args, contexto)`:** si `contexto.usuario` es `null` devuelve `null`; si existe, devuelve `mapearUsuarioGraphql(contexto.usuario)`.
- **`Mutation.login(_, args, contexto)`:**
  1. Valida `args` con `validarConZod(esquemaLogin, args)`.
  2. Llama a `usuarios.autenticar(entrada.usuario, entrada.contrasena)`.
  3. Si devuelve `null`, lanza `errorNoAutenticado('Usuario o contraseña incorrectos.')`.
  4. Arma `usuarioSesion` (`id`, `username`, `rol`, `nombre`). Si existen `contexto.req` y `contexto.res`, invoca `crearSesion(contexto.req, contexto.res, usuarioSesion)`.
  5. Devuelve `mapearUsuarioGraphql(usuarioSesion)`.
- **`Mutation.logout(_, _args, contexto)`:**
  1. Si existe `contexto.req`, llama a `destruirSesion(contexto.req)`.
  2. Si existe `contexto.res`, llama a `contexto.res.clearCookie('sid', { path: '/' })`.
  3. Devuelve `true`.

### Reutilización de servicios y middleware del TP4
- No se duplica lógica de hashing ni manejo de sesiones: todo sigue en `src/services/usuarios.service.ts` y `src/middleware/sesion.ts`.

## 3. Riesgos de seguridad

- **Enumeración de usuarios (Falla 17):** mismo código `UNAUTHENTICATED` y mismo `message` para usuario inexistente y contraseña incorrecta.
- **SQLi en login (Falla 1):** `usuarios.autenticar` usa `$1` parametrizado.
- **Reuso de sesión tras logout (Falla 16):** `destruirSesion` borra la entrada en `sesiones` (server-side), verificado explícitamente en `CA-5` reenviando la cookie vieja.
- **Fuerza bruta con alias (Falla 26):** se aborda en su spec dedicada `fix/falla-26-alias`.
