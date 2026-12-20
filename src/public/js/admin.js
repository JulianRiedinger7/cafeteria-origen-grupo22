/* =============================================================================
   Cafetería Origen — lógica del panel de administración (GraphQL)
   ============================================================================= */
(function () {
  'use strict';

  var ROLES_GRAPHQL = ['CLIENTE', 'MOZO', 'BARISTA', 'ADMIN'];
  var ESTADOS_PEDIDO_GRAPHQL = ['PENDIENTE', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'CANCELADO'];

  var usuario = null;
  var productosCache = {};
  var api = window.OrigenCsrf.api;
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

  var OP_DATOS_PANEL_ADMIN = {
    operationName: 'DatosPanelAdmin',
    query:
      'query DatosPanelAdmin { usuarios { id usuario rol nombre } reportePorOrigen { origen unidades facturado } }',
  };

  var OP_USUARIOS = {
    operationName: 'Usuarios',
    query: 'query Usuarios { usuarios { id usuario rol nombre } }',
  };

  var OP_CAMBIAR_ROL = {
    operationName: 'CambiarRol',
    query:
      'mutation CambiarRol($usuarioId: ID!, $rol: Rol!) { cambiarRol(usuarioId: $usuarioId, rol: $rol) { id usuario rol nombre } }',
  };

  var OP_REPORTE_POR_ORIGEN = {
    operationName: 'ReportePorOrigen',
    query:
      'query ReportePorOrigen($desde: String, $hasta: String) { reportePorOrigen(desde: $desde, hasta: $hasta) { origen unidades facturado } }',
  };

  var OP_PROBAR_CONEXION = {
    operationName: 'ProbarConexion',
    query: 'mutation ProbarConexion($host: String!) { probarConexion(host: $host) }',
  };

  var OP_SALUD = {
    operationName: 'Salud',
    query: 'query Salud { salud }',
  };

  var OP_PEDIDOS_ADMIN = {
    operationName: 'PedidosAdmin',
    query:
      'query PedidosAdmin { pedidos { id estado total creadoEn mesa { id numero } } }',
  };

  var OP_CAMBIAR_ESTADO_PEDIDO = {
    operationName: 'CambiarEstadoPedido',
    query:
      'mutation CambiarEstadoPedido($id: ID!, $estado: EstadoPedido!) { cambiarEstadoPedido(id: $id, estado: $estado) { id estado } }',
  };

  var OP_PRODUCTOS_ADMIN = {
    operationName: 'ProductosAdmin',
    query: 'query ProductosAdmin { productos { id nombre tipo variedad precio } }',
  };

  /* ------------------------------------------------------------- utilidades */
  function $(sel) {
    return document.querySelector(sel);
  }

  function $$(sel) {
    return Array.prototype.slice.call(document.querySelectorAll(sel));
  }

  function money(valor) {
    return Number(valor || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  }

  function crearNodo(tag, clase, texto) {
    var el = document.createElement(tag);
    if (clase) el.className = clase;
    if (texto != null) el.textContent = String(texto);
    return el;
  }

  function crearCelda(tag, texto, clase) {
    return crearNodo(tag, clase || null, texto == null ? '' : String(texto));
  }

  function crearEncabezadoTabla(columnas) {
    var thead = document.createElement('thead');
    var tr = document.createElement('tr');
    columnas.forEach(function (col) {
      tr.appendChild(crearCelda('th', col.texto, col.clase));
    });
    thead.appendChild(tr);
    return thead;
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

  function feedback(el, mensaje, ok) {
    if (!el) return;
    el.className = 'form-feedback ' + (ok ? 'is-ok' : 'is-error');
    el.textContent = mensaje;
  }

  function renderKpis(contenedor, kpis) {
    if (!contenedor) return;
    var fragment = document.createDocumentFragment();
    kpis.forEach(function (k) {
      var tarjeta = crearNodo('div', 'kpi');
      tarjeta.appendChild(crearNodo('div', 'kpi-label', k.label));
      tarjeta.appendChild(crearNodo('div', 'kpi-value', k.value));
      fragment.appendChild(tarjeta);
    });
    contenedor.replaceChildren(fragment);
  }

  /* ------------------------------------------------------------------ login */
  function renderUsuarioCabecera(conBotonSalir) {
    var cont = $('#admin-user');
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
      $('#vista-login').hidden = false;
      $('#vista-panel').hidden = true;
      renderUsuarioCabecera(false);
      return;
    }

    if (usuario.rol !== 'ADMIN') {
      $('#vista-login').hidden = false;
      $('#vista-panel').hidden = true;
      renderUsuarioCabecera(true);
      feedback(caja, 'Acceso restringido: el panel requiere rol ADMIN.', false);
      return;
    }

    $('#vista-login').hidden = true;
    $('#vista-panel').hidden = false;
    renderUsuarioCabecera(false);
    $('#panel-bienvenida').textContent = 'Hola, ' + (usuario.nombre || usuario.usuario);
    cargarTodo();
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
        window.OrigenCsrf.invalidarToken();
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
    gql(OP_LOGOUT)
      .catch(function () {
        /* limpiar estado local aunque falle el cierre remoto */
      })
      .then(function () {
        usuario = null;
        window.OrigenCsrf.invalidarToken();
        $('#login-feedback').textContent = '';
        $('#login-feedback').className = 'form-feedback';
        aplicarEstadoSesion();
      });
  }

  function cargarTodo() {
    cargarDatosAdmin();
    cargarPedidos();
    cargarProductos();
  }

  /* -------------------------------------------------- carga inicial GraphQL */
  function cargarDatosAdmin() {
    return gql(OP_DATOS_PANEL_ADMIN)
      .then(function (data) {
        var listaUsuarios = (data && data.usuarios) || [];
        var reporte = (data && data.reportePorOrigen) || [];
        renderUsuarios(listaUsuarios);
        renderResumenYReportes(reporte, listaUsuarios.length);
      })
      .catch(function (err) {
        feedback(
          $('#usuarios-feedback'),
          'No se pudieron cargar los datos del panel: ' +
            ((err && err.message) || 'error desconocido'),
          false,
        );
      });
  }

  /* -------------------------------------------------------------- reportes */
  function calcularTotalesReporte(filas) {
    var totalFacturado = 0;
    var totalUnidades = 0;
    var origenTop = null;

    filas.forEach(function (f) {
      var unidades = Number(f.unidades || 0);
      var facturado = Number(f.facturado || 0);
      totalUnidades += unidades;
      totalFacturado += facturado;
      if (!origenTop || unidades > Number(origenTop.unidades || 0)) {
        origenTop = f;
      }
    });

    return {
      totalFacturado: totalFacturado,
      totalUnidades: totalUnidades,
      origenTop: origenTop,
    };
  }

  function renderTablaReporteOrigen(filas) {
    var tabla = $('#tabla-ventas');
    if (!tabla) return;

    if (!filas || filas.length === 0) {
      tabla.replaceChildren(crearNodo('p', 'empty', 'No hay ventas registradas para ese rango.'));
      return;
    }

    var thead = crearEncabezadoTabla([
      { texto: 'Origen' },
      { texto: 'Unidades', clase: 'num' },
      { texto: 'Facturado', clase: 'num' },
    ]);
    var tbody = document.createElement('tbody');

    filas.forEach(function (fila) {
      var tr = document.createElement('tr');
      tr.appendChild(crearCelda('td', fila.origen));
      tr.appendChild(crearCelda('td', fila.unidades, 'num'));
      tr.appendChild(crearCelda('td', money(fila.facturado), 'num'));
      tbody.appendChild(tr);
    });

    tabla.replaceChildren(thead, tbody);
  }

  function renderResumenYReportes(filas, cantidadUsuarios) {
    var totales = calcularTotalesReporte(filas);
    var topTexto = totales.origenTop
      ? String(totales.origenTop.origen) + ' (' + String(totales.origenTop.unidades) + ')'
      : '—';

    renderKpis($('#kpis'), [
      { label: 'Facturación por origen', value: money(totales.totalFacturado) },
      { label: 'Unidades vendidas', value: totales.totalUnidades },
      { label: 'Origen destacado', value: topTexto },
      { label: 'Usuarios registrados', value: cantidadUsuarios },
    ]);

    renderKpis($('#kpis-reportes'), [
      { label: 'Facturación total', value: money(totales.totalFacturado) },
      { label: 'Unidades vendidas', value: totales.totalUnidades },
      { label: 'Orígenes con ventas', value: filas.length },
      { label: 'Origen más vendido', value: topTexto },
    ]);

    renderTablaReporteOrigen(filas);
  }

  function consultarReportePorOrigen() {
    var caja = $('#reporte-feedback');
    var inputDesde = $('#reporte-desde');
    var inputHasta = $('#reporte-hasta');
    var desde = inputDesde && inputDesde.value.trim() ? inputDesde.value.trim() : null;
    var hasta = inputHasta && inputHasta.value.trim() ? inputHasta.value.trim() : null;

    return gql(OP_REPORTE_POR_ORIGEN, { desde: desde, hasta: hasta })
      .then(function (data) {
        var filas = (data && data.reportePorOrigen) || [];
        var totales = calcularTotalesReporte(filas);
        var topTexto = totales.origenTop
          ? String(totales.origenTop.origen) + ' (' + String(totales.origenTop.unidades) + ')'
          : '—';

        renderKpis($('#kpis-reportes'), [
          { label: 'Facturación total', value: money(totales.totalFacturado) },
          { label: 'Unidades vendidas', value: totales.totalUnidades },
          { label: 'Orígenes con ventas', value: filas.length },
          { label: 'Origen más vendido', value: topTexto },
        ]);
        renderTablaReporteOrigen(filas);
        feedback(caja, 'Consulta realizada.', true);
      })
      .catch(function (err) {
        $('#tabla-ventas').textContent = '';
        feedback(caja, 'Error: ' + ((err && err.message) || 'desconocido'), false);
      });
  }

  /* -------------------------------------------------------------- usuarios */
  function renderUsuarios(lista) {
    var tabla = $('#tabla-usuarios');
    if (!tabla) return;

    if (!lista || lista.length === 0) {
      tabla.replaceChildren(crearNodo('p', 'empty', 'No hay usuarios registrados.'));
      return;
    }

    var thead = crearEncabezadoTabla([
      { texto: '#' },
      { texto: 'Usuario' },
      { texto: 'Nombre' },
      { texto: 'Rol' },
      { texto: 'Acciones' },
    ]);
    var tbody = document.createElement('tbody');

    lista.forEach(function (u) {
      var tr = document.createElement('tr');
      tr.appendChild(crearCelda('td', u.id));
      tr.appendChild(crearCelda('td', u.usuario));
      tr.appendChild(crearCelda('td', u.nombre || '—'));

      var tdRol = document.createElement('td');
      var badge = crearNodo('span', u.rol === 'ADMIN' ? 'badge badge-admin' : 'badge', u.rol);
      tdRol.appendChild(badge);
      tr.appendChild(tdRol);

      var tdAcc = document.createElement('td');
      var select = crearNodo('select', 'sel-rol');
      select.setAttribute('data-usuario', String(u.id));
      ROLES_GRAPHQL.forEach(function (rolOpcion) {
        var opt = crearNodo('option', null, rolOpcion);
        opt.value = rolOpcion;
        if (rolOpcion === u.rol) opt.selected = true;
        select.appendChild(opt);
      });
      select.value = u.rol;
      tdAcc.appendChild(select);
      tr.appendChild(tdAcc);

      tbody.appendChild(tr);
    });

    tabla.replaceChildren(thead, tbody);
  }

  function cargarUsuarios() {
    return gql(OP_USUARIOS)
      .then(function (data) {
        renderUsuarios((data && data.usuarios) || []);
      })
      .catch(function (err) {
        feedback(
          $('#usuarios-feedback'),
          'No se pudieron cargar los usuarios: ' + ((err && err.message) || 'error desconocido'),
          false,
        );
      });
  }

  function cambiarRol(evento) {
    var select = evento.target.closest('.sel-rol');
    if (!select) return;
    var usuarioId = select.getAttribute('data-usuario');
    var nuevoRol = select.value;
    var caja = $('#usuarios-feedback');

    gql(OP_CAMBIAR_ROL, { usuarioId: usuarioId, rol: nuevoRol })
      .then(function () {
        feedback(caja, 'Rol actualizado correctamente.', true);
        return cargarUsuarios();
      })
      .catch(function (err) {
        feedback(caja, (err && err.message) || 'No se pudo actualizar el rol.', false);
        return cargarUsuarios();
      });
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
      postJSON('/admin/imagenes', {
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

  /* ----------------------------------------------------------- herramientas */
  function probarConexion(evento) {
    evento.preventDefault();
    var salida = $('#salida-conexion');
    salida.textContent = 'Probando…';

    gql(OP_PROBAR_CONEXION, { host: $('#conexion-host').value })
      .then(function (data) {
        if (data && data.probarConexion) {
          salida.textContent = 'Conexión exitosa con el host permitido.';
        } else {
          salida.textContent = 'El host permitido no respondió a la prueba de conectividad.';
        }
      })
      .catch(function (err) {
        salida.textContent = 'Error: ' + ((err && err.message) || 'desconocido');
      });
  }

  function verificarSaludGraphql() {
    var salida = $('#salida-salud');
    if (!salida) return;
    salida.textContent = 'Verificando…';

    gql(OP_SALUD)
      .then(function (data) {
        salida.textContent = 'Endpoint /graphql operativo: ' + String((data && data.salud) || 'ok');
      })
      .catch(function (err) {
        salida.textContent = 'Error: ' + ((err && err.message) || 'desconocido');
      });
  }

  /* --------------------------------------------------------------- pedidos */
  function renderTablaPedidos(tabla, filas, conAcciones) {
    if (!tabla) return;
    if (!filas || filas.length === 0) {
      tabla.replaceChildren(crearNodo('p', 'empty', 'No hay pedidos.'));
      return;
    }

    var cols = [
      { texto: '#' },
      { texto: 'Mesa' },
      { texto: 'Estado' },
      { texto: 'Total', clase: 'num' },
      { texto: 'Fecha' },
    ];
    if (conAcciones) cols.push({ texto: 'Acciones' });

    var thead = crearEncabezadoTabla(cols);
    var tbody = document.createElement('tbody');

    filas.forEach(function (p) {
      var tr = document.createElement('tr');
      tr.appendChild(crearCelda('td', p.id));

      var destino = p.mesa && p.mesa.numero != null ? 'Mesa ' + String(p.mesa.numero) : 'Barra';
      tr.appendChild(crearCelda('td', destino));

      var tdEstado = document.createElement('td');
      tdEstado.appendChild(crearNodo('span', 'badge badge-' + String(p.estado || ''), p.estado));
      tr.appendChild(tdEstado);

      tr.appendChild(crearCelda('td', money(p.total), 'num'));
      var fecha = p.creadoEn ? new Date(p.creadoEn).toLocaleString('es-AR') : '—';
      tr.appendChild(crearCelda('td', fecha));

      if (conAcciones) {
        var tdAcc = document.createElement('td');
        var sel = crearNodo('select', 'sel-estado');
        sel.setAttribute('data-pedido', String(p.id));
        ESTADOS_PEDIDO_GRAPHQL.forEach(function (e) {
          var opt = crearNodo('option', null, e);
          opt.value = e;
          if (e === p.estado) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.value = p.estado;
        tdAcc.appendChild(sel);
        tr.appendChild(tdAcc);
      }

      tbody.appendChild(tr);
    });

    tabla.replaceChildren(thead, tbody);
  }

  function cargarPedidos() {
    return gql(OP_PEDIDOS_ADMIN)
      .then(function (data) {
        var pedidos = (data && data.pedidos) || [];
        renderTablaPedidos($('#tabla-pedidos'), pedidos, true);
        renderTablaPedidos($('#tabla-ultimos'), pedidos.slice(0, 5), false);
      })
      .catch(function (err) {
        feedback(
          $('#pedidos-feedback'),
          'No se pudieron cargar los pedidos: ' + ((err && err.message) || 'error desconocido'),
          false,
        );
      });
  }

  function cambiarEstado(evento) {
    var select = evento.target.closest('.sel-estado');
    if (!select) return;
    var id = select.getAttribute('data-pedido');
    var caja = $('#pedidos-feedback');

    gql(OP_CAMBIAR_ESTADO_PEDIDO, { id: String(id), estado: select.value })
      .then(function () {
        feedback(caja, 'Estado del pedido actualizado.', true);
        return cargarPedidos();
      })
      .catch(function (err) {
        feedback(
          caja,
          'No se pudo cambiar el estado: ' + ((err && err.message) || 'error desconocido'),
          false,
        );
        return cargarPedidos();
      });
  }

  /* ------------------------------------------------------------- productos */
  function cargarProductos() {
    return gql(OP_PRODUCTOS_ADMIN)
      .then(function (data) {
        var productos = (data && data.productos) || [];
        productosCache = {};
        var tabla = $('#tabla-productos');
        if (!tabla) return;

        var thead = crearEncabezadoTabla([
          { texto: '#' },
          { texto: 'Nombre' },
          { texto: 'Tipo' },
          { texto: 'Origen' },
          { texto: 'Precio', clase: 'num' },
          { texto: 'Acciones' },
        ]);
        var tbody = document.createElement('tbody');

        productos.forEach(function (p) {
          productosCache[p.id] = p;
          var tr = document.createElement('tr');
          tr.appendChild(crearCelda('td', p.id));
          tr.appendChild(crearCelda('td', p.nombre));
          tr.appendChild(crearCelda('td', p.tipo));
          tr.appendChild(crearCelda('td', p.variedad || '—'));
          tr.appendChild(crearCelda('td', money(p.precio), 'num'));

          var tdAcc = document.createElement('td');
          var btn = crearNodo('button', 'link-danger', 'Borrar');
          btn.type = 'button';
          btn.setAttribute('data-borrar', String(p.id));
          tdAcc.appendChild(btn);
          tr.appendChild(tdAcc);

          tbody.appendChild(tr);
        });

        tabla.replaceChildren(thead, tbody);
      })
      .catch(function (err) {
        feedback(
          $('#producto-feedback'),
          'No se pudieron cargar los productos: ' + ((err && err.message) || 'error desconocido'),
          false,
        );
      });
  }

  /* =========================================================================
     Operaciones administrativas heredadas del TP4 sin mutación en el contrato
     GraphQL de las 10 funcionalidades (ABM de productos y cambio de contraseña).
     ========================================================================= */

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
    var vistasPermitidas = new Set(
      $$('.tab').map(function (t) {
        return t.getAttribute('data-vista');
      }),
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

    var btnReporteOrigen = $('#btn-reporte-origen');
    if (btnReporteOrigen) btnReporteOrigen.addEventListener('click', consultarReportePorOrigen);

    $('#tabla-usuarios').addEventListener('change', cambiarRol);
    $('#form-conexion').addEventListener('submit', probarConexion);

    var btnSaludGraphql = $('#btn-salud-graphql');
    if (btnSaludGraphql) btnSaludGraphql.addEventListener('click', verificarSaludGraphql);

    // ¿Ya hay sesión activa?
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
