# Especificaciones (Spec-Kit)

Este repositorio usa **Spec-Kit** como herramienta única de SDD (*Specification-Driven Development*).

Cada funcionalidad de la API GraphQL (las 10 funcionalidades) y cada falla nueva de seguridad (fallas 25 a 32) vive en su propia carpeta numerada:

```text
specs/
├── _plantilla/               # Plantilla base para copiar en cada nueva spec
│   ├── spec.md
│   ├── plan.md
│   └── tasks.md
├── 001-endpoint-graphql/
├── 002-catalogo-filtros/
├── ...
├── 011-falla-25-introspeccion/
└── ...
```

## Cómo empezar una funcionalidad nueva

1. Creá una rama desde `dev` (ej. `feat/002-catalogo-filtros` o `fix/falla-25-introspeccion`) e integrala con un PR hacia `dev`.
2. Copiá `specs/_plantilla/` a `specs/NNN-nombre/`.
3. Completá `spec.md`, `plan.md` y `tasks.md` (podés apoyarte en el agente de IA, revisando cada criterio).
4. Hacé el commit `spec: <funcionalidad>` y pedí revisión/aprobación de un compañero en el PR antes de implementar.
5. Escribí los tests referenciando cada `CA-X` → verificá que fallen → commit `test: <funcionalidad> (rojo)`.
6. Implementá el código mínimo hasta ponerlos en verde → corré `npm run codegen`, `npm run typecheck`, `npm test` → commit `feat: <funcionalidad> (verde)`.
7. Si hace falta limpiar código, commit `refactor: <funcionalidad>`.
