/**
 * DataLoaders creados por petición para evitar consultas N+1 (Funcionalidad 10).
 *
 * IMPORTANTE: `crearLoaders()` se invoca una vez por cada request dentro de
 * `crearContexto()` para no compartir caché entre usuarios ni peticiones.
 */
export interface Loaders {
  // Cada funcionalidad que requiera batching agrega aquí su loader tipado.
}

export function crearLoaders(): Loaders {
  return {};
}
