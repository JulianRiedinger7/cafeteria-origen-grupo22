import type { Comentario } from '../../tipos';
import type { Resena } from '../generados/resolvers-types';

export function mapearResenaGraphql(comentario: Comentario): Resena {
  return {
    id: String(comentario.id),
    autor: comentario.autor ?? '',
    texto: comentario.texto ?? '',
    calificacion: comentario.calificacion ?? 0,
    creadoEn: new Date(comentario.creado_en).toISOString(),
  };
}
