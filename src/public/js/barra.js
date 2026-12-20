/* =============================================================================
   Cafetería Origen — cola de la barra (GraphQL)
   ============================================================================= */
(function () {
  'use strict';

  var INTERVALO_POLLING_MS = 10000;
  var usuario = null;
  var timerPolling = null;
  var cargandoCola = false;
  var gql = window.OrigenGraphQL.ejecutar;

  /* --------------------------------------------------- operaciones GraphQL */
  var OP_YO = {
    operationName: 'Yo',
    query: 'query Yo { yo { id usuario rol nombre } }',
  };

  var OP_LOGIN = {
    operationName: 'Login',
    query:
      'mutation Login($usuario: String!, $contrasena: String!) { login(usuario: $usuario, contrasena: $contrasena) { id usuario rol nombre } }',
  };

  var OP_LOGOUT = {
    operationName: 'Logout',
    query: 'mutation Logout { logout }',
  };

  var OP_COLA_BARRA = {
    operationName: 'ColaBarra',
    query:
      'query ColaBarra { ' +
      'pendientes: pedidos(estado: PENDIENTE) { id estado creadoEn mesa { numero } items { cantidad producto { nombre } } } ' +
      'enPreparacion: pedidos(estado: EN_PREPARACION) { id estado creadoEn mesa { numero } items { cantidad producto { nombre } } } ' +
      '}',
  };

  var OP_CAMBIAR_ESTADO = {
    operationName: 'CambiarEstadoPedido',
    query:
      'mutation CambiarEstadoPedido($id: ID!, $estado: EstadoPedido!) { cambiarEstadoPedido(id: $id, estado: $estado) { id estado } }',
  };

  /* ------------------------------------------------------------- utilidades */
  function $(sel) {
    return document.querySelector(sel);
  }

  function crearNodo(tag, clase, texto) {
    var el = document.createElement(tag);
    if (clase) el.className = clase;
    if (texto != null) el.textContent = String(texto);
    return el;
  }

  function feedback(el, mensaje, ok) {
    if (!el) return;
    el.className = 'form-feedback ' + (ok ? 'is-ok' : 'is-error');
    el.textContent = mensaje;
  }

  function tienePermisoBarra(u) {
    return Boolean(u && (u.rol === 'BARISTA' || u.rol === 'ADMIN'));
  }

  function detenerPolling() {
    if (timerPolling !== null) {
      clearInterval(timerPolling);
      timerPolling = null;
    }
  }

  function iniciarPolling() {
    detenerPolling();
    timerPolling = setInterval(function () {
      cargarCola();
    }, INTERVALO_POLLING_MS);
  }

  /* --------------------------------------------------------------- sesiones */
  function renderUsuarioCabecera(conBotonSalir) {
    var cont = $('#barra-usuario');
    if (!cont) return;
    if (!usuario) {
      cont.textContent = '';
      return;
    }

    var nombreVisible = usuario.nombre || usuario.usuario || '';
    var nodos = [
      document.createTextNode('Sesión de '),
      crearNodo('strong', null, nombreVisible),
      document.createTextNode(' · rol: '),
      crearNodo('strong', null, usuario.rol),
    ];

    if (conBotonSalir) {
      var btnSalir = crearNodo('button', 'btn btn-ghost', 'Cerrar sesión');
      btnSalir.type = 'button';
      btnSalir.addEventListener('click', cerrarSesion);
      nodos.push(document.createTextNode(' '));
      nodos.push(btnSalir);
    }

    cont.replaceChildren.apply(cont, nodos);
  }

  function aplicarEstadoSesion() {
    var caja = $('#login-feedback');
    if (!usuario) {
      detenerPolling();
      $('#vista-login').hidden = false;
      $('#vista-barra').hidden = true;
      renderUsuarioCabecera(false);
      return;
    }

    if (!tienePermisoBarra(usuario)) {
      detenerPolling();
      $('#vista-login').hidden = false;
      $('#vista-barra').hidden = true;
      renderUsuarioCabecera(true);
      feedback(
        caja,
        'Acceso restringido: la cola de la barra requiere rol BARISTA o ADMIN.',
        false,
      );
      return;
    }

    $('#vista-login').hidden = true;
    $('#vista-barra').hidden = false;
    renderUsuarioCabecera(false);
    cargarCola();
    iniciarPolling();
  }

  function iniciarSesion(evento) {
    evento.preventDefault();
    var caja = $('#login-feedback');
    caja.className = 'form-feedback';
    caja.textContent = '';

    gql(OP_LOGIN, {
      usuario: $('#login-usuario').value,
      contrasena: $('#login-password').value,
    })
      .then(function (data) {
        usuario = (data && data.login) || null;
        if (window.OrigenCsrf && typeof window.OrigenCsrf.invalidarToken === 'function') {
          window.OrigenCsrf.invalidarToken();
        }
        aplicarEstadoSesion();
      })
      .catch(function (err) {
        feedback(
          caja,
          'No pudimos iniciar sesión: ' + ((err && err.message) || 'error desconocido'),
          false,
        );
      });
  }

  function cerrarSesion() {
    detenerPolling();
    gql(OP_LOGOUT)
      .catch(function () {
        /* limpiar estado local aunque falle el cierre remoto */
      })
      .then(function () {
        usuario = null;
        if (window.OrigenCsrf && typeof window.OrigenCsrf.invalidarToken === 'function') {
          window.OrigenCsrf.invalidarToken();
        }
        $('#login-feedback').textContent = '';
        $('#login-feedback').className = 'form-feedback';
        $('#barra-feedback').textContent = '';
        $('#barra-feedback').className = 'form-feedback';
        aplicarEstadoSesion();
      });
  }

  /* ------------------------------------------------------------------- cola */
  function construirTarjetaPedido(pedido) {
    var tarjeta = crearNodo('article', 'card');
    tarjeta.setAttribute('data-pedido-id', String(pedido.id));

    var cabecera = crearNodo('div', 'product-top');
    cabecera.appendChild(crearNodo('strong', null, 'Pedido #' + String(pedido.id)));
    var destino =
      pedido.mesa && pedido.mesa.numero != null
        ? 'Mesa ' + String(pedido.mesa.numero)
        : 'Barra';
    cabecera.appendChild(crearNodo('span', 'tag', destino));
    tarjeta.appendChild(cabecera);

    var lista = crearNodo('ul', 'summary-list');
    var items = Array.isArray(pedido.items) ? pedido.items : [];
    items.forEach(function (item) {
      var li = crearNodo('li', null);
      var nombreProd = item.producto && item.producto.nombre ? item.producto.nombre : 'Producto';
      li.appendChild(crearNodo('span', null, String(item.cantidad) + ' × ' + nombreProd));
      lista.appendChild(li);
    });
    tarjeta.appendChild(lista);

    var acciones = crearNodo('div', 'form-actions');
    if (pedido.estado === 'PENDIENTE') {
      var btnPreparar = crearNodo('button', 'btn btn-primary', 'Pasar a preparación');
      btnPreparar.type = 'button';
      btnPreparar.addEventListener('click', function () {
        avanzarEstado(pedido.id, 'EN_PREPARACION');
      });
      acciones.appendChild(btnPreparar);

      var btnCancelar = crearNodo('button', 'btn btn-ghost', 'Cancelar');
      btnCancelar.type = 'button';
      btnCancelar.addEventListener('click', function () {
        avanzarEstado(pedido.id, 'CANCELADO');
      });
      acciones.appendChild(btnCancelar);
    } else if (pedido.estado === 'EN_PREPARACION') {
      var btnListo = crearNodo('button', 'btn btn-primary', 'Marcar listo');
      btnListo.type = 'button';
      btnListo.addEventListener('click', function () {
        avanzarEstado(pedido.id, 'LISTO');
      });
      acciones.appendChild(btnListo);
    }

    tarjeta.appendChild(acciones);
    return tarjeta;
  }

  function renderColumna(contenedor, pedidos, mensajeVacio) {
    if (!contenedor) return;
    if (!pedidos || pedidos.length === 0) {
      contenedor.replaceChildren(crearNodo('p', 'empty', mensajeVacio));
      return;
    }

    var fragment = document.createDocumentFragment();
    pedidos.forEach(function (pedido) {
      fragment.appendChild(construirTarjetaPedido(pedido));
    });
    contenedor.replaceChildren(fragment);
  }

  function cargarCola() {
    if (!tienePermisoBarra(usuario) || cargandoCola) {
      return Promise.resolve();
    }
    cargandoCola = true;

    return gql(OP_COLA_BARRA)
      .then(function (data) {
        var pendientes = (data && data.pendientes) || [];
        var enPreparacion = (data && data.enPreparacion) || [];
        renderColumna($('#lista-pendientes'), pendientes, 'No hay pedidos pendientes.');
        renderColumna(
          $('#lista-en-preparacion'),
          enPreparacion,
          'No hay pedidos en preparación.',
        );
      })
      .catch(function (err) {
        feedback(
          $('#barra-feedback'),
          'No se pudo actualizar la cola: ' + ((err && err.message) || 'error desconocido'),
          false,
        );
      })
      .then(function () {
        cargandoCola = false;
      });
  }

  function avanzarEstado(id, estado) {
    var caja = $('#barra-feedback');
    caja.className = 'form-feedback';
    caja.textContent = '';

    return gql(OP_CAMBIAR_ESTADO, { id: String(id), estado: estado })
      .then(function () {
        feedback(caja, 'Pedido #' + String(id) + ' actualizado a ' + estado + '.', true);
        return cargarCola();
      })
      .catch(function (err) {
        feedback(
          caja,
          'No se pudo cambiar el estado: ' + ((err && err.message) || 'error desconocido'),
          false,
        );
      });
  }

  /* ------------------------------------------------------------------- init */
  function init() {
    var formLogin = $('#form-login');
    if (formLogin) formLogin.addEventListener('submit', iniciarSesion);

    var btnRefrescar = $('#btn-refrescar');
    if (btnRefrescar) btnRefrescar.addEventListener('click', cargarCola);

    var btnLogout = $('#btn-logout');
    if (btnLogout) btnLogout.addEventListener('click', cerrarSesion);

    gql(OP_YO)
      .then(function (data) {
        usuario = (data && data.yo) || null;
        aplicarEstadoSesion();
      })
      .catch(function () {
        usuario = null;
        aplicarEstadoSesion();
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
