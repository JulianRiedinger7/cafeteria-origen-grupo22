import fs from 'fs';
import path from 'path';
import vm from 'vm';
import request from 'supertest';
import { afterEach, describe, expect, test, vi } from 'vitest';
import app from '../../src/app';

const RUTA_BARRA_JS = path.join(__dirname, '..', '..', 'src', 'public', 'js', 'barra.js');

interface OperacionGraphQL {
  operationName: string;
  query: string;
}

class NodoFalso {
  readonly tagName: string;
  className = '';
  textContent = '';
  hidden = false;
  type = '';
  value = '';
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  readonly children: NodoFalso[] = [];
  readonly listeners = new Map<string, Array<(ev: { target: NodoFalso; preventDefault: () => void }) => void>>();

  constructor(tagName: string) {
    this.tagName = tagName.toLowerCase();
  }

  setAttribute(nombre: string, valor: string): void {
    this.attributes.set(nombre, valor);
  }

  getAttribute(nombre: string): string | null {
    return this.attributes.get(nombre) ?? null;
  }

  appendChild(hijo: NodoFalso): NodoFalso {
    this.children.push(hijo);
    return hijo;
  }

  replaceChildren(...nodos: NodoFalso[]): void {
    this.children.length = 0;
    this.children.push(...nodos);
  }

  addEventListener(
    tipo: string,
    fn: (ev: { target: NodoFalso; preventDefault: () => void }) => void,
  ): void {
    const lista = this.listeners.get(tipo) ?? [];
    lista.push(fn);
    this.listeners.set(tipo, lista);
  }

  async disparar(tipo: string, target: NodoFalso = this): Promise<void> {
    const lista = this.listeners.get(tipo) ?? [];
    for (const fn of lista) {
      await fn({ target, preventDefault: () => undefined });
    }
  }

  textoCompleto(): string {
    return [this.textContent, ...this.children.map((c) => c.textoCompleto())].join(' ').trim();
  }

  buscarBotonesPorTexto(texto: string): NodoFalso[] {
    const encontrados: NodoFalso[] = [];
    if (this.tagName === 'button' && this.textContent.includes(texto)) {
      encontrados.push(this);
    }
    for (const hijo of this.children) {
      encontrados.push(...hijo.buscarBotonesPorTexto(texto));
    }
    return encontrados;
  }
}

function crearEntornoBarra(
  ejecutarMock: (op: OperacionGraphQL, vars?: Record<string, unknown>) => Promise<unknown>,
) {
  const nodos = new Map<string, NodoFalso>([
    ['#vista-login', new NodoFalso('section')],
    ['#vista-barra', new NodoFalso('section')],
    ['#form-login', new NodoFalso('form')],
    ['#login-usuario', new NodoFalso('input')],
    ['#login-password', new NodoFalso('input')],
    ['#login-feedback', new NodoFalso('p')],
    ['#barra-usuario', new NodoFalso('div')],
    ['#barra-feedback', new NodoFalso('p')],
    ['#lista-pendientes', new NodoFalso('div')],
    ['#lista-en-preparacion', new NodoFalso('div')],
    ['#btn-refrescar', new NodoFalso('button')],
    ['#btn-logout', new NodoFalso('button')],
  ]);

  nodos.get('#vista-barra')!.hidden = true;

  const invalidarToken = vi.fn();

  const documentFalso = {
    readyState: 'complete',
    querySelector: (sel: string) => nodos.get(sel) ?? null,
    createElement: (tag: string) => new NodoFalso(tag),
    createTextNode: (texto: string) => {
      const n = new NodoFalso('#text');
      n.textContent = texto;
      return n;
    },
    createDocumentFragment: () => new NodoFalso('#fragment'),
    addEventListener: () => undefined,
  };

  const windowFalso: Record<string, unknown> = {
    OrigenCsrf: { invalidarToken },
    OrigenGraphQL: { ejecutar: ejecutarMock },
    document: documentFalso,
    setInterval,
    clearInterval,
  };
  windowFalso.window = windowFalso;

  const codigo = fs.readFileSync(RUTA_BARRA_JS, 'utf8');
  vm.runInNewContext(codigo, {
    ...windowFalso,
    document: documentFalso,
    setInterval,
    clearInterval,
  });

  return { nodos, invalidarToken };
}

async function vaciarMicrotareas(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('Frontend · barra.html y public/js/barra.js', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('CA-1: barra.html servido por Express carga csrf.js, graphql.js y barra.js sin scripts inline', async () => {
    const res = await request(app).get('/barra.html');
    expect(res.status).toBe(200);
    expect(res.text).toContain('id="vista-login"');
    expect(res.text).toContain('id="vista-barra"');
    expect(res.text).toContain('id="lista-pendientes"');
    expect(res.text).toContain('id="lista-en-preparacion"');
    expect(res.text).toContain('id="barra-feedback"');

    const idxCsrf = res.text.indexOf('/js/csrf.js');
    const idxGql = res.text.indexOf('/js/graphql.js');
    const idxBarra = res.text.indexOf('/js/barra.js');
    expect(idxCsrf).toBeGreaterThan(-1);
    expect(idxGql).toBeGreaterThan(idxCsrf);
    expect(idxBarra).toBeGreaterThan(idxGql);

    expect(res.text).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(res.text).not.toMatch(/\son[a-z]+\s*=/i);
  });

  test('CA-2: restringe el acceso si el rol no es BARISTA o ADMIN y permite login con variables', async () => {
    const ejecutar = vi.fn(async (op: OperacionGraphQL) => {
      if (op.operationName === 'Yo') {
        return { yo: { id: '5', usuario: 'cliente', rol: 'CLIENTE', nombre: 'Cliente' } };
      }
      if (op.operationName === 'Login') {
        return { login: { id: '3', usuario: 'barista', rol: 'BARISTA', nombre: 'Barista' } };
      }
      if (op.operationName === 'ColaBarra') {
        return { pendientes: [], enPreparacion: [] };
      }
      return {};
    });

    const { nodos, invalidarToken } = crearEntornoBarra(ejecutar);
    await vaciarMicrotareas();

    expect(nodos.get('#vista-barra')!.hidden).toBe(true);
    expect(nodos.get('#login-feedback')!.textContent).toContain('BARISTA');

    nodos.get('#login-usuario')!.value = 'barista';
    nodos.get('#login-password')!.value = 'cafe123';
    await nodos.get('#form-login')!.disparar('submit');
    await vaciarMicrotareas();

    expect(invalidarToken).toHaveBeenCalled();
    expect(nodos.get('#vista-barra')!.hidden).toBe(false);
    expect(ejecutar).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: 'Login' }),
      { usuario: 'barista', contrasena: 'cafe123' },
    );
  });

  test('CA-3: trae PENDIENTE y EN_PREPARACION en UNA sola consulta y hace polling cada 10 s', async () => {
    vi.useFakeTimers();

    const ejecutar = vi.fn(async (op: OperacionGraphQL) => {
      if (op.operationName === 'Yo') {
        return { yo: { id: '3', usuario: 'barista', rol: 'BARISTA', nombre: 'Barista' } };
      }
      if (op.operationName === 'ColaBarra') {
        return {
          pendientes: [
            {
              id: '10',
              estado: 'PENDIENTE',
              creadoEn: '2026-12-20T12:00:00.000Z',
              mesa: { numero: 4 },
              items: [{ cantidad: 2, producto: { nombre: 'Espresso Mediano Colombia' } }],
            },
          ],
          enPreparacion: [
            {
              id: '11',
              estado: 'EN_PREPARACION',
              creadoEn: '2026-12-20T12:01:00.000Z',
              mesa: null,
              items: [{ cantidad: 1, producto: { nombre: 'Muffin de chocolate' } }],
            },
          ],
        };
      }
      return {};
    });

    const { nodos } = crearEntornoBarra(ejecutar);
    await vaciarMicrotareas();

    const llamadasColaInicial = ejecutar.mock.calls.filter(
      (c) => c[0].operationName === 'ColaBarra',
    );
    expect(llamadasColaInicial).toHaveLength(1);
    expect(llamadasColaInicial[0][0].query).toContain('PENDIENTE');
    expect(llamadasColaInicial[0][0].query).toContain('EN_PREPARACION');
    expect(llamadasColaInicial[0][0].query).not.toContain('gramos');

    expect(nodos.get('#lista-pendientes')!.textoCompleto()).toContain('Mesa 4');
    expect(nodos.get('#lista-pendientes')!.textoCompleto()).toContain(
      'Espresso Mediano Colombia',
    );
    expect(nodos.get('#lista-en-preparacion')!.textoCompleto()).toContain('Barra');

    await vi.advanceTimersByTimeAsync(10000);
    await vaciarMicrotareas();

    const llamadasColaDespues = ejecutar.mock.calls.filter(
      (c) => c[0].operationName === 'ColaBarra',
    );
    expect(llamadasColaDespues).toHaveLength(2);
  });

  test('CA-4: botones avanzan estado con CambiarEstadoPedido y muestran errores con textContent', async () => {
    let fallarSiguiente = false;
    const ejecutar = vi.fn(async (op: OperacionGraphQL) => {
      if (op.operationName === 'Yo') {
        return { yo: { id: '3', usuario: 'barista', rol: 'BARISTA', nombre: 'Barista' } };
      }
      if (op.operationName === 'ColaBarra') {
        return {
          pendientes: [
            {
              id: '21',
              estado: 'PENDIENTE',
              creadoEn: '2026-12-20T12:00:00.000Z',
              mesa: { numero: 2 },
              items: [{ cantidad: 1, producto: { nombre: 'Muffin de chocolate' } }],
            },
          ],
          enPreparacion: [
            {
              id: '22',
              estado: 'EN_PREPARACION',
              creadoEn: '2026-12-20T12:01:00.000Z',
              mesa: { numero: 5 },
              items: [{ cantidad: 1, producto: { nombre: 'Espresso Pocillo Brasil' } }],
            },
          ],
        };
      }
      if (op.operationName === 'CambiarEstadoPedido') {
        if (fallarSiguiente) {
          throw new Error('Transición de estado inválida');
        }
        return { cambiarEstadoPedido: { id: '21', estado: 'EN_PREPARACION' } };
      }
      return {};
    });

    const { nodos } = crearEntornoBarra(ejecutar);
    await vaciarMicrotareas();

    const btnPreparar = nodos.get('#lista-pendientes')!.buscarBotonesPorTexto('Pasar a preparación')[0];
    expect(btnPreparar).toBeDefined();
    await btnPreparar.disparar('click');
    await vaciarMicrotareas();

    expect(ejecutar).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: 'CambiarEstadoPedido' }),
      { id: '21', estado: 'EN_PREPARACION' },
    );

    fallarSiguiente = true;
    const btnListo = nodos.get('#lista-en-preparacion')!.buscarBotonesPorTexto('Marcar listo')[0];
    expect(btnListo).toBeDefined();
    await btnListo.disparar('click');
    await vaciarMicrotareas();

    expect(nodos.get('#barra-feedback')!.textContent).toContain('Transición de estado inválida');
  });

  test('CA-5: barra.js no usa fetch directo, innerHTML ni exec', () => {
    const codigo = fs.readFileSync(RUTA_BARRA_JS, 'utf8');
    expect(codigo).not.toMatch(/\bfetch\s*\(/);
    expect(codigo).not.toMatch(/\binnerHTML\b/);
    expect(codigo).not.toMatch(/\bouterHTML\b/);
    expect(codigo).not.toMatch(/\binsertAdjacentHTML\b/);
    expect(codigo).not.toMatch(/\bexec\s*\(/);
  });
});
