import fs from 'fs';
import path from 'path';
import vm from 'vm';
import request from 'supertest';
import { describe, expect, test, vi } from 'vitest';
import app from '../../src/app';

const RUTA_ADMIN_JS = path.join(__dirname, '..', '..', 'src', 'public', 'js', 'admin.js');

interface OperacionGraphQL {
  operationName: string;
  query: string;
}

interface RespuestaRestSimulada {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
}

interface EventoFalso {
  target: NodoFalso;
  preventDefault: () => void;
}

type ListenerFalso = (evento: EventoFalso) => void;

class ListaClasesFalsa {
  private readonly clases = new Set<string>();

  establecerDesdeCadena(valor: string): void {
    this.clases.clear();
    for (const c of valor.split(/\s+/).filter(Boolean)) {
      this.clases.add(c);
    }
  }

  comoCadena(): string {
    return Array.from(this.clases).join(' ');
  }

  add(...nombres: string[]): void {
    for (const n of nombres) {
      if (n) this.clases.add(n);
    }
  }

  remove(...nombres: string[]): void {
    for (const n of nombres) {
      this.clases.delete(n);
    }
  }

  toggle(nombre: string, forzar?: boolean): boolean {
    if (forzar === true) {
      this.clases.add(nombre);
      return true;
    }
    if (forzar === false) {
      this.clases.delete(nombre);
      return false;
    }
    if (this.clases.has(nombre)) {
      this.clases.delete(nombre);
      return false;
    }
    this.clases.add(nombre);
    return true;
  }

  contains(nombre: string): boolean {
    return this.clases.has(nombre);
  }
}

class NodoFalso {
  readonly tagName: string;
  id = '';
  hidden = false;
  value = '';
  type = '';
  selected = false;
  files: Array<{ name: string; contentBase64?: string }> = [];
  readonly classList = new ListaClasesFalsa();
  readonly attributes = new Map<string, string>();
  readonly childNodes: NodoFalso[] = [];
  parentElement: NodoFalso | null = null;
  private textoPropio = '';
  private readonly listeners = new Map<string, ListenerFalso[]>();
  readonly registroInsertHtml: string[];

  constructor(tag: string, registroInsertHtml: string[], textoInicial = '') {
    this.tagName = tag.toUpperCase();
    this.registroInsertHtml = registroInsertHtml;
    this.textoPropio = textoInicial;
  }

  get className(): string {
    return this.classList.comoCadena();
  }

  set className(valor: string) {
    this.classList.establecerDesdeCadena(valor);
  }

  get textContent(): string {
    if (this.tagName === '#TEXT') return this.textoPropio;
    if (this.childNodes.length === 0) return this.textoPropio;
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(valor: string) {
    this.childNodes.length = 0;
    this.textoPropio = valor == null ? '' : String(valor);
  }

  getAttribute(nombre: string): string | null {
    return this.attributes.get(nombre) ?? null;
  }

  setAttribute(nombre: string, valor: string): void {
    this.attributes.set(nombre, String(valor));
    if (nombre === 'id') this.id = String(valor);
    if (nombre === 'class') this.className = String(valor);
  }

  appendChild(hijo: NodoFalso): NodoFalso {
    if (hijo.tagName === '#FRAGMENT') {
      const copia = [...hijo.childNodes];
      hijo.childNodes.length = 0;
      for (const n of copia) {
        this.appendChild(n);
      }
      return hijo;
    }
    this.textoPropio = '';
    hijo.parentElement = this;
    this.childNodes.push(hijo);
    return hijo;
  }

  append(...nodos: Array<NodoFalso | string>): void {
    for (const nodo of nodos) {
      if (typeof nodo === 'string') {
        this.appendChild(new NodoFalso('#TEXT', this.registroInsertHtml, nodo));
      } else {
        this.appendChild(nodo);
      }
    }
  }

  replaceChildren(...nodos: Array<NodoFalso | string>): void {
    this.childNodes.length = 0;
    this.textoPropio = '';
    this.append(...nodos);
  }

  insertAdjacentHTML(_posicion: string, html: string): void {
    this.registroInsertHtml.push(html);
  }

  addEventListener(tipo: string, fn: ListenerFalso): void {
    const actuales = this.listeners.get(tipo) ?? [];
    actuales.push(fn);
    this.listeners.set(tipo, actuales);
  }

  dispatch(tipo: string, targetOverride?: NodoFalso): void {
    const evento: EventoFalso = {
      target: targetOverride ?? this,
      preventDefault: () => undefined,
    };
    const handlers = this.listeners.get(tipo) ?? [];
    for (const fn of handlers) {
      fn(evento);
    }
  }

  coincideSelector(selector: string): boolean {
    if (selector.startsWith('.')) {
      return this.classList.contains(selector.slice(1));
    }
    if (selector.startsWith('#')) {
      return this.id === selector.slice(1);
    }
    const attrMatch = /^\[([a-z0-9-]+)\]$/i.exec(selector);
    if (attrMatch) {
      return this.attributes.has(attrMatch[1]);
    }
    return this.tagName === selector.toUpperCase();
  }

  closest(selector: string): NodoFalso | null {
    let actual: NodoFalso | null = this;
    while (actual) {
      if (actual.coincideSelector(selector)) return actual;
      actual = actual.parentElement;
    }
    return null;
  }

  buscarTodos(predicado: (n: NodoFalso) => boolean): NodoFalso[] {
    const hallados: NodoFalso[] = [];
    const recorrer = (nodo: NodoFalso): void => {
      if (predicado(nodo)) hallados.push(nodo);
      for (const hijo of nodo.childNodes) {
        recorrer(hijo);
      }
    };
    recorrer(this);
    return hallados;
  }

  reset(): void {
    this.value = '';
  }
}

interface EntornoAdminIntegracion {
  ejecutarMock: ReturnType<
    typeof vi.fn<
      (op: OperacionGraphQL, variables?: Record<string, unknown> | null) => Promise<unknown>
    >
  >;
  apiRestMock: ReturnType<
    typeof vi.fn<(url: string, opciones?: Record<string, unknown>) => Promise<RespuestaRestSimulada>>
  >;
  alertMock: ReturnType<typeof vi.fn<(mensaje?: string) => void>>;
  registroInsertHtml: string[];
  obtener: (id: string) => NodoFalso;
}

function crearEntornoAdmin(opciones?: {
  ejecutarImpl?: (
    op: OperacionGraphQL,
    variables?: Record<string, unknown> | null,
  ) => Promise<unknown>;
  apiRestImpl?: (
    url: string,
    opciones?: Record<string, unknown>,
  ) => Promise<RespuestaRestSimulada>;
}): EntornoAdminIntegracion {
  const registroInsertHtml: string[] = [];
  const elementos = new Map<string, NodoFalso>();

  const registrar = (id: string, tag = 'div', hidden = false): NodoFalso => {
    const nodo = new NodoFalso(tag, registroInsertHtml);
    nodo.id = id;
    nodo.hidden = hidden;
    elementos.set(id, nodo);
    return nodo;
  };

  registrar('vista-login', 'section', false);
  registrar('vista-panel', 'section', true);
  registrar('admin-user', 'div', false);
  registrar('panel-bienvenida', 'h1', false);
  registrar('form-login', 'form', false);
  registrar('login-usuario', 'input', false);
  registrar('login-password', 'input', false);
  registrar('login-feedback', 'p', false);
  registrar('btn-logout', 'button', false);
  registrar('btn-refrescar', 'button', false);
  registrar('tabs', 'nav', false);
  registrar('kpis', 'div', false);
  registrar('tabla-ultimos', 'table', false);
  registrar('tabla-pedidos', 'table', false);
  registrar('pedidos-feedback', 'p', false);
  registrar('tabla-productos', 'table', false);
  registrar('form-producto', 'form', false);
  registrar('producto-id', 'input', false);
  registrar('p-nombre', 'input', false);
  registrar('p-tipo', 'select', false);
  registrar('p-variedad', 'select', false);
  registrar('p-tamano', 'select', false);
  registrar('p-gramos', 'input', false);
  registrar('p-precio-base', 'input', false);
  registrar('p-precio-gramo', 'input', false);
  registrar('p-descripcion', 'textarea', false);
  registrar('producto-feedback', 'p', false);
  registrar('btn-limpiar-producto', 'button', false);
  registrar('form-upload', 'form', false);
  registrar('archivo-subida', 'input', false);
  registrar('upload-feedback', 'p', false);
  registrar('kpis-reportes', 'div', false);
  registrar('reporte-desde', 'input', false);
  registrar('reporte-hasta', 'input', false);
  registrar('btn-reporte-origen', 'button', false);
  registrar('tabla-ventas', 'table', false);
  registrar('reporte-feedback', 'p', false);
  registrar('tabla-usuarios', 'table', false);
  registrar('usuarios-feedback', 'p', false);
  registrar('form-password', 'form', false);
  registrar('nueva-password', 'input', false);
  registrar('password-feedback', 'p', false);
  registrar('form-conexion', 'form', false);
  registrar('conexion-host', 'input', false);
  registrar('salida-conexion', 'pre', false);
  registrar('btn-salud-graphql', 'button', false);
  registrar('salida-salud', 'pre', false);

  const tabs: NodoFalso[] = [];
  const paneles: NodoFalso[] = [];
  for (const vista of ['resumen', 'pedidos', 'productos', 'reportes', 'usuarios', 'herramientas']) {
    const tab = new NodoFalso('button', registroInsertHtml);
    tab.className = 'tab';
    tab.setAttribute('data-vista', vista);
    tabs.push(tab);

    const panel = new NodoFalso('div', registroInsertHtml);
    panel.className = 'tab-panel';
    panel.setAttribute('data-panel', vista);
    paneles.push(panel);
  }

  const ejecutarMock = vi.fn<
    (op: OperacionGraphQL, variables?: Record<string, unknown> | null) => Promise<unknown>
  >(
    opciones?.ejecutarImpl ??
      (async (op) => {
        if (op.operationName === 'Yo') {
          return { yo: { id: '2', usuario: 'valentina', rol: 'ADMIN', nombre: 'Valentina' } };
        }
        if (op.operationName === 'DatosPanelAdmin') return { usuarios: [], reportePorOrigen: [] };
        if (op.operationName === 'PedidosAdmin') return { pedidos: [] };
        if (op.operationName === 'ProductosAdmin') return { productos: [] };
        return {};
      }),
  );

  const apiRestMock = vi.fn<
    (url: string, opciones?: Record<string, unknown>) => Promise<RespuestaRestSimulada>
  >(
    opciones?.apiRestImpl ??
      (async () => ({
        ok: true,
        status: 200,
        data: {},
      })),
  );

  const alertMock = vi.fn<(mensaje?: string) => void>();

  const documentoFalso = {
    readyState: 'complete',
    querySelector: (selector: string): NodoFalso | null => {
      if (selector.startsWith('#')) {
        return elementos.get(selector.slice(1)) ?? null;
      }
      return null;
    },
    querySelectorAll: (selector: string): NodoFalso[] => {
      if (selector === '.tab') return tabs;
      if (selector === '.tab-panel') return paneles;
      return [];
    },
    createElement: (tag: string): NodoFalso => new NodoFalso(tag, registroInsertHtml),
    createTextNode: (texto: string): NodoFalso => new NodoFalso('#TEXT', registroInsertHtml, texto),
    createDocumentFragment: (): NodoFalso => new NodoFalso('#FRAGMENT', registroInsertHtml),
    addEventListener: () => undefined,
  };

  const ventana: Record<string, unknown> = {
    location: { search: '' },
    OrigenGraphQL: { ejecutar: ejecutarMock },
    OrigenCsrf: {
      api: apiRestMock,
      invalidarToken: vi.fn(),
      obtenerToken: vi.fn(async () => 'csrf-token-test'),
    },
    document: documentoFalso,
    URLSearchParams,
    alert: alertMock,
    confirm: vi.fn(() => true),
  };

  const contexto = vm.createContext({
    ...ventana,
    window: ventana,
    globalThis: ventana,
    console,
    Promise,
    Set,
    Date,
    Number,
    String,
    Array,
    Object,
    encodeURIComponent,
  });

  const codigo = fs.readFileSync(RUTA_ADMIN_JS, 'utf8');
  vm.runInContext(codigo, contexto);

  return {
    ejecutarMock,
    apiRestMock,
    alertMock,
    registroInsertHtml,
    obtener: (id: string): NodoFalso => {
      const el = elementos.get(id);
      if (!el) throw new Error(`Elemento #${id} no registrado en el entorno de test`);
      return el;
    },
  };
}

async function esperarMicrotareas(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
}

describe('Integración GraphQL del panel admin (Spec 021) · CA-4 (Pedidos)', () => {
  test('CA-4: admin.html incluye #pedidos-feedback y enlace a /barra.html sin violar CSP', async () => {
    const res = await request(app).get('/admin.html');
    expect(res.status).toBe(200);

    const html = res.text;
    expect(html).toContain('id="pedidos-feedback"');
    expect(html).toContain('href="/barra.html"');
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
  });

  test('CA-4: cargarPedidos usa Query.pedidos (PedidosAdmin) sin llamar a GET /api/pedidos y renderiza estados GraphQL', async () => {
    const env = crearEntornoAdmin({
      ejecutarImpl: async (op) => {
        if (op.operationName === 'Yo') {
          return { yo: { id: '2', usuario: 'valentina', rol: 'ADMIN', nombre: 'Valentina' } };
        }
        if (op.operationName === 'DatosPanelAdmin') {
          return { usuarios: [], reportePorOrigen: [] };
        }
        if (op.operationName === 'PedidosAdmin') {
          return {
            pedidos: [
              {
                id: '10',
                estado: 'PENDIENTE',
                total: 9200,
                creadoEn: '2026-12-20T12:00:00.000Z',
                mesa: { id: '4', numero: 4 },
              },
              {
                id: '11',
                estado: 'EN_PREPARACION',
                total: 4300,
                creadoEn: '2026-12-20T12:05:00.000Z',
                mesa: null,
              },
            ],
          };
        }
        if (op.operationName === 'ProductosAdmin') {
          return { productos: [] };
        }
        return {};
      },
    });
    await esperarMicrotareas();

    const llamadasPedidos = env.ejecutarMock.mock.calls.filter(
      ([op]) => op.operationName === 'PedidosAdmin',
    );
    expect(llamadasPedidos).toHaveLength(1);
    expect(llamadasPedidos[0][0].query).toContain('pedidos');

    const urlsRest = env.apiRestMock.mock.calls.map(([u]) => u);
    expect(urlsRest).not.toContain('/pedidos');

    const tablaPedidos = env.obtener('tabla-pedidos');
    expect(tablaPedidos.textContent).toContain('Mesa 4');
    expect(tablaPedidos.textContent).toContain('Barra');
    expect(tablaPedidos.textContent).toContain('PENDIENTE');
    expect(tablaPedidos.textContent).toContain('EN_PREPARACION');

    const selects = tablaPedidos.buscarTodos((n) => n.tagName === 'SELECT');
    expect(selects).toHaveLength(2);
    const opciones = selects[0]
      .buscarTodos((n) => n.tagName === 'OPTION')
      .map((o) => o.value);
    expect(opciones).toEqual(['PENDIENTE', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'CANCELADO']);

    const tablaUltimos = env.obtener('tabla-ultimos');
    expect(tablaUltimos.textContent).toContain('Mesa 4');
    expect(tablaUltimos.textContent).toContain('Barra');
  });

  test('CA-4: cambiarEstado usa Mutation.cambiarEstadoPedido sin PATCH REST y muestra error en #pedidos-feedback sin alert()', async () => {
    let rechazarTransicion = true;
    const env = crearEntornoAdmin({
      ejecutarImpl: async (op, variables) => {
        if (op.operationName === 'Yo') {
          return { yo: { id: '2', usuario: 'valentina', rol: 'ADMIN', nombre: 'Valentina' } };
        }
        if (op.operationName === 'DatosPanelAdmin') {
          return { usuarios: [], reportePorOrigen: [] };
        }
        if (op.operationName === 'PedidosAdmin') {
          return {
            pedidos: [
              {
                id: '10',
                estado: 'PENDIENTE',
                total: 9200,
                creadoEn: '2026-12-20T12:00:00.000Z',
                mesa: { id: '4', numero: 4 },
              },
            ],
          };
        }
        if (op.operationName === 'CambiarEstadoPedido') {
          if (rechazarTransicion) {
            const err = new Error('Transición de estado no permitida.') as Error & {
              code: string;
            };
            err.code = 'BAD_USER_INPUT';
            throw err;
          }
          return {
            cambiarEstadoPedido: {
              id: String(variables?.id || ''),
              estado: String(variables?.estado || ''),
            },
          };
        }
        return {};
      },
    });
    await esperarMicrotareas();

    const tablaPedidos = env.obtener('tabla-pedidos');
    const selects = tablaPedidos.buscarTodos((n) => n.tagName === 'SELECT');
    expect(selects).toHaveLength(1);

    // Transición inválida → BAD_USER_INPUT mostrado en #pedidos-feedback, sin alert()
    selects[0].value = 'ENTREGADO';
    tablaPedidos.dispatch('change', selects[0]);
    await esperarMicrotareas();

    expect(env.ejecutarMock).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: 'CambiarEstadoPedido' }),
      { id: '10', estado: 'ENTREGADO' },
    );
    expect(env.obtener('pedidos-feedback').textContent).toContain(
      'Transición de estado no permitida.',
    );
    expect(env.alertMock).not.toHaveBeenCalled();

    // Transición válida → éxito
    rechazarTransicion = false;
    const selectsRefrescados = tablaPedidos.buscarTodos((n) => n.tagName === 'SELECT');
    selectsRefrescados[0].value = 'EN_PREPARACION';
    tablaPedidos.dispatch('change', selectsRefrescados[0]);
    await esperarMicrotareas();

    expect(env.ejecutarMock).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: 'CambiarEstadoPedido' }),
      { id: '10', estado: 'EN_PREPARACION' },
    );
    expect(env.obtener('pedidos-feedback').className).toContain('is-ok');

    const urlsRest = env.apiRestMock.mock.calls.map(([u]) => u);
    expect(urlsRest.some((u) => u.startsWith('/pedidos'))).toBe(false);
  });
});

describe('Integración GraphQL del panel admin (Spec 021) · CA-5 (Productos y seguridad)', () => {
  test('CA-5: cargarProductos usa Query.productos (ProductosAdmin) sin GET /api/productos y muestra errores en #producto-feedback', async () => {
    const env = crearEntornoAdmin({
      ejecutarImpl: async (op) => {
        if (op.operationName === 'Yo') {
          return { yo: { id: '2', usuario: 'valentina', rol: 'ADMIN', nombre: 'Valentina' } };
        }
        if (op.operationName === 'DatosPanelAdmin') {
          return { usuarios: [], reportePorOrigen: [] };
        }
        if (op.operationName === 'PedidosAdmin') {
          return { pedidos: [] };
        }
        if (op.operationName === 'ProductosAdmin') {
          return {
            productos: [
              {
                id: '1',
                nombre: 'Espresso Mediano Colombia',
                tipo: 'ESPRESSO',
                variedad: 'Colombia',
                precio: 4600,
              },
              {
                id: '19',
                nombre: 'Muffin de arándanos',
                tipo: 'PASTELERIA',
                variedad: null,
                precio: 2500,
              },
            ],
          };
        }
        return {};
      },
    });
    await esperarMicrotareas();

    const llamadasProductos = env.ejecutarMock.mock.calls.filter(
      ([op]) => op.operationName === 'ProductosAdmin',
    );
    expect(llamadasProductos).toHaveLength(1);
    expect(llamadasProductos[0][0].query).toContain('productos');

    const urlsRest = env.apiRestMock.mock.calls.map(([u]) => u);
    expect(urlsRest).not.toContain('/productos');

    const tablaProductos = env.obtener('tabla-productos');
    expect(tablaProductos.textContent).toContain('Espresso Mediano Colombia');
    expect(tablaProductos.textContent).toContain('Colombia');
    expect(tablaProductos.textContent).toContain('Muffin de arándanos');

    // Error al cargar productos → se informa en #producto-feedback
    const envError = crearEntornoAdmin({
      ejecutarImpl: async (op) => {
        if (op.operationName === 'Yo') {
          return { yo: { id: '2', usuario: 'valentina', rol: 'ADMIN', nombre: 'Valentina' } };
        }
        if (op.operationName === 'DatosPanelAdmin') {
          return { usuarios: [], reportePorOrigen: [] };
        }
        if (op.operationName === 'PedidosAdmin') {
          return { pedidos: [] };
        }
        if (op.operationName === 'ProductosAdmin') {
          throw new Error('Error temporal de catálogo.');
        }
        return {};
      },
    });
    await esperarMicrotareas();

    expect(envError.obtener('producto-feedback').textContent).toContain(
      'Error temporal de catálogo.',
    );
  });

  test('CA-5: payloads XSS en pedidos y productos se renderizan literalmente y no quedan TODO ni llamadas REST a /pedidos o /productos', async () => {
    const codigoAdmin = fs.readFileSync(RUTA_ADMIN_JS, 'utf8');
    expect(codigoAdmin).not.toMatch(/TODO\s*\(Integrante/i);
    expect(codigoAdmin).not.toContain("api('/pedidos')");
    expect(codigoAdmin).not.toContain("api('/productos')");
    expect(codigoAdmin).not.toContain('/pedidos/');
    expect(codigoAdmin).not.toMatch(/\binnerHTML\b|\bouterHTML\b|\binsertAdjacentHTML\b/);

    const payloadImg = '<img src=x onerror=alert(1)>';
    const payloadScript = '<script>alert(1)</script>';
    const env = crearEntornoAdmin({
      ejecutarImpl: async (op) => {
        if (op.operationName === 'Yo') {
          return { yo: { id: '2', usuario: 'valentina', rol: 'ADMIN', nombre: 'Valentina' } };
        }
        if (op.operationName === 'DatosPanelAdmin') {
          return { usuarios: [], reportePorOrigen: [] };
        }
        if (op.operationName === 'PedidosAdmin') {
          return {
            pedidos: [
              {
                id: payloadScript,
                estado: 'PENDIENTE',
                total: 4600,
                creadoEn: '2026-12-20T12:00:00.000Z',
                mesa: { id: '1', numero: 1 },
              },
            ],
          };
        }
        if (op.operationName === 'ProductosAdmin') {
          return {
            productos: [
              {
                id: '1',
                nombre: payloadImg,
                tipo: 'ESPRESSO',
                variedad: payloadScript,
                precio: 4600,
              },
            ],
          };
        }
        return {};
      },
    });
    await esperarMicrotareas();

    expect(env.registroInsertHtml).toEqual([]);
    expect(env.obtener('tabla-pedidos').textContent).toContain(payloadScript);
    expect(env.obtener('tabla-productos').textContent).toContain(payloadImg);
    expect(env.obtener('tabla-productos').textContent).toContain(payloadScript);

    const nodosPeligrosos = [
      ...env
        .obtener('tabla-pedidos')
        .buscarTodos((n) => n.tagName === 'IMG' || n.tagName === 'SCRIPT'),
      ...env
        .obtener('tabla-productos')
        .buscarTodos((n) => n.tagName === 'IMG' || n.tagName === 'SCRIPT'),
    ];
    expect(nodosPeligrosos).toEqual([]);
  });
});
