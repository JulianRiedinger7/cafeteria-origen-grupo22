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
  { autor: 'Ana CA1', texto: 'Primera reseña de prueba CA1', calificacion: 3 },
  { autor: 'Beto CA1', texto: 'Segunda reseña de prueba CA1', calificacion: 4 },
  { autor: 'Cora CA1', texto: 'Tercera reseña de prueba CA1', calificacion: 5 },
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

function contextoAnonimo(): ContextoGraphQL {
  return {
    usuario: null,
    loaders: crearLoaders(),
  };
}

describe('Resolvers · Reseñas (GraphQL)', () => {
  beforeAll(async () => {
    await inicializarBase();
  });

  afterAll(async () => {
    await db.cerrarBase();
  });

  describe('CA-1: Query.resenias', () => {
    test('CA-1: lista reseñas públicas ordenadas de la más nueva a la más vieja', async () => {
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
});
