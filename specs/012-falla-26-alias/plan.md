# Plan técnico 012 — Falla 26: Abuso de alias y rate limit por intento de login

## 1. Archivos a crear o modificar

### Archivos nuevos
- `src/services/rate-limit-login.service.ts` — servicio en memoria con ventana deslizante de 15 minutos y tope de 5 intentos fallidos por clave (`cuenta:<usuarioNormalizado>` e `ip:<ip>`), exportando `VENTANA_LOGIN_MS`, `MAX_INTENTOS_FALLIDOS_LOGIN`, `estaBloqueadoLogin()`, `registrarIntentoFallidoLogin()` y `reiniciarRateLimitLogin()`.
- `tests/seguridad-graphql-login.test.ts` — suite aislada de fuerza bruta sobre `Mutation.login` (ejecutada por `npm run test:seguridad` vía `tests/seguridad*.test.ts`), cubriendo `CA-4` y `CA-5` (bloqueo por cuenta, *password spraying* por IP, ataque distribuido multi-IP, expiración de ventana y logins válidos sin bloqueo).

### Archivos modificados
- `src/graphql/seguridad.ts` — agregar `MAX_ALIAS_POR_OPERACION = 5`, `MAX_LOGIN_POR_OPERACION = 1`, `crearReglaLimiteAlias()` (con expansión de fragmentos nombrados e *inline* y protección ante ciclos) y registrarla en `obtenerReglasValidacion()`.
- `src/graphql/resolvers/mutation.resolver.ts` — en `Mutation.login`, extraer la IP real del cliente (`contexto.req?.ip || contexto.req?.socket?.remoteAddress`), verificar `estaBloqueadoLogin()` antes de llamar a `usuarios.autenticar()` (lanzando `errorDemasiadasPeticiones()` si está bloqueado) y llamar a `registrarIntentoFallidoLogin()` cuando las credenciales fallen.
- `tests/seguridad-graphql.test.ts` — agregar los tests de `CA-1`, `CA-2` y `CA-3` (límite de alias directo, en fragmentos repetidos/anidados y bloqueo de múltiples `login` por operación).
- `SEGURIDAD-GRAPHQL.md` — completar la sección de la **Falla 26**.

## 2. Diseño detallado

### Regla de validación `crearReglaLimiteAlias` (`src/graphql/seguridad.ts`)
- Recorre `contextoValidacion.getDocument().definitions` para indexar todos los `FragmentDefinitionNode` en un `Map<string, FragmentDefinitionNode>`.
- En el visitor `OperationDefinition(operacion)`:
  - Determina `esMutacion = operacion.operation === 'mutation'`.
  - Recorre recursivamente `operacion.selectionSet` con `contarEnSeleccion(seleccion, esRaizMutacion, pilaFragmentos)`:
    - Por cada `FIELD`: si tiene `nodo.alias`, suma 1 a `alias`; si `esRaizMutacion && nodo.name.value === 'login'`, suma 1 a `logins`; si tiene `selectionSet`, recurre con `esRaizMutacion = false`.
    - Por cada `INLINE_FRAGMENT`: recurre preservando `esRaizMutacion`.
    - Por cada `FRAGMENT_SPREAD`: si no está en `pilaFragmentos` (protección contra ciclos), copia `pilaFragmentos` agregando el fragmento y recurre preservando `esRaizMutacion` (así múltiples *spreads* hermanos del mismo fragmento suman cada ocurrencia).
  - Si `alias > maxAlias`, reporta `GraphQLError("La operación supera el máximo permitido de ${maxAlias} alias.")`.
  - Si `esMutacion && logins > maxLogin`, reporta `GraphQLError("Solo se permite un intento de inicio de sesión por operación.")`.
- `formatearError` ya normaliza `GRAPHQL_VALIDATION_FAILED` a `extensions: { code: 'BAD_USER_INPUT' }` conservando el mensaje claro en castellano.

### Servicio `src/services/rate-limit-login.service.ts`
- Estructura interna: `Map<string, number[]>` con marcas de tiempo (ms) de intentos fallidos recientes por clave.
- Claves evaluadas:
  - `cuenta:${usuario.trim().toLowerCase()}` (si `usuario` no está vacío).
  - `ip:${ip.trim()}` (si `ip` está presente).
- `purgarExpirados(clave, ahora)`: filtra marcas dentro de `[ahora - VENTANA_LOGIN_MS, ahora]`; si el arreglo queda vacío elimina la clave del `Map` para evitar crecimiento indefinido de memoria.
- `estaBloqueadoLogin({ ip, usuario, ahora = Date.now() })`: devuelve `true` si la clave de cuenta O la clave de IP tiene `>= MAX_INTENTOS_FALLIDOS_LOGIN` registros vigentes.
- `registrarIntentoFallidoLogin({ ip, usuario, ahora = Date.now() })`: agrega `ahora` a las claves vigentes de cuenta y de IP (si existe).
- `reiniciarRateLimitLogin()`: limpia el `Map` (para aislamiento limpio entre tests).

### Resolver `Mutation.login` (`src/graphql/resolvers/mutation.resolver.ts`)
1. Valida entrada con Zod (`esquemaLogin`).
2. Extrae IP de `contexto.req?.ip || contexto.req?.socket?.remoteAddress || undefined` (nunca lee `X-Forwarded-For` manualmente para evitar spoofing).
3. Consulta `estaBloqueadoLogin({ ip, usuario: entrada.usuario })`: si es `true`, lanza `errorDemasiadasPeticiones()` (`TOO_MANY_REQUESTS`) **sin** llamar a `usuarios.autenticar()` (ahorra trabajo de `bcrypt` y BD).
4. Llama a `usuarios.autenticar(entrada.usuario, entrada.contrasena)`.
5. Si devuelve `null`, registra el fallo con `registrarIntentoFallidoLogin({ ip, usuario: entrada.usuario })` y lanza `errorNoAutenticado('Usuario o contraseña incorrectos.')`.
6. Si autentica, crea la sesión y devuelve el usuario mapeado sin registrar fallo.

### Riesgos de seguridad cubiertos
- **Falla 26 (alias):** frena amplificación de consultas/mutaciones y multiplexación de `login` antes de la ejecución.
- **Falla 26 (rate limit por intento):** protege `Mutation.login` frente a fuerza bruta por cuenta (incluso distribuida multi-IP) y *password spraying* por IP.
- **Falla 12 / 17 TP4:** mantiene mensajes genéricos sin enumeración de usuarios y coherencia con la política de 5 intentos / 15 minutos del TP4.
