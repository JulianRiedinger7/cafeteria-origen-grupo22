/**
 * Rate limiter por intento fallido de inicio de sesión para GraphQL (Falla 26).
 *
 * A diferencia de `express-rate-limit` (que cuenta peticiones HTTP), este
 * servicio contabiliza cada intento fallido en una ventana deslizante por
 * cuenta normalizada y por IP real del cliente.
 */

export const VENTANA_LOGIN_MS = 15 * 60 * 1000;
export const MAX_INTENTOS_FALLIDOS_LOGIN = 5;

export interface ClaveIntentoLogin {
  usuario: string;
  ip?: string;
  ahora?: number;
}

const intentosPorClave = new Map<string, number[]>();

function obtenerClaves(usuario: string, ip?: string): string[] {
  const claves: string[] = [];
  const usuarioNormalizado = usuario.trim().toLowerCase();
  if (usuarioNormalizado.length > 0) {
    claves.push(`cuenta:${usuarioNormalizado}`);
  }
  const ipNormalizada = ip?.trim();
  if (ipNormalizada && ipNormalizada.length > 0) {
    claves.push(`ip:${ipNormalizada}`);
  }
  return claves;
}

function obtenerIntentosVigentes(clave: string, ahora: number): number[] {
  const existentes = intentosPorClave.get(clave);
  if (!existentes) return [];

  const limiteInferior = ahora - VENTANA_LOGIN_MS;
  const vigentes = existentes.filter((marca) => marca > limiteInferior);
  if (vigentes.length === 0) {
    intentosPorClave.delete(clave);
  } else if (vigentes.length !== existentes.length) {
    intentosPorClave.set(clave, vigentes);
  }
  return vigentes;
}

/** Devuelve `true` si la cuenta o la IP alcanzaron el límite de fallos recientes. */
export function estaBloqueadoLogin({
  usuario,
  ip,
  ahora = Date.now(),
}: ClaveIntentoLogin): boolean {
  const claves = obtenerClaves(usuario, ip);
  return claves.some(
    (clave) => obtenerIntentosVigentes(clave, ahora).length >= MAX_INTENTOS_FALLIDOS_LOGIN,
  );
}

/** Registra un intento de login fallido para la cuenta y (si existe) la IP. */
export function registrarIntentoFallidoLogin({
  usuario,
  ip,
  ahora = Date.now(),
}: ClaveIntentoLogin): void {
  const claves = obtenerClaves(usuario, ip);
  for (const clave of claves) {
    const vigentes = obtenerIntentosVigentes(clave, ahora);
    vigentes.push(ahora);
    intentosPorClave.set(clave, vigentes);
  }
}

/** Limpia todos los contadores en memoria (útil para aislamiento en tests). */
export function reiniciarRateLimitLogin(): void {
  intentosPorClave.clear();
}
