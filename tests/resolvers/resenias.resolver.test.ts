import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as db from '../../src/db';
import { inicializarBase } from '../../src/inicializar';
import type { ContextoGraphQL } from '../../src/graphql/contexto';
import { crearLoaders } from '../../src/graphql/loaders';
import { crearServidorApollo } from '../../src/graphql/servidor';
import type { UsuarioSesion } from '../../src/tipos';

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

const MUTATION_ELIMINAR_RESENA = `
  mutation EliminarResena($id: ID!) {
    eliminarResena(id: $id) {
      id
      autor
      texto
      calificacion
      creadoEn
    }
  }
`;

const MUTATION_RESETEAR = `
  mutation Resetear {
    resetear
  }
`;

const MUTATION_SEMBRAR = `
  mutation Sembrar {
    sembrar
  }
`;

function contextoAnonimo(): ContextoGraphQL {
  return {
    usuario: null,
    loaders: crearLoaders(),
  };
}

function contextoConUsuario(usuario: UsuarioSesion): ContextoGraphQL {
  return {
    usuario,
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

  describe('CA-4: Mutation.eliminarResena (autorizacion)', () => {
    test('CA-4: ADMIN elimina una resena existente y la devuelve', async () => {
      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO comentarios (autor, texto, calificacion)
         VALUES ($1, $2, $3)
         RETURNING id`,
        ['Autor CA4', 'Resena a eliminar por admin', 4],
      );
      const id = rows[0]?.id;
      expect(id).toBeDefined();

      const server = crearServidorApollo();
      const respuesta = await server.executeOperation<{ eliminarResena: ResenaGraphqlPrueba }>(
        {
          operationName: 'EliminarResena',
          query: MUTATION_ELIMINAR_RESENA,
          variables: { id: String(id) },
        },
        {
          contextValue: contextoConUsuario({
            id: 1,
            username: 'admin',
            rol: 'admin',
            nombre: 'Administrador',
          }),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.errors).toBeUndefined();
        expect(respuesta.body.singleResult.data?.eliminarResena).toMatchObject({
          id: String(id),
          autor: 'Autor CA4',
          texto: 'Resena a eliminar por admin',
          calificacion: 4,
        });
      }

      const existe = await db.query<{ id: number }>('SELECT id FROM comentarios WHERE id = $1', [id]);
      expect(existe.rows).toHaveLength(0);
    });

    test('CA-4: usuario anonimo recibe UNAUTHENTICATED y no elimina la resena', async () => {
      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO comentarios (autor, texto, calificacion)
         VALUES ($1, $2, $3)
         RETURNING id`,
        ['Autor CA4 anon', 'No debe borrarse anonimo', 3],
      );
      const id = rows[0]?.id;
      expect(id).toBeDefined();

      try {
        const server = crearServidorApollo();
        const respuesta = await server.executeOperation<{ eliminarResena: ResenaGraphqlPrueba }>(
          {
            operationName: 'EliminarResena',
            query: MUTATION_ELIMINAR_RESENA,
            variables: { id: String(id) },
          },
          { contextValue: contextoAnonimo() },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.data).toBeNull();
          const errores = respuesta.body.singleResult.errors ?? [];
          expect(errores).toHaveLength(1);
          expect(errores[0]?.extensions?.code).toBe('UNAUTHENTICATED');
          expect(errores[0]?.message).toBe(
            'Necesitás iniciar sesión para realizar esta operación.',
          );
        }

        const existe = await db.query<{ id: number }>('SELECT id FROM comentarios WHERE id = $1', [id]);
        expect(existe.rows).toHaveLength(1);
      } finally {
        await db.query('DELETE FROM comentarios WHERE id = $1', [id]);
      }
    });

    test('CA-4: usuario no admin recibe FORBIDDEN y no elimina la resena', async () => {
      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO comentarios (autor, texto, calificacion)
         VALUES ($1, $2, $3)
         RETURNING id`,
        ['Autor CA4 barista', 'No debe borrarse barista', 2],
      );
      const id = rows[0]?.id;
      expect(id).toBeDefined();

      try {
        const server = crearServidorApollo();
        const respuesta = await server.executeOperation<{ eliminarResena: ResenaGraphqlPrueba }>(
          {
            operationName: 'EliminarResena',
            query: MUTATION_ELIMINAR_RESENA,
            variables: { id: String(id) },
          },
          {
            contextValue: contextoConUsuario({
              id: 2,
              username: 'barista',
              rol: 'barista',
              nombre: 'Barista',
            }),
          },
        );

        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          expect(respuesta.body.singleResult.data).toBeNull();
          const errores = respuesta.body.singleResult.errors ?? [];
          expect(errores).toHaveLength(1);
          expect(errores[0]?.extensions?.code).toBe('FORBIDDEN');
          expect(errores[0]?.message).toBe(
            'No tenés permisos suficientes para realizar esta operación.',
          );
        }

        const existe = await db.query<{ id: number }>('SELECT id FROM comentarios WHERE id = $1', [id]);
        expect(existe.rows).toHaveLength(1);
      } finally {
        await db.query('DELETE FROM comentarios WHERE id = $1', [id]);
      }
    });
  });

  describe('CA-5: Mutation.eliminarResena (id invalido o inexistente)', () => {
    test('CA-5: id inexistente devuelve NOT_FOUND para ADMIN', async () => {
      const server = crearServidorApollo();
      const respuesta = await server.executeOperation<{ eliminarResena: ResenaGraphqlPrueba }>(
        {
          operationName: 'EliminarResena',
          query: MUTATION_ELIMINAR_RESENA,
          variables: { id: '999999' },
        },
        {
          contextValue: contextoConUsuario({
            id: 1,
            username: 'admin',
            rol: 'admin',
            nombre: 'Administrador',
          }),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.data).toBeNull();
        const errores = respuesta.body.singleResult.errors ?? [];
        expect(errores).toHaveLength(1);
        expect(errores[0]?.extensions?.code).toBe('NOT_FOUND');
        expect(errores[0]?.message).toBe('Reseña no encontrada.');
      }
    });

    test('CA-5: id invalido devuelve BAD_USER_INPUT para ADMIN', async () => {
      const server = crearServidorApollo();
      const respuesta = await server.executeOperation<{ eliminarResena: ResenaGraphqlPrueba }>(
        {
          operationName: 'EliminarResena',
          query: MUTATION_ELIMINAR_RESENA,
          variables: { id: 'abc' },
        },
        {
          contextValue: contextoConUsuario({
            id: 1,
            username: 'admin',
            rol: 'admin',
            nombre: 'Administrador',
          }),
        },
      );

      expect(respuesta.body.kind).toBe('single');
      if (respuesta.body.kind === 'single') {
        expect(respuesta.body.singleResult.data).toBeNull();
        const errores = respuesta.body.singleResult.errors ?? [];
        expect(errores).toHaveLength(1);
        expect(errores[0]?.extensions?.code).toBe('BAD_USER_INPUT');
        expect(errores[0]?.message).toBe(
          'El id de la reseña debe ser un número entero positivo.',
        );
      }
    });
  });

  describe('CA-6: Mutaciones resetear y sembrar (solo test)', () => {
    test('CA-6: resetear limpia datos y sembrar restaura datos deterministas en entorno de test', async () => {
      const server = crearServidorApollo();

      await db.query(
        `INSERT INTO comentarios (autor, texto, calificacion) VALUES ($1, $2, $3)`,
        ['Temporal CA6', 'Debe borrarse con resetear', 4],
      );

      const respuestaResetear = await server.executeOperation<{ resetear: boolean }>(
        { operationName: 'Resetear', query: MUTATION_RESETEAR },
        { contextValue: contextoAnonimo() },
      );

      expect(respuestaResetear.body.kind).toBe('single');
      if (respuestaResetear.body.kind === 'single') {
        expect(respuestaResetear.body.singleResult.errors).toBeUndefined();
        expect(respuestaResetear.body.singleResult.data?.resetear).toBe(true);
      }

      const comentarios = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM comentarios',
      );
      const productos = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM productos',
      );
      const usuarios = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM usuarios',
      );
      expect(Number(comentarios.rows[0]?.total ?? -1)).toBe(0);
      expect(Number(productos.rows[0]?.total ?? -1)).toBe(0);
      expect(Number(usuarios.rows[0]?.total ?? -1)).toBe(0);

      const respuestaSembrar = await server.executeOperation<{ sembrar: boolean }>(
        { operationName: 'Sembrar', query: MUTATION_SEMBRAR },
        { contextValue: contextoAnonimo() },
      );

      expect(respuestaSembrar.body.kind).toBe('single');
      if (respuestaSembrar.body.kind === 'single') {
        expect(respuestaSembrar.body.singleResult.errors).toBeUndefined();
        expect(respuestaSembrar.body.singleResult.data?.sembrar).toBe(true);
      }

      const productosSembrados = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM productos',
      );
      const usuariosSembrados = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM usuarios',
      );
      const mesasSembradas = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM mesas',
      );
      expect(Number(productosSembrados.rows[0]?.total ?? 0)).toBeGreaterThan(0);
      expect(Number(usuariosSembrados.rows[0]?.total ?? 0)).toBeGreaterThan(0);
      expect(Number(mesasSembradas.rows[0]?.total ?? 0)).toBeGreaterThan(0);
    });

    test('CA-6: en produccion resetear y sembrar no estan disponibles y no modifican datos', async () => {
      const serverProd = crearServidorApollo({ produccion: true });

      await db.query(
        `INSERT INTO comentarios (autor, texto, calificacion) VALUES ($1, $2, $3)`,
        ['Persistente CA6', 'No debe borrarse en modo produccion', 5],
      );
      const antes = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM comentarios',
      );
      const totalAntes = Number(antes.rows[0]?.total ?? 0);

      const respuestaResetear = await serverProd.executeOperation<{ resetear: boolean }>(
        { operationName: 'Resetear', query: MUTATION_RESETEAR },
        { contextValue: contextoAnonimo() },
      );
      const respuestaSembrar = await serverProd.executeOperation<{ sembrar: boolean }>(
        { operationName: 'Sembrar', query: MUTATION_SEMBRAR },
        { contextValue: contextoAnonimo() },
      );

      for (const respuesta of [respuestaResetear, respuestaSembrar]) {
        expect(respuesta.body.kind).toBe('single');
        if (respuesta.body.kind === 'single') {
          const errores = respuesta.body.singleResult.errors ?? [];
          expect(errores.length).toBeGreaterThan(0);
          expect(errores[0]?.extensions?.code).toBe('BAD_USER_INPUT');
          expect(errores[0]?.message).not.toContain('resetear');
          expect(errores[0]?.message).not.toContain('sembrar');
        }
      }

      const despues = await db.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM comentarios',
      );
      expect(Number(despues.rows[0]?.total ?? 0)).toBe(totalAntes);

      await db.query('DELETE FROM comentarios WHERE autor = $1', ['Persistente CA6']);
    });
  });
});
