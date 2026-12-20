/* =============================================================================
   Cafetería Origen — lógica del sitio público
   ============================================================================= */
(function () {
  'use strict';

  var CARRITO_KEY = 'origen.carrito';
  var api = window.OrigenCsrf.api;

  var estado = {
    tipo: '',
    variedad: '',
    q: '',
    carrito: cargarCarrito(),
  };

  /* ---------------------------------------------------------------- utils */
  function $(sel) {
    return document.querySelector(sel);
  }

  function money(valor) {
    var n = Number(valor || 0);
    return n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  }

  function escaparHtml(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function postJSON(url, cuerpo) {
    return api(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {}),
    });
  }

  function guardarCarrito() {
    try {
      localStorage.setItem(CARRITO_KEY, JSON.stringify(estado.carrito));
    } catch (e) {
      /* almacenamiento no disponible */
    }
  }

  function cargarCarrito() {
    try {
      return JSON.parse(localStorage.getItem(CARRITO_KEY)) || [];
    } catch (e) {
      return [];
    }
  }

  function crearNodo(tag, clase, texto) {
    var el = document.createElement(tag);
    if (clase) el.className = clase;
    if (texto != null) el.textContent = String(texto);
    return el;
  }

  /* ------------------------------------------------------------- catálogo */
  var DATOS_CATALOGO_QUERY = {
    operationName: 'DatosCatalogo',
    query: 'query DatosCatalogo($tipo: TipoProducto, $variedad: String, $q: String) { productos(tipo: $tipo, variedad: $variedad, q: $q) { id nombre tipo variedad precio descripcion } variedades }',
  };

  function tipoAGraphql(tipo) {
    var mapa = { espresso: 'ESPRESSO', filtrado: 'FILTRADO', pasteleria: 'PASTELERIA' };
    return mapa[tipo] || null;
  }

  function poblarVariedades(variedades) {
    var select = $('#filtro-variedad');
    if (!select) return;
    var actual = select.value;
    select.textContent = '';
    var optTodos = crearNodo('option', null, 'Todos los orígenes');
    optTodos.setAttribute('value', '');
    select.appendChild(optTodos);
    (variedades || []).forEach(function (v) {
      var opt = crearNodo('option', null, v);
      opt.setAttribute('value', v);
      select.appendChild(opt);
    });
    select.value = actual;
  }

  function urlCatalogoFallback() {
    var params = new URLSearchParams();
    if (estado.tipo) params.set('tipo', estado.tipo);
    if (estado.variedad) params.set('variedad', estado.variedad);
    if (estado.q) params.set('q', estado.q);
    var st = params.toString();
    return '/productos' + (st ? '?' + st : '');
  }

  function cargarProductos() {
    var variables = {
      tipo: tipoAGraphql(estado.tipo),
      variedad: estado.variedad || null,
      q: estado.q || null,
    };

    if (!graphqlCliente || typeof graphqlCliente.ejecutar !== 'function') {
      return api(urlCatalogoFallback()).then(function (resp) {
        if (!resp.ok) {
          renderErrorProductos(resp.data && resp.data.error);
          return;
        }
        renderProductos(resp.data.productos);
        renderResultado(resp.data.filtros, resp.data.total);
      });
    }

    return graphqlCliente.ejecutar(DATOS_CATALOGO_QUERY, variables).then(function (data) {
      var productos = (data && data.productos) || [];
      var variedades = (data && data.variedades) || [];
      poblarVariedades(variedades);
      renderProductos(productos);
      renderResultado({ q: estado.q || '' }, productos.length);
    }).catch(function (err) {
      renderErrorProductos(err && err.message ? err.message : 'error desconocido');
    });
  }

  function renderProductos(productos) {
    var grid = $('#productos-grid');

    if (!productos || productos.length === 0) {
      const p = crearNodo('p', 'empty', 'No encontramos productos con esos filtros.');
      grid.replaceChildren(p);
      return;
    }

    var fragment = document.createDocumentFragment();

    productos.forEach(function (p) {
      window.__productos[p.id] = p;

      var articulo = crearNodo('article', 'product-card');

      var top = crearNodo('div', 'product-top');
      top.appendChild(crearNodo('h3', 'product-name', p.nombre));
      top.appendChild(crearNodo('span', 'product-price', money(p.precio)));
      articulo.appendChild(top);

      var tagsDiv = crearNodo('div', 'product-tags');
      tagsDiv.appendChild(crearNodo('span', 'tag', p.tipo));
      if (p.variedad) tagsDiv.appendChild(crearNodo('span', 'tag tag-origen', p.variedad));
      if (p.tamano) tagsDiv.appendChild(crearNodo('span', 'tag', p.tamano));
      articulo.appendChild(tagsDiv);

      articulo.appendChild(crearNodo('p', 'product-desc', p.descripcion));

      var btn = crearNodo('button', 'btn btn-ghost btn-agregar', 'Agregar');
      btn.setAttribute('data-id', String(p.id));
      articulo.appendChild(btn);

      fragment.appendChild(articulo);
    });

    grid.replaceChildren(fragment);
  }

  function renderResultado(filtros, total) {
    var el = $('#resultado-busqueda');

    if (filtros && filtros.q) {
      var strong = crearNodo('strong', null, filtros.q);
      el.replaceChildren(
        document.createTextNode('Resultados para '),
        strong,
        document.createTextNode(' — ' + total + ' producto(s)'),
      );
    } else {
      el.textContent = total + ' producto(s) en el menú';
    }
  }

  function renderErrorProductos(mensaje) {
    const p = crearNodo(
      'p',
      'empty',
      'No se pudo cargar el menú: ' + (mensaje || 'error desconocido'),
    );
    $('#productos-grid').replaceChildren(p);
  }

  /* --------------------------------------------------------------- carrito */
  function agregarAlCarrito(productoId) {
    var existente = null;
    for (var i = 0; i < estado.carrito.length; i++) {
      if (String(estado.carrito[i].id) === String(productoId)) existente = estado.carrito[i];
    }
    if (existente) {
      existente.cantidad += 1;
    } else {
      estado.carrito.push({
        id: productoId,
        nombre: window.__productos[productoId] ? window.__productos[productoId].nombre : 'Producto',
        precio: window.__productos[productoId] ? window.__productos[productoId].precio : 0,
        cantidad: 1,
      });
    }
    guardarCarrito();
    renderCarrito();
  }

  function cambiarCantidad(indice, delta) {
    var item = estado.carrito[indice];
    if (!item) return;
    item.cantidad += delta;
    if (item.cantidad <= 0) estado.carrito.splice(indice, 1);
    guardarCarrito();
    renderCarrito();
  }

  function quitarDelCarrito(indice) {
    estado.carrito.splice(indice, 1);
    guardarCarrito();
    renderCarrito();
  }

  function renderCarrito() {
    var cont = $('#carrito');
    var lista = $('#resumen-carrito');
    var total = 0;

    if (estado.carrito.length === 0) {
      cont.replaceChildren(crearNodo('p', 'empty', 'El carrito está vacío.'));
      lista.replaceChildren();
      $('#resumen-total').textContent = money(0);
      return;
    }

    var fragCarrito = document.createDocumentFragment();
    var fragResumen = document.createDocumentFragment();
    estado.carrito.forEach(function (item, i) {
      var subtotal = item.precio * item.cantidad;
      total += subtotal;

      var row = crearNodo('div', 'cart-item');
      var info = crearNodo('div');
      info.appendChild(crearNodo('div', 'cart-item-name', item.nombre));
      info.appendChild(crearNodo('div', 'cart-item-meta', money(item.precio) + ' c/u'));
      row.appendChild(info);

      var qty = crearNodo('div', 'qty-control');
      var btnMenos = crearNodo('button', null, '-');
      btnMenos.setAttribute('type', 'button');
      btnMenos.setAttribute('data-acc', 'menos');
      btnMenos.setAttribute('data-i', String(i));
      var cant = crearNodo('span', null, String(item.cantidad));
      var btnMas = crearNodo('button', null, '+');
      btnMas.setAttribute('type', 'button');
      btnMas.setAttribute('data-acc', 'mas');
      btnMas.setAttribute('data-i', String(i));
      qty.append(btnMenos, cant, btnMas);
      row.appendChild(qty);

      var lado = crearNodo('div');
      lado.appendChild(crearNodo('div', 'cart-item-price', money(subtotal)));
      var btnQuitar = crearNodo('button', 'link-danger', 'Quitar');
      btnQuitar.setAttribute('type', 'button');
      btnQuitar.setAttribute('data-acc', 'quitar');
      btnQuitar.setAttribute('data-i', String(i));
      lado.appendChild(btnQuitar);
      row.appendChild(lado);

      fragCarrito.appendChild(row);

      var li = document.createElement('li');
      li.appendChild(crearNodo('span', null, String(item.nombre) + ' × ' + String(item.cantidad)));
      li.appendChild(crearNodo('span', null, money(subtotal)));
      fragResumen.appendChild(li);
    });

    cont.replaceChildren(fragCarrito);
    lista.replaceChildren(fragResumen);
    $('#resumen-total').textContent = money(total);
  }

  /* ---------------------------------------------------------------- pedidos */
  var graphqlCliente = window.OrigenGraphQL && typeof window.OrigenGraphQL.crearCliente === 'function'
    ? window.OrigenGraphQL.crearCliente()
    : (window.OrigenGraphQL && typeof window.OrigenGraphQL.ejecutar === 'function' ? window.OrigenGraphQL : null);

  var CREAR_PEDIDO_MUTATION = {
    operationName: 'CrearPedido',
    query: 'mutation CrearPedido($input: NuevoPedidoInput!) { crearPedido(input: $input) { id estado total creadoEn mesa { id numero } items { cantidad subtotal producto { id nombre precio } } } }',
  };

  function enviarPedido(evento) {
    evento.preventDefault();
    var feedback = $('#pedido-feedback');
    feedback.className = 'form-feedback';
    feedback.textContent = 'Enviando...';

    var mesaValor = $('#pedido-mesa').value;
    var mesaNumero = Number(mesaValor);
    var mesaId = mesaValor !== '' && Number.isInteger(mesaNumero) && mesaNumero > 0 ? mesaNumero : null;
    var input = {
      mesaId: mesaId,
      items: estado.carrito.map(function (item) {
        return { productoId: String(item.id), cantidad: Number(item.cantidad) };
      }),
    };

    if (!graphqlCliente || typeof graphqlCliente.ejecutar !== 'function') {
      feedback.className = 'form-feedback is-error';
      feedback.textContent = 'No pudimos enviar el pedido: cliente GraphQL no disponible.';
      return;
    }

    graphqlCliente.ejecutar(CREAR_PEDIDO_MUTATION, { input: input })
      .then(function (data) {
        var pedido = data && data.crearPedido;
        feedback.className = 'form-feedback is-ok';
        var mensaje = '¡Pedido #' + String(pedido && pedido.id) + ' recibido! Total ' + money(pedido && pedido.total) + '.';
        if (pedido && pedido.mesa && pedido.mesa.numero != null) {
          mensaje += ' Te atendemos en la mesa ' + pedido.mesa.numero + '.';
        }
        feedback.textContent = mensaje;
        estado.carrito = [];
        guardarCarrito();
        renderCarrito();
        $('#form-pedido').reset();
      })
      .catch(function (err) {
        feedback.className = 'form-feedback is-error';
        feedback.textContent = 'No pudimos enviar el pedido: ' + (err && err.message ? err.message : 'error desconocido');
      });
  }

  /* --------------------------------------------------------------- reseñas */
  var RESENAS_QUERY = {
    operationName: 'Resenas',
    query: 'query Resenas { resenias { id autor texto calificacion creadoEn } }',
  };
  var CREAR_RESENA_MUTATION = {
    operationName: 'CrearResena',
    query: 'mutation CrearResena($autor: String!, $texto: String!, $calificacion: Int!) { crearResena(autor: $autor, texto: $texto, calificacion: $calificacion) { id autor texto calificacion creadoEn } }',
  };

  function cargarResenias() {
    var cont = $('#lista-resenas');
    var promesa;
    if (graphqlCliente && typeof graphqlCliente.ejecutar === 'function') {
      promesa = graphqlCliente.ejecutar(RESENAS_QUERY).then(function (data) {
        return { ok: true, comentarios: (data && data.resenias) || [] };
      }).catch(function (err) {
        return { ok: false, error: err && err.message ? err.message : 'error desconocido' };
      });
    } else {
      promesa = api('/comentarios').then(function (resp) {
        return { ok: resp.ok, comentarios: resp.data && resp.data.comentarios, error: resp.data && resp.data.error };
      });
    }

    return promesa.then(function (resp) {
      if (!resp.ok || !resp.comentarios || resp.comentarios.length === 0) {
        cont.replaceChildren(crearNodo('p', 'empty', 'Todavía no hay reseñas. ¡Sé el primero!'));
        return;
      }
      cont.replaceChildren();
      resp.comentarios.forEach(function (c) {
        var estrellas = '';
        var i;
        for (i = 0; i < Number(c.calificacion || 0); i++) estrellas += '★';

        var article = document.createElement('article');
        article.className = 'review';

        var head = document.createElement('div');
        head.className = 'review-head';

        var autor = document.createElement('span');
        autor.className = 'review-author';
        autor.textContent = c.autor == null ? '' : String(c.autor);

        var rating = document.createElement('span');
        rating.className = 'review-stars';
        rating.textContent = estrellas;

        var texto = document.createElement('p');
        texto.className = 'review-text';
        texto.textContent = c.texto == null ? '' : String(c.texto);

        head.append(autor, rating);
        article.append(head, texto);
        cont.appendChild(article);
      });
    });
  }

  function enviarResena(evento) {
    evento.preventDefault();
    var feedback = $('#resena-feedback');
    feedback.className = 'form-feedback';
    feedback.textContent = 'Publicando…';

    var variables = {
      autor: $('#resena-autor').value,
      texto: $('#resena-texto').value,
      calificacion: Number($('#resena-calificacion').value),
    };

    var promesa;
    if (graphqlCliente && typeof graphqlCliente.ejecutar === 'function') {
      promesa = graphqlCliente.ejecutar(CREAR_RESENA_MUTATION, variables).then(function () {
        return { ok: true };
      }).catch(function (err) {
        return { ok: false, error: err && err.message ? err.message : 'error desconocido' };
      });
    } else {
      promesa = postJSON('/comentarios', variables).then(function (resp) {
        return { ok: resp.ok, error: resp.data && resp.data.error };
      });
    }

    promesa.then(function (resp) {
      if (!resp.ok) {
        feedback.className = 'form-feedback is-error';
        feedback.textContent = 'No se pudo publicar: ' + (resp.error || 'error desconocido');
        return;
      }
      feedback.className = 'form-feedback is-ok';
      feedback.textContent = '¡Gracias por tu reseña!';
      $('#form-resena').reset();
    cargarResenias();
    });
  }

  /* ------------------------------------------------------------- listeners */
  function init() {
    window.__productos = {};

    // Filtros
    document.querySelectorAll('.chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        document.querySelectorAll('.chip').forEach(function (c) {
          c.classList.remove('is-active');
        });
        chip.classList.add('is-active');
        estado.tipo = chip.getAttribute('data-tipo');
        cargarProductos();
      });
    });

    $('#filtro-variedad').addEventListener('change', function (e) {
      estado.variedad = e.target.value;
      cargarProductos();
    });

    var temporizador = null;
    $('#filtro-busqueda').addEventListener('input', function (e) {
      estado.q = e.target.value;
      clearTimeout(temporizador);
      temporizador = setTimeout(cargarProductos, 250);
    });

    // Carrito (delegación de eventos)
    $('#productos-grid').addEventListener('click', function (e) {
      var btn = e.target.closest('.btn-agregar');
      if (!btn) return;
      agregarAlCarrito(btn.getAttribute('data-id'));
    });

    $('#carrito').addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var i = Number(btn.getAttribute('data-i'));
      var accion = btn.getAttribute('data-acc');
      if (accion === 'mas') cambiarCantidad(i, 1);
      else if (accion === 'menos') cambiarCantidad(i, -1);
      else if (accion === 'quitar') quitarDelCarrito(i);
    });

    $('#form-pedido').addEventListener('submit', enviarPedido);
    $('#form-resena').addEventListener('submit', enviarResena);

    // Carga inicial
    cargarProductos();
    cargarResenias();
    renderCarrito();
    window.OrigenCsrf.obtenerToken(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
