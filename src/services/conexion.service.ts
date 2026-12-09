import { spawn } from 'child_process';

/** Lista blanca de servidores permitidos para pruebas de conectividad (Falla 20). */
export const HOSTS_PERMITIDOS = [
  '127.0.0.1',
  'localhost',
  'db',
  'proveedor.origen.com',
] as const;

export type HostPermitido = (typeof HOSTS_PERMITIDOS)[number];

const CONJUNTO_HOSTS: ReadonlySet<string> = new Set(HOSTS_PERMITIDOS);

export function esHostPermitido(host: string): host is HostPermitido {
  return CONJUNTO_HOSTS.has(host);
}

/**
 * Ejecuta una prueba de conectividad contra un host de la lista blanca usando
 * `spawn` con `{ shell: false }` (sin invocar `/bin/sh` ni `cmd.exe`).
 */
export function probarConexion(host: HostPermitido): Promise<boolean> {
  if (!esHostPermitido(host)) {
    return Promise.resolve(false);
  }

  const flagCantidad = process.platform === 'win32' ? '-n' : '-c';

  return new Promise<boolean>((resolve) => {
    let finalizado = false;
    const proceso = spawn('ping', [flagCantidad, '1', host], { shell: false });

    const temporizador = setTimeout(() => {
      if (finalizado) return;
      finalizado = true;
      proceso.kill();
      resolve(false);
    }, 5000);

    proceso.on('error', () => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(temporizador);
      resolve(false);
    });

    proceso.on('close', (codigo) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(temporizador);
      resolve(codigo === 0);
    });
  });
}
