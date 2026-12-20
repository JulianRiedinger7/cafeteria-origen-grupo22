import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type Request, type Response, type NextFunction } from 'express';
import config from '../config';
import { requiereRol, requiereSesion } from '../middleware/auth';

const MAX_SIZE_BYTES = 2 * 1024 * 1024;

const EXTENSIONES_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function detectarMime(buffer: Buffer): string | null {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (buffer.length >= 6) {
    const header = buffer.toString('ascii', 0, 6);
    if (header === 'GIF87a' || header === 'GIF89a') return 'image/gif';
  }

  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Única ruta REST funcional conservada junto a `GET /api/salud`:
 * `POST /api/admin/imagenes` con las validaciones de extensión, magic bytes
 * MIME, límite de 2 MB, nombre UUID aleatorio y control de path traversal del TP4.
 */
export function manejadorSubidaImagen(req: Request, res: Response, next: NextFunction): void {
  try {
    const cuerpo = (req.body || {}) as Record<string, unknown>;
    const { nombre, contenidoBase64 } = cuerpo;

    if (typeof nombre !== 'string' || typeof contenidoBase64 !== 'string') {
      res.status(400).json({ error: 'Falta el nombre o el contenido del archivo.' });
      return;
    }

    if (!nombre || !contenidoBase64) {
      res.status(400).json({ error: 'Falta el archivo.' });
      return;
    }

    const ext = path.extname(nombre).toLowerCase();
    const mimeEsperado = EXTENSIONES_MIME[ext];
    if (!mimeEsperado) {
      res.status(400).json({ error: 'Extensión de archivo no permitida.' });
      return;
    }

    const buffer = Buffer.from(contenidoBase64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_SIZE_BYTES) {
      res.status(400).json({ error: 'Archivo vacío o demasiado grande.' });
      return;
    }

    const mimeReal = detectarMime(buffer);
    if (!mimeReal || mimeReal !== mimeEsperado) {
      res
        .status(400)
        .json({ error: 'El contenido del archivo no corresponde a una imagen válida.' });
      return;
    }

    fs.mkdirSync(config.uploadsDir, { recursive: true });

    const nombreSeguro = `${crypto.randomUUID()}${ext}`;
    const destino = path.join(config.uploadsDir, nombreSeguro);
    const dirBase = path.resolve(config.uploadsDir) + path.sep;
    if (!path.resolve(destino).startsWith(dirBase)) {
      res.status(400).json({ error: 'Nombre de archivo inválido.' });
      return;
    }

    fs.writeFileSync(destino, buffer);

    res.json({
      mensaje: 'Archivo subido.',
      url: `/uploads/${nombreSeguro}`,
      bytes: buffer.length,
    });
  } catch (err) {
    next(err);
  }
}

const router = express.Router();
router.post(
  '/',
  requiereSesion,
  requiereRol('admin'),
  express.json({ limit: '3mb' }),
  manejadorSubidaImagen,
);

export default router;
