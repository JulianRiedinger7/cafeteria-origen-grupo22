# Spec 014 — Falla 29: Batching de operaciones sin límite explícito

- **Rama:** `fix/falla-29-batching`
- **Responsable:** Integrante 2
- **Revisor:** Integrante 1
- **Estado:** Implementado

## 1. Resumen y objetivo

Corregir la **Falla 29 de seguridad en GraphQL** (*Batching de operaciones sin límite / política no explícita*, OWASP API4:2023 Unrestricted Resource Consumption / A05:2021 Security Misconfiguration):

1. Configurar explícitamente `allowBatchedHttpRequests: false` en `crearServidorApollo()` (`src/graphql/servidor.ts`) para deshabilitar el batching HTTP de operaciones en un mismo `POST /graphql`.
2. Asegurar que cuando un cliente envíe un arreglo de operaciones, el servidor rechace la petición con `extensions.code = "BAD_USER_INPUT"` y un mensaje claro en castellano, sin exponer mensajes internos en inglés.
3. Mantener el funcionamiento normal de peticiones con una sola operación (body objeto).

### Observación previa en `localhost` (antes de corregir)

Se levantó el servidor actual en `localhost` y se envió un `POST /graphql` con body tipo arreglo (batch de 2 operaciones):

```json
[
  { "query": "query A { salud }" },
  { "query": "query B { salud }" }
]
```

- **Resultado observado:** HTTP `400` con `{"errors":[{"message":"Operation batching disabled.","extensions":{"code":"BAD_USER_INPUT"}}]}`.
- **En modo producción:** el `formatError` actual sanitiza el error a `"La consulta GraphQL no es válida."` (mensaje genérico), ocultando el detalle pero sin un mensaje específico/controlado para batching.
- **Problema:** la política de batching no está declarada explícitamente en `crearServidorApollo()` (existe un `TODO (Falla 29)`), por lo que queda dependiente del comportamiento por defecto de Apollo Server/`expressMiddleware` y el mensaje no es claro ni en castellano. La consigna exige batching deshabilitado (o máximo 5 operaciones por POST); se elige **deshabilitarlo explícitamente** por ser la defensa más simple y segura.

## 2. Fragmento de esquema SDL

Esta falla es de configuración del servidor GraphQL; **no agrega ni modifica tipos, queries ni mutations** en `src/graphql/schema.graphql`.

```graphql
# Sin cambios en src/graphql/schema.graphql.
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test en `tests/seguridad-graphql.test.ts` (ejecutado por `npm run test:seguridad`) cuyo nombre referencia el código `CA-X`.

- **CA-1 (Batch deshabilitado en producción con mensaje controlado):** Dado el endpoint `/graphql` en modo producción (`NODE_ENV=production` o `crearServidorApollo({ produccion: true })`), cuando un cliente envía un `POST /graphql` con body arreglo de 2 operaciones válidas (`[{query:"query A{salud}"},{query:"query B{__typename}"}]`) y `Apollo-Require-Preflight: true`, entonces responde HTTP `400` con `extensions.code = "BAD_USER_INPUT"` y el mensaje en castellano `"No se permite enviar múltiples operaciones GraphQL en una misma petición."`, sin exponer `"Operation batching disabled"` ni detalles internos en inglés.
- **CA-2 (Batch deshabilitado también en desarrollo/test):** Dado `crearServidorApollo({ produccion: false })` (o entorno de test por defecto), cuando un cliente envía un `POST /graphql` con body arreglo de 2 operaciones, entonces responde HTTP `400` con `extensions.code = "BAD_USER_INPUT"` y el mismo mensaje claro en castellano `"No se permite enviar múltiples operaciones GraphQL en una misma petición."`.
- **CA-3 (No regresión: operación única sigue funcionando):** Dado el endpoint `/graphql` con batching deshabilitado, cuando un cliente envía un `POST /graphql` con una sola operación (body objeto, no arreglo) como `query Salud { salud }`, entonces responde HTTP `200` con `{ data: { salud: "ok" } }` y sin `errors`.

## 4. Casos de error

| Escenario | HTTP / `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| Body arreglo con 2+ operaciones GraphQL en un mismo POST | `400` / `BAD_USER_INPUT` | `"No se permite enviar múltiples operaciones GraphQL en una misma petición."` |

## 5. Seguridad y consideraciones

- **Defensa en profundidad (Falla 29):** declarar explícitamente `allowBatchedHttpRequests: false` en `ApolloServer<ContextoGraphQL>`; no depender del default.
- **Consumo de recursos:** el batching permite multiplicar el costo de una sola petición HTTP (N operaciones por request), amplificando DoS y evadiendo rate limits por request (complementa Fallas 26/27/28).
- **Sin fuga de detalles internos:** mapear el error nativo de Apollo (`Operation batching disabled.`) a mensaje controlado en castellano en `formatearError()`/formateador de producción, igual que Falla 25/31.
- **Compatibilidad:** el frontend del proyecto envía una operación por petición (objeto JSON), por lo que no hay regresión funcional.
- **Alcance ético:** toda verificación se ejecuta exclusivamente contra `localhost` / instancias en memoria de test.
