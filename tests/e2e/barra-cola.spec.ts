import { expect, test, type APIRequestContext } from '@playwright/test';

async function obtenerTokenCsrf(request: APIRequestContext): Promise<string> {
  const res = await request.get('/api/csrf-token');
  expect(res.ok()).toBe(true);
  const cuerpo = (await res.json()) as { token?: string };
  expect(typeof cuerpo.token).toBe('string');
  return cuerpo.token as string;
}

async function ejecutarGraphql<T>(
  request: APIRequestContext,
  tokenCsrf: string,
  operationName: string,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const res = await request.post('/graphql', {
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Apollo-Require-Preflight': 'true',
      'X-CSRF-Token': tokenCsrf,
    },
    data: {
      operationName,
      query,
      variables,
    },
  });

  expect(res.status()).toBe(200);
  const cuerpo = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };
  expect(cuerpo.errors).toBeUndefined();
  expect(cuerpo.data).toBeDefined();
  return cuerpo.data as T;
}

test.describe('E2E · Cola de la barra (barra.html)', () => {
  let pedidoId = '';

  test.beforeEach(async ({ request }) => {
    const token = await obtenerTokenCsrf(request);

    await ejecutarGraphql(request, token, 'Resetear', 'mutation Resetear { resetear }');
    await ejecutarGraphql(request, token, 'Sembrar', 'mutation Sembrar { sembrar }');

    const catalogo = await ejecutarGraphql<{
      productos: Array<{ id: string; nombre: string }>;
    }>(
      request,
      token,
      'ProductosE2E',
      'query ProductosE2E { productos { id nombre } }',
    );
    const espresso = catalogo.productos.find((p) => p.nombre === 'Espresso Mediano Colombia');
    expect(espresso).toBeDefined();

    const creado = await ejecutarGraphql<{ crearPedido: { id: string; estado: string } }>(
      request,
      token,
      'CrearPedido',
      'mutation CrearPedido($input: NuevoPedidoInput!) { crearPedido(input: $input) { id estado } }',
      {
        input: {
          mesaId: 4,
          items: [{ productoId: espresso!.id, cantidad: 2 }],
        },
      },
    );
    expect(creado.crearPedido.estado).toBe('PENDIENTE');
    pedidoId = creado.crearPedido.id;
  });

  test('la barista inicia sesión, ve el pedido en la cola y lo pasa a LISTO', async ({
    page,
    request,
  }) => {
    await page.goto('/barra.html');

    await expect(page.locator('#vista-login')).toBeVisible();
    await page.fill('#login-usuario', 'barista');
    await page.fill('#login-password', process.env.BARISTA_PASSWORD || 'cafe123');
    await page.click('#form-login button[type="submit"]');

    await expect(page.locator('#vista-barra')).toBeVisible();

    const tarjetaPendiente = page.locator(
      `#lista-pendientes article[data-pedido-id="${pedidoId}"]`,
    );
    await expect(tarjetaPendiente).toBeVisible();
    await expect(tarjetaPendiente).toContainText('Mesa 4');
    await expect(tarjetaPendiente).toContainText('2 × Espresso Mediano Colombia');

    await tarjetaPendiente.getByRole('button', { name: 'Pasar a preparación' }).click();

    const tarjetaEnPrep = page.locator(
      `#lista-en-preparacion article[data-pedido-id="${pedidoId}"]`,
    );
    await expect(tarjetaEnPrep).toBeVisible();
    await expect(tarjetaPendiente).toBeHidden();

    await tarjetaEnPrep.getByRole('button', { name: 'Marcar listo' }).click();

    await expect(tarjetaEnPrep).toBeHidden();
    await expect(page.locator('#barra-feedback')).toContainText(`Pedido #${pedidoId} actualizado a LISTO.`);

    const token = await obtenerTokenCsrf(request);
    const verificado = await ejecutarGraphql<{ pedido: { id: string; estado: string } | null }>(
      request,
      token,
      'SeguirPedidoE2E',
      'query SeguirPedidoE2E($id: ID!) { pedido(id: $id) { id estado } }',
      { id: pedidoId },
    );
    expect(verificado.pedido?.estado).toBe('LISTO');
  });
});
