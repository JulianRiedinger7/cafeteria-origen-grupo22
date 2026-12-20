# ☕ Cafetería Origen — TP Final (GraphQL · Seguridad · SDD + TDD)

> Sitio web + API de una cafetería de especialidad (**Programación IV · UTN FRBB**),
> migrada de REST (TP4) a **GraphQL con Apollo Server 4** bajo metodología
> **Spec-Driven Development (`specs/`) + TDD incremental** y endurecida contra
> vulnerabilidades OWASP Top 10 y fallas específicas de GraphQL.
>
> 🎥 **Video de presentación (Google Drive):** [Ver `video-tp-graphql.mp4`](https://drive.google.com/file/d/1IAaYoZ3DnvsQSpVnRX4RPQiAKL2b0fs-/view)

El sitio público (`index.html` / `app.js`), la cola de la barra (`barra.html` / `barra.js`) y el panel de administración (`admin.html` / `admin.js`)
operan sobre `POST /graphql` a través del cliente compartido [`src/public/js/graphql.js`](src/public/js/graphql.js),
conservando [`POST /api/admin/imagenes`](src/routes/imagenes.routes.ts) para subida de archivos binarios,
[`GET /api/salud`](src/app.ts) como healthcheck y [`GET /api/csrf-token`](src/app.ts) para emitir el token anti-CSRF.

---

## 1. Levantar el proyecto y verificar

### Ejecución local sin Docker (tests y desarrollo)

En `NODE_ENV=test`, la base de datos corre en memoria con **PGlite** (`src/db.ts`), por lo que los tests unitarios, de resolvers, integración y seguridad corren sin necesitar Docker:

```bash
npm ci
npm run codegen           # regenera src/graphql/generados/resolvers-types.ts desde schema.graphql
npm run typecheck         # verificación TypeScript estricta (tsc --noEmit)
npm test                  # suite funcional, resolvers, unitarios e integración (Vitest + PGlite)
npm run test:seguridad    # batería de seguridad TP4 + GraphQL (Fallas 1–32)
npm run check:security    # análisis estático del checklist de seguridad (49/49 controles críticos)
```

Para correr la suite End-to-End con Playwright (la primera vez requiere instalar Chromium):

```bash
npx playwright install chromium
npm run test:e2e
```

`playwright.config.ts` levanta automáticamente el servidor en `http://127.0.0.1:3099` (`E2E_PORT`) con `NODE_ENV=test` si no se define `E2E_BASE_URL`.

### Levantar con Docker Compose (PostgreSQL 16 + Express/Apollo)

Requisitos: **Docker Desktop** (o Docker Engine + Compose v2).

```bash
docker compose up -d --build
```

| Qué | Dónde |
|---|---|
| Sitio web | http://localhost:8080 |
| Cola de la barra | http://localhost:8080/barra.html |
| Panel de administración | http://localhost:8080/admin.html |
| Endpoint GraphQL | http://localhost:8080/graphql (`POST /graphql`) |
| Healthcheck | http://localhost:8080/api/salud |
| Token anti-CSRF | http://localhost:8080/api/csrf-token |

> **Si el puerto 8080 está ocupado:** definí `export APP_PORT=8090` (Linux/macOS) o `$env:APP_PORT=8090` (PowerShell) antes de `docker compose up -d`.

Comandos útiles de Docker:

```bash
docker compose ps              # estado de los contenedores
docker compose logs -f app     # logs de la aplicación
docker compose restart app     # reiniciar tras editar código
docker compose down            # bajar los contenedores
docker compose down -v         # bajar TODO y borrar el volumen de PostgreSQL
```

---

## 2. Usuarios y credenciales de prueba

En desarrollo/test (`NODE_ENV !== 'production'`), `src/inicializar.ts` siembra los usuarios iniciales (`admin`, `valentina`, `barista`, `mozo`, `cliente`) tomando sus contraseñas de variables de entorno (`ADMIN_PASSWORD`, `VALENTINA_PASSWORD`, `BARISTA_PASSWORD`, `MOZO_PASSWORD`, `CLIENTE_PASSWORD`) o generando claves aleatorias en desarrollo si no están definidas, siempre almacenadas con hash **bcrypt**.

> **¿Cómo ver las contraseñas autogeneradas para ingresar al panel (`/admin.html`) o a la barra (`/barra.html`)?**
> Al levantar con Docker Compose sin definir las variables `*_PASSWORD`, la aplicación imprime las claves temporales de cada usuario al inicializarse. Podés consultarlas ejecutando:
>
> ```bash
> docker compose logs app
> ```
>
> *(Buscá las líneas `[init] Usuario "<usuario>" creado con clave temporal: ...`. Si recreás el volumen con `docker compose down -v`, se generan claves nuevas al volver a levantar.)*

| Usuario | Rol | Uso |
|---|---|---|
| `admin` | `ADMIN` | Administración general (usuarios, reportes, conectividad) |
| `valentina` | `ADMIN` | Dueña del negocio |
| `barista` | `BARISTA` | Usuario operativo no administrador |
| `mozo` | `MOZO` | Personal de sala |
| `cliente` | `CLIENTE` | Pruebas de control de acceso / autorización |

---

## 3. Estructura del proyecto

```text
cafeteria-origen-grupo22/
├── AGENTS.md                        # Reglas obligatorias de arquitectura, SDD, TDD y seguridad
├── CLAUDE.md                        # Instrucciones para agentes
├── docker-compose.yml               # PostgreSQL 16 + app Node.js
├── Dockerfile
├── codegen.ts                       # Configuración de GraphQL Code Generator
├── playwright.config.ts             # Configuración E2E (Chromium + webServer en :3099)
├── vitest.config.mts                # Tests funcionales, resolvers e integración
├── vitest.seguridad.config.mts      # Batería de seguridad (ejecución secuencial)
├── docs/
│   ├── GUIA-EQUIPO.md               # Guía de trabajo paralelo, SDD/TDD y reparto
│   └── sesiones/                    # Sesiones exportadas de trabajo con agentes de IA
├── specs/                           # Especificaciones Spec-Kit (spec.md, plan.md, tasks.md)
├── src/
│   ├── server.ts                    # Arranque HTTP (Express + Apollo + carga inicial)
│   ├── app.ts                       # Middlewares (helmet, límites JSON, CSRF), GraphQL y rutas
│   ├── config.ts                    # Variables de entorno y configuración
│   ├── db.ts                        # Pool PostgreSQL y PGlite en memoria para NODE_ENV=test
│   ├── catalogo.ts                  # Catálogo base y calcularPrecio()
│   ├── inicializar.ts               # Carga inicial + resetearDatosPrueba() / sembrarDatosPrueba()
│   ├── tipos.ts                     # Tipos de dominio y sesión
│   ├── graphql/
│   │   ├── schema.graphql           # Única fuente de verdad (SDL)
│   │   ├── generados/               # Tipos generados por npm run codegen
│   │   ├── contexto.ts              # Sesión (cookie sid), req y DataLoaders por petición
│   │   ├── loaders.ts               # DataLoaders por request
│   │   ├── seguridad.ts             # Límites GraphQL, validación Zod, errores y sanitización
│   │   ├── servidor.ts              # Fábrica de ApolloServer<ContextoGraphQL>
│   │   ├── mappers/                 # Mappers DB → tipos GraphQL
│   │   └── resolvers/               # Resolvers delgados por tipo (query, mutation, pedido, mesa, itemPedido)
│   ├── middleware/                  # Sesión, auth, CSRF y errores
│   ├── services/                    # Lógica de negocio y SQL parametrizado ($1, $2, ...)
│   ├── routes/                      # GET /api/salud, POST /api/admin/imagenes y rutas legacy TP4
│   └── public/                      # Sitio web (index.html, barra.html, admin.html, js/graphql.js, app.js, barra.js, admin.js)
├── tests/                           # Unitarios, resolvers, integración, seguridad y E2E
└── scripts/check-security.ts        # Checklist estático de seguridad
```

---

## 4. API GraphQL (`POST /graphql`) y rutas HTTP

La única fuente de verdad del contrato es [`src/graphql/schema.graphql`](src/graphql/schema.graphql). Todas las peticiones del frontend utilizan operaciones nombradas con variables y envían `X-CSRF-Token` y `Apollo-Require-Preflight: true`.

### Operaciones `Query`

| Operación | Acceso | Descripción |
|---|---|---|
| `salud: String!` | Público | Verifica que el endpoint GraphQL esté operativo (`"ok"`). |
| `productos(tipo: TipoProducto, variedad: String, q: String): [Producto!]!` | Público | Lista los 20 productos activos con filtros y `precio` calculado. |
| `producto(id: ID!): Producto!` | Público | Obtiene un producto activo por `id` (`NOT_FOUND` si no existe o está inactivo). |
| `variedades: [String!]!` | Público | Orígenes disponibles ordenados alfabéticamente. |
| `pedido(id: ID!): Pedido` | Público | Consulta estado, ítems y mesa de un pedido por `id`. |
| `pedidos(mesaId: Int, estado: EstadoPedido, limit: Int, offset: Int): [Pedido!]!` | `BARISTA`, `MOZO`, `ADMIN` | Lista pedidos filtrables con paginación acotada (`limit` 1..50, sin N+1 vía `DataLoader`). |
| `resenias: [Resena!]!` | Público | Lista reseñas ordenadas de la más nueva a la más vieja. |
| `yo: Usuario` | Sesión opcional | Devuelve el usuario autenticado de la cookie `sid` o `null`. |
| `usuarios: [Usuario!]!` | `ADMIN` | Lista usuarios del sistema sin exponer contraseñas. |
| `reportePorOrigen(desde: String, hasta: String): [ReporteOrigen!]!` | `ADMIN` | Agrupa unidades y facturación por origen excluyendo `CANCELADO`. |

*(Además, el campo anidado `Mesa.pedidos(estado, limit, offset)` exige rol `BARISTA`, `MOZO` o `ADMIN` a nivel de resolver de campo — Falla 30.)*

### Operaciones `Mutation`

| Operación | Acceso | Descripción |
|---|---|---|
| `login(usuario: String!, contrasena: String!): Usuario!` | Público | Autentica con bcrypt, crea sesión `sid` (`HttpOnly`, `SameSite=Lax`) y aplica rate limit por cuenta e IP. |
| `logout: Boolean!` | Público | Invalida la sesión en el servidor y limpia la cookie `sid` de forma idempotente. |
| `crearPedido(input: NuevoPedidoInput!): Pedido!` | Público | Crea un pedido `PENDIENTE` calculando el total en el servidor. |
| `cambiarEstadoPedido(id: ID!, estado: EstadoPedido!): Pedido!` | `BARISTA`, `ADMIN` | Avanza o cancela un pedido respetando las transiciones válidas (`PENDIENTE → EN_PREPARACION → LISTO → ENTREGADO` o `CANCELADO` desde `PENDIENTE`). |
| `crearResena(autor: String!, texto: String!, calificacion: Int!): Resena!` | Público | Valida y guarda una nueva reseña. |
| `eliminarResena(id: ID!): Resena!` | `ADMIN` | Elimina una reseña existente por `id`. |
| `cambiarRol(usuarioId: ID!, rol: Rol!): Usuario!` | `ADMIN` | Cambia el rol de otro usuario (impide modificar el propio rol). |
| `probarConexion(host: String!): Boolean!` | `ADMIN` | Verifica conectividad contra lista blanca usando `spawn` con `shell: false`. |
| `resetear: Boolean!` / `sembrar: Boolean!` | Solo `NODE_ENV=test` | Limpia y siembra datos deterministas para pruebas (no se exponen en desarrollo ni en producción). |

### Ejemplo de operación GraphQL (`POST /graphql`)

```graphql
query CatalogoFiltrado($tipo: TipoProducto, $variedad: String, $q: String) {
  productos(tipo: $tipo, variedad: $variedad, q: $q) {
    id
    nombre
    tipo
    variedad
    precio
  }
}
```

### Rutas HTTP adicionales

- `GET /api/salud` — Healthcheck de la aplicación.
- `GET /api/csrf-token` — Emite el token anti-CSRF firmado y ligado a la sesión (`anon` o `sid:<id>`).
- `POST /api/admin/imagenes` — Subida de imágenes para el panel (mantenida en REST por tratarse de binarios multipart; valida sesión `ADMIN`, extensión, magic bytes MIME y tamaño).
- *(Las rutas REST legacy `/api/productos`, `/api/pedidos`, `/api/comentarios`, `/api/auth/*`, `/api/reportes/*` y `/api/admin/*` se conservan temporalmente para compatibilidad con la suite funcional del TP4.)*

### Reglas de negocio

- `total de un pedido = Σ (calcularPrecio(producto) × cantidad)`
- `calcularPrecio = gramos × precioPorGramo + precioBase`
- Precio por gramo: Brasil `140` · Colombia `180` · Etiopía `240`.
- Precio base: espresso `2500` · filtrado `3200` · muffin `2500` · torta `4200`.
- El catálogo contiene **20 productos**: 9 espressos + 9 filtrados + 2 de pastelería.

---

## 5. Seguridad, documentación y entregables

La base del TP4 (fallas 1 a 24) y las fallas específicas de GraphQL están documentadas y verificadas en:

- **[`AGENTS.md`](AGENTS.md)** — Reglas de arquitectura, SDD → TDD, códigos de error (`BAD_USER_INPUT`, `NOT_FOUND`, `UNAUTHENTICATED`, `FORBIDDEN`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`) y controles de seguridad.
- **[`VULNERABILIDADES.md`](VULNERABILIDADES.md)** — Catálogo completo de las fallas del TP4 con su ubicación y test correspondiente.
- **[`SEGURIDAD-GRAPHQL.md`](SEGURIDAD-GRAPHQL.md)** — Análisis empírico en `localhost`, corrección, cobertura en `npm run test:seguridad` y mejoras para producción de las **Fallas 25 a 32** (introspección/landing page, abuso de alias y rate limit por intento, profundidad máx. 6, costo máx. 500 y paginación, batching deshabilitado, autorización por campo en `Mesa.pedidos`, sugerencias/coerción en producción y límite de body 100 KB + CSRF/sesión).
- **[`REST-VS-GRAPHQL.md`](REST-VS-GRAPHQL.md)** — Comparativa técnica de la migración (peticiones, caché HTTP, códigos de estado y manejo de archivos).
- **[`USO-DE-IA.md`](USO-DE-IA.md)** — Bitácora crítica de errores e inconsistencias detectadas en el uso de agentes de IA.
- **[`docs/sesiones/`](docs/sesiones/README.md)** — Sesiones exportadas de especificación, implementación y seguridad.
- **[`GUIA-PRACTICA.md`](GUIA-PRACTICA.md)** — Consigna base del práctico y reglas de verificación ética (solo contra `localhost`, sin automatizar ataques contra terceros).

---

## 6. Entregables del alumno

Link del repositorio en [`Documento de Google Sheet`](https://docs.google.com/spreadsheets/d/1pDqMmQXn5BgECrv8xF_jXD2uE_Iyz9xq38HmnOxnvBU/edit?gid=0#gid=0).
