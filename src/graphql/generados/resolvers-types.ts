import type { GraphQLResolveInfo } from 'graphql';
import type { MesaPadreGraphql, PedidoPadreGraphql, ItemPedidoPadreGraphql } from '../mappers/pedido.mapper';
import type { ContextoGraphQL } from '../contexto';
export type Maybe<T> = T | null | undefined;
export type InputMaybe<T> = T | null | undefined;
export type RequireFields<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: NonNullable<T[P]> };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
};

export enum EstadoPedido {
  Cancelado = 'CANCELADO',
  Entregado = 'ENTREGADO',
  EnPreparacion = 'EN_PREPARACION',
  Listo = 'LISTO',
  Pendiente = 'PENDIENTE'
}

export type ItemPedido = {
  __typename?: 'ItemPedido';
  cantidad: Scalars['Int']['output'];
  producto: Producto;
  subtotal: Scalars['Int']['output'];
};

export type ItemPedidoInput = {
  cantidad: Scalars['Int']['input'];
  productoId: Scalars['ID']['input'];
};

export type Mesa = {
  __typename?: 'Mesa';
  id: Scalars['ID']['output'];
  numero: Scalars['Int']['output'];
  pedidos: Array<Pedido>;
};


export type MesaPedidosArgs = {
  estado?: InputMaybe<EstadoPedido>;
  limit?: InputMaybe<Scalars['Int']['input']>;
  offset?: InputMaybe<Scalars['Int']['input']>;
};

export type Mutation = {
  __typename?: 'Mutation';
  /** Avanza o cancela el estado de un pedido según las transiciones válidas (solo BARISTA, ADMIN). */
  cambiarEstadoPedido: Pedido;
  /** Cambia el rol de otro usuario (solo ADMIN; no permite auto-modificarse). */
  cambiarRol: Usuario;
  /** Crea un pedido nuevo con estado inicial PENDIENTE y total calculado por el servidor. */
  crearPedido: Pedido;
  /** Crea una reseña pública validando autor, texto y calificación. */
  crearResena: Resena;
  /** Elimina una reseña por id (solo ADMIN). */
  eliminarResena: Resena;
  /** Inicia sesi��n, crea la sesi��n en servidor y env��a la cookie sid. */
  login: Usuario;
  /** Invalida la sesi��n en el servidor y limpia la cookie sid. */
  logout: Scalars['Boolean']['output'];
  /** Verifica conectividad contra un host de la lista blanca sin shell (solo ADMIN). */
  probarConexion: Scalars['Boolean']['output'];
  /** [TEST] Elimina datos de negocio para dejar la base en estado limpio. */
  resetear: Scalars['Boolean']['output'];
  /** [TEST] Carga datos iniciales deterministas para pruebas. */
  sembrar: Scalars['Boolean']['output'];
};


export type MutationCambiarEstadoPedidoArgs = {
  estado: EstadoPedido;
  id: Scalars['ID']['input'];
};


export type MutationCambiarRolArgs = {
  rol: Rol;
  usuarioId: Scalars['ID']['input'];
};


export type MutationCrearPedidoArgs = {
  input: NuevoPedidoInput;
};


export type MutationCrearResenaArgs = {
  autor: Scalars['String']['input'];
  calificacion: Scalars['Int']['input'];
  texto: Scalars['String']['input'];
};


export type MutationEliminarResenaArgs = {
  id: Scalars['ID']['input'];
};


export type MutationLoginArgs = {
  contrasena: Scalars['String']['input'];
  usuario: Scalars['String']['input'];
};


export type MutationProbarConexionArgs = {
  host: Scalars['String']['input'];
};

export type NuevoPedidoInput = {
  items: Array<ItemPedidoInput>;
  mesaId?: InputMaybe<Scalars['Int']['input']>;
};

export type Pedido = {
  __typename?: 'Pedido';
  creadoEn: Scalars['String']['output'];
  estado: EstadoPedido;
  id: Scalars['ID']['output'];
  items: Array<ItemPedido>;
  mesa?: Maybe<Mesa>;
  total: Scalars['Int']['output'];
};

export type Producto = {
  __typename?: 'Producto';
  activo: Scalars['Boolean']['output'];
  descripcion: Scalars['String']['output'];
  gramos?: Maybe<Scalars['Int']['output']>;
  id: Scalars['ID']['output'];
  nombre: Scalars['String']['output'];
  precio: Scalars['Int']['output'];
  precioBase: Scalars['Int']['output'];
  precioPorGramo: Scalars['Int']['output'];
  tamano?: Maybe<Scalars['String']['output']>;
  tipo: TipoProducto;
  variedad?: Maybe<Scalars['String']['output']>;
};

export type Query = {
  __typename?: 'Query';
  /** Obtiene un pedido por su identificador (público: conocer el id alcanza). */
  pedido?: Maybe<Pedido>;
  /** Lista pedidos filtrando opcionalmente por mesaId y estado, con paginación acotada (solo BARISTA, MOZO, ADMIN). */
  pedidos: Array<Pedido>;
  /** Obtiene un producto activo del catǭlogo por su identificador. */
  producto: Producto;
  /** Lista productos activos del catǭlogo aplicando filtros opcionales. */
  productos: Array<Producto>;
  /** Agrupa unidades vendidas y facturaci��n por origen de cafǸ (solo ADMIN). */
  reportePorOrigen: Array<ReporteOrigen>;
  /** Lista reseñas públicas, de la más nueva a la más vieja. */
  resenias: Array<Resena>;
  /** Verifica que el endpoint GraphQL estǸ operativo. */
  salud: Scalars['String']['output'];
  /** Lista todos los usuarios del sistema (solo ADMIN). */
  usuarios: Array<Usuario>;
  /** Lista las variedades (or��genes) disponibles ordenadas alfabǸticamente. */
  variedades: Array<Scalars['String']['output']>;
  /** Devuelve el usuario autenticado de la sesi��n actual o null si es an��nimo. */
  yo?: Maybe<Usuario>;
};


export type QueryPedidoArgs = {
  id: Scalars['ID']['input'];
};


export type QueryPedidosArgs = {
  estado?: InputMaybe<EstadoPedido>;
  limit?: InputMaybe<Scalars['Int']['input']>;
  mesaId?: InputMaybe<Scalars['Int']['input']>;
  offset?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryProductoArgs = {
  id: Scalars['ID']['input'];
};


export type QueryProductosArgs = {
  q?: InputMaybe<Scalars['String']['input']>;
  tipo?: InputMaybe<TipoProducto>;
  variedad?: InputMaybe<Scalars['String']['input']>;
};


export type QueryReportePorOrigenArgs = {
  desde?: InputMaybe<Scalars['String']['input']>;
  hasta?: InputMaybe<Scalars['String']['input']>;
};

export type ReporteOrigen = {
  __typename?: 'ReporteOrigen';
  facturado: Scalars['Int']['output'];
  origen: Scalars['String']['output'];
  unidades: Scalars['Int']['output'];
};

export type Resena = {
  __typename?: 'Resena';
  autor: Scalars['String']['output'];
  calificacion: Scalars['Int']['output'];
  creadoEn: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  texto: Scalars['String']['output'];
};

export enum Rol {
  Admin = 'ADMIN',
  Barista = 'BARISTA',
  Cliente = 'CLIENTE',
  Mozo = 'MOZO'
}

export enum TipoProducto {
  Espresso = 'ESPRESSO',
  Filtrado = 'FILTRADO',
  Pasteleria = 'PASTELERIA'
}

export type Usuario = {
  __typename?: 'Usuario';
  id: Scalars['ID']['output'];
  nombre?: Maybe<Scalars['String']['output']>;
  rol: Rol;
  usuario: Scalars['String']['output'];
};



export type ResolverTypeWrapper<T> = Promise<T> | T;


export type ResolverWithResolve<TResult, TParent, TContext, TArgs> = {
  resolve: ResolverFn<TResult, TParent, TContext, TArgs>;
};
export type Resolver<TResult, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = ResolverFn<TResult, TParent, TContext, TArgs> | ResolverWithResolve<TResult, TParent, TContext, TArgs>;

export type ResolverFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => Promise<TResult> | TResult;

export type SubscriptionSubscribeFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => AsyncIterable<TResult> | Promise<AsyncIterable<TResult>>;

export type SubscriptionResolveFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;

export interface SubscriptionSubscriberObject<TResult, TKey extends string, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<{ [key in TKey]: TResult }, TParent, TContext, TArgs>;
  resolve?: SubscriptionResolveFn<TResult, { [key in TKey]: TResult }, TContext, TArgs>;
}

export interface SubscriptionResolverObject<TResult, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<any, TParent, TContext, TArgs>;
  resolve: SubscriptionResolveFn<TResult, any, TContext, TArgs>;
}

export type SubscriptionObject<TResult, TKey extends string, TParent, TContext, TArgs> =
  | SubscriptionSubscriberObject<TResult, TKey, TParent, TContext, TArgs>
  | SubscriptionResolverObject<TResult, TParent, TContext, TArgs>;

export type SubscriptionResolver<TResult, TKey extends string, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> =
  | ((...args: any[]) => SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>)
  | SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>;

export type TypeResolveFn<TTypes, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (
  parent: TParent,
  context: TContext,
  info: GraphQLResolveInfo
) => Maybe<TTypes> | Promise<Maybe<TTypes>>;

export type IsTypeOfResolverFn<T = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (obj: T, context: TContext, info: GraphQLResolveInfo) => boolean | Promise<boolean>;

export type NextResolverFn<T> = () => Promise<T>;

export type DirectiveResolverFn<TResult = Record<PropertyKey, never>, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = (
  next: NextResolverFn<TResult>,
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;





/** Mapping between all available schema types and the resolvers types */
export type ResolversTypes = {
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  EstadoPedido: EstadoPedido;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  ItemPedido: ResolverTypeWrapper<ItemPedidoPadreGraphql>;
  ItemPedidoInput: ItemPedidoInput;
  Mesa: ResolverTypeWrapper<MesaPadreGraphql>;
  Mutation: ResolverTypeWrapper<Record<PropertyKey, never>>;
  NuevoPedidoInput: NuevoPedidoInput;
  Pedido: ResolverTypeWrapper<PedidoPadreGraphql>;
  Producto: ResolverTypeWrapper<Producto>;
  Query: ResolverTypeWrapper<Record<PropertyKey, never>>;
  ReporteOrigen: ResolverTypeWrapper<ReporteOrigen>;
  Resena: ResolverTypeWrapper<Resena>;
  Rol: Rol;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
  TipoProducto: TipoProducto;
  Usuario: ResolverTypeWrapper<Usuario>;
};

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = {
  Boolean: Scalars['Boolean']['output'];
  ID: Scalars['ID']['output'];
  Int: Scalars['Int']['output'];
  ItemPedido: ItemPedidoPadreGraphql;
  ItemPedidoInput: ItemPedidoInput;
  Mesa: MesaPadreGraphql;
  Mutation: Record<PropertyKey, never>;
  NuevoPedidoInput: NuevoPedidoInput;
  Pedido: PedidoPadreGraphql;
  Producto: Producto;
  Query: Record<PropertyKey, never>;
  ReporteOrigen: ReporteOrigen;
  Resena: Resena;
  String: Scalars['String']['output'];
  Usuario: Usuario;
};

export type ItemPedidoResolvers<ContextType = ContextoGraphQL, ParentType extends ResolversParentTypes['ItemPedido'] = ResolversParentTypes['ItemPedido']> = {
  cantidad?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  producto?: Resolver<ResolversTypes['Producto'], ParentType, ContextType>;
  subtotal?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type MesaResolvers<ContextType = ContextoGraphQL, ParentType extends ResolversParentTypes['Mesa'] = ResolversParentTypes['Mesa']> = {
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  numero?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  pedidos?: Resolver<Array<ResolversTypes['Pedido']>, ParentType, ContextType, Partial<MesaPedidosArgs>>;
};

export type MutationResolvers<ContextType = ContextoGraphQL, ParentType extends ResolversParentTypes['Mutation'] = ResolversParentTypes['Mutation']> = {
  cambiarEstadoPedido?: Resolver<ResolversTypes['Pedido'], ParentType, ContextType, RequireFields<MutationCambiarEstadoPedidoArgs, 'estado' | 'id'>>;
  cambiarRol?: Resolver<ResolversTypes['Usuario'], ParentType, ContextType, RequireFields<MutationCambiarRolArgs, 'rol' | 'usuarioId'>>;
  crearPedido?: Resolver<ResolversTypes['Pedido'], ParentType, ContextType, RequireFields<MutationCrearPedidoArgs, 'input'>>;
  crearResena?: Resolver<ResolversTypes['Resena'], ParentType, ContextType, RequireFields<MutationCrearResenaArgs, 'autor' | 'calificacion' | 'texto'>>;
  eliminarResena?: Resolver<ResolversTypes['Resena'], ParentType, ContextType, RequireFields<MutationEliminarResenaArgs, 'id'>>;
  login?: Resolver<ResolversTypes['Usuario'], ParentType, ContextType, RequireFields<MutationLoginArgs, 'contrasena' | 'usuario'>>;
  logout?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  probarConexion?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationProbarConexionArgs, 'host'>>;
  resetear?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  sembrar?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
};

export type PedidoResolvers<ContextType = ContextoGraphQL, ParentType extends ResolversParentTypes['Pedido'] = ResolversParentTypes['Pedido']> = {
  creadoEn?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  estado?: Resolver<ResolversTypes['EstadoPedido'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  items?: Resolver<Array<ResolversTypes['ItemPedido']>, ParentType, ContextType>;
  mesa?: Resolver<Maybe<ResolversTypes['Mesa']>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type ProductoResolvers<ContextType = ContextoGraphQL, ParentType extends ResolversParentTypes['Producto'] = ResolversParentTypes['Producto']> = {
  activo?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  descripcion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  gramos?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  nombre?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  precio?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  precioBase?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  precioPorGramo?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  tamano?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  tipo?: Resolver<ResolversTypes['TipoProducto'], ParentType, ContextType>;
  variedad?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
};

export type QueryResolvers<ContextType = ContextoGraphQL, ParentType extends ResolversParentTypes['Query'] = ResolversParentTypes['Query']> = {
  pedido?: Resolver<Maybe<ResolversTypes['Pedido']>, ParentType, ContextType, RequireFields<QueryPedidoArgs, 'id'>>;
  pedidos?: Resolver<Array<ResolversTypes['Pedido']>, ParentType, ContextType, Partial<QueryPedidosArgs>>;
  producto?: Resolver<ResolversTypes['Producto'], ParentType, ContextType, RequireFields<QueryProductoArgs, 'id'>>;
  productos?: Resolver<Array<ResolversTypes['Producto']>, ParentType, ContextType, Partial<QueryProductosArgs>>;
  reportePorOrigen?: Resolver<Array<ResolversTypes['ReporteOrigen']>, ParentType, ContextType, Partial<QueryReportePorOrigenArgs>>;
  resenias?: Resolver<Array<ResolversTypes['Resena']>, ParentType, ContextType>;
  salud?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  usuarios?: Resolver<Array<ResolversTypes['Usuario']>, ParentType, ContextType>;
  variedades?: Resolver<Array<ResolversTypes['String']>, ParentType, ContextType>;
  yo?: Resolver<Maybe<ResolversTypes['Usuario']>, ParentType, ContextType>;
};

export type ReporteOrigenResolvers<ContextType = ContextoGraphQL, ParentType extends ResolversParentTypes['ReporteOrigen'] = ResolversParentTypes['ReporteOrigen']> = {
  facturado?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  origen?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  unidades?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type ResenaResolvers<ContextType = ContextoGraphQL, ParentType extends ResolversParentTypes['Resena'] = ResolversParentTypes['Resena']> = {
  autor?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  calificacion?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  creadoEn?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  texto?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type UsuarioResolvers<ContextType = ContextoGraphQL, ParentType extends ResolversParentTypes['Usuario'] = ResolversParentTypes['Usuario']> = {
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  nombre?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  rol?: Resolver<ResolversTypes['Rol'], ParentType, ContextType>;
  usuario?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type Resolvers<ContextType = ContextoGraphQL> = {
  ItemPedido?: ItemPedidoResolvers<ContextType>;
  Mesa?: MesaResolvers<ContextType>;
  Mutation?: MutationResolvers<ContextType>;
  Pedido?: PedidoResolvers<ContextType>;
  Producto?: ProductoResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
  ReporteOrigen?: ReporteOrigenResolvers<ContextType>;
  Resena?: ResenaResolvers<ContextType>;
  Usuario?: UsuarioResolvers<ContextType>;
};

