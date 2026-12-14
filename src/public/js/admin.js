/* =============================================================================
   Cafetería Origen — lógica del panel de administración
   ============================================================================= */
(function () {
  'use strict';

  var usuario = null;
  var productosCache = {};
  var api = window.OrigenCsrf.api;

  function $(sel) {
    return document.querySelector(sel);
  }
  function $$(sel) {
    return Array.prototype.slice.call(document.querySelectorAll(sel));
  }

  function money(valor) {
    return Number(valor || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  }

  function escaparHtml(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function raw(valor) {
    return escaparHtml(valor);
  }

  function setHtml(el, html) {
    while (el.firstChild) el.removeChild(el.firstChild);
    el.insertAdjacentHTML('afterbegin', html);
  }

  function postJSON(url, cuerpo) {
    return api(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {}),
    });
  }

  function putJSON(url, cuerpo) {
    return api(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {}),
    });
  }

  function patchJSON(url, cuerpo) {
    return api(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {}),
    });
  }

  function feedback(el, mensaje, ok) {
    el.className = 'form-feedback ' + (ok ? 'is-ok' : 'is-error');
    el.textContent = mensaje;
  }

  /* ------------------------------------------------------------------ login */
  function iniciarSesion(evento) {
    evento.preventDefault();
    var caja = $('#login-feedback');
    caja.className = 'form-feedback';

    postJSON('/auth/login', {
      username: $('#login-usuario').value,
      password: $('#login-password').value,
    }).then(function (resp) {
      if (!resp.ok) {
        // FALLA (XSS reflejado): el mensaje del servidor (que incluye el
        // usuario enviado) se pinta con innerHTML.
        feedback(
          caja,
          'No pudimos iniciar sesión: ' + (resp.data.error || 'error desconocido'),
          false,
        );
        return;
      }
      usuario = resp.data.usuario;
      window.OrigenCsrf.invalidarToken();
      mostrarPanel();
    });
  }

  function cerrarSesion() {
    postJSON('/auth/logout', {}).then(function () {
      usuario = null;
      window.OrigenCsrf.invalidarToken();
      window.OrigenCsrf.obtenerToken(true);
      $('#vista-login').hidden = false;
      $('#vista-panel').hidden = true;
      $('#admin-user').textContent = '';
    });
  }

  function mostrarPanel() {
    window.OrigenCsrf.obtenerToken(false);
    $('#vista-login').hidden = true;
    $('#vista-panel').hidden = false;
    setHtml($('#admin-user'),
      'Sesión de <strong>' +
      raw(usuario.nombre) +
      '</strong> · rol: <strong>' +
      raw(usuario.rol) +
      '</strong>');
    $('#panel-bienvenida').textContent = 'Hola, ' + usuario.nombre;
    cargarTodo();
  }

  function cargarTodo() {
    cargarResumen();
    cargarPedidos();
    cargarProductos();
    cargarReportes();
    cargarUsuarios();
  }

  /* ---------------------------------------------------------------- resumen */
  function cargarResumen() {
    api('/reportes/facturacion').then(function (f) {
      api('/reportes/mas-vendido').then(function (m) {
        api('/reportes/cantidad-vendida').then(function (c) {
          var mas = m.data.producto;
          var kpis = [
            { label: 'Facturación total', value: money(f.data.facturado) },
            { label: 'Pedidos registrados', value: f.data.pedidos },
            {
              label: 'Producto más vendido',
              value: mas ? raw(mas.nombre) : '—',
            },
            {
              label: 'Unidades por tipo',
              value:
                Object.keys(c.data.cantidadVendida || {})
                  .map(function (k) {
                    return k + ': ' + c.data.cantidadVendida[k];
                  })
                  .join(' · ') || '—',
            },
          ];

          setHtml($('#kpis'), kpis
            .map(function (k) {
              return (
                '<div class="kpi"><div class="kpi-label">' +
                raw(k.label) +
                '</div>' +
                '<div class="kpi-value">' +
                raw(k.value) +
                '</div></div>'
              );
            })
            .join(''));
        });
      });
    });
  }

  /* --------------------------------------------------------------- pedidos */
  function tablaPedidos(filas, conAcciones) {
    if (!filas || filas.length === 0) return '<p class="empty">No hay pedidos.</p>';

    var html =
      '<thead><tr><th>#</th><th>Mesa</th><th>Cliente</th><th>Estado</th>' +
      '<th class="num">Total</th><th>Fecha</th>' +
      (conAcciones ? '<th>Acciones</th>' : '') +
      '</tr></thead><tbody>';

    filas.forEach(function (p) {
      html +=
        '<tr>' +
        '<td>' +
        raw(p.id) +
        '</td>' +
        '<td>' +
        raw(p.mesa) +
        '</td>' +
        '<td>' +
        raw(p.cliente) +
        '</td>' +
        '<td><span class="badge badge-' +
        raw(p.estado) +
        '">' +
        raw(p.estado) +
        '</span></td>' +
        '<td class="num">' +
        money(p.total) +
        '</td>' +
        '<td>' +
        new Date(p.creado_en).toLocaleString('es-AR') +
        '</td>' +
        (conAcciones
          ? '<td><select data-pedido="' +
            raw(p.id) +
            '" class="sel-estado">' +
            ['abierto', 'preparando', 'listo', 'entregado']
              .map(function (e) {
                return (
                  '<option value="' +
                  e +
                  '"' +
                  (e === p.estado ? ' selected' : '') +
                  '>' +
                  e +
                  '</option>'
                );
              })
              .join('') +
            '</select></td>'
          : '') +
        '</tr>';
    });

    return html + '</tbody>';
  }

  function cargarPedidos() {
    api('/pedidos').then(function (resp) {
      var pedidos = resp.data.pedidos || [];
      setHtml($('#tabla-pedidos'), tablaPedidos(pedidos, true));
      setHtml($('#tabla-ultimos'), tablaPedidos(pedidos.slice(0, 5), false));
    });
  }

  function cambiarEstado(evento) {
    var select = evento.target.closest('.sel-estado');
    if (!select) return;
    var id = select.getAttribute('data-pedido');
    patchJSON('/pedidos/' + id + '/estado', { estado: select.value }).then(function (resp) {
      if (!resp.ok) {
        alert('No se pudo cambiar el estado: ' + (resp.data.error || 'error'));
      }
      cargarPedidos();
    });
  }

  /* ------------------------------------------------------------- productos */
  function cargarProductos() {
    api('/productos').then(function (resp) {
      var productos = resp.data.productos || [];
      productosCache = {};
      var html =
        '<thead><tr><th>#</th><th>Nombre</th><th>Tipo</th><th>Origen</th>' +
        '<th class="num">Precio</th><th>Acciones</th></tr></thead><tbody>';

      productos.forEach(function (p) {
        productosCache[p.id] = p;
        html +=
          '<tr>' +
          '<td>' +
          raw(p.id) +
          '</td>' +
          '<td>' +
          raw(p.nombre) +
          '</td>' +
          '<td>' +
          raw(p.tipo) +
          '</td>' +
          '<td>' +
          raw(p.variedad || '—') +
          '</td>' +
          '<td class="num">' +
          money(p.precio) +
          '</td>' +
          '<td><button class="link-danger" data-borrar="' +
          raw(p.id) +
          '">Borrar</button></td>' +
          '</tr>';
      });

      setHtml($('#tabla-productos'), html + '</tbody>');
    });
  }

  function guardarProducto(evento) {
    evento.preventDefault();
    var caja = $('#producto-feedback');
    var id = $('#producto-id').value;

    var cuerpo = {
      nombre: $('#p-nombre').value,
      tipo: $('#p-tipo').value,
      variedad: $('#p-variedad').value || null,
      tamano: $('#p-tamano').value || null,
      gramos: $('#p-gramos').value ? Number($('#p-gramos').value) : null,
      precio_base: Number($('#p-precio-base').value || 0),
      precio_por_gramo: Number($('#p-precio-gramo').value || 0),
      descripcion: $('#p-descripcion').value,
    };

    var peticion = id
      ? putJSON('/admin/productos/' + id, cuerpo)
      : postJSON('/admin/productos', cuerpo);

    peticion.then(function (resp) {
      if (!resp.ok) {
        feedback(caja, 'No se pudo guardar: ' + (resp.data.error || 'error desconocido'), false);
        return;
      }
      feedback(caja, 'Producto guardado correctamente.', true);
      $('#form-producto').reset();
      $('#producto-id').value = '';
      cargarProductos();
    });
  }

  function borrarProducto(evento) {
    var btn = evento.target.closest('[data-borrar]');
    if (!btn) return;
    var id = btn.getAttribute('data-borrar');
    if (!confirm('¿Borrar el producto #' + id + '?')) return;

    api('/admin/productos/' + id, { method: 'DELETE' }).then(function (resp) {
      if (!resp.ok) alert('No se pudo borrar: ' + (resp.data.error || 'error'));
      cargarProductos();
    });
  }

  function limpiarFormularioProducto() {
    $('#form-producto').reset();
    $('#producto-id').value = '';
  }

  /* ---------------------------------------------------------------- upload */
  function subirArchivo(evento) {
    evento.preventDefault();
    var caja = $('#upload-feedback');
    var input = $('#archivo-subida');
    if (!input.files || !input.files[0]) {
      feedback(caja, 'Elegí un archivo primero.', false);
      return;
    }

    var archivo = input.files[0];
    var lector = new FileReader();

    lector.onload = function () {
      var base64 = String(lector.result).split(',')[1] || '';
      postJSON('/admin/subir-archivo', {
        nombre: archivo.name,
        contenidoBase64: base64,
      }).then(function (resp) {
        if (!resp.ok) {
          feedback(caja, 'No se pudo subir: ' + (resp.data.error || 'error desconocido'), false);
          return;
        }
        feedback(caja, 'Archivo subido a ' + resp.data.url, true);
      });
    };

    lector.readAsDataURL(archivo);
  }

  /* -------------------------------------------------------------- reportes */
  function cargarReportes() {
    api('/reportes/facturacion').then(function (f) {
      api('/reportes/ticket-promedio').then(function (t) {
        api('/reportes/mas-vendido').then(function (m) {
          var mas = m.data.producto;
          var kpis = [
            { label: 'Facturación', value: money(f.data.facturado) },
            { label: 'Pedidos', value: f.data.pedidos },
            { label: 'Ticket promedio', value: money(t.data.promedio) },
            {
              label: 'Más vendido',
              value: mas ? raw(mas.nombre) + ' (' + raw(mas.unidades) + ')' : '—',
            },
          ];
          setHtml($('#kpis-reportes'), kpis
            .map(function (k) {
              return (
                '<div class="kpi"><div class="kpi-label">' +
                raw(k.label) +
                '</div>' +
                '<div class="kpi-value">' +
                raw(k.value) +
                '</div></div>'
              );
            })
            .join(''));
        });
      });
    });
  }

  function consultarVentas() {
    var caja = $('#reporte-feedback');
    var variedad = $('#reporte-variedad').value;

    api('/reportes/ventas-por-variedad?variedad=' + encodeURIComponent(variedad)).then(
      function (resp) {
        if (!resp.ok) {
          feedback(caja, 'Error: ' + (resp.data.error || 'desconocido'), false);
          $('#tabla-ventas').textContent = '';
          return;
        }
        var ventas = resp.data.ventas || [];
        var html =
          '<thead><tr><th>Origen</th><th>Producto</th><th class="num">Unidades</th>' +
          '<th class="num">Total</th></tr></thead><tbody>';
        ventas.forEach(function (v) {
          html +=
            '<tr><td>' +
            raw(v.variedad) +
            '</td><td>' +
            raw(v.nombre) +
            '</td>' +
            '<td class="num">' +
            raw(v.unidades) +
            '</td><td class="num">' +
            money(v.total) +
            '</td></tr>';
        });
        setHtml($('#tabla-ventas'), html + '</tbody>');
        feedback(caja, 'Consulta realizada.', true);
      },
    );
  }

  /* -------------------------------------------------------------- usuarios */
  function cargarUsuarios() {
    api('/admin/usuarios').then(function (resp) {
      var usuarios = resp.data.usuarios || [];
      var html =
        '<thead><tr><th>#</th><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Acciones</th></tr></thead><tbody>';
      usuarios.forEach(function (u) {
        html +=
          '<tr>' +
          '<td>' +
          raw(u.id) +
          '</td>' +
          '<td>' +
          raw(u.username) +
          '</td>' +
          '<td>' +
          raw(u.nombre) +
          '</td>' +
          '<td><span class="badge' +
          (u.rol === 'admin' ? ' badge-admin' : '') +
          '">' +
          raw(u.rol) +
          '</span></td>' +
          '<td><select data-usuario="' +
          raw(u.id) +
          '" class="sel-rol">' +
          ['cliente', 'mozo', 'barista', 'admin']
            .map(function (r) {
              return (
                '<option value="' +
                r +
                '"' +
                (r === u.rol ? ' selected' : '') +
                '>' +
                r +
                '</option>'
              );
            })
            .join('') +
          '</select></td>' +
          '</tr>';
      });
      setHtml($('#tabla-usuarios'), html + '</tbody>');
    });
  }

  function cambiarRol(evento) {
    var select = evento.target.closest('.sel-rol');
    if (!select) return;
    var id = select.getAttribute('data-usuario');

    putJSON('/admin/usuarios/' + id, { rol: select.value }).then(function (resp) {
      if (!resp.ok) alert('No se pudo actualizar: ' + (resp.data.error || 'error'));
      cargarUsuarios();
    });
  }

  function cambiarPassword(evento) {
    evento.preventDefault();
    var caja = $('#password-feedback');
    postJSON('/admin/cambiar-contrasena', { nueva: $('#nueva-password').value }).then(
      function (resp) {
        if (!resp.ok) {
          feedback(caja, 'No se pudo cambiar: ' + (resp.data.error || 'error desconocido'), false);
          return;
        }
        feedback(caja, 'Contraseña actualizada.', true);
        $('#nueva-password').value = '';
      },
    );
  }

  /* ----------------------------------------------------------- herramientas */
  function probarConexion(evento) {
    evento.preventDefault();
    var salida = $('#salida-conexion');
    salida.textContent = 'Probando…';

    postJSON('/admin/probar-conexion', { host: $('#conexion-host').value }).then(function (resp) {
      if (!resp.ok) {
        salida.textContent = 'Error: ' + (resp.data.error || 'desconocido');
        return;
      }
      salida.textContent =
        '$ ' +
        resp.data.comando +
        '\n\n' +
        (resp.data.salida || '') +
        (resp.data.error ? '\n[stderr]\n' + resp.data.error : '');
    });
  }

  function verDiagnostico() {
    var salida = $('#salida-diagnostico');
    salida.textContent = 'Cargando…';
    api('/_diagnostico').then(function (resp) {
      salida.textContent = JSON.stringify(resp.data, null, 2);
    });
  }

  /* ------------------------------------------------------------------ tabs */
  function activarTab(evento) {
    var tab = evento.target.closest('.tab');
    if (!tab) return;
    var vista = tab.getAttribute('data-vista');
    $$('.tab').forEach(function (t) {
      t.classList.remove('is-active');
    });
    tab.classList.add('is-active');
    $$('.tab-panel').forEach(function (p) {
      p.classList.toggle('is-active', p.getAttribute('data-panel') === vista);
    });
  }

  /* ------------------------------------------------------------------ init */
  function init() {
    // FALLA (XSS de DOM): se lee un parámetro de la URL y se inyecta con
    // innerHTML. Al abrir admin.html?vista=<script>...</script> se ejecuta
    // código en el navegador del admin.
    var vistasPermitidas = new Set(
    $$('.tab').map(function (t) { return t.getAttribute('data-vista'); })
  );
  var objetivo = new URLSearchParams(window.location.search).get('vista');

  if (objetivo && vistasPermitidas.has(objetivo)) {
    $('#panel-bienvenida').textContent = 'Panel ' + objetivo;
    }

    $('#form-login').addEventListener('submit', iniciarSesion);
    $('#btn-logout').addEventListener('click', cerrarSesion);
    $('#btn-refrescar').addEventListener('click', cargarTodo);
    $('#tabs').addEventListener('click', activarTab);
    $('#tabla-pedidos').addEventListener('change', cambiarEstado);
    $('#tabla-productos').addEventListener('click', borrarProducto);
    $('#form-producto').addEventListener('submit', guardarProducto);
    $('#btn-limpiar-producto').addEventListener('click', limpiarFormularioProducto);
    $('#form-upload').addEventListener('submit', subirArchivo);
    $('#form-password').addEventListener('submit', cambiarPassword);
    $('#btn-reporte-variedad').addEventListener('click', consultarVentas);
    $('#tabla-usuarios').addEventListener('change', cambiarRol);
    $('#form-conexion').addEventListener('submit', probarConexion);
    $('#btn-diagnostico').addEventListener('click', verDiagnostico);

    // ¿Ya hay sesión?
    api('/auth/yo').then(function (resp) {
      if (resp.ok) {
        usuario = resp.data.usuario;
        mostrarPanel();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
