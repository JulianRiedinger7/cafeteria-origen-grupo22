import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { describe, expect, test, vi } from 'vitest';

const RUTA_APP_JS = path.join(__dirname, '..', '..', 'src', 'public', 'js', 'app.js');

interface NodoFalso {
  tagName: string;
  id: string;
  className: string;
  textContent: string;
  value: string;
  hidden: boolean;
  children: NodoFalso[];
  attrs: Record<string, string>;
  dataset: Record<string, string>;
  listeners: Record<string, Array<(ev: unknown) => unknown | Promise<unknown>>>;
  firstChild: NodoFalso | null;
  appendChild: (n: NodoFalso) => NodoFalso;
  removeChild: (n: NodoFalso) => NodoFalso;
  replaceChildren: (...n: NodoFalso[]) => void;
  insertAdjacentHTML: (_pos: string, html: string) => void;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  addEventListener: (t: string, fn: (ev: unknown) => unknown) => void;
  dispatchEvent: (ev: { type: string; preventDefault?: () => void; target?: unknown }) => unknown;
  querySelector: (sel: string) => NodoFalso | null;
  querySelectorAll: (sel: string) => NodoFalso[];
  closest: (sel: string) => NodoFalso | null;
  reset: () => void;
}

function crearNodo(tag = 'div'): NodoFalso {
  const nodo: NodoFalso = {
    tagName: tag.toUpperCase(), id: '', className: '', textContent: '', value: '', hidden: false,
    children: [], attrs: {}, dataset: {}, listeners: {}, firstChild: null,
    appendChild(n) { this.children.push(n); this.firstChild = this.children[0] ?? null; return n; },
    removeChild(n) { this.children = this.children.filter((x) => x !== n); this.firstChild = this.children[0] ?? null; return n; },
    replaceChildren(...ns) { this.children = [...ns]; this.firstChild = this.children[0] ?? null; this.textContent = ''; },
    insertAdjacentHTML() { /* legacy no-op for old app */ },
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v); },
    getAttribute(k) { if (k === 'id') return this.id || null; if (k.startsWith('data-')) return this.dataset[k.slice(5)] ?? null; return this.attrs[k] ?? null; },
    addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); },
    dispatchEvent(ev) { const list = this.listeners[ev.type] ?? []; for (const fn of list) fn(ev); return true; },
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; },
    querySelectorAll(sel) {
      const out: NodoFalso[] = [];
      const match = (n: NodoFalso): boolean => {
        if (sel.startsWith('#')) return n.id === sel.slice(1);
        if (sel.startsWith('.')) return n.className.split(/\s+/).includes(sel.slice(1));
        return n.tagName.toLowerCase() === sel.toLowerCase();
      };
      const walk = (n: NodoFalso) => { for (const c of n.children) { if (match(c)) out.push(c); walk(c); } };
      walk(this);
      return out;
    },
    closest(sel) {
      if (sel.startsWith('.')) return this.className.split(/\s+/).includes(sel.slice(1)) ? this : null;
      if (sel.startsWith('#')) return this.id === sel.slice(1) ? this : null;
      return null;
    },
    reset() { this.value = ''; },
  };
  return nodo;
}

function crearDocumento() {
  const elementos = new Map<string, NodoFalso>();
  const porId = (id: string) => {
    if (!elementos.has(id)) { const n = crearNodo(); n.id = id; elementos.set(id, n); }
    return elementos.get(id)!;
  };
  ['productos-grid', 'resultado-busqueda', 'carrito', 'resumen-carrito', 'resumen-total', 'pedido-feedback', 'form-pedido', 'pedido-mesa', 'pedido-cliente', 'form-resena', 'resena-feedback', 'resena-autor', 'resena-texto', 'resena-calificacion', 'lista-resenas', 'filtro-variedad', 'filtro-busqueda'].forEach(porId);
  const doc = {
    readyState: 'loading', body: crearNodo('body'), createElement: (tag: string) => crearNodo(tag),
    createDocumentFragment: () => crearNodo('fragment'),
    querySelector: (sel: string) => (sel.startsWith('#') ? porId(sel.slice(1)) : null),
    querySelectorAll: () => [] as NodoFalso[], addEventListener: vi.fn(),
    getElementById: (id: string) => porId(id),
  };
  return { doc, porId };
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

describe('app.js migración GraphQL - CA-1', () => {
  test('CA-1: enviar pedido usa CrearPedido GraphQL con input {mesaId, items} y no llama POST /api/pedidos', async () => {
    const codigo = fs.readFileSync(RUTA_APP_JS, 'utf8');
    const { doc, porId } = crearDocumento();

    const ejecutar = vi.fn(async (op: { operationName: string }) => {
      if (op.operationName === 'DatosCatalogo') {
        return { productos: [{ id: '1', nombre: 'Espresso', tipo: 'ESPRESSO', variedad: 'Colombia', precio: 2500, descripcion: 'x', tamano: 'Mediano', gramos: 18, precioBase: 2500, precioPorGramo: 140, activo: true }], variedades: ['Colombia'] };
      }
      if (op.operationName === 'CrearPedido') {
        return { crearPedido: { id: '99', estado: 'PENDIENTE', total: 5000, creadoEn: '2026-01-01', mesa: { id: '4', numero: 4 }, items: [{ cantidad: 2, subtotal: 5000, producto: { id: '1', nombre: 'Espresso', precio: 2500 } }] } };
      }
      if (op.operationName === 'Resenas') return { resenias: [] };
      return {};
    });

    // Stub REST legacy para que el app viejo pueda cargar (y podamos detectar que NO debe usarse en CA-1)
    const apiRest = vi.fn(async (url: string) => {
      if (String(url).startsWith('/productos') || String(url).startsWith('/comentarios')) {
        return { ok: true, status: 200, data: { productos: [{ id: '1', nombre: 'Espresso', tipo: 'espresso', variedad: 'Colombia', precio: 2500, descripcion: 'x' }], variedades: ['Colombia'], filtros: {}, total: 1, comentarios: [] } };
      }
      if (String(url) === '/pedidos') return { ok: true, status: 200, data: { id: 99, total: 5000, mesa: '4' } };
      return { ok: false, status: 404, data: { error: 'no' } };
    });

    const storage = new Map<string, string>([['origen.carrito', JSON.stringify([{ id: '1', nombre: 'Espresso', precio: 2500, cantidad: 2 }])]]);
    const localStorage = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) };

    const contexto: Record<string, unknown> = {
      window: {
        OrigenGraphQL: { crearCliente: () => ({ ejecutar }), ejecutar },
        OrigenCsrf: { api: apiRest, obtenerToken: vi.fn(async () => 'tok') },
      },
      document: doc,
      localStorage,
      fetch: vi.fn(),
      console,
      URLSearchParams,
      setTimeout: (fn: () => void) => { fn(); return 1; },
      clearTimeout: () => undefined,
    };
    contexto.globalThis = contexto;
    vm.createContext(contexto);
    vm.runInContext(codigo, contexto);

    const add = (doc.addEventListener as unknown as ReturnType<typeof vi.fn>);
    const initCall = add.mock.calls.find((c: unknown[]) => c[0] === 'DOMContentLoaded');
    expect(initCall, 'app.js debe registrar DOMContentLoaded').toBeDefined();
    (initCall![1] as () => void)();
    await flush();

    porId('pedido-mesa').value = '4';
    porId('pedido-cliente').value = 'Ana';
    const form = porId('form-pedido');
    const submit = form.listeners['submit']?.[0];
    expect(submit, 'form-pedido debe tener handler submit').toBeDefined();
    await submit!({ preventDefault: () => undefined, target: form });
    await flush();

    const crearCalls = ejecutar.mock.calls.filter((c: unknown[]) => (c[0] as { operationName?: string }).operationName === 'CrearPedido');
    expect(crearCalls, 'debe ejecutar mutation CrearPedido por GraphQL').toHaveLength(1);
    const vars = crearCalls[0][1] as { input: { mesaId: number | null; items: Array<{ productoId: string; cantidad: number }> } };
    expect(vars.input.mesaId).toBe(4);
    expect(vars.input.items).toEqual([{ productoId: '1', cantidad: 2 }]);
    expect(vars.input).not.toHaveProperty('cliente');
    expect(vars.input).not.toHaveProperty('mesa');

    const llamadasPedidosRest = apiRest.mock.calls.filter((c: unknown[]) => String(c[0]).includes('/pedidos') || String(c[0]).includes('/api/pedidos'));
    expect(llamadasPedidosRest, 'no debe usar REST /pedidos').toHaveLength(0);

    const feedback = porId('pedido-feedback');
    expect(feedback.className).toContain('is-ok');
    expect(feedback.textContent).toContain('99');
    expect(JSON.parse(storage.get('origen.carrito') ?? '[]')).toEqual([]);
  });
});
