# Tareas 008 — Sesión en GraphQL (`login`, `logout`, `yo`)

> Orden obligatorio SDD → TDD incremental (baby steps):
> commit `spec:`, luego `test CA-X (rojo)` → `feat CA-X (verde)` por cada criterio.

- [ ] **T0 (Spec):** Redactar `specs/008-sesion-graphql/{spec.md,plan.md,tasks.md}` → commit `spec: 008 sesion graphql login logout y yo`.
- [ ] **Ciclo 1 (`CA-1` · `Query.yo`):**
  - Test en rojo: `tests/resolvers/sesion.resolver.test.ts` (`CA-1: yo anónimo y autenticado`).
  - Implementación en verde: `enum Rol`, `type Usuario`, `Query.yo` en `schema.graphql` + `npm run codegen` + `usuario.mapper.ts` + `Query.yo`.
- [ ] **Ciclo 2 (`CA-2` · Validación Zod en `login`):**
  - Test en rojo: `tests/resolvers/sesion.resolver.test.ts` (`CA-2: rechaza usuario o contrasena vacíos con BAD_USER_INPUT`).
  - Implementación en verde: `Mutation.login` en `schema.graphql` + `npm run codegen` + `mutation.resolver.ts` con `validarConZod(esquemaLogin, args)`.
- [ ] **Ciclo 3 (`CA-3` · Credenciales inválidas y SQLi sin enumeración):**
  - Test en rojo: `tests/resolvers/sesion.resolver.test.ts` (`CA-3: usuario inexistente, contraseña incorrecta y SQLi devuelven mismo error UNAUTHENTICATED`).
  - Implementación en verde: delegar en `usuarios.autenticar` dentro de `Mutation.login` y devolver `errorNoAutenticado('Usuario o contraseña incorrectos.')`.
- [ ] **Ciclo 4 (`CA-4` · `login` exitoso y cookie `sid` punta a punta en HTTP):**
  - Test en rojo: `tests/resolvers/sesion.resolver.test.ts` + `tests/integracion/sesion-graphql.test.ts` (`CA-4: login válido devuelve Usuario, setea cookie HttpOnly/SameSite y habilita Query yo`).
  - Implementación en verde: invocar `crearSesion(req, res, usuarioSesion)` en `Mutation.login` y devolver `mapearUsuarioGraphql`.
- [ ] **Ciclo 5 (`CA-5` · `logout` invalida sesión en servidor y limpia cookie):**
  - Test en rojo: `tests/resolvers/sesion.resolver.test.ts` + `tests/integracion/sesion-graphql.test.ts` (`CA-5: logout devuelve true, borra sesión server-side y deja yo en null incluso con cookie vieja`).
  - Implementación en verde: `logout: Boolean!` en `schema.graphql` + `npm run codegen` + `Mutation.logout` (`destruirSesion` + `clearCookie`).
- [ ] **Verificación final:** `npm run codegen`, `npm run typecheck`, `npm test`, `npm run test:seguridad` y `npm run check:security` en verde.
