import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: 'src/graphql/schema.graphql',
  generates: {
    'src/graphql/generados/resolvers-types.ts': {
      plugins: ['typescript', 'typescript-resolvers'],
      config: {
        contextType: '../contexto#ContextoGraphQL',
        useTypeImports: true,
        strictScalars: true,
        maybeValue: 'T | null | undefined',
        mappers: {
          Mesa: '../mappers/pedido.mapper#MesaPadreGraphql',
          Pedido: '../mappers/pedido.mapper#PedidoPadreGraphql',
          ItemPedido: '../mappers/pedido.mapper#ItemPedidoPadreGraphql',
        },
      },
    },
  },
};

export default config;
