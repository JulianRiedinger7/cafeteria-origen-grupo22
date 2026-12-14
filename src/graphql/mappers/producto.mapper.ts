import type { ProductoConPrecio, TipoProducto as TipoProductoDb } from '../../tipos';
import {
  TipoProducto as TipoProductoGraphql,
  type Producto as ProductoGraphql,
} from '../generados/resolvers-types';

const MAPA_TIPO_DB_A_GQL: Record<TipoProductoDb, TipoProductoGraphql> = {
  espresso: TipoProductoGraphql.Espresso,
  filtrado: TipoProductoGraphql.Filtrado,
  pasteleria: TipoProductoGraphql.Pasteleria,
};

const MAPA_TIPO_GQL_A_DB: Record<TipoProductoGraphql, TipoProductoDb> = {
  [TipoProductoGraphql.Espresso]: 'espresso',
  [TipoProductoGraphql.Filtrado]: 'filtrado',
  [TipoProductoGraphql.Pasteleria]: 'pasteleria',
};

export function tipoProductoDbAGraphql(tipo: TipoProductoDb): TipoProductoGraphql {
  return MAPA_TIPO_DB_A_GQL[tipo];
}

export function tipoProductoGraphqlADb(tipo: TipoProductoGraphql): TipoProductoDb {
  return MAPA_TIPO_GQL_A_DB[tipo];
}

/**
 * Convierte un producto del catálogo/servicio al tipo GraphQL `Producto`,
 * normalizando columnas `NUMERIC` a enteros.
 */
export function mapearProductoGraphql(producto: ProductoConPrecio): ProductoGraphql {
  return {
    id: String(producto.id),
    nombre: producto.nombre,
    tipo: tipoProductoDbAGraphql(producto.tipo),
    variedad: producto.variedad ?? null,
    tamano: producto.tamano ?? null,
    gramos: producto.gramos ?? null,
    precioBase: Math.round(Number(producto.precio_base)),
    precioPorGramo: Math.round(Number(producto.precio_por_gramo)),
    precio: Math.round(producto.precio),
    descripcion: producto.descripcion ?? '',
    activo: producto.activo,
  };
}
