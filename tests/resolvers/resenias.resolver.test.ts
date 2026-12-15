import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidorApollo } from '../../src/graphql/servidor';

interface DatosResenaPrueba {
  autor: string;
  texto: string;
  calificacion: number;
}

interface ResenaGraphqlPrueba {
  id: string;
  autor: string;
  texto: string;
  calificacion: number;
  creadoEn: string;
}

const DATOS_RESENAS: readonly DatosResenaPrueba[] = [
  { autor: 'Ana CA1', texto: 'Primera rese?a de prueba CA1', calificacion: 3 },
  { autor: 'Beto CA1', texto: 'Segunda rese?a de prueba CA1', calificacion: 4 },
  { autor: 'Cora CA1', texto: 'Tercera rese?a de prueba CA1', calificacion: 5 },
];

const QUERY_RESENIAS = `
  query Resenias {
    resenias {
      id
      autor
      texto
      calificacion
      creadoEn
    }
  }
`;

const MUTATION_CREAR_RESENA = `
  mutation CrearResena($autor: String!, $texto: String!, $calificacion: Int!) {
    crearResena(autor: $autor, texto: $texto, calificacion: $calificacion) {
      id
      autor
      texto
      calificacion
      creadoEn
    }
  }
`;

function contextoAnonimo(): ContextoGraphQL {
  return {
    usuario: null,
    loaders: crearLoaders(),
  };
}

describe('Resolvers ? Rese?as (GraphQL)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  describe('CA-1: Query.resenias', () => {
    test('CA-1: lista rese?as p?blicas ordenadas de la m?s nueva a la m?s vieja', async () => {
      const parametros = DATOS_RESENAS.flatMap((dato) => [
        dato.autor,
        dato.texto,
        dato.calificacion,
      ]);

      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO comentarios (autor, texto, calificacion)
         VALUES ($1, $2, $3), ($4, $5, $6), ($7, $8, $9)
         RETURNING id`,
        parametros,
      );

      const ids = rows.map((fila) => fila.id);
      const datosPorId = new Map<number, DatosResenaPrueba>();
      ids.forEach((id, indice) => {
        const dato = DATOS_RESENAS[indice];
        if (dato) datosPorId.set(id, dato);
      });

      try {
        const server = crearServidorApollo();

        const respuesta = await server.executeOperation<{ resenias: ResenaGraphqlPrueba[] }>(
          {
            operationName: 'Resenias',
            query: QUERY_RESENIAS,
          },
          { contextValue: contextoAnonimo() },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.errors).toBeUndefined();

          const resenias = respuesta.body.singleResult.data?.resenias ?? [];
          const idsEnGraphql = resenias.map((resena) => Number(resena.id));
          expect(idsEnGraphql).toEqual([...idsEnGraphql].sort((a, b) => b - a));

          const idsTexto = new Set(ids.map(String));
          const reseniasDePrueba = resenias.filter((resena) => idsTexto.has(resena.id));
          expect(reseniasDePrueba).toHaveLength(3);
          expect(reseniasDePrueba.map((resena) => resena.id)).toEqual(
            [...ids].reverse().map(String),
          );

          for (const [indice, id] of [...ids].reverse().entries()) {
            const resena = reseniasDePrueba[indice];
            const dato = datosPorId.get(id);
            expect(resena).toMatchObject({
              id: String(id),
              autor: dato?.autor,
              texto: dato?.texto,
              calificacion: dato?.calificacion,
            });
            expect(typeof resena?.creadoEn).toBe('string');
            expect(Number.isNaN(Date.parse(resena?.creadoEn ?? ''))).toBe(false);
          }
        }
      } finally {
        for (const id of ids) {
          await db.query('DELETE FROM comentarios WHERE id = $1', [id]);
        }
      }
    });
  });

  describe('CA-2: Mutation.crearResena', () => {
    test('CA-2: crea una rese?a v?lida y la devuelve', async () => {
      const server = crearServidorApollo();
      const entrada = {
        autor: '  Luc?a  ',
        texto: '  Muy buen caf? y atenci?n.  ',
        calificacion: 5,
      };

      const respuesta = await server.executeOperation<{ crearResena: ResenaGraphqlPrueba }>(
        {
          operationName: 'CrearResena',
          query: MUTATION_CREAR_RESENA,
          variables: entrada,
        },
        { contextValue: contextoAnonimo() },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toBeUndefined();
        const creada = respuesta.body.singleResult.data?.crearResena;

        expect(creada).toBeDefined();
        expect(creada?.id).toMatch(/^[1-9]\d*$/);
        expect(creada?.autor).toBe('Luc?a');
        expect(creada?.texto).toBe('Muy buen caf? y atenci?n.');
        expect(creada?.calificacion).toBe(5);
        expect(Number.isNaN(Date.parse(creada?.creadoEn ?? ''))).toBe(false);

        const idCreada = Number(creada?.id);
        try {
          const { rows } = await db.query<{
            id: number;
            autor: string;
            texto: string;
            calificacion: number;
          }>('SELECT id, autor, texto, calificacion FROM comentarios WHERE id = $1', [idCreada]);

          expect(rows).toHaveLength(1);
          expect(rows[0]).toMatchObject({
            id: idCreada,
            autor: 'Luc?a',
            texto: 'Muy buen caf? y atenci?n.',
            calificacion: 5,
          });
        } finally {
          await db.query('DELETE FROM comentarios WHERE id = $1', [idCreada]);
        }
      }
    });
  });

  describe('CA-3: Mutation.crearResena (validacion)', () => {
    test('CA-3: rechaza input invalido con BAD_USER_INPUT y no inserta la resena', async () => {
      const server = crearServidorApollo();
      const antes = await db.query<{ total: string }>('SELECT COUNT(*)::text AS total FROM comentarios');
      const totalAntes = Number(antes.rows[0]?.total ?? 0);

      const casos = [
        {
          nombre: 'autor vacio',
          variables: { autor: '   ', texto: 'Texto valido', calificacion: 5 },
          mensaje: 'El autor debe tener entre 2 y 40 caracteres.',
        },
        {
          nombre: 'texto fuera de rango',
          variables: { autor: 'Ana', texto: 'ok', calificacion: 5 },
          mensaje: 'El texto debe tener entre 3 y 280 caracteres.',
        },
        {
          nombre: 'calificacion fuera de rango',
          variables: { autor: 'Ana', texto: 'Texto valido', calificacion: 0 },
          mensaje: 'La calificación debe ser un número entero entre 1 y 5.',
        },
      ];

      for (const caso of casos) {
        const respuesta = await server.executeOperation<{ crearResena: ResenaGraphqlPrueba }>(
          {
            operationName: 'CrearResena',
            query: MUTATION_CREAR_RESENA,
            variables: caso.variables,
          },
          { contextValue: contextoAnonimo() },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.data?.crearResena).toBeUndefined();
          const errores = respuesta.body.singleResult.errors ?? [];
          expect(errores).toHaveLength(1);
          expect(errores[0]?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(errores[0]?.message).toBe(caso.mensaje);
        }
      }

      const despues = await db.query<{ total: string }>('SELECT COUNT(*)::text AS total FROM comentarios');
      expect(Number(despues.rows[0]?.total ?? 0)).toBe(totalAntes);
    });

    test('CA-3: rechaza calificacion no entera con BAD_USER_INPUT y no inserta la resena', async () => {
      const server = crearServidorApollo();
      const antes = await db.query<{ total: string }>('SELECT COUNT(*)::text AS total FROM comentarios');
      const totalAntes = Number(antes.rows[0]?.total ?? 0);

      const respuesta = await server.executeOperation<{ crearResena: ResenaGraphqlPrueba }>(
        {
          query: `
            mutation {
              crearResena(autor: "Ana", texto: "Texto valido", calificacion: 4.5) {
                id
              }
            }
          `,
        },
        { contextValue: contextoAnonimo() },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.data?.crearResena).toBeUndefined();
        const errores = respuesta.body.singleResult.errors ?? [];
        expect(errores).toHaveLength(1);
        expect(errores[0]?.extensions?.code).toBe('BAD_USER_INPUT');
        expect(errores[0]?.message).toBe(
          'La calificación debe ser un número entero entre 1 y 5.',
        );
      }

      const despues = await db.query<{ total: string }>('SELECT COUNT(*)::text AS total FROM comentarios');
      expect(Number(despues.rows[0]?.total ?? 0)).toBe(totalAntes);
    });
  });
});
