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
  disabled = false;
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

  get firstChild(): NodoFalso | null {
    return this.childNodes[0] ?? null;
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

  removeChild(hijo: NodoFalso): NodoFalso {
    const idx = this.childNodes.indexOf(hijo);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      hijo.parentElement = null;
    }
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

interface EntornoAdmin {
  elementos: Map<string, NodoFalso>;
  ejecutarMock: ReturnType<
    typeof vi.fn<
      (op: OperacionGraphQL, variables?: Record<string, unknown> | null) => Promise<unknown>
    >
  >;
  apiRestMock: ReturnType<
    typeof vi.fn<(url: string, opciones?: Record<string, unknown>) => Promise<RespuestaRestSimulada>>
  >;
  invalidarTokenMock: ReturnType<typeof vi.fn<() => void>>;
  obtenerTokenMock: ReturnType<typeof vi.fn<(forzar?: boolean) => Promise<string | null>>>;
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
  search?: string;
}): EntornoAdmin {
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
  registrar('reporte-variedad', 'input', false);
  registrar('btn-reporte-origen', 'button', false);
  registrar('btn-reporte-variedad', 'button', false);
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
  registrar('btn-diagnostico', 'button', false);
  registrar('salida-diagnostico', 'pre', false);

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
        if (op.operationName === 'Yo') return { yo: null };
        if (op.operationName === 'DatosPanelAdmin') return { usuarios: [], reportePorOrigen: [] };
        if (op.operationName === 'Logout') return { logout: true };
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
        data: { pedidos: [], productos: [], usuarios: [] },
      })),
  );

  const invalidarTokenMock = vi.fn<() => void>();
  const obtenerTokenMock = vi.fn<(forzar?: boolean) => Promise<string | null>>(
    async () => 'csrf-token-test',
  );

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

  class FileReaderFalso {
    result = '';
    onload: (() => void) | null = null;

    readAsDataURL(archivo: { name: string; contentBase64?: string }): void {
      this.result = 'data:image/png;base64,' + (archivo.contentBase64 || '');
      if (this.onload) this.onload();
    }
  }

  const ventana: Record<string, unknown> = {
    location: { search: opciones?.search ?? '' },
    OrigenGraphQL: { ejecutar: ejecutarMock },
    OrigenCsrf: {
      api: apiRestMock,
      invalidarToken: invalidarTokenMock,
      obtenerToken: obtenerTokenMock,
    },
    document: documentoFalso,
    URLSearchParams,
    FileReader: FileReaderFalso,
    alert: vi.fn(),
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
    elementos,
    ejecutarMock,
    apiRestMock,
    invalidarTokenMock,
    obtenerTokenMock,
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

describe('Panel de administración (admin.html y admin.js) · CA-4', () => {
  test('CA-4: admin.html servido por Express incluye /js/graphql.js antes de /js/admin.js, controles GraphQL y cero scripts inline (CSP)', async () => {
    const res = await request(app).get('/admin.html');
    expect(res.status).toBe(200);

    const html = res.text;
    const idxGraphql = html.indexOf('<script src="/js/graphql.js"></script>');
    const idxAdmin = html.indexOf('<script src="/js/admin.js"></script>');
    expect(idxGraphql).toBeGreaterThan(-1);
    expect(idxAdmin).toBeGreaterThan(idxGraphql);

    expect(html).toContain('id="reporte-desde"');
    expect(html).toContain('id="reporte-hasta"');
    expect(html).toContain('id="btn-reporte-origen"');
    expect(html).toContain('id="usuarios-feedback"');
    expect(html).toContain('id="btn-salud-graphql"');
    expect(html).toContain('id="salida-salud"');

    // Cumplimiento CSP script-src 'self': ningún <script> inline ni atributos on*
    const scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) {
      expect(tag).toMatch(/^<script\s+src="\/js\/[a-z0-9.-]+\.js"><\/script>$/i);
    }
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
  });

  test('CA-4: init consulta Query.yo vía OrigenGraphQL (sin /api/auth/yo) y mantiene login visible si es anónimo', async () => {
    const env = crearEntornoAdmin();
    await esperarMicrotareas();

    expect(env.ejecutarMock).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: 'Yo' }),
    );
    expect(env.apiRestMock).not.toHaveBeenCalledWith('/auth/yo');
    expect(env.obtener('vista-login').hidden).toBe(false);
    expect(env.obtener('vista-panel').hidden).toBe(true);
  });

  test('CA-4: login usa Mutation.login con variables, invalida token CSRF y abre panel para ADMIN; logout usa Mutation.logout', async () => {
    const env = crearEntornoAdmin({
      ejecutarImpl: async (op) => {
        if (op.operationName === 'Yo') return { yo: null };
        if (op.operationName === 'Login') {
          return {
            login: { id: '2', usuario: 'valentina', rol: 'ADMIN', nombre: 'Valentina' },
          };
        }
        if (op.operationName === 'DatosPanelAdmin') {
          return { usuarios: [], reportePorOrigen: [] };
        }
        if (op.operationName === 'Logout') return { logout: true };
        return {};
      },
    });
    await esperarMicrotareas();

    env.obtener('login-usuario').value = 'valentina';
    env.obtener('login-password').value = 'origen2024';
    env.obtener('form-login').dispatch('submit');
    await esperarMicrotareas();

    expect(env.ejecutarMock).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: 'Login' }),
      { usuario: 'valentina', contrasena: 'origen2024' },
    );
    expect(env.invalidarTokenMock).toHaveBeenCalledTimes(1);
    expect(env.obtener('vista-login').hidden).toBe(true);
    expect(env.obtener('vista-panel').hidden).toBe(false);

    // Ninguna llamada REST de sesión
    const urlsRest = env.apiRestMock.mock.calls.map(([u]) => u);
    expect(urlsRest).not.toContain('/auth/login');
    expect(urlsRest).not.toContain('/auth/yo');

    // Cerrar sesión
    env.obtener('btn-logout').dispatch('click');
    await esperarMicrotareas();

    expect(env.ejecutarMock).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: 'Logout' }),
    );
    expect(env.invalidarTokenMock).toHaveBeenCalledTimes(2);
    expect(env.obtener('vista-login').hidden).toBe(false);
    expect(env.obtener('vista-panel').hidden).toBe(true);
  });

  test('CA-4: usuario autenticado con rol distinto de ADMIN no accede al panel, recibe aviso y botón para cerrar sesión', async () => {
    const env = crearEntornoAdmin({
      ejecutarImpl: async (op) => {
        if (op.operationName === 'Yo') return { yo: null };
        if (op.operationName === 'Login') {
          return {
            login: { id: '3', usuario: 'barista', rol: 'BARISTA', nombre: 'Sofía' },
          };
        }
        if (op.operationName === 'Logout') return { logout: true };
        return {};
      },
    });
    await esperarMicrotareas();

    env.obtener('login-usuario').value = 'barista';
    env.obtener('login-password').value = 'cafe123';
    env.obtener('form-login').dispatch('submit');
    await esperarMicrotareas();

    expect(env.obtener('vista-panel').hidden).toBe(true);
    expect(env.obtener('vista-login').hidden).toBe(false);
    expect(env.obtener('login-feedback').textContent).toContain(
      'Acceso restringido: el panel requiere rol ADMIN.',
    );

    const botonesSalir = env
      .obtener('admin-user')
      .buscarTodos((n) => n.tagName === 'BUTTON');
    expect(botonesSalir.length).toBeGreaterThanOrEqual(1);

    botonesSalir[0].dispatch('click');
    await esperarMicrotareas();
    expect(env.ejecutarMock).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: 'Logout' }),
    );
  });

  test('CA-4: error en Mutation.login (UNAUTHENTICATED) muestra el mensaje en #login-feedback sin abrir el panel', async () => {
    const env = crearEntornoAdmin({
      ejecutarImpl: async (op) => {
        if (op.operationName === 'Yo') return { yo: null };
        if (op.operationName === 'Login') {
          const err = new Error('Usuario o contraseña incorrectos.') as Error & { code: string };
          err.code = 'UNAUTHENTICATED';
          throw err;
        }
        return {};
      },
    });
    await esperarMicrotareas();

    env.obtener('login-usuario').value = 'valentina';
    env.obtener('login-password').value = 'erronea';
    env.obtener('form-login').dispatch('submit');
    await esperarMicrotareas();

    expect(env.obtener('vista-panel').hidden).toBe(true);
    expect(env.obtener('login-feedback').textContent).toContain(
      'Usuario o contraseña incorrectos.',
    );
  });
});
