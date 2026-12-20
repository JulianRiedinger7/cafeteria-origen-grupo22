import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../../src/app';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';

interface ProductoGraphqlPrueba {
  id: string;
  nombre: string;
  tipo: 'ESPRESSO' | 'FILTRADO' | 'PASTELERIA';
  variedad: string | null;
  tamano: string | null;
  gramos: number | null;
  precioBase: number;
  precioPorGramo: number;
  precio: number;
  descripcion: string;
  activo: boolean;
}

interface RespuestaGraphql<TDatos> {
  data?: TDatos;
  errors?: Array<{
    message: string;
    extensions?: { code?: string };
  }>;
}

const QUERY_PRODUCTOS = `
  query Catalogo($tipo: TipoProducto, $variedad: String, $q: String) {
    productos(tipo: $tipo, variedad: $variedad, q: $q) {
      id
      nombre
      tipo
      variedad
      tamano
      gramos
      precioBase
      precioPorGramo
      precio
      descripcion
      activo
    }
  }
`;

const QUERY_PRODUCTO = `
  query ProductoPorId($id: ID!) {
    producto(id: $id) {
      id
      nombre
      tipo
      variedad
      tamano
      gramos
      precioBase
      precioPorGramo
      precio
      descripcion
      activo
    }
  }
`;

const QUERY_VARIEDADES = `
  query Variedades {
    variedades
  }
`;

async function ejecutarGraphql<TDatos>(
  operacion: { operationName: string; query: string; variables?: Record<string, unknown> },
): Promise<{ status: number; body: RespuestaGraphql<TDatos> }> {
  const agente = request.agent(app);
  const csrf = await agente.get('/api/csrf-token');
  const token = (csrf.body as { token?: string }).token;

  const respuesta = await agente
    .post('/graphql')
    .set('Content-Type', 'application/json')
    .set('X-CSRF-Token', token as string)
    .send(operacion);

  return {
    status: respuesta.status,
    body: respuesta.body as RespuestaGraphql<TDatos>,
  };
}

describe('Integración HTTP · Catálogo GraphQL (CA-1 a CA-6)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  test('CA-1: lista productos activos con precio calculado y orden por POST /graphql', async () => {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO productos (nombre, tipo, variedad, tamano, gramos, precio_base, precio_por_gramo, descripcion, activo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
       RETURNING id`,
      ['Producto Inactivo HTTP CA1', 'espresso', 'Brasil', 'Pocillo', 18, 2500, 140, 'Oculto'],
    );
    const idInactivo = rows[0].id;

    try {
      const { status, body } = await ejecutarGraphql<{ productos: ProductoGraphqlPrueba[] }>({
        operationName: 'Catalogo',
        query: QUERY_PRODUCTOS,
      });

      expect(status).toBe(200);
      expect(body.errors).toBeUndefined();
      const productos = body.data?.productos ?? [];

      expect(productos).toHaveLength(20);
      expect(productos.every((p) => p.activo === true)).toBe(true);
      expect(productos.some((p) => p.nombre === 'Producto Inactivo HTTP CA1')).toBe(false);

      const porNombre = new Map(productos.map((p) => [p.nombre, p]));
      expect(porNombre.get('Espresso Pocillo Brasil')?.precio).toBe(5020);
      expect(porNombre.get('Filtrado Taza grande Etiopía')?.precio).toBe(9200);
      expect(porNombre.get('Muffin de chocolate')?.precio).toBe(2500);

      const tipos = productos.map((p) => p.tipo);
      expect(tipos.slice(0, 9).every((t) => t === 'ESPRESSO')).toBe(true);
      expect(tipos.slice(9, 18).every((t) => t === 'FILTRADO')).toBe(true);
      expect(tipos.slice(18, 20).every((t) => t === 'PASTELERIA')).toBe(true);
    } finally {
      await db.query('DELETE FROM productos WHERE id = $1', [idInactivo]);
    }
  });

  test('CA-2: filtra productos por tipo por POST /graphql', async () => {
    const casos: Array<{ tipo: 'ESPRESSO' | 'FILTRADO' | 'PASTELERIA'; cantidad: number }> = [
      { tipo: 'ESPRESSO', cantidad: 9 },
      { tipo: 'FILTRADO', cantidad: 9 },
      { tipo: 'PASTELERIA', cantidad: 2 },
    ];

    for (const caso of casos) {
      const { status, body } = await ejecutarGraphql<{ productos: ProductoGraphqlPrueba[] }>({
        operationName: 'Catalogo',
        query: QUERY_PRODUCTOS,
        variables: { tipo: caso.tipo },
      });

      expect(status).toBe(200);
      expect(body.errors).toBeUndefined();
      const productos = body.data?.productos ?? [];
      expect(productos).toHaveLength(caso.cantidad);
      expect(productos.every((p) => p.tipo === caso.tipo && p.activo)).toBe(true);
    }
  });

  test('CA-3: filtra por variedad, q case-insensitive, combinación y SQLi literal por POST /graphql', async () => {
    const porVariedad = await ejecutarGraphql<{ productos: ProductoGraphqlPrueba[] }>({
      operationName: 'Catalogo',
      query: QUERY_PRODUCTOS,
      variables: { variedad: 'Colombia' },
    });
    expect(porVariedad.status).toBe(200);
    expect(porVariedad.body.errors).toBeUndefined();
    expect(porVariedad.body.data?.productos).toHaveLength(6);
    expect(porVariedad.body.data?.productos.every((p) => p.variedad === 'Colombia')).toBe(true);

    const porBusqueda = await ejecutarGraphql<{ productos: ProductoGraphqlPrueba[] }>({
      operationName: 'Catalogo',
      query: QUERY_PRODUCTOS,
      variables: { q: 'AvElLaNa' },
    });
    expect(porBusqueda.status).toBe(200);
    expect(porBusqueda.body.errors).toBeUndefined();
    expect(porBusqueda.body.data?.productos).toHaveLength(6);
    expect(porBusqueda.body.data?.productos.every((p) => p.variedad === 'Brasil')).toBe(true);

    const combinado = await ejecutarGraphql<{ productos: ProductoGraphqlPrueba[] }>({
      operationName: 'Catalogo',
      query: QUERY_PRODUCTOS,
      variables: { tipo: 'FILTRADO', variedad: 'Brasil', q: 'avellana' },
    });
    expect(combinado.status).toBe(200);
    expect(combinado.body.errors).toBeUndefined();
    expect(combinado.body.data?.productos).toHaveLength(3);
    expect(
      combinado.body.data?.productos.every((p) => p.tipo === 'FILTRADO' && p.variedad === 'Brasil'),
    ).toBe(true);

    for (const variables of [{ q: "' OR '1'='1" }, { variedad: "' OR '1'='1" }]) {
      const sqli = await ejecutarGraphql<{ productos: ProductoGraphqlPrueba[] }>({
        operationName: 'Catalogo',
        query: QUERY_PRODUCTOS,
        variables,
      });
      expect(sqli.status).toBe(200);
      expect(sqli.body.errors).toBeUndefined();
      expect(sqli.body.data?.productos).toEqual([]);
    }
  });

  test('CA-4: devuelve producto por id y responde NOT_FOUND para inexistente o inactivo por POST /graphql', async () => {
    const { rows: activos } = await db.query<{ id: number }>(
      'SELECT id FROM productos WHERE nombre = $1',
      ['Espresso Pocillo Brasil'],
    );
    const idActivo = String(activos[0].id);

    const ok = await ejecutarGraphql<{ producto: ProductoGraphqlPrueba }>({
      operationName: 'ProductoPorId',
      query: QUERY_PRODUCTO,
      variables: { id: idActivo },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.errors).toBeUndefined();
    expect(ok.body.data?.producto).toMatchObject({
      id: idActivo,
      nombre: 'Espresso Pocillo Brasil',
      tipo: 'ESPRESSO',
      precio: 5020,
      activo: true,
    });

    const inexistente = await ejecutarGraphql<{ producto: ProductoGraphqlPrueba | null }>({
      operationName: 'ProductoPorId',
      query: QUERY_PRODUCTO,
      variables: { id: '99999' },
    });
    expect(inexistente.status).toBe(200);
    expect(inexistente.body.errors?.[0].extensions?.code).toBe('NOT_FOUND');
    expect(inexistente.body.errors?.[0].message).toBe('Producto no encontrado.');

    const { rows: inactivos } = await db.query<{ id: number }>(
      `INSERT INTO productos (nombre, tipo, variedad, tamano, gramos, precio_base, precio_por_gramo, descripcion, activo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
       RETURNING id`,
      ['Producto Inactivo HTTP CA4', 'espresso', 'Brasil', 'Pocillo', 18, 2500, 140, 'Inactivo'],
    );
    const idInactivo = inactivos[0].id;

    try {
      const inactivo = await ejecutarGraphql<{ producto: ProductoGraphqlPrueba | null }>({
        operationName: 'ProductoPorId',
        query: QUERY_PRODUCTO,
        variables: { id: String(idInactivo) },
      });
      expect(inactivo.status).toBe(200);
      expect(inactivo.body.errors?.[0].extensions?.code).toBe('NOT_FOUND');
      expect(inactivo.body.errors?.[0].message).toBe('Producto no encontrado.');
    } finally {
      await db.query('DELETE FROM productos WHERE id = $1', [idInactivo]);
    }
  });

  test('CA-5: rechaza entradas inválidas con BAD_USER_INPUT por POST /graphql', async () => {
    for (const id of ['0', '-1', '1.5', 'abc']) {
      const respuesta = await ejecutarGraphql<{ producto: ProductoGraphqlPrueba | null }>({
        operationName: 'ProductoPorId',
        query: QUERY_PRODUCTO,
        variables: { id },
      });
      expect(respuesta.status).toBe(200);
      expect(respuesta.body.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
      expect(respuesta.body.errors?.[0].message).toBe(
        'El id del producto debe ser un número entero positivo.',
      );
    }

    const casosFiltros: Array<{ variables: Record<string, unknown>; mensaje: string }> = [
      { variables: { variedad: '' }, mensaje: 'El filtro de variedad no puede estar vacío.' },
      { variables: { variedad: '   ' }, mensaje: 'El filtro de variedad no puede estar vacío.' },
      {
        variables: { variedad: 'A'.repeat(61) },
        mensaje: 'El filtro de variedad no puede superar los 60 caracteres.',
      },
      { variables: { q: '' }, mensaje: 'El término de búsqueda no puede estar vacío.' },
      { variables: { q: '   ' }, mensaje: 'El término de búsqueda no puede estar vacío.' },
      {
        variables: { q: 'A'.repeat(101) },
        mensaje: 'El término de búsqueda no puede superar los 100 caracteres.',
      },
    ];

    for (const caso of casosFiltros) {
      const respuesta = await ejecutarGraphql<{ productos: ProductoGraphqlPrueba[] }>({
        operationName: 'Catalogo',
        query: QUERY_PRODUCTOS,
        variables: caso.variables,
      });
      expect(respuesta.status).toBe(200);
      expect(respuesta.body.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
      expect(respuesta.body.errors?.[0].message).toBe(caso.mensaje);
    }

    const tipoInvalido = await ejecutarGraphql<{ productos: ProductoGraphqlPrueba[] }>({
      operationName: 'Catalogo',
      query: QUERY_PRODUCTOS,
      variables: { tipo: 'CAFE' },
    });
    expect(tipoInvalido.status).toBe(200);
    expect(tipoInvalido.body.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
  });

  test('CA-6: devuelve variedades distintas ordenadas de productos activos por POST /graphql', async () => {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO productos (nombre, tipo, variedad, tamano, gramos, precio_base, precio_por_gramo, descripcion, activo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
       RETURNING id`,
      ['Producto Inactivo HTTP CA6', 'espresso', 'Zambia', 'Pocillo', 18, 2500, 140, 'No debe aparecer'],
    );
    const idInactivo = rows[0].id;

    try {
      const { status, body } = await ejecutarGraphql<{ variedades: string[] }>({
        operationName: 'Variedades',
        query: QUERY_VARIEDADES,
      });

      expect(status).toBe(200);
      expect(body.errors).toBeUndefined();
      expect(body.data?.variedades).toEqual(['Brasil', 'Colombia', 'Etiopía']);
    } finally {
      await db.query('DELETE FROM productos WHERE id = $1', [idInactivo]);
    }
  });
});
