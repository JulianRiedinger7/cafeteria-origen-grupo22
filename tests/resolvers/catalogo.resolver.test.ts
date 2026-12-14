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
});
