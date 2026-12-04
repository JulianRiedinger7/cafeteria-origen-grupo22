# Spec NNN — <Nombre de la funcionalidad o falla>

- **Rama:** `feat/NNN-nombre` (o `fix/falla-XX-nombre`)
- **Responsable:** <Nombre del integrante>
- **Revisor:** <Nombre de otro integrante>
- **Estado:** Borrador | Aprobada | Implementada

## 1. Resumen y objetivo

Descripción breve de qué resuelve esta funcionalidad o qué vulnerabilidad previene (y cómo se observó en `localhost` si es una falla 25–32).

## 2. Fragmento de esquema SDL

```graphql
# Agregar o modificar aquí los types, inputs, enums, queries o mutations correspondientes.
```

## 3. Criterios de aceptación

Cada criterio se convierte en al menos un test cuyo nombre referencia el código `CA-X`.

- **CA-1:** Dado <contexto inicial>, cuando <acción/operación>, entonces <resultado esperado>.
- **CA-2:** Dado <contexto inicial>, cuando <acción inválida>, entonces devuelve error con `extensions.code = "BAD_USER_INPUT"` y mensaje claro en castellano.
- **CA-3:** Dado <usuario sin sesión o sin rol requerido>, cuando <operación>, entonces devuelve error con `extensions.code = "UNAUTHENTICATED"` o `"FORBIDDEN"`.

## 4. Casos de error

| Escenario | `extensions.code` | Mensaje esperado (castellano) |
|---|---|---|
| Entrada inválida | `BAD_USER_INPUT` | ... |
| Recurso inexistente | `NOT_FOUND` | ... |
| Sin sesión | `UNAUTHENTICATED` | ... |
| Rol insuficiente | `FORBIDDEN` | ... |

## 5. Seguridad y consideraciones

- Validaciones de entrada (Zod).
- Control de sesión/rol (incluyendo campos anidados si aplica).
- Consultas SQL parametrizadas / prevención N+1 / límites de seguridad.
