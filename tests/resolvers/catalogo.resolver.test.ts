import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidorApollo } from '../../src/graphql/servidor';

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

function contextoAnonimo(): ContextoGraphQL {
  return {
    usuario: null,
    loaders: crearLoaders(),
  };
}

describe('Resolvers · Catálogo y filtros (productos, producto, variedades)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  describe('CA-1: Query.productos sin filtros', () => {
    const QUERY_PRODUCTOS = `
      query Catalogo {
        productos {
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

    test('CA-1: devuelve solo los 20 productos activos con precio calculado y orden del catálogo', async () => {
      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO productos (nombre, tipo, variedad, tamano, gramos, precio_base, precio_por_gramo, descripcion, activo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
         RETURNING id`,
        [
          'Producto Inactivo Prueba CA1',
          'espresso',
          'Brasil',
          'Pocillo',
          18,
          2500,
          140,
          'Producto oculto del menú',
        ],
      );
      const idInactivo = rows[0].id;

      try {
        const server = crearServidorApollo();

        const respuesta = await server.executeOperation<{ productos: ProductoGraphqlPrueba[] }>(
          {
            operationName: 'Catalogo',
            query: QUERY_PRODUCTOS,
          },
          {
            contextValue: contextoAnonimo(),
          },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.errors).toBeUndefined();
          const productos = respuesta.body.singleResult.data?.productos ?? [];

          expect(productos).toHaveLength(20);
          expect(productos.every((p) => p.activo === true)).toBe(true);
          expect(productos.some((p) => p.nombre === 'Producto Inactivo Prueba CA1')).toBe(false);

          const porNombre = new Map(productos.map((p) => [p.nombre, p]));
          expect(porNombre.get('Espresso Pocillo Brasil')?.precio).toBe(5020);
          expect(porNombre.get('Espresso Taza grande Etiopía')?.precio).toBe(11140);
          expect(porNombre.get('Filtrado Pocillo Brasil')?.precio).toBe(4040);
          expect(porNombre.get('Filtrado Taza grande Etiopía')?.precio).toBe(9200);
          expect(porNombre.get('Muffin de chocolate')?.precio).toBe(2500);
          expect(porNombre.get('Porción de torta selva negra')?.precio).toBe(4200);

          // Verifica orden: espresso -> filtrado -> pasteleria
          const tipos = productos.map((p) => p.tipo);
          expect(tipos.slice(0, 9).every((t) => t === 'ESPRESSO')).toBe(true);
          expect(tipos.slice(9, 18).every((t) => t === 'FILTRADO')).toBe(true);
          expect(tipos.slice(18, 20).every((t) => t === 'PASTELERIA')).toBe(true);
        }
      } finally {
        await db.query('DELETE FROM productos WHERE id = $1', [idInactivo]);
      }
    });
  });

  describe('CA-2: Query.productos filtrado por tipo', () => {
    const QUERY_PRODUCTOS_POR_TIPO = `
      query CatalogoPorTipo($tipo: TipoProducto) {
        productos(tipo: $tipo) {
          id
          nombre
          tipo
          precio
          activo
        }
      }
    `;

    test('CA-2: filtra productos activos por tipo ESPRESSO, FILTRADO y PASTELERIA', async () => {
      const server = crearServidorApollo();

      const casos: Array<{ tipo: 'ESPRESSO' | 'FILTRADO' | 'PASTELERIA'; cantidad: number }> = [
        { tipo: 'ESPRESSO', cantidad: 9 },
        { tipo: 'FILTRADO', cantidad: 9 },
        { tipo: 'PASTELERIA', cantidad: 2 },
      ];

      for (const caso of casos) {
        const respuesta = await server.executeOperation<{ productos: ProductoGraphqlPrueba[] }>(
          {
            operationName: 'CatalogoPorTipo',
            query: QUERY_PRODUCTOS_POR_TIPO,
            variables: { tipo: caso.tipo },
          },
          {
            contextValue: contextoAnonimo(),
          },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.errors).toBeUndefined();
          const productos = respuesta.body.singleResult.data?.productos ?? [];
          expect(productos).toHaveLength(caso.cantidad);
          expect(productos.every((p) => p.tipo === caso.tipo && p.activo)).toBe(true);
        }
      }
    });
  });

  describe('CA-3: Query.productos filtrado por variedad, búsqueda q y combinación', () => {
    const QUERY_PRODUCTOS_FILTROS = `
      query CatalogoFiltrado($tipo: TipoProducto, $variedad: String, $q: String) {
        productos(tipo: $tipo, variedad: $variedad, q: $q) {
          id
          nombre
          tipo
          variedad
          descripcion
          precio
          activo
        }
      }
    `;

    test('CA-3: filtra por variedad exacta, búsqueda q case-insensitive, combinación de filtros y payload SQLi seguro', async () => {
      const server = crearServidorApollo();

      // 1. Filtro por variedad exacta ("Colombia" -> 3 espressos + 3 filtrados = 6)
      const respVariedad = await server.executeOperation<{ productos: ProductoGraphqlPrueba[] }>(
        {
          operationName: 'CatalogoFiltrado',
          query: QUERY_PRODUCTOS_FILTROS,
          variables: { variedad: 'Colombia' },
        },
        { contextValue: contextoAnonimo() },
      );
      expect(respVariedad.body.kind).toBe('single');
      if (respVariedad.body.kind === 'single') {
        expect(respVariedad.body.singleResult.errors).toBeUndefined();
        const productos = respVariedad.body.singleResult.data?.productos ?? [];
        expect(productos).toHaveLength(6);
        expect(productos.every((p) => p.variedad === 'Colombia')).toBe(true);
      }

      // 2. Filtro por búsqueda q case-insensitive en nombre y descripción
      const respBusquedaDesc = await server.executeOperation<{ productos: ProductoGraphqlPrueba[] }>(
        {
          operationName: 'CatalogoFiltrado',
          query: QUERY_PRODUCTOS_FILTROS,
          variables: { q: 'AvElLaNa' },
        },
        { contextValue: contextoAnonimo() },
      );
      expect(respBusquedaDesc.body.kind).toBe('single');
      if (respBusquedaDesc.body.kind === 'single') {
        expect(respBusquedaDesc.body.singleResult.errors).toBeUndefined();
        const productos = respBusquedaDesc.body.singleResult.data?.productos ?? [];
        expect(productos).toHaveLength(6);
        expect(productos.every((p) => p.variedad === 'Brasil')).toBe(true);
      }

      const respBusquedaNombre = await server.executeOperation<{ productos: ProductoGraphqlPrueba[] }>(
        {
          operationName: 'CatalogoFiltrado',
          query: QUERY_PRODUCTOS_FILTROS,
          variables: { q: 'TORTA' },
        },
        { contextValue: contextoAnonimo() },
      );
      expect(respBusquedaNombre.body.kind).toBe('single');
      if (respBusquedaNombre.body.kind === 'single') {
        expect(respBusquedaNombre.body.singleResult.errors).toBeUndefined();
        const productos = respBusquedaNombre.body.singleResult.data?.productos ?? [];
        expect(productos).toHaveLength(1);
        expect(productos[0].nombre).toBe('Porción de torta selva negra');
      }

      // 3. Combinación de tipo + variedad + q
      const respCombinado = await server.executeOperation<{ productos: ProductoGraphqlPrueba[] }>(
        {
          operationName: 'CatalogoFiltrado',
          query: QUERY_PRODUCTOS_FILTROS,
          variables: { tipo: 'FILTRADO', variedad: 'Brasil', q: 'avellana' },
        },
        { contextValue: contextoAnonimo() },
      );
      expect(respCombinado.body.kind).toBe('single');
      if (respCombinado.body.kind === 'single') {
        expect(respCombinado.body.singleResult.errors).toBeUndefined();
        const productos = respCombinado.body.singleResult.data?.productos ?? [];
        expect(productos).toHaveLength(3);
        expect(productos.every((p) => p.tipo === 'FILTRADO' && p.variedad === 'Brasil')).toBe(true);
      }

      // 4. Payload de inyección SQL tratado como texto literal (sin errores ni filtración)
      for (const vars of [{ q: "' OR '1'='1" }, { variedad: "' OR '1'='1" }]) {
        const respSqli = await server.executeOperation<{ productos: ProductoGraphqlPrueba[] }>(
          {
            operationName: 'CatalogoFiltrado',
            query: QUERY_PRODUCTOS_FILTROS,
            variables: vars,
          },
          { contextValue: contextoAnonimo() },
        );
        expect(respSqli.body.kind).toBe('single');
        if (respSqli.body.kind === 'single') {
          expect(respSqli.body.singleResult.errors).toBeUndefined();
          expect(respSqli.body.singleResult.data?.productos).toEqual([]);
        }
      }
    });
  });

  describe('CA-4: Query.producto(id) existente, inexistente e inactivo', () => {
    const QUERY_PRODUCTO_POR_ID = `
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

    test('CA-4: devuelve un producto activo por id y NOT_FOUND para id inexistente o inactivo', async () => {
      const server = crearServidorApollo();

      // 1. Producto activo existente
      const { rows: activos } = await db.query<{ id: number }>(
        'SELECT id FROM productos WHERE nombre = $1',
        ['Espresso Pocillo Brasil'],
      );
      const idActivo = String(activos[0].id);

      const respOk = await server.executeOperation<{ producto: ProductoGraphqlPrueba }>(
        {
          operationName: 'ProductoPorId',
          query: QUERY_PRODUCTO_POR_ID,
          variables: { id: idActivo },
        },
        { contextValue: contextoAnonimo() },
      );

      expect(respOk.body.kind).toBe('single');
      if (respOk.body.kind === 'single') {
        expect(respOk.body.singleResult.errors).toBeUndefined();
        expect(respOk.body.singleResult.data?.producto).toEqual({
          id: idActivo,
          nombre: 'Espresso Pocillo Brasil',
          tipo: 'ESPRESSO',
          variedad: 'Brasil',
          tamano: 'Pocillo',
          gramos: 18,
          precioBase: 2500,
          precioPorGramo: 140,
          precio: 5020,
          descripcion: expect.stringContaining('Brasil'),
          activo: true,
        });
      }

      // 2. Id entero positivo inexistente -> NOT_FOUND
      const respInexistente = await server.executeOperation<{ producto: ProductoGraphqlPrueba }>(
        {
          operationName: 'ProductoPorId',
          query: QUERY_PRODUCTO_POR_ID,
          variables: { id: '99999' },
        },
        { contextValue: contextoAnonimo() },
      );

      expect(respInexistente.body.kind).toBe('single');
      if (respInexistente.body.kind === 'single') {
        expect(respInexistente.body.singleResult.errors?.[0].extensions?.code).toBe('NOT_FOUND');
        expect(respInexistente.body.singleResult.errors?.[0].message).toBe('Producto no encontrado.');
      }

      // 3. Producto inactivo -> NOT_FOUND
      const { rows: inactivos } = await db.query<{ id: number }>(
        `INSERT INTO productos (nombre, tipo, variedad, tamano, gramos, precio_base, precio_por_gramo, descripcion, activo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
         RETURNING id`,
        ['Producto Inactivo CA4', 'espresso', 'Brasil', 'Pocillo', 18, 2500, 140, 'Inactivo'],
      );
      const idInactivo = inactivos[0].id;

      try {
        const respInactivo = await server.executeOperation<{ producto: ProductoGraphqlPrueba }>(
          {
            operationName: 'ProductoPorId',
            query: QUERY_PRODUCTO_POR_ID,
            variables: { id: String(idInactivo) },
          },
          { contextValue: contextoAnonimo() },
        );

        expect(respInactivo.body.kind).toBe('single');
        if (respInactivo.body.kind === 'single') {
          expect(respInactivo.body.singleResult.errors?.[0].extensions?.code).toBe('NOT_FOUND');
          expect(respInactivo.body.singleResult.errors?.[0].message).toBe('Producto no encontrado.');
        }
      } finally {
        await db.query('DELETE FROM productos WHERE id = $1', [idInactivo]);
      }
    });
  });

  describe('CA-5: Validación de argumentos y rechazo con BAD_USER_INPUT', () => {
    const QUERY_PRODUCTO_POR_ID = `
      query ProductoPorId($id: ID!) {
        producto(id: $id) {
          id
          nombre
        }
      }
    `;

    const QUERY_PRODUCTOS_FILTROS = `
      query CatalogoFiltrado($tipo: TipoProducto, $variedad: String, $q: String) {
        productos(tipo: $tipo, variedad: $variedad, q: $q) {
          id
          nombre
        }
      }
    `;

    test('CA-5: rechaza id inválido en producto y filtros inválidos en productos con BAD_USER_INPUT', async () => {
      const server = crearServidorApollo();

      for (const id of ['0', '-1', '1.5', 'abc']) {
        const resp = await server.executeOperation<{ producto: ProductoGraphqlPrueba | null }>(
          {
            operationName: 'ProductoPorId',
            query: QUERY_PRODUCTO_POR_ID,
            variables: { id },
          },
          { contextValue: contextoAnonimo() },
        );

        expect(resp.body.kind).toBe('single');
        if (resp.body.kind === 'single') {
          expect(resp.body.singleResult.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
          expect(resp.body.singleResult.errors?.[0].message).toBe(
            'El id del producto debe ser un número entero positivo.',
          );
        }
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
        const resp = await server.executeOperation<{ productos: ProductoGraphqlPrueba[] }>(
          {
            operationName: 'CatalogoFiltrado',
            query: QUERY_PRODUCTOS_FILTROS,
            variables: caso.variables,
          },
          { contextValue: contextoAnonimo() },
        );

        expect(resp.body.kind).toBe('single');
        if (resp.body.kind === 'single') {
          expect(resp.body.singleResult.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
          expect(resp.body.singleResult.errors?.[0].message).toBe(caso.mensaje);
        }
      }

      const respTipoInvalido = await server.executeOperation<{ productos: ProductoGraphqlPrueba[] }>(
        {
          operationName: 'CatalogoFiltrado',
          query: QUERY_PRODUCTOS_FILTROS,
          variables: { tipo: 'CAFE' },
        },
        { contextValue: contextoAnonimo() },
      );

      expect(respTipoInvalido.body.kind).toBe('single');
      if (respTipoInvalido.body.kind === 'single') {
        expect(respTipoInvalido.body.singleResult.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
        expect(respTipoInvalido.body.singleResult.data).toBeUndefined();
      }
    });
  });

  describe('CA-6: Query.variedades', () => {
    const QUERY_VARIEDADES = `
      query Variedades {
        variedades
      }
    `;

    test('CA-6: devuelve las variedades de productos activos', async () => {
      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO productos (nombre, tipo, variedad, tamano, gramos, precio_base, precio_por_gramo, descripcion, activo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
         RETURNING id`,
        [
          'Producto Inactivo Variedad CA6',
          'espresso',
          'Zambia',
          'Pocillo',
          18,
          2500,
          140,
          'No debe aparecer en variedades',
        ],
      );
      const idInactivo = rows[0].id;

      try {
        const server = crearServidorApollo();
        const respuesta = await server.executeOperation<{ variedades: string[] }>(
          {
            operationName: 'Variedades',
            query: QUERY_VARIEDADES,
          },
          {
            contextValue: contextoAnonimo(),
          },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.errors).toBeUndefined();
          expect(respuesta.body.singleResult.data?.variedades).toEqual([
            'Brasil',
            'Colombia',
            'Etiopía',
          ]);
        }
      } finally {
        await db.query('DELETE FROM productos WHERE id = $1', [idInactivo]);
      }
    });
  });
});
