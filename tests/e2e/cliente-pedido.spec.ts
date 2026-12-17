import { test, expect, type APIRequestContext } from '@playwright/test';

const GRAPHQL = '/graphql';

async function graphqlPost(
  request: APIRequestContext,
  operationName: string,
  query: string,
  variables: Record<string, unknown> = {},
) {
  const csrf = await request.get('/api/csrf-token');
  const csrfJson = await csrf.json();
  const token = csrfJson.token as string;
  const res = await request.post(GRAPHQL, {
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Apollo-Require-Preflight': 'true',
      'X-CSRF-Token': token,
    },
    data: { operationName, query, variables },
  });
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((e: { message: string }) => e.message).join('; '));
  }
  return json.data;
}

test.describe('CA-6 recorrido cliente (E2E)', () => {
  test.beforeEach(async ({ request }) => {
    await graphqlPost(request, 'Resetear', 'mutation Resetear { resetear }');
    await graphqlPost(request, 'Sembrar', 'mutation Sembrar { sembrar }');
  });

  test('CA-6: filtra catálogo, arma pedido, publica reseña y no usa endpoints REST legacy', async ({ page }) => {
    const peticionesRestProhibidas: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      const ruta = url.pathname;
      if (
        ruta.startsWith('/api/productos') ||
        ruta.startsWith('/api/pedidos') ||
        ruta.startsWith('/api/comentarios') ||
        ruta.startsWith('/api/auth/')
      ) {
        peticionesRestProhibidas.push(`${req.method()} ${ruta}`);
      }
    });

    await page.goto('/');

    await page.getByRole('button', { name: 'Filtrado', exact: true }).click();
    await page.locator('#filtro-variedad').selectOption('Etiopía');

    const cards = page.locator('#productos-grid .product-card');
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0)).toContainText('Etiopía');

    await cards.nth(0).getByRole('button', { name: 'Agregar' }).click();
    await cards.nth(1).getByRole('button', { name: 'Agregar' }).click();

    await expect(page.locator('#carrito .cart-item')).toHaveCount(2);
    await expect(page.locator('#resumen-total')).not.toHaveText(/\$\s?0[,.]00/);

    await page.locator('#pedido-mesa').fill('4');
    await page.getByRole('button', { name: 'Enviar pedido' }).click();

    const feedbackPedido = page.locator('#pedido-feedback');
    await expect(feedbackPedido).toContainText('Pedido #');
    await expect(feedbackPedido).toContainText('recibido!');
    await expect(feedbackPedido).toContainText('Total');
    await expect(page.locator('#carrito')).toContainText('El carrito está vacío.');
    await expect(page.locator('#resumen-total')).toHaveText(/\$[\s\u00A0]?0[,.]00/);

    await page.locator('#resena-autor').fill('Ana');
    await page.locator('#resena-calificacion').selectOption('5');
    await page.locator('#resena-texto').fill('Excelente café y atención.');
    await page.getByRole('button', { name: 'Publicar reseña' }).click();

    const lista = page.locator('#lista-resenas');
    await expect(lista).toContainText('Ana');
    await expect(lista).toContainText('Excelente café y atención.');

    expect(peticionesRestProhibidas).toEqual([]);
  });
});
