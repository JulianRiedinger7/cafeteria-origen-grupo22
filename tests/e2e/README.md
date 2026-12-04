# Tests End-to-End (Playwright)

Ubicar aquí los recorridos E2E contra la API real (con mutaciones `resetear` y `sembrar` en `NODE_ENV=test` antes de cada test):

1. `cliente-pedido.spec.ts` — un cliente navega el menú, arma su carrito y envía un pedido.
2. `barra-cola.spec.ts` — la barista inicia sesión, ve el pedido en `barra.html` y lo pasa a `LISTO`.

Para instalar los navegadores la primera vez:

```bash
npx playwright install chromium
```

Para correr la suite E2E:

```bash
npm run test:e2e
```
