import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { describe, expect, it, test, vi } from 'vitest';

const RUTA_APP_JS = path.join(__dirname, '..', '..', 'src', 'public', 'js', 'app.js');
const RUTA_INDEX_HTML = path.join(__dirname, '..', '..', 'src', 'public', 'index.html');

interface NodoFalso {
  tagName: string; id: string; className: string; textContent: string; value: string; hidden: boolean;
  children: NodoFalso[]; attrs: Record<string, string>; dataset: Record<string, string>;
  listeners: Record<string, Array<(ev: unknown) => unknown | Promise<unknown>>>; firstChild: NodoFalso | null;
  appendChild: (n: NodoFalso) => NodoFalso; removeChild: (n: NodoFalso) => NodoFalso;
  replaceChildren: (...n: NodoFalso[]) => void; append: (...n: Array<NodoFalso | string>) => void; insertAdjacentHTML: (_p: string, h: string) => void;
  setAttribute: (k: string, v: string) => void; getAttribute: (k: string) => string | null;
  addEventListener: (t: string, fn: (ev: unknown) => unknown) => void;
  dispatchEvent: (ev: { type: string; preventDefault?: () => void; target?: unknown }) => unknown;
  querySelector: (sel: string) => NodoFalso | null; querySelectorAll: (sel: string) => NodoFalso[];
  closest: (sel: string) => NodoFalso | null; reset: () => void;
}
function crearNodo(tag = 'div'): NodoFalso {
  const nodo: NodoFalso = {
    tagName: tag.toUpperCase(), id: '', className: '', value: '', hidden: false,
    children: [], attrs: {}, dataset: {}, listeners: {}, firstChild: null,
    get textContent() { if (this.children.length === 0) return (this as unknown as { _text: string })._text; return this.children.map((c: NodoFalso) => c.textContent).join(''); },
    set textContent(v: string) { (this as unknown as { _text: string })._text = v; this.children = []; this.firstChild = null; },
    appendChild(n) { (n as unknown as { parent?: NodoFalso | null }).parent = this; this.children.push(n); this.firstChild = this.children[0] ?? null; return n; },
    removeChild(n) { this.children = this.children.filter((x) => x !== n); this.firstChild = this.children[0] ?? null; return n; },
    replaceChildren(...ns) { this.children = []; this.firstChild = null; (this as unknown as { _text: string })._text = ''; ns.forEach((n)=> (this as unknown as NodoFalso).appendChild(n)); },
    append(...ns: Array<NodoFalso | string>) { ns.forEach((n)=> { if (typeof n === 'string') { const t = crearNodo('#text'); t.textContent = n; this.appendChild(t); } else { this.appendChild(n); } }); },
    insertAdjacentHTML() { /* legacy */ },
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); if (k === 'class') this.className = String(v); if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v); },
    getAttribute(k) { if (k === 'id') return this.id || null; if (k === 'class') return this.className; if (k.startsWith('data-')) return this.dataset[k.slice(5)] ?? null; return this.attrs[k] ?? null; },
    addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); },
    dispatchEvent(ev) { const list = this.listeners[ev.type] ?? []; for (const fn of list) fn({ ...ev, target: ev.target ?? this }); return true; },
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; },
    querySelectorAll(sel) {
      const out: NodoFalso[] = [];
      const match = (n: NodoFalso): boolean => {
        if (sel.startsWith('#')) return n.id === sel.slice(1);
        if (sel.startsWith('.')) return n.className.split(/\s+/).includes(sel.slice(1));
        const attr = sel.match(/^\[data-([a-z-]+)(="([^"]*)")?\]$/);
        if (attr) return (n.dataset[attr[1]] ?? null) === (attr[3] ?? n.dataset[attr[1]]);
        return n.tagName.toLowerCase() === sel.toLowerCase();
      };
      const walk = (n: NodoFalso) => { for (const c of n.children) { if (match(c)) out.push(c); walk(c); } };
      walk(this); return out;
    },
    closest(sel) {
      const match = (n: NodoFalso): boolean => {
        if (sel.startsWith('.')) return n.className.split(/\s+/).includes(sel.slice(1));
        if (sel.startsWith('#')) return n.id === sel.slice(1);
        return n.tagName.toLowerCase() === sel.toLowerCase();
      };
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      let cur: NodoFalso | null = this;
      while (cur) { if (match(cur)) return cur; cur = (cur as unknown as { parent?: NodoFalso | null }).parent ?? null; }
      return match(this) ? this : null;
    },
    reset() { this.value = ''; },
  };
  (nodo as unknown as { classList: { add: (c: string) => void; remove: (c: string) => void; contains: (c: string) => boolean; toggle: (c: string) => void } }).classList = {
    add(c: string) { if (!nodo.className.split(/\s+/).includes(c)) nodo.className = (nodo.className ? nodo.className + ' ' : '') + c; },
    remove(c: string) { nodo.className = nodo.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
    contains(c: string) { return nodo.className.split(/\s+/).includes(c); },
    toggle(c: string) { if (this.contains(c)) this.remove(c); else this.add(c); },
  };
  return nodo;
}
function crearDocumento(opciones?: { chips?: Array<{ tipo: string; activo?: boolean }> }) {
  const elementos = new Map<string, NodoFalso>();
  const porId = (id: string) => { if (!elementos.has(id)) { const n = crearNodo(); n.id = id; elementos.set(id, n); } return elementos.get(id)!; };
  ['productos-grid', 'resultado-busqueda', 'carrito', 'resumen-carrito', 'resumen-total', 'pedido-feedback', 'form-pedido', 'pedido-mesa', 'pedido-cliente', 'form-resena', 'resena-feedback', 'resena-autor', 'resena-texto', 'resena-calificacion', 'lista-resenas', 'filtro-variedad', 'filtro-busqueda'].forEach(porId);
  const body = crearNodo('body');
  for (const id of Array.from(elementos.keys())) body.appendChild(porId(id));
  const chips = (opciones?.chips ?? []).map((c) => { const n = crearNodo('button'); n.className = c.activo ? 'chip is-active' : 'chip'; n.dataset.tipo = c.tipo; n.setAttribute('data-tipo', c.tipo); body.appendChild(n); return n; });
  const doc = { readyState: 'loading', body, createElement: (tag: string) => crearNodo(tag), createDocumentFragment: () => crearNodo('fragment'), querySelector: (sel: string) => (sel.startsWith('#') ? porId(sel.slice(1)) : body.querySelector(sel)), querySelectorAll: (sel: string) => (sel === '.chip' ? chips : body.querySelectorAll(sel)), addEventListener: vi.fn(), getElementById: (id: string) => porId(id) };
  return { doc, porId, chips };
}
async function flush() { await Promise.resolve(); await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); }

describe('app.js migración GraphQL - CA-1', () => {
  test('CA-1: enviar pedido usa CrearPedido GraphQL con input {mesaId, items} y no llama POST /api/pedidos', async () => {
    const codigo = fs.readFileSync(RUTA_APP_JS, 'utf8');
    const { doc, porId } = crearDocumento();
    const ejecutar = vi.fn(async (op: { operationName: string }, _variables: { input: { mesaId: number | null; items: Array<{ productoId: string; cantidad: number }> } }) => {
      if (op.operationName === 'DatosCatalogo') return { productos: [{ id: '1', nombre: 'Espresso', tipo: 'ESPRESSO', variedad: 'Colombia', precio: 2500, descripcion: 'x', tamano: 'Mediano', gramos: 18, precioBase: 2500, precioPorGramo: 140, activo: true }], variedades: ['Colombia'] };
      if (op.operationName === 'CrearPedido') return { crearPedido: { id: '99', estado: 'PENDIENTE', total: 5000, creadoEn: '2026-01-01', mesa: { id: '4', numero: 4 }, items: [{ cantidad: 2, subtotal: 5000, producto: { id: '1', nombre: 'Espresso', precio: 2500 } }] } };
      if (op.operationName === 'Resenas') return { resenias: [] };
      return {};
    });
    const apiRest = vi.fn(async (url: string) => {
      if (String(url).startsWith('/productos') || String(url).startsWith('/comentarios')) return { ok: true, status: 200, data: { productos: [{ id: '1', nombre: 'Espresso', tipo: 'espresso', variedad: 'Colombia', precio: 2500, descripcion: 'x' }], variedades: ['Colombia'], filtros: {}, total: 1, comentarios: [] } };
      if (String(url) === '/pedidos') return { ok: true, status: 200, data: { id: 99, total: 5000, mesa: '4' } };
      return { ok: false, status: 404, data: { error: 'no' } };
    });
    const storage = new Map<string, string>([['origen.carrito', JSON.stringify([{ id: '1', nombre: 'Espresso', precio: 2500, cantidad: 2 }])]]);
    const contexto: Record<string, unknown> = { window: { OrigenGraphQL: { crearCliente: () => ({ ejecutar }), ejecutar }, OrigenCsrf: { api: apiRest, obtenerToken: vi.fn(async () => 'tok') } }, document: doc, localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) }, fetch: vi.fn(), console, URLSearchParams, setTimeout: (fn: () => void) => { fn(); return 1; }, clearTimeout: () => undefined };
    contexto.globalThis = contexto; vm.createContext(contexto); vm.runInContext(codigo, contexto);
    const add = (doc.addEventListener as unknown as ReturnType<typeof vi.fn>);
    const initCall = add.mock.calls.find((c: unknown[]) => c[0] === 'DOMContentLoaded');
    expect(initCall, 'app.js debe registrar DOMContentLoaded').toBeDefined();
    (initCall![1] as () => void)(); await flush();
    porId('pedido-mesa').value = '4'; porId('pedido-cliente').value = 'Ana';
    const form = porId('form-pedido'); const submit = form.listeners['submit']?.[0];
    expect(submit, 'form-pedido debe tener handler submit').toBeDefined();
    await submit!({ preventDefault: () => undefined, target: form }); await flush();
    const crearCalls = ejecutar.mock.calls.filter((c: unknown[]) => (c[0] as { operationName?: string }).operationName === 'CrearPedido');
    expect(crearCalls, 'debe ejecutar mutation CrearPedido por GraphQL').toHaveLength(1);
    const vars = crearCalls[0][1] as { input: { mesaId: number | null; items: Array<{ productoId: string; cantidad: number }> } };
    expect(vars.input.mesaId).toBe(4);
    expect(vars.input.items).toEqual([{ productoId: '1', cantidad: 2 }]);
    expect(vars.input).not.toHaveProperty('cliente'); expect(vars.input).not.toHaveProperty('mesa');
    const llamadasPedidosRest = apiRest.mock.calls.filter((c: unknown[]) => String(c[0]).includes('/pedidos') || String(c[0]).includes('/api/pedidos'));
    expect(llamadasPedidosRest, 'no debe usar REST /pedidos').toHaveLength(0);
    expect(porId('pedido-feedback').className).toContain('is-ok');
    expect(porId('pedido-feedback').textContent).toContain('99');
    expect(JSON.parse(storage.get('origen.carrito') ?? '[]')).toEqual([]);
  });
});

describe('app.js migración GraphQL - CA-2', () => {
  test('CA-2: index.html carga csrf.js, graphql.js y app.js en orden y sin handlers inline', () => {
    const html = fs.readFileSync(RUTA_INDEX_HTML, 'utf8');
    const iCsrf = html.indexOf('/js/csrf.js');
    const iGraphql = html.indexOf('/js/graphql.js');
    const iApp = html.indexOf('/js/app.js');
    expect(iCsrf, 'debe cargar /js/csrf.js').toBeGreaterThan(-1);
    expect(iGraphql, 'debe cargar /js/graphql.js').toBeGreaterThan(-1);
    expect(iApp, 'debe cargar /js/app.js').toBeGreaterThan(-1);
    expect(iCsrf).toBeLessThan(iGraphql);
    expect(iGraphql).toBeLessThan(iApp);
    expect(html).not.toMatch(/\son\w+\s*=/i);
  });

  test('CA-2: carga catálogo con operación DatosCatalogo (productos+variedades) por variables y sin REST /api/productos', async () => {
    const codigo = fs.readFileSync(RUTA_APP_JS, 'utf8');
    const { doc, porId, chips } = crearDocumento({ chips: [{ tipo: '', activo: true }, { tipo: 'espresso' }, { tipo: 'filtrado' }, { tipo: 'pasteleria' }] });
    const ejecutar = vi.fn(async (op: { operationName: string; query?: string }, _variables: Record<string, unknown>) => {
      if (op.operationName === 'DatosCatalogo') return { productos: [{ id: '1', nombre: 'Espresso', tipo: 'ESPRESSO', variedad: 'Colombia', precio: 2500, descripcion: 'desc', tamano: 'Mediano', gramos: 18, precioBase: 2500, precioPorGramo: 140, activo: true }], variedades: ['Brasil', 'Colombia', 'Etiopía'] };
      if (op.operationName === 'Resenas') return { resenias: [] };
      return {};
    });
    const apiRest = vi.fn(async () => ({ ok: true, status: 200, data: { productos: [], filtros: {}, total: 0, comentarios: [] } }));
    const storage = new Map<string, string>();
    const contexto: Record<string, unknown> = { window: { OrigenGraphQL: { crearCliente: () => ({ ejecutar }), ejecutar }, OrigenCsrf: { api: apiRest, obtenerToken: vi.fn(async () => 'tok') } }, document: doc, localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) }, fetch: vi.fn(), console, URLSearchParams, setTimeout: (fn: () => void) => { fn(); return 1; }, clearTimeout: () => undefined };
    contexto.globalThis = contexto; vm.createContext(contexto); vm.runInContext(codigo, contexto);
    const add = (doc.addEventListener as unknown as ReturnType<typeof vi.fn>);
    (add.mock.calls.find((c: unknown[]) => c[0] === 'DOMContentLoaded')![1] as () => void)();
    await flush();

    const catalogoCalls = ejecutar.mock.calls.filter((c: unknown[]) => (c[0] as { operationName?: string }).operationName === 'DatosCatalogo');
    expect(catalogoCalls.length, 'debe ejecutar DatosCatalogo al iniciar').toBeGreaterThanOrEqual(1);
    const op = catalogoCalls[0][0] as { query: string; operationName: string };
    expect(op.operationName).toBe('DatosCatalogo');
    expect(op.query).toContain('productos');
    expect(op.query).toContain('variedades');
    const vars = (catalogoCalls[0][1] ?? {}) as Record<string, unknown>;
    expect(vars.tipo ?? null).toBeNull();
    expect(vars.variedad ?? null).toBeNull();
    expect(vars.q ?? null).toBeNull();

    const restProductos = apiRest.mock.calls.filter((c: unknown[]) => String(c[0]).includes('/productos'));
    expect(restProductos, 'no debe llamar REST /productos').toHaveLength(0);

    const opciones = porId('filtro-variedad').children.map((n) => n.textContent || n.value);
    expect(opciones).toEqual(expect.arrayContaining(['Brasil', 'Colombia', 'Etiopía']));

    const chipEspresso = chips.find((c) => c.dataset.tipo === 'espresso');
    expect(chipEspresso).toBeDefined();
    chipEspresso!.dispatchEvent({ type: 'click', target: chipEspresso });
    await flush();
    const callsTrasClick = ejecutar.mock.calls.filter((c: unknown[]) => (c[0] as { operationName?: string }).operationName === 'DatosCatalogo');
    const varsClick = ((callsTrasClick[callsTrasClick.length - 1][1] ?? {}) as Record<string, unknown>);
    expect(varsClick.tipo).toBe('ESPRESSO');
  });
});


describe('app.js migración GraphQL - CA-3', () => {
  test('CA-3: carrito actualiza cantidades/subtotal en DOM y localStorage', async () => {
    const codigo = fs.readFileSync(RUTA_APP_JS, 'utf8');
    const { doc, porId } = crearDocumento({ chips: [{ tipo: '', activo: true }] });
    const ejecutar = vi.fn(async (op: { operationName: string }) => {
      if (op.operationName === 'DatosCatalogo') return { productos: [{ id: '1', nombre: 'Espresso', tipo: 'ESPRESSO', variedad: 'Colombia', precio: 2500, descripcion: 'desc' }], variedades: ['Colombia'] };
      if (op.operationName === 'Resenas') return { resenias: [] };
      return {};
    });
    const apiRest = vi.fn(async () => ({ ok: true, status: 200, data: { productos: [], filtros: {}, total: 0, comentarios: [] } }));
    const storage = new Map<string, string>([['origen.carrito', JSON.stringify([{ id: '1', nombre: 'Espresso', precio: 2500, cantidad: 1 }])]]);
    const contexto: Record<string, unknown> = { window: { OrigenGraphQL: { crearCliente: () => ({ ejecutar }), ejecutar }, OrigenCsrf: { api: apiRest, obtenerToken: vi.fn(async () => 'tok') } }, document: doc, localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) }, fetch: vi.fn(), console, URLSearchParams, setTimeout: (fn: () => void) => { fn(); return 1; }, clearTimeout: () => undefined };
    contexto.globalThis = contexto; vm.createContext(contexto); vm.runInContext(codigo, contexto);
    const add = (doc.addEventListener as unknown as ReturnType<typeof vi.fn>);
    (add.mock.calls.find((c: unknown[]) => c[0] === 'DOMContentLoaded')![1] as () => void)();
    await flush();

    // simular click en + del primer item
    const btnMas = crearNodo('button');
    btnMas.setAttribute('data-acc', 'mas');
    btnMas.setAttribute('data-i', '0');
    porId('carrito').appendChild(btnMas);
    const clickHandler = (porId('carrito').listeners['click'] ?? [])[0];
    expect(clickHandler, 'carrito debe manejar clicks').toBeDefined();
    await clickHandler!({ target: btnMas, preventDefault: () => undefined });
    await flush();

    const guardado = JSON.parse(storage.get('origen.carrito') ?? '[]') as Array<{ cantidad: number }>;
    expect(guardado[0].cantidad).toBe(2);
    expect(porId('resumen-total').textContent).toContain('5.000');
  });

  test('CA-3: error GraphQL al crear pedido muestra mensaje y conserva carrito', async () => {
    const codigo = fs.readFileSync(RUTA_APP_JS, 'utf8');
    const { doc, porId } = crearDocumento({ chips: [{ tipo: '', activo: true }] });
    const ejecutar = vi.fn(async (op: { operationName: string }) => {
      if (op.operationName === 'DatosCatalogo') return { productos: [{ id: '1', nombre: 'Espresso', tipo: 'ESPRESSO', variedad: 'Colombia', precio: 2500, descripcion: 'desc' }], variedades: ['Colombia'] };
      if (op.operationName === 'CrearPedido') { const e = new Error('La mesa indicada no existe.'); (e as Error & { code?: string }).code = 'BAD_USER_INPUT'; throw e; }
      if (op.operationName === 'Resenas') return { resenias: [] };
      return {};
    });
    const apiRest = vi.fn(async () => ({ ok: true, status: 200, data: { productos: [], filtros: {}, total: 0, comentarios: [] } }));
    const storage = new Map<string, string>([['origen.carrito', JSON.stringify([{ id: '1', nombre: 'Espresso', precio: 2500, cantidad: 1 }])]]);
    const contexto: Record<string, unknown> = { window: { OrigenGraphQL: { crearCliente: () => ({ ejecutar }), ejecutar }, OrigenCsrf: { api: apiRest, obtenerToken: vi.fn(async () => 'tok') } }, document: doc, localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) }, fetch: vi.fn(), console, URLSearchParams, setTimeout: (fn: () => void) => { fn(); return 1; }, clearTimeout: () => undefined };
    contexto.globalThis = contexto; vm.createContext(contexto); vm.runInContext(codigo, contexto);
    const add = (doc.addEventListener as unknown as ReturnType<typeof vi.fn>);
    (add.mock.calls.find((c: unknown[]) => c[0] === 'DOMContentLoaded')![1] as () => void)();
    await flush();

    porId('pedido-mesa').value = '99';
    const form = porId('form-pedido');
    const submit = form.listeners['submit']?.[0];
    await submit!({ preventDefault: () => undefined, target: form });
    await flush();

    const feedback = porId('pedido-feedback');
    expect(feedback.className).toContain('is-error');
    expect(feedback.textContent).toContain('La mesa indicada no existe.');
    const guardado = JSON.parse(storage.get('origen.carrito') ?? '[]') as Array<{ cantidad: number }>;
    expect(guardado).toHaveLength(1);
    expect(guardado[0].cantidad).toBe(1);
  });
});


describe('app.js migraci?n GraphQL - CA-4', () => {
  test('CA-4: carga y renderiza reseñas con query Resenas GraphQL (sin REST /comentarios)', async () => {
    const codigo = fs.readFileSync(RUTA_APP_JS, 'utf8');
    const { doc, porId } = crearDocumento({ chips: [{ tipo: '', activo: true }] });
    const ejecutar = vi.fn(async (op: { operationName: string }) => {
      if (op.operationName === 'DatosCatalogo') return { productos: [], variedades: [] };
      if (op.operationName === 'Resenas') return { resenias: [{ id: '1', autor: 'Ana', texto: 'Muy rico', calificacion: 5, creadoEn: '2026-01-01' }] };
      return {};
    });
    const apiRest = vi.fn(async (url: string) => {
      if (String(url).startsWith('/comentarios')) return { ok: true, status: 200, data: { comentarios: [{ autor: 'REST', texto: 'no', calificacion: 1 }] } };
      return { ok: true, status: 200, data: { productos: [], filtros: {}, total: 0, comentarios: [] } };
    });
    const storage = new Map<string, string>();
    const contexto: Record<string, unknown> = { window: { OrigenGraphQL: { crearCliente: () => ({ ejecutar }), ejecutar }, OrigenCsrf: { api: apiRest, obtenerToken: vi.fn(async () => 'tok') } }, document: doc, localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) }, fetch: vi.fn(), console, URLSearchParams, setTimeout: (fn: () => void) => { fn(); return 1; }, clearTimeout: () => undefined };
    contexto.globalThis = contexto; vm.createContext(contexto); vm.runInContext(codigo, contexto);
    const add = (doc.addEventListener as unknown as ReturnType<typeof vi.fn>);
    (add.mock.calls.find((c: unknown[]) => c[0] === 'DOMContentLoaded')![1] as () => void)();
    await flush();

    const resenasCalls = ejecutar.mock.calls.filter((c: unknown[]) => (c[0] as { operationName?: string }).operationName === 'Resenas');
    expect(resenasCalls.length, 'debe ejecutar query Resenas').toBeGreaterThanOrEqual(1);
    const restComentarios = apiRest.mock.calls.filter((c: unknown[]) => String(c[0]).includes('/comentarios'));
    expect(restComentarios, 'no debe llamar REST /comentarios').toHaveLength(0);
    expect(porId('lista-resenas').textContent).toContain('Ana');
    expect(porId('lista-resenas').textContent).toContain('Muy rico');
  });

  test('CA-4: publicar rese?a usa CrearResena GraphQL con variables, recarga Resenas y resetea form', async () => {
    const codigo = fs.readFileSync(RUTA_APP_JS, 'utf8');
    const { doc, porId } = crearDocumento({ chips: [{ tipo: '', activo: true }] });
    let resenasCount = 0;
    const ejecutar = vi.fn(async (op: { operationName: string }) => {
      if (op.operationName === 'DatosCatalogo') return { productos: [], variedades: [] };
      if (op.operationName === 'Resenas') { resenasCount += 1; return { resenias: resenasCount > 1 ? [{ id: '2', autor: 'Luis', texto: 'Buen caf?', calificacion: 4, creadoEn: '2026-01-02' }] : [] }; }
      if (op.operationName === 'CrearResena') return { crearResena: { id: '2', autor: 'Luis', texto: 'Buen caf?', calificacion: 4, creadoEn: '2026-01-02' } };
      return {};
    });
    const apiRest = vi.fn(async () => ({ ok: true, status: 200, data: { comentarios: [], productos: [], filtros: {}, total: 0 } }));
    const storage = new Map<string, string>();
    const contexto: Record<string, unknown> = { window: { OrigenGraphQL: { crearCliente: () => ({ ejecutar }), ejecutar }, OrigenCsrf: { api: apiRest, obtenerToken: vi.fn(async () => 'tok') } }, document: doc, localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) }, fetch: vi.fn(), console, URLSearchParams, setTimeout: (fn: () => void) => { fn(); return 1; }, clearTimeout: () => undefined };
    contexto.globalThis = contexto; vm.createContext(contexto); vm.runInContext(codigo, contexto);
    const add = (doc.addEventListener as unknown as ReturnType<typeof vi.fn>);
    (add.mock.calls.find((c: unknown[]) => c[0] === 'DOMContentLoaded')![1] as () => void)();
    await flush();

    porId('resena-autor').value = 'Luis';
    porId('resena-texto').value = 'Buen caf?';
    porId('resena-calificacion').value = '4';
    let resetCalled = false;
    porId('form-resena').reset = () => { resetCalled = true; };
    const submit = porId('form-resena').listeners['submit']?.[0];
    expect(submit).toBeDefined();
    await submit!({ preventDefault: () => undefined, target: porId('form-resena') });
    await flush();

    const crearCalls = ejecutar.mock.calls.filter((c: unknown[]) => (c[0] as { operationName?: string }).operationName === 'CrearResena');
    expect(crearCalls).toHaveLength(1);
    expect((crearCalls[0] as unknown[] | undefined)?.[1]).toEqual({ autor: 'Luis', texto: 'Buen caf?', calificacion: 4 });
    const restComentarios = apiRest.mock.calls.filter((c: unknown[]) => String(c[0]).includes('/comentarios'));
    expect(restComentarios, 'no debe llamar REST /comentarios').toHaveLength(0);
    const resenasCalls = ejecutar.mock.calls.filter((c: unknown[]) => (c[0] as { operationName?: string }).operationName === 'Resenas');
    expect(resenasCalls.length, 'debe recargar Resenas tras crear').toBeGreaterThanOrEqual(2);
    expect(resetCalled).toBe(true);
    expect(porId('resena-feedback').className).toContain('is-ok');
  });
});


describe('app.js migraci?n GraphQL - CA-5', () => {
  it('CA-5: app.js no usa innerHTML/outerHTML/insertAdjacentHTML ni helpers raw/setHtml', () => {
    const codigo = fs.readFileSync(RUTA_APP_JS, 'utf8');
    expect(codigo).not.toMatch(/\binnerHTML\b/);
    expect(codigo).not.toMatch(/\bouterHTML\b/);
    expect(codigo).not.toMatch(/insertAdjacentHTML/);
    expect(codigo).not.toMatch(/function\s+setHtml\b/);
    expect(codigo).not.toMatch(/function\s+raw\b/);
  });

  it('CA-5: payloads XSS se renderizan como texto literal (producto, rese?a y error)', async () => {
    const codigo = fs.readFileSync(RUTA_APP_JS, 'utf8');
    const { doc, porId } = crearDocumento();
    const xss = '<img src=x onerror=alert(1)>';
    const ejecutar = vi.fn(async (op: { operationName: string }) => {
      if (op.operationName === 'DatosCatalogo') return { productos: [{ id: 1, nombre: xss, descripcion: '<script>alert(1)</script>', precio: 1000, tipo: 'espresso', origen: 'CO', imagen: '' }], variedades: [] };
      if (op.operationName === 'Resenas') return { resenias: [{ id: 1, autor: '<b>Hack</b>', texto: xss, calificacion: 5, creadoEn: '2026-01-01' }] };
      if (op.operationName === 'CrearPedido') { const e = new Error(xss); (e as Error & { code?: string }).code = 'BAD_USER_INPUT'; throw e; }
      return {};
    });
    const storage = { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn() };
    const contexto: Record<string, unknown> = {
      document: doc, window: { OrigenGraphQL: { ejecutar }, OrigenCsrf: { api: vi.fn(async () => ({ ok: true, status: 200, data: {} })), obtenerToken: vi.fn(async () => 't') } }, localStorage: storage, console: { error: vi.fn(), log: vi.fn() },
      fetch: vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })), alert: vi.fn(), setTimeout, clearTimeout,
    };
    contexto.globalThis = contexto; vm.createContext(contexto); vm.runInContext(codigo, contexto, { filename: 'app.js' });
    const add = (doc.addEventListener as unknown as ReturnType<typeof vi.fn>);
    (add.mock.calls.find((c: unknown[]) => c[0] === 'DOMContentLoaded')![1] as () => void)();
    await flush();

    const productos = porId('productos-grid');
    const tieneNodoPeligroso = (n: NodoFalso): boolean => n.tagName === 'IMG' || n.tagName === 'SCRIPT' || n.children.some(tieneNodoPeligroso);
    expect(tieneNodoPeligroso(productos)).toBe(false);
    expect(productos.textContent).toContain(xss);

    const resenas = porId('lista-resenas');
    expect(tieneNodoPeligroso(resenas)).toBe(false);
    expect(resenas.textContent).toContain(xss);
    expect(resenas.textContent).toContain('<b>Hack</b>');

    const walk = (n: NodoFalso): NodoFalso[] => [n, ...n.children.flatMap(walk)];
    const all = walk(productos);
    const addBtn = all.find((n) => String(n.className).includes('btn-agregar')) as NodoFalso;
    expect(addBtn, 'debe renderizar boton agregar').toBeDefined();
    (productos.listeners['click']?.[0] ?? productos.listeners['click'])?.({ preventDefault() {}, target: addBtn });
    const form = porId('form-pedido');
    (form.listeners['submit']?.[0] ?? form.listeners['submit'])?.({ preventDefault() {} });
    await flush();
    const fb = porId('pedido-feedback');
    expect(tieneNodoPeligroso(fb)).toBe(false);
    expect(fb.textContent).toContain(xss);
  });
});



