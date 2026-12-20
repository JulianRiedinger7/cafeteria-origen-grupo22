import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, test } from 'vitest';
import { CONTROLES, evaluar, evaluarTodos } from '../../scripts/check-security';

const RAIZ = path.resolve(__dirname, '..', '..');
const RUTA_SCRIPT = path.join(RAIZ, 'scripts', 'check-security.ts');

describe('Checklist estático de seguridad (scripts/check-security.ts) · Spec 021', () => {
  test('CA-1: conserva los 37 controles críticos del TP4, agrega GQL-01..GQL-10 (Fallas 25-32) y todos pasan', () => {
    const ids = new Set(CONTROLES.map((c) => c.id));

    const idsGraphqlFallas = [
      'GQL-01',
      'GQL-02',
      'GQL-03',
      'GQL-04',
      'GQL-05',
      'GQL-06',
      'GQL-07',
      'GQL-08',
      'GQL-09',
      'GQL-10',
    ];
    for (const id of idsGraphqlFallas) {
      expect(ids.has(id), `Falta el control crítico ${id}`).toBe(true);
      const control = CONTROLES.find((c) => c.id === id);
      expect(control?.categoria).toBe('Seguridad GraphQL');
      expect(control?.critico).toBe(true);
    }

    const criticosNoGraphql = CONTROLES.filter(
      (c) => c.critico && c.categoria !== 'Seguridad GraphQL',
    );
    expect(criticosNoGraphql).toHaveLength(37);

    const resumen = evaluarTodos();
    expect(resumen.criticosTotales).toBe(49);
    expect(resumen.criticosFallados).toBe(0);
    expect(resumen.criticosAprobados).toBe(49);
  });

  test('CA-2: incluye GQL-11 (sin any), GQL-12 (Zod/DataLoader/cliente), amplía rutas TP4 y detecta regresiones reales', () => {
    const gql11 = CONTROLES.find((c) => c.id === 'GQL-11');
    const gql12 = CONTROLES.find((c) => c.id === 'GQL-12');
    expect(gql11?.critico).toBe(true);
    expect(gql11?.categoria).toBe('Seguridad GraphQL');
    expect(gql12?.critico).toBe(true);
    expect(gql12?.categoria).toBe('Seguridad GraphQL');

    // Ampliación de controles TP4 hacia la capa GraphQL e imágenes
    const sqli01 = CONTROLES.find((c) => c.id === 'SQLI-01');
    const xss02 = CONTROLES.find((c) => c.id === 'XSS-02');
    const val04 = CONTROLES.find((c) => c.id === 'VAL-04');
    const val05 = CONTROLES.find((c) => c.id === 'VAL-05');
    const auth11 = CONTROLES.find((c) => c.id === 'AUTH-11');
    const auth12 = CONTROLES.find((c) => c.id === 'AUTH-12');
    const auth14 = CONTROLES.find((c) => c.id === 'AUTH-14');
    const cmd02 = CONTROLES.find((c) => c.id === 'CMD-02');
    const cmd03 = CONTROLES.find((c) => c.id === 'CMD-03');

    expect(sqli01?.archivos).toContain('src/graphql');
    expect(xss02?.archivos).toContain('src/graphql');
    expect(val04?.archivos).toContain('src/routes/imagenes.routes.ts');
    expect(val05?.archivos).toContain('src/routes/imagenes.routes.ts');
    expect(auth11?.archivos).toContain('src/graphql/resolvers/mutation.resolver.ts');
    expect(auth12?.archivos).toContain('src/graphql/resolvers/mutation.resolver.ts');
    expect(auth14?.archivos).toContain('src/graphql/resolvers');
    expect(cmd02?.archivos).toContain('src/services/conexion.service.ts');
    expect(cmd03?.archivos).toContain('src/services/conexion.service.ts');

    // Detección real de archivos vulnerables (sin falsos positivos)
    const dirTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'origen-check-sec-'));
    try {
      const servidorVulnerable = path.join(dirTemp, 'servidor.ts');
      fs.writeFileSync(
        servidorVulnerable,
        'export const server = new ApolloServer({ introspection: true });\n',
        'utf8',
      );
      const gql06 = CONTROLES.find((c) => c.id === 'GQL-06');
      expect(gql06).toBeDefined();
      expect(evaluar({ ...gql06!, archivos: [servidorVulnerable] }).ok).toBe(false);

      const mesaVulnerable = path.join(dirTemp, 'mesa.resolver.ts');
      fs.writeFileSync(
        mesaVulnerable,
        'export const mesaResolvers = { Mesa: { pedidos: () => [] } };\n',
        'utf8',
      );
      const gql07 = CONTROLES.find((c) => c.id === 'GQL-07');
      expect(gql07).toBeDefined();
      expect(evaluar({ ...gql07!, archivos: [mesaVulnerable] }).ok).toBe(false);

      const codigoConAny = path.join(dirTemp, 'inseguro.ts');
      fs.writeFileSync(codigoConAny, 'export function f(x: any): unknown { return x; }\n', 'utf8');
      expect(evaluar({ ...gql11!, archivos: [codigoConAny] }).ok).toBe(false);
    } finally {
      fs.rmSync(dirTemp, { recursive: true, force: true });
    }
  });

  test('CA-3: ejecución CLI de check-security.ts finaliza con código 0, imprime SEGURIDAD GRAPHQL y reporta 49/49', () => {
    const ejecucion = spawnSync(process.execPath, ['--import', 'tsx', RUTA_SCRIPT], {
      cwd: RAIZ,
      encoding: 'utf8',
      shell: false,
    });

    expect(ejecucion.status).toBe(0);
    expect(ejecucion.stdout).toContain('SEGURIDAD GRAPHQL');
    expect(ejecucion.stdout).toContain('(49/49)');
  });
});
