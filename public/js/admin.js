(function () {
  'use strict';
  var view = document.getElementById('aview'), nav = document.getElementById('anav'), toastEl = document.getElementById('toast');
  var sb = null, me = null, myId = null;

  var ES = {
    role: { owner: 'Propietario', admin: 'Administrador', operator: 'Operador', finance: 'Finanzas', support: 'Soporte', customer: 'Cliente' },
    status: {
      pending: ['Pendiente de pago', 'wait'], awaiting_review: ['En revisión', 'wait'], paid: ['Pagado', 'ok'], delivering: ['Entregando', 'ok'],
      completed: ['Completado', 'ok'], rejected: ['Rechazado', 'bad'], refunded: ['Reembolsado', 'bad'], disputed: ['En disputa', 'bad']
    },
    pub: { draft: ['Borrador', 'wait'], active: ['Activo', 'ok'], paused: ['Pausado', 'bad'] },
    delivery: { manual: 'Manual', code: 'Códigos', api: 'API del proveedor' },
    method: { pago_movil: 'Pago móvil', transferencia: 'Transferencia', zelle: 'Zelle', binance: 'Binance Pay', usdt: 'USDT', efectivo: 'Efectivo', otro: 'Otro' },
    prize: { none: 'Sin premio', balance: 'Saldo', points: 'Puntos', spins: 'Giros', coins: 'NexoCoins' }
  };
  // Zonas de venta: VE y DO compran directo con métodos de su país; "GL" = resto del mundo (solo con saldo, Binance).
  var CTRY = { VE: 'Venezuela', DO: 'República Dominicana', GL: 'Resto del mundo (con saldo)' };
  var CTRY_KEYS = ['VE', 'DO', 'GL'];
  var CTRY_CUR = { VE: 'VES', DO: 'DOP', GL: 'USD' };
  // Nombre real de cualquier país (para ver el país de cada cliente).
  var ALLC = {}; (window.NXCountries || []).forEach(function (c) { ALLC[c[0]] = c[1]; });
  function cname(c) { return CTRY[c] && c !== 'GL' ? CTRY[c] : (ALLC[c] || c || ''); }
  var CUR_NAME = { VES: 'Bolívares (Bs)', DOP: 'Pesos dominicanos (RD$)', MXN: 'Pesos mexicanos (MX$)', USD: 'Dólares (USD)', USDT: 'USDT' };
  var CTRY_OPTS = CTRY_KEYS.map(function (k) { return [k, CTRY[k]]; });
  var NEXT = {
    pending: ['awaiting_review', 'rejected'], awaiting_review: ['rejected'], paid: ['delivering', 'completed', 'refunded', 'disputed'],
    delivering: ['completed', 'refunded', 'disputed'], completed: ['refunded', 'disputed'], disputed: ['completed', 'refunded'], rejected: [], refunded: []
  };
  var TOLABEL = { awaiting_review: 'En revisión', rejected: 'Rechazar', delivering: 'Marcar entregando', completed: 'Completar', refunded: 'Reembolsar', disputed: 'Marcar disputa' };

  function has(p) { return me && me.perms.indexOf(p) >= 0; }
  function usd(n) { return '$' + Number(n || 0).toFixed(2); }
  function when(s) { return s ? new Date(s).toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' }) : ''; }
  function short(id) { return String(id).slice(0, 8); }

  function h(tag, props) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'value') e.value = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    Array.prototype.slice.call(arguments, 2).forEach(function add(c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) { c.forEach(add); return; }
      e.append(c.nodeType ? c : document.createTextNode(String(c)));
    });
    return e;
  }
  function icon(n) { var s = document.createElement('span'); s.innerHTML = window.NXI.ic(n); return s.firstChild; }

  var tt;
  function toast(msg, isBad) {
    toastEl.textContent = msg; toastEl.hidden = false; toastEl.className = 'toast' + (isBad ? ' bad' : '');
    clearTimeout(tt); tt = setTimeout(function () { toastEl.hidden = true; }, 2600);
  }

  // ---------- API (el servidor valida el rol en cada llamada) ----------
  function api(path, opts) {
    opts = opts || {};
    return sb.auth.getSession().then(function (r) {
      var t = r.data.session ? r.data.session.access_token : null;
      if (!t) { location.replace('/login'); throw new Error('Sesión vencida'); }
      var init = { method: 'GET', headers: { authorization: 'Bearer ' + t } };
      if (opts.body !== undefined) { init.method = 'POST'; init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
      return fetch('/api/admin/' + path, init);
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (d) {
        if (!r.ok) { var e = new Error((d && d.error) || 'Error de conexión'); e.status = r.status; throw e; }
        return d;
      });
    });
  }

  // ---------- Formularios en ventana ----------
  function genCode() {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(8));
    var s = Array.prototype.map.call(b, function (x) { return a[x % a.length]; }).join('');
    return 'NX-' + s.slice(0, 4) + '-' + s.slice(4);
  }
  function localInput(iso) { var d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }

  function openDialog(build) {
    var dlg = h('dialog', { class: 'adlg' });
    build(dlg, function close() { dlg.close(); });
    dlg.addEventListener('close', function () { dlg.remove(); });
    document.body.append(dlg); dlg.showModal();
    return dlg;
  }

  function form(title, fields, values, onSubmit, submitLabel) {
    values = values || {};
    openDialog(function (dlg, close) {
      var msg = h('p', { class: 'msg', role: 'status' });
      var inputs = {};
      var f = h('form', { novalidate: true });
      f.append(h('h2', { text: title }));
      fields.forEach(function (fd) {
        var val = values[fd.k] != null ? values[fd.k] : (fd.def != null ? fd.def : '');
        var inp;
        if (fd.type === 'select') {
          inp = h('select', null, fd.opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
          inp.value = String(val);
        } else if (fd.type === 'checkbox') {
          inp = h('input', { type: 'checkbox' }); inp.checked = !!val;
        } else if (fd.type === 'datetime-local') {
          inp = h('input', { type: 'datetime-local' }); inp.value = val ? localInput(val) : '';
        } else {
          inp = h('input', { type: fd.type || 'text', maxlength: fd.max, step: fd.step, autocomplete: 'off', autocapitalize: fd.upper ? 'characters' : 'none', list: fd.datalist ? 'dl-' + fd.k : null });
          inp.value = val;
        }
        if (fd.disabled) inp.disabled = true;
        inputs[fd.k] = { el: inp, fd: fd };
        var lab = fd.type === 'checkbox' ? h('label', { class: 'chk' }, inp, fd.label) : h('label', null, fd.label, inp);
        if (fd.datalist) lab.append(h('datalist', { id: 'dl-' + fd.k }, fd.datalist.map(function (x) { return h('option', { value: x }); })));
        if (fd.gen && !fd.disabled) lab.append(h('button', { type: 'button', class: 'btn ghost sm', text: 'Generar código', onclick: function () { inp.value = genCode(); } }));
        if (fd.hint) lab.append(h('small', { class: 'muted', text: fd.hint }));
        f.append(lab);
      });
      var go = h('button', { type: 'submit', class: 'btn', text: submitLabel || 'Guardar' });
      f.append(msg, h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost', text: 'Cancelar', onclick: close }), go));
      f.addEventListener('submit', function (e) {
        e.preventDefault(); msg.textContent = ''; go.disabled = true;
        var data = {};
        Object.keys(inputs).forEach(function (k) {
          var it = inputs[k], el = it.el;
          if (el.disabled) return;
          if (it.fd.type === 'checkbox') data[k] = el.checked;
          else if (it.fd.type === 'datetime-local') data[k] = el.value ? new Date(el.value).toISOString() : null;
          else data[k] = el.value;
        });
        onSubmit(data).then(close).catch(function (err) { msg.textContent = err.message; go.disabled = false; });
      });
      dlg.append(f);
    });
  }

  // ---------- Piezas de pantalla ----------
  function head(title, desc, action) {
    return h('div', { class: 'ahead' }, h('div', null, h('h1', { text: title }), desc ? h('p', { class: 'muted', text: desc }) : null), action || null);
  }
  function chips(list) {
    var c = list.filter(Boolean);
    return c.length ? h('div', { class: 'chips' }, c.map(function (t) { return h('span', { class: 'chip', text: t }); })) : null;
  }
  function badge(b) { return b ? h('span', { class: 'st ' + b[1], text: b[0] }) : null; }
  // Refresco automático en segundo plano: no muestra "Cargando…" y conserva el scroll.
  var QUIET = false, ORD = null, DEL = null;
  function loading() { if (!QUIET) view.replaceChildren(h('p', { class: 'muted', text: 'Cargando…' })); }
  function show(title, desc, action, body) { var y = window.scrollY; view.replaceChildren(head(title, desc, action), body); if (QUIET) window.scrollTo(0, y); }
  function fail(e) {
    if (e && e.status === 403) { view.replaceChildren(h('div', { class: 'empty', text: 'Tu rol no tiene acceso a esta sección.' })); return; }
    view.replaceChildren(h('div', { class: 'empty', text: (e && e.message) || 'No se pudo cargar.' }));
  }

  // ---------- Gestor genérico (juegos, precios, cupones, códigos, ruleta) ----------
  function manager(cfg) {
    view.replaceChildren(h('p', { class: 'muted', text: 'Cargando…' }));
    return Promise.all([api(cfg.name), cfg.extra ? cfg.extra() : null]).then(function (res) {
      var rows = res[0], extra = res[1], state = {};
      var list = h('div', { class: 'alist' });
      function edit(row) {
        var vals = row ? (cfg.values ? cfg.values(row) : row) : (cfg.newValues ? cfg.newValues(state) : null);
        form(row ? cfg.editTitle : cfg.newTitle, cfg.fields(row, extra), vals, function (data) {
          return (row ? api(cfg.name + '/' + row.id, { body: data }) : api(cfg.name, { body: data })).then(function () { toast('Guardado'); return manager(cfg); });
        });
      }
      function draw() {
        list.replaceChildren();
        var shown = cfg.filter ? rows.filter(function (r) { return cfg.filter(r, state); }) : rows;
        if (!shown.length) list.append(h('div', { class: 'empty', text: cfg.empty }));
        shown.forEach(function (r) {
          var it = cfg.item(r, extra, rows);
          list.append(h('div', { class: 'arow' },
            h('div', { class: 'ainfo' }, h('b', { text: it.title }), h('small', { text: it.sub }), chips(it.chips || [])),
            h('div', { class: 'aact' }, badge(it.badge), cfg.actions ? cfg.actions(r, extra, function () { return manager(cfg); }) : null, cfg.canWrite ? h('button', { class: 'btn ghost sm', text: 'Editar', onclick: function () { edit(r); } }) : null)));
        });
      }
      var body = h('div', null, cfg.note ? h('p', { class: 'note', text: cfg.note }) : null, cfg.toolbar ? cfg.toolbar(extra, state, draw) : null, list);
      draw();
      show(cfg.title, cfg.desc, cfg.canWrite && !cfg.noNew ? h('button', { class: 'btn sm', text: '+ Nuevo', onclick: function () { edit(null); } }) : null, body);
    }).catch(fail);
  }

  function gameOpts(games, allLabel) {
    var o = allLabel ? [['', allLabel]] : [];
    return o.concat(games.map(function (g) { return [g.id, g.name]; }));
  }
  var PUB_OPTS = [['draft', 'Borrador (no se ve)'], ['active', 'Activo (visible)'], ['paused', 'Pausado']];

  var CFG = {
    games: {
      name: 'games', title: 'Juegos', desc: 'Los juegos que se muestran en la tienda.', canWrite: false, newTitle: 'Agregar juego', editTitle: 'Editar juego', empty: 'Aún no hay juegos.',
      filter: function (r) { return r.kind !== 'giftcard'; },
      values: function (r) { return Object.assign({}, r, { required_fields: (r.required_fields || []).join(',') }); },
      actions: function (r, ex, reload) {
        if (!has('catalog.write')) return null;
        return h('div', { class: 'aact wrap2' },
          h('button', { class: 'btn sm', text: 'Editar precios', onclick: function () { pricesEditor(r, reload); } }),
          r.region_of ? null : h('button', { class: 'btn ghost sm', text: 'Regiones', onclick: function () { regionsDialog(r, reload); } }),
          h('button', { class: 'btn sm', text: r.icon_url ? 'Cambiar logo' : 'Subir logo', onclick: function () { pickLogo(r, reload); } }),
          h('button', { class: 'btn ghost sm', text: 'Importar del proveedor', onclick: function () { g2Dialog(r, reload); } }));
      },
      item: function (r) {
        return { title: r.name, sub: r.category + ' · /' + r.slug + (r.icon_url ? ' · con logo' : ' · sin logo'), chips: [r.region_of ? 'Región: ' + (r.region_label || '—') : (r.region_label ? 'Principal: ' + r.region_label : null), 'Orden ' + r.sort_order, r.provider_game ? 'Proveedor: ' + r.provider_game : null, 'Datos: ' + (r.required_fields || []).join(' + ')], badge: ES.pub[r.status] };
      },
      fields: function (row) {
        return [
          { k: 'name', label: 'Nombre', max: 80 },
          { k: 'slug', label: 'Slug (dirección)', max: 40, disabled: !!row, hint: 'Minúsculas y guiones. Ej: free-fire. No se puede cambiar después.' },
          { k: 'category', label: 'Categoría', max: 60, datalist: ['Shooter / Battle Royale', 'MOBA / Estrategia', 'RPG / Gacha', 'Sandbox / Social'] },
          { k: 'description', label: 'Descripción (opcional)', max: 300 },
          { k: 'icon_url', label: 'Logo del juego (enlace https, opcional)', max: 300, hint: 'Si lo dejas vacío se muestra un emblema dibujado por NEXORA. Usa solo logos que tengas derecho a usar.' },
          { k: 'required_fields', label: 'Datos que pide al comprar', type: 'select', opts: [['player_id', 'Solo ID de jugador'], ['player_id,server', 'ID de jugador + servidor']], def: 'player_id' },
          { k: 'status', label: 'Estado', type: 'select', opts: PUB_OPTS, def: 'draft' },
          { k: 'sort_order', label: 'Orden en la tienda', type: 'number', def: 100, hint: 'Número menor aparece primero.' }
        ];
      }
    },
    products: {
      name: 'products', title: 'Precios y paquetes', desc: 'Diamantes, pases y recargas con su precio.', newTitle: 'Agregar paquete', editTitle: 'Editar paquete', empty: 'Aún no hay paquetes. Agrega el primero con “+ Nuevo”.',
      extra: function () { return Promise.all([api('games'), api('prices')]).then(function (r) { return { games: r[0], prices: r[1] }; }); },
      toolbar: function (ex, state, redraw) {
        var s = h('select', { 'aria-label': 'Filtrar por juego', onchange: function () { state.game = s.value; redraw(); } },
          gameOpts(ex.games, 'Todos los juegos').map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
        var eb = h('button', { class: 'btn sm', text: 'Editar precios del juego', onclick: function () {
          var g = ex.games.filter(function (x) { return x.id === state.game; })[0];
          if (!g) { toast('Primero elige un juego en el filtro', true); return; }
          pricesEditor(g, function () { location.reload(); });
        } });
        return h('div', { class: 'tools' }, s, has('catalog.write') ? eb : null);
      },
      actions: function (r, ex, reload) {
        if (!has('catalog.write')) return null;
        return h('div', { class: 'aact wrap2' },
          h('button', { class: 'btn sm', text: 'Precios por país', onclick: function () { pricesDialog(r, ex.prices, reload); } }));
      },
      filter: function (r, state) { return !state.game || r.game_id === state.game; },
      newValues: function (state) { return state.game ? { game_id: state.game } : null; },
      item: function (r, ex) {
        var margin = r.cost != null && r.cost_currency === 'USD' && Number(r.cost) > 0 ? 'Margen ' + usd(r.price_usd - r.cost) : null;
        return {
          title: r.name, sub: (r.games ? r.games.name : 'Juego') + ' · ' + r.sku,
          chips: [pricesChip(r, ex)].concat(['Venezuela ' + usd(r.price_usd), r.max_qty > 1 ? 'Hasta ×' + r.max_qty : null, r.cost != null ? 'Costo ' + Number(r.cost) + ' ' + r.cost_currency : null, margin, ES.delivery[r.delivery_type] || r.delivery_type, r.delivery_type === 'api' && r.external_sku ? 'Proveedor: ' + r.external_sku : null, Number(r.old_price_usd) > Number(r.price_usd) ? 'Antes ' + usd(r.old_price_usd) : null]),
          badge: ES.pub[r.status]
        };
      },
      fields: function (row, ex) {
        return [
          { k: 'game_id', label: 'Juego', type: 'select', opts: gameOpts(ex.games) },
          { k: 'name', label: 'Nombre del paquete', max: 80, hint: 'Ej: 100 Diamantes' },
          { k: 'price_usd', label: 'Precio en Venezuela (USD)', type: 'number', step: '0.01', hint: 'Los demás países se fijan con el botón “Precios por país”.' },
          { k: 'old_price_usd', label: 'Precio anterior en Venezuela (USD, opcional)', type: 'number', step: '0.01', hint: 'Si lo pones y es mayor que el precio actual, la tienda muestra el % de descuento real en ese juego. Déjalo vacío para quitarlo.' },
          { k: 'max_qty', label: 'Cantidad máxima por pedido', type: 'number', step: '1', def: 1, hint: '1 = el cliente solo puede pedir uno. Solo el Pase Semanal de Mobile Legends lleva 3: el cliente puede agregar de 1 a 3, paga todo junto y la entrega se hace de uno en uno. No lo subas en paquetes que el proveedor limita por cuenta.' },
          { k: 'cost', label: 'Costo (lo que te cuesta)', type: 'number', step: '0.01', def: 0 },
          { k: 'cost_currency', label: 'Moneda del costo', type: 'select', opts: [['USD', 'USD'], ['VES', 'Bs (VES)'], ['USDT', 'USDT']], def: 'USD' },
          { k: 'delivery_type', label: 'Entrega', type: 'select', opts: [['manual', 'Manual (tú la haces)'], ['code', 'Códigos'], ['api', 'API del proveedor']], def: 'manual' },
          { k: 'status', label: 'Estado', type: 'select', opts: PUB_OPTS, def: 'draft', hint: 'Actívalo cuando tengas con qué entregarlo.' },
          { k: 'sku', label: 'SKU', max: 60, upper: true, disabled: !!row, hint: row ? '' : 'Déjalo vacío y se genera solo.' },
          { k: 'external_sku', label: 'Nombre del paquete en el proveedor', max: 80, hint: 'Igual que en el catálogo del proveedor (ej: 55, Weekly). Lo llena solo “Importar del proveedor” en Juegos.' }
        ];
      }
    },
    paymethods: {
      name: 'paymethods', title: 'Métodos de pago', desc: 'Lo que ve el cliente al pagar: datos de tu cuenta y moneda.', newTitle: 'Agregar método', editTitle: 'Editar método', empty: 'Aún no hay métodos. Agrega el primero con “+ Nuevo”.',
      note: 'Venezuela y República Dominicana: métodos de su país (pago directo y recarga de saldo). “Resto del mundo”: aquí pones Binance (y luego PayPal) para que recarguen saldo.',
      toolbar: function (ex, state, redraw) {
        var box = h('div', { class: 'ctab', role: 'group', 'aria-label': 'Filtrar por país' });
        [['', 'Todos']].concat(CTRY_OPTS).forEach(function (o) {
          var b = h('button', { type: 'button', text: o[1], class: (state.country || '') === o[0] ? 'on' : '' });
          b.addEventListener('click', function () { state.country = o[0]; Array.prototype.forEach.call(box.children, function (x) { x.classList.toggle('on', x === b); }); redraw(); });
          box.append(b);
        });
        return box;
      },
      filter: function (r, state) { return !state.country || r.country === state.country; },
      newValues: function (state) { return state.country ? { country: state.country, currency: CTRY_CUR[state.country] } : null; },
      item: function (r) {
        return { title: r.name, sub: CTRY[r.country] + ' · ' + (ES.method[r.kind] || r.kind) + ' · cobra en ' + r.currency, chips: [Number(r.min_usd) > 0 ? 'Mínimo ' + usd(r.min_usd) : null, 'Orden ' + r.sort_order], badge: r.active ? ['Activo', 'ok'] : ['Oculto', 'wait'] };
      },
      fields: function () {
        return [
          { k: 'country', label: 'País donde se usa este método', type: 'select', opts: CTRY_OPTS, def: 'VE' },
          { k: 'name', label: 'Nombre que ve el cliente', max: 60, hint: 'Ej: Pago móvil Banesco' },
          { k: 'kind', label: 'Tipo', type: 'select', opts: Object.keys(ES.method).map(function (k) { return [k, ES.method[k]]; }), def: 'pago_movil' },
          { k: 'currency', label: 'Moneda en que paga el cliente', type: 'select', opts: [['VES', 'Bolívares (Bs)'], ['DOP', 'Pesos dominicanos (RD$)'], ['MXN', 'Pesos mexicanos (MX$)'], ['USD', 'Dólares (USD)'], ['USDT', 'USDT']], def: 'VES', hint: 'En moneda local el monto se calcula con la tasa guardada en el pedido (Resumen → Tasas).' },
          { k: 'instructions', label: 'Datos para pagar', max: 800, hint: 'Banco, teléfono, cédula, titular, correo, ID de Binance… lo que el cliente necesita.' },
          { k: 'min_usd', label: 'Pedido mínimo (USD)', type: 'number', step: '0.01', def: 0 },
          { k: 'sort_order', label: 'Orden', type: 'number', def: 100 },
          { k: 'active', label: 'Activo', type: 'checkbox', def: true }
        ];
      }
    },
    coupons: {
      name: 'coupons', title: 'Cupones de descuento', desc: 'Códigos que bajan el precio al comprar.', newTitle: 'Crear cupón', editTitle: 'Editar cupón', empty: 'Aún no hay cupones.',
      extra: function () { return api('games'); },
      item: function (r) {
        var expired = r.expires_at && new Date(r.expires_at) < new Date();
        var out = r.max_uses && r.used_count >= r.max_uses;
        return {
          title: r.code,
          sub: (r.kind === 'percent' ? '−' + Number(r.value) + '%' : '−' + usd(r.value)) + (r.games ? ' · solo ' + r.games.name : ' · todos los juegos'),
          chips: ['Usos ' + r.used_count + '/' + (r.max_uses || '∞'), Number(r.min_amount_usd) > 0 ? 'Mínimo ' + usd(r.min_amount_usd) : null, r.expires_at ? 'Vence ' + when(r.expires_at) : 'Sin vencimiento'],
          badge: expired ? ['Vencido', 'bad'] : out ? ['Agotado', 'bad'] : r.active ? ['Activo', 'ok'] : ['Pausado', 'wait']
        };
      },
      fields: function (row, games) {
        return [
          { k: 'code', label: 'Código', max: 32, upper: true, disabled: !!row, gen: true, hint: 'Letras, números y guiones.' },
          { k: 'kind', label: 'Tipo de descuento', type: 'select', opts: [['percent', 'Porcentaje (%)'], ['fixed', 'Monto fijo (USD)']], def: 'percent' },
          { k: 'value', label: 'Valor', type: 'number', step: '0.01', hint: 'Ej: 10 = 10% o $10 según el tipo.' },
          { k: 'min_amount_usd', label: 'Compra mínima (USD)', type: 'number', step: '0.01', def: 0 },
          { k: 'max_uses', label: 'Usos máximos (vacío = sin límite)', type: 'number' },
          { k: 'game_id', label: 'Válido para', type: 'select', opts: gameOpts(games, 'Todos los juegos'), def: '' },
          { k: 'expires_at', label: 'Vence (opcional)', type: 'datetime-local' },
          { k: 'active', label: 'Activo', type: 'checkbox', def: true }
        ];
      }
    },
    codes: {
      name: 'codes', title: 'Códigos de canje', desc: 'Regalan saldo, puntos o giros. Cada persona canjea cada código una vez.', newTitle: 'Crear código de canje', editTitle: 'Editar código', empty: 'Aún no hay códigos de canje.',
      item: function (r) {
        var expired = r.expires_at && new Date(r.expires_at) < new Date();
        var out = r.max_uses && r.used_count >= r.max_uses;
        var prize = r.reward_type === 'balance' ? '+' + usd(r.reward_value) + ' de saldo' : r.reward_type === 'coins' ? '+' + Number(r.reward_value) + ' NexoCoins' : r.reward_type === 'points' ? '+' + Number(r.reward_value) + ' puntos' : '+' + Number(r.reward_value) + ' giros de ruleta';
        return {
          title: r.code, sub: prize,
          chips: ['Usos ' + r.used_count + '/' + (r.max_uses || '∞'), r.expires_at ? 'Vence ' + when(r.expires_at) : 'Sin vencimiento'],
          badge: expired ? ['Vencido', 'bad'] : out ? ['Agotado', 'bad'] : r.active ? ['Activo', 'ok'] : ['Pausado', 'wait']
        };
      },
      fields: function (row) {
        return [
          { k: 'code', label: 'Código', max: 32, upper: true, disabled: !!row, gen: true },
          { k: 'reward_type', label: 'Qué regala', type: 'select', opts: [['balance', 'Saldo en USD'], ['coins', 'NexoCoins (mini descuento)'], ['points', 'Puntos'], ['spins', 'Giros de ruleta']], def: 'balance' },
          { k: 'reward_value', label: 'Cantidad', type: 'number', step: '0.01', hint: 'Puntos y giros deben ser números enteros.' },
          { k: 'max_uses', label: 'Usos máximos (vacío = sin límite)', type: 'number' },
          { k: 'expires_at', label: 'Vence (opcional)', type: 'datetime-local' },
          { k: 'active', label: 'Activo', type: 'checkbox', def: true }
        ];
      }
    },
    prizes: {
      name: 'prizes', title: 'Ruleta', desc: 'Premios de la ruleta que ven los usuarios en su cuenta.', newTitle: 'Agregar premio', editTitle: 'Editar premio', empty: 'La ruleta aún no tiene premios.',
      note: 'Los NexoCoins se convierten en mini descuento al comprar (1 moneda = $0.01, hasta el 25 % del pedido). Los usuarios consiguen giros con códigos de canje (premio “Giros”) o con un ajuste manual en Usuarios. La probabilidad de cada premio es su peso dividido entre la suma de pesos activos.',
      item: function (r, extra, rows) {
        var total = rows.reduce(function (s, x) { return s + (x.active ? x.weight : 0); }, 0);
        var pct = r.active && total ? Math.round(r.weight * 1000 / total) / 10 : 0;
        var what = r.prize_type === 'none' ? 'Sin premio' : r.prize_type === 'balance' ? '+' + usd(r.value) + ' de saldo' : r.prize_type === 'coins' ? '+' + Number(r.value) + ' NexoCoins' : r.prize_type === 'points' ? '+' + Number(r.value) + ' puntos' : '+' + Number(r.value) + ' giros';
        return { title: r.label, sub: what, chips: ['Peso ' + r.weight, 'Probabilidad ' + pct + '%'], badge: r.active ? ['Activo', 'ok'] : ['Pausado', 'wait'] };
      },
      fields: function () {
        return [
          { k: 'label', label: 'Nombre del premio', max: 40, hint: 'Ej: $1 de saldo, 50 puntos, Otra vez' },
          { k: 'prize_type', label: 'Tipo', type: 'select', opts: [['none', 'Sin premio'], ['coins', 'NexoCoins (mini descuento)'], ['balance', 'Saldo en USD'], ['points', 'Puntos'], ['spins', 'Giros extra']], def: 'coins' },
          { k: 'value', label: 'Cantidad', type: 'number', step: '0.01', def: 0 },
          { k: 'weight', label: 'Peso (probabilidad)', type: 'number', hint: 'Más alto = más probable. Ej: 70 común, 5 raro.' },
          { k: 'active', label: 'Activo', type: 'checkbox', def: true }
        ];
      }
    }
  };

  // ---------- Proveedor: importar paquetes y costos de un juego ----------
  function g2Dialog(game, reload) {
    openDialog(function (dlg, close) {
      var sel = h('select', { 'aria-label': 'Juego en el proveedor' }, h('option', { value: '', text: 'Cargando juegos…' }));
      var margin = h('input', { type: 'number', min: '0', max: '500', step: '1', value: '25', 'aria-label': 'Margen en porcentaje' });
      var auto = h('input', { type: 'checkbox' });
      var reprice = h('input', { type: 'checkbox' });
      var pauseM = h('input', { type: 'checkbox' });
      var pub = h('input', { type: 'checkbox' });
      var msg = h('p', { class: 'msg', role: 'status' });
      var prev = h('div', { class: 'alist' });
      api('provider/games').then(function (rows) {
        sel.replaceChildren(h('option', { value: '', text: 'Elige el juego…' }));
        rows.forEach(function (g) { sel.append(h('option', { value: g.code, text: g.name + ' (' + g.code + ')' })); });
        if (game.provider_game) sel.value = game.provider_game;
        if (sel.value) look();
      }).catch(function (e) { msg.textContent = e.message; });
      function look() {
        if (!sel.value) return;
        prev.replaceChildren(h('p', { class: 'muted', text: 'Leyendo catálogo…' }));
        api('provider/catalog', { body: { game: sel.value } }).then(function (rows) {
          prev.replaceChildren(h('p', { class: 'muted small', text: rows.length + ' paquetes en el proveedor (costo en USD)' }));
          rows.forEach(function (c) { prev.append(h('div', { class: 'arow' }, h('div', { class: 'ainfo' }, h('b', { text: c.name }), chips(['Costo ' + c.amount])))); });
        }).catch(function (e) { prev.replaceChildren(); msg.textContent = e.message; });
      }
      sel.addEventListener('change', look);
      dlg.append(h('h2', { text: 'Proveedor · ' + game.name }),
        h('p', { class: 'muted', text: 'Trae los paquetes y sus costos. Los que ya existen solo actualizan el costo (tu precio no cambia). Los nuevos se crean en borrador con costo + margen.' }),
        h('label', { text: 'Juego en el proveedor' }), sel,
        h('label', { text: 'Margen para los paquetes nuevos (%)' }), margin,
        h('label', { class: 'chk' }, auto, ' Poner entrega automática en todos los paquetes importados'),
        h('label', { class: 'chk' }, reprice, ' Recalcular también el precio de los que ya existen (costo + margen)'),
        h('label', { class: 'chk' }, pauseM, ' Pausar los paquetes que ya no están en el proveedor'),
        h('label', { class: 'chk' }, pub, ' Publicar los nuevos (si no, quedan en borrador)'),
        msg, prev,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn ghost', text: 'Cerrar', onclick: close }),
          h('button', { type: 'button', class: 'btn', text: 'Importar', onclick: function () {
            if (!sel.value) { msg.textContent = 'Elige el juego del proveedor.'; return; }
            msg.textContent = 'Importando…';
            api('provider/import', { body: { game_id: game.id, game: sel.value, margin_pct: Number(margin.value), auto: auto.checked, reprice: reprice.checked, pause_missing: pauseM.checked, publish: pub.checked } }).then(function (r) {
              toast('Actualizados ' + r.updated + ' · nuevos ' + r.created + (r.paused ? ' · pausados ' + r.paused : '')); close(); reload();
            }).catch(function (e) { msg.textContent = e.message; });
          } })));
    });
  }

  // ---------- Editor de precios de un juego: todos los paquetes en una sola pantalla ----------
  function pricesEditor(game, reload) {
    openDialog(function (dlg, close) {
      var msg = h('p', { class: 'msg', role: 'status' });
      var box = h('div', { class: 'pe-list' });
      var zbox = h('div', { class: 'pe-z' });
      var zs = {};
      CTRY_KEYS.forEach(function (k) {
        zs[k] = h('input', { type: 'checkbox', checked: true });
        zbox.append(h('label', { class: 'chk' }, zs[k], ' ' + (k === 'GL' ? 'Resto del mundo' : CTRY[k])));
      });
      var mg = h('input', { type: 'number', min: '0', max: '500', step: '1', value: '25', 'aria-label': 'Margen en porcentaje' });
      var rows = [];
      function zones() { return CTRY_KEYS.filter(function (k) { return zs[k].checked; }); }
      function stat(r) {
        var cost = Number(r.p.cost), pr = Number(r.inp.value), out = '';
        if (cost > 0 && pr > 0) {
          var m = Math.round((pr - cost) / cost * 100);
          out = (pr < cost ? 'Pierdes ' + usd(cost - pr) : 'Ganas ' + usd(pr - cost) + ' (' + m + '%)');
          r.info.className = 'pe-m ' + (pr < cost ? 'bad' : m < 5 ? 'warn' : 'ok');
        } else { r.info.className = 'pe-m'; }
        r.info.textContent = out;
        r.row.classList.toggle('chg', r.dirty());
      }
      function load() {
        box.replaceChildren(h('p', { class: 'muted', text: 'Cargando…' }));
        Promise.all([api('products?game_id=' + encodeURIComponent(game.id)), api('prices')]).then(function (x) {
          var mine = x[0].filter(function (p) { return p.game_id === game.id; }).sort(function (a, b) { return Number(a.price_usd) - Number(b.price_usd); });
          var ve = {}; x[1].forEach(function (z) { if (z.country === 'VE') ve[z.product_id] = Number(z.price_usd); });
          rows = []; box.replaceChildren();
          if (!mine.length) { box.append(h('div', { class: 'empty', text: 'Este juego aún no tiene paquetes.' })); return; }
          mine.forEach(function (p) {
            var base = ve[p.id] != null ? ve[p.id] : Number(p.price_usd);
            var inp = h('input', { type: 'number', step: '0.01', min: '0.01', value: base.toFixed(2), 'aria-label': 'Precio de ' + p.name });
            var st = h('select', { 'aria-label': 'Estado de ' + p.name }, [['active', 'Activo'], ['paused', 'Pausado'], ['draft', 'Borrador']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
            st.value = p.status;
            var info = h('small', { class: 'pe-m' });
            var nameInp = h('input', { class: 'pe-name', maxlength: '80', value: p.name, 'aria-label': 'Nombre del paquete' });
            var row = h('div', { class: 'pe-row' },
              h('div', { class: 'pe-n' }, nameInp, h('small', { text: (p.cost != null && Number(p.cost) > 0 ? 'Costo ' + usd(p.cost) : 'Sin costo') + (p.external_sku && p.external_sku !== p.name ? ' · proveedor: ' + p.external_sku : '') })),
              h('label', { class: 'pe-p' }, h('span', { text: '$' }), inp), st, info);
            var r = { p: p, inp: inp, st: st, info: info, row: row, base: base, dirty: function () { return Number(inp.value) !== Number(base.toFixed(2)) || st.value !== p.status || nameInp.value.trim() !== p.name; } };
            r.nameInp = nameInp;
            inp.addEventListener('input', function () { stat(r); }); st.addEventListener('change', function () { stat(r); }); nameInp.addEventListener('input', function () { stat(r); });
            stat(r); rows.push(r); box.append(row);
          });
        }).catch(function (e) { box.replaceChildren(); msg.textContent = e.message; });
      }
      load();
      dlg.append(h('h2', { text: 'Precios · ' + game.name }),
        h('p', { class: 'muted', text: 'Cambia el nombre (para traducirlo), el precio (en USD) y el estado de cada paquete. Los cambios se aplican a las zonas marcadas. Los precios en bolívares se calculan con la tasa del día.' }),
        h('div', { class: 'pe-tools' }, h('b', { text: 'Aplicar a:' }), zbox),
        h('div', { class: 'pe-tools' }, h('b', { text: 'Margen sobre el costo (%)' }), mg,
          h('button', { type: 'button', class: 'btn ghost sm', text: 'Poner precio = costo + margen', onclick: function () {
            if (!zones().length) { msg.textContent = 'Marca al menos una zona.'; return; }
            if (!confirm('Esto reemplaza el precio de TODOS los paquetes con costo de este juego. ¿Seguro?')) return;
            msg.textContent = 'Aplicando…';
            api('prices/margin', { body: { game_id: game.id, margin_pct: Number(mg.value), zones: zones() } }).then(function (r) { toast('Margen aplicado a ' + r.saved + ' paquetes'); msg.textContent = ''; load(); }).catch(function (e) { msg.textContent = e.message; });
          } })),
        msg, box,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn ghost', text: 'Cerrar', onclick: function () { close(); reload(); } }),
          h('button', { type: 'button', class: 'btn', text: 'Guardar cambios', onclick: function () {
            var ch = rows.filter(function (r) { return r.dirty(); });
            if (!ch.length) { msg.textContent = 'No hay cambios.'; return; }
            if (!zones().length) { msg.textContent = 'Marca al menos una zona.'; return; }
            msg.textContent = 'Guardando…';
            api('prices/bulk', { body: { game_id: game.id, zones: zones(), items: ch.map(function (r) { return { id: r.p.id, price: r.inp.value, status: r.st.value, name: r.nameInp.value.trim() }; }) } })
              .then(function (r) { toast('Guardados ' + r.saved + ' paquetes'); msg.textContent = ''; load(); }).catch(function (e) { msg.textContent = e.message; });
          } })));
    });
  }


  // ---------- Logo del juego: se elige de la galería, se recorta cuadrado a 512 px y se sube ----------
  function pickLogo(game, reload) {
    var inp = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true });
    document.body.append(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; inp.remove();
      if (!f) return;
      toast('Procesando imagen…');
      squareBlob(f).then(function (blob) {
        var fd = new FormData(); fd.append('image', blob, 'logo.webp');
        return sb.auth.getSession().then(function (r) {
          var t = r.data.session ? r.data.session.access_token : null;
          return fetch('/api/admin/games/' + game.id + '/icon', { method: 'POST', headers: { authorization: 'Bearer ' + t }, body: fd });
        });
      }).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (d) { if (!r.ok) throw new Error((d && d.error) || 'No se pudo subir'); return d; });
      }).then(function () { toast('Logo guardado'); reload(); }).catch(function (e) { toast(e.message, true); });
    });
    inp.click();
  }
  function squareBlob(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var S = 512, c = document.createElement('canvas'); c.width = S; c.height = S;
        var side = Math.min(im.width, im.height), sx = (im.width - side) / 2, sy = (im.height - side) / 2;
        c.getContext('2d').drawImage(im, sx, sy, side, side, 0, 0, S, S);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('No se pudo procesar la imagen')); }, 'image/webp', 0.9);
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen')); };
      im.src = url;
    });
  }

  // ---------- Entregas ----------
  var DSTATUS = { queued: ['En cola', 'wait'], submitted: ['En proceso', 'wait'], completed: ['Entregado', 'ok'], failed: ['Falló', 'bad'], manual: ['Entrega manual', 'wait'] };
  var DERR = {
    modo_prueba: 'El proveedor está pausado (PROVIDER_LIVE=0 en Cloudflare). Bórrala para volver al modo real y reintenta.',
    proveedor_sin_configurar: 'Falta conectar la llave del proveedor en Cloudflare.',
    sin_oferta_del_proveedor: 'Este paquete o su juego no están conectados al proveedor (usa “Importar del proveedor” en Juegos).',
    costo_mayor_al_precio: 'El costo del proveedor es mayor que lo que pagó el cliente. No se compró.',
    paquete_no_existe_en_proveedor: 'El nombre del paquete no existe en el catálogo del proveedor. Revisa “Nombre del paquete en el proveedor”.',
    sin_stock: 'El proveedor no tiene stock ahora.',
    INSUFFICIENT_BALANCE: 'No hay saldo en el proveedor. Recarga tu cuenta y reintenta.', OUT_OF_STOCK: 'el proveedor no tiene stock de ese paquete ahora.', INVALID_PLAYER: 'el proveedor dice que el ID de jugador no es válido.', BAD_REQUEST: 'el proveedor rechazó el pedido. Revisa ID, servidor y paquete.', NOT_FOUND: 'el proveedor no encontró el paquete o el juego.',
    moneda_proveedor_no_usd: 'El proveedor cotiza en una moneda que no es USD.',
    precio_proveedor_invalido: 'El proveedor devolvió un precio inválido.',
    INVALID_TOKEN: 'La llave del proveedor no es válida.', PERMISSION_DENIED: 'El token no tiene permiso para comprar.',
    OFFER_NOT_FOUND: 'La oferta ya no existe o no tiene stock.', RED: 'el proveedor no respondió. Se reintenta solo.', SERVICE_UNAVAILABLE: 'el proveedor no está disponible. Se reintenta solo.'
  };
  function viewDeliveries() {
    loading();
    var state = DEL || (DEL = { status: 'attention' });
    var list = h('div', { class: 'alist' });
    var fil = h('div', { class: 'fchips', role: 'group', 'aria-label': 'Filtrar entregas' });
    function load() {
      list.replaceChildren(h('p', { class: 'muted', text: 'Cargando…' }));
      Array.prototype.forEach.call(fil.children, function (b) { b.classList.toggle('on', b.dataset.s === state.status); });
      api('deliveries' + (state.status ? '?status=' + state.status : '')).then(function (rows) {
        list.replaceChildren();
        if (!rows.length) list.append(h('div', { class: 'empty', text: state.status === 'attention' ? 'Todo en orden: no hay entregas que atender.' : 'No hay entregas en esta vista.' }));
        rows.forEach(function (f) { list.append(deliveryCard(f, load)); });
      }).catch(fail);
    }
    [['attention', 'Por atender'], ['submitted', 'En proceso'], ['completed', 'Entregadas'], ['', 'Todas']].forEach(function (o) {
      fil.append(h('button', { type: 'button', 'data-s': o[0], text: o[1], onclick: function () { state.status = o[0]; load(); } }));
    });
    show('Entregas', 'Recargas automáticas con el proveedor. Aquí atiendes las que no salieron solas.', null, h('div', null, fil, list));
    load();
  }
  function deliveryCard(f, reload) {
    var o = f.orders || {}, p = o.products || {}, g = p.games || {}, pd = o.player_details || {};
    var st = DSTATUS[f.status] || [f.status, 'wait'];
    var lines = [h('small', { text: 'Jugador: ' + (pd.player_id || '—') + (pd.server ? ' · Servidor ' + pd.server : '') + ' · Cobrado ' + usd(o.amount_usd) + (f.cost != null ? ' · Costo ' + Number(f.cost) + ' ' + (f.cost_currency || '') : '') })];
    if (f.provider_status) lines.push(h('small', { text: 'Proveedor: ' + f.provider_status + (f.provider_order_id ? ' · #' + f.provider_order_id : '') }));
    if (f.last_error) lines.push(h('small', { class: 'pay', text: DERR[f.last_error] || ('Motivo: ' + f.last_error) }));
    var acts = h('div', { class: 'aact wrap2' });
    if (has('orders.write')) {
      if (['failed', 'manual'].indexOf(f.status) >= 0 && !f.provider_order_id) acts.append(h('button', { class: 'btn sm', text: 'Reintentar', onclick: function () { act(f, 'retry', reload); } }));
      if (['failed', 'manual', 'queued'].indexOf(f.status) >= 0) acts.append(h('button', { class: 'btn ghost sm', text: 'Ya lo entregué a mano', onclick: function () {
        if (confirm('¿Confirmas que ya recargaste este pedido por fuera? Se marcará como completado.')) act(f, 'done', reload);
      } }));
    }
    return h('div', { class: 'arow col' },
      h('div', { class: 'otop' }, h('div', { class: 'ainfo' }, h('b', { text: '#' + short(f.order_id) + ' · ' + (g.name || 'Juego') + ' · ' + (p.name || 'Paquete') }), h('small', { text: when(f.created_at) + ' · intentos ' + f.attempts })), badge(st)),
      h('div', { class: 'olines' }, lines), acts.children.length ? acts : null);
  }
  function act(f, a, reload) { api('deliveries/' + f.id + '/' + a, { body: {} }).then(function () { toast('Listo'); reload(); }).catch(function (e) { toast(e.message, true); }); }

  // ---------- Reembolsos (doble aprobación) ----------
  function viewRefunds() {
    view.replaceChildren(h('p', { class: 'muted', text: 'Cargando…' }));
    api('refunds').then(function (d) {
      var list = h('div', { class: 'alist' });
      if (!d.rows.length) list.append(h('div', { class: 'empty', text: 'No hay reembolsos pendientes.' }));
      d.rows.forEach(function (r) {
        var o = r.orders || {}, p = o.products || {}, g = p.games || {};
        var acts = h('div', { class: 'aact wrap2' });
        if (r.mine) acts.append(h('small', { class: 'muted', text: 'Tú lo solicitaste: otra persona debe aprobarlo.' }));
        else {
          acts.append(h('button', { class: 'btn sm', text: 'Aprobar reembolso', onclick: function () {
            if (confirm('¿Aprobar el reembolso de ' + usd(o.amount_usd) + '? El pedido quedará como reembolsado.')) decide(r, 'approve');
          } }));
          acts.append(h('button', { class: 'btn ghost sm', text: 'Rechazar', onclick: function () { decide(r, 'reject'); } }));
        }
        list.append(h('div', { class: 'arow col' },
          h('div', { class: 'otop' }, h('div', { class: 'ainfo' }, h('b', { text: '#' + short(r.order_id) + ' · ' + (g.name || 'Juego') + ' · ' + (p.name || 'Paquete') }),
            h('small', { text: 'Solicitó ' + (r.requested_by_name || 'alguien') + ' · ' + when(r.created_at) })), badge(['Pendiente', 'wait'])),
          h('div', { class: 'olines' }, [h('small', { text: 'Monto ' + usd(o.amount_usd) + (r.reason ? ' · Motivo: ' + r.reason : '') })]), acts));
      });
      var note = d.double ? null : h('p', { class: 'note', text: 'La doble aprobación está apagada: los reembolsos se hacen en un solo paso. Para exigir dos personas, agrega REFUND_DOUBLE_APPROVAL = 1 en Cloudflare (y crea una segunda cuenta de staff).' });
      show('Reembolsos', 'Una persona solicita y otra distinta aprueba.', null, h('div', null, note, list));
    }).catch(fail);
    function decide(r, a) { api('refunds/' + r.id + '/' + a, { body: {} }).then(function () { toast(a === 'approve' ? 'Reembolso aprobado' : 'Solicitud rechazada'); viewRefunds(); }).catch(function (e) { toast(e.message, true); }); }
  }

  // ---------- Recargas de saldo ----------
  function viewTopups() {
    loading();
    api('topups').then(function (d) {
      var list = h('div', { class: 'alist' });
      if (!d.rows.length) list.append(h('div', { class: 'empty', text: 'No hay recargas pendientes.' }));
      d.rows.forEach(function (r) {
        var pm = r.payment_methods || {};
        var acts = h('div', { class: 'aact wrap2' },
          h('button', { class: 'btn sm', text: 'Aprobar ' + usd(r.amount_usd), onclick: function () {
            if (confirm('¿Ya viste el pago de ' + usd(r.amount_usd) + ' con referencia ' + r.reference + '? Se sumará al saldo del cliente.')) decide(r, 'approve');
          } }),
          h('button', { class: 'btn ghost sm', text: 'Rechazar', onclick: function () { var why = prompt('Motivo (opcional):') ; if (why !== null) decide(r, 'reject', why); } }));
        list.append(h('div', { class: 'arow col' },
          h('div', { class: 'otop' }, h('div', { class: 'ainfo' }, h('b', { text: (r.username || 'Cliente') + ' · ' + usd(r.amount_usd) }),
            h('small', { text: (pm.name || 'Método') + ' · ref ' + r.reference + ' · ' + when(r.created_at) })), badge(['Pendiente', 'wait'])), acts));
      });
      show('Recargas de saldo', 'Revisa que el pago llegó antes de aprobar.', null, list);
    }).catch(fail);
    function decide(r, a, why) { api('topups/' + r.id + '/' + a, { body: { reason: why || '' } }).then(function () { toast(a === 'approve' ? 'Saldo acreditado' : 'Recarga rechazada'); viewTopups(); }).catch(function (e) { toast(e.message, true); }); }
  }

  // ---------- Verificación en 2 pasos (app autenticadora) ----------
  function mfaFactors() {
    if (!sb.auth || !sb.auth.mfa) return Promise.reject(new Error('mfa'));
    return sb.auth.mfa.listFactors().then(function (r) {
      var all = (r.data && r.data.all) || [];
      return { ok: all.filter(function (f) { return f.factor_type === 'totp' && f.status === 'verified'; })[0] || null, stale: all.filter(function (f) { return f.factor_type === 'totp' && f.status !== 'verified'; }) };
    });
  }
  function mfaEnroll(box, done) {
    box.replaceChildren(h('p', { class: 'muted', text: 'Preparando…' }));
    mfaFactors().then(function (f) {
      return Promise.all(f.stale.map(function (x) { return sb.auth.mfa.unenroll({ factorId: x.id }); }));
    }).then(function () {
      return sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'NEXORA ' + Date.now().toString(36) });
    }).then(function (r) {
      if (r.error) throw r.error;
      var d = r.data, code = h('input', { inputmode: 'numeric', maxlength: '6', placeholder: '000000', 'aria-label': 'Código de 6 dígitos', autocomplete: 'one-time-code' });
      var qr = h('img', { alt: 'Código QR', width: '180', height: '180', style: 'background:#fff;border-radius:12px;padding:8px;align-self:center' }); qr.src = d.totp.qr_code;
      box.replaceChildren(
        h('p', { text: '1. Abre Google Authenticator, Authy o similar y escanea este código (o escribe la clave a mano).' }), qr,
        h('p', { class: 'muted', text: 'Clave: ' + d.totp.secret }),
        h('p', { text: '2. Escribe el código de 6 dígitos que te muestra la app.' }), code,
        h('button', { class: 'btn', text: 'Confirmar y activar', onclick: function () {
          sb.auth.mfa.challengeAndVerify({ factorId: d.id, code: code.value.replace(/\s+/g, '') }).then(function (v) {
            if (v.error) throw v.error; toast('Verificación en 2 pasos activada'); done();
          }).catch(function (e) { toast(e.message || 'Código incorrecto', true); });
        } }));
    }).catch(function (e) { box.replaceChildren(h('p', { class: 'note', text: 'No se pudo preparar: ' + (e.message || e) + '. En Supabase revisa Authentication → Sign In / Providers → MFA (TOTP activado).' })); });
  }
  function localStorageGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function alertsCard() {
    var box = h('div', { class: 'card' }, h('h2', { text: 'Avisos de pagos nuevos' }));
    var tg = me && me.telegram;
    box.append(h('p', { class: tg ? 'muted' : 'note', text: tg ? 'Telegram conectado: te llega un mensaje cuando alguien manda un comprobante o una recarga, aunque tengas el panel cerrado.' : 'Telegram sin conectar. En Cloudflare agrega TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID (te explico en el chat) para recibir avisos con el panel cerrado.' }));
    box.append(h('p', { class: 'muted', text: 'Con el panel abierto se actualiza solo cada 10 segundos, suena y vibra. Con el botón de abajo también te llega un aviso al teléfono con la web cerrada.' }));
    var row = h('div', { class: 'row', style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px' });
    var snd = h('button', { class: 'btn ghost', type: 'button' });
    function ps() { snd.textContent = localStorageGet('nx_snd') === '0' ? 'Sonido: apagado' : 'Sonido: encendido'; }
    snd.addEventListener('click', function () { try { localStorage.setItem('nx_snd', localStorageGet('nx_snd') === '0' ? '1' : '0'); } catch (e) {} ps(); beep0(); }); ps();
    function beep0() { if (localStorageGet('nx_snd') !== '0') { try { var C = window.AudioContext || window.webkitAudioContext, c = new C(), o = c.createOscillator(); o.frequency.value = 880; o.connect(c.destination); o.start(); o.stop(c.currentTime + .15); } catch (e) {} } }
    row.append(snd);
    if (window.Notification && Notification.permission !== 'granted') {
      var nb = h('button', { class: 'btn ghost', type: 'button', text: 'Permitir avisos del navegador' });
      nb.addEventListener('click', function () { Notification.requestPermission().then(function () { nb.remove(); }); });
      row.append(nb);
    }
    // Avisos con la web cerrada (push). Solo para el personal del panel.
    var pushOk = 'serviceWorker' in navigator && 'PushManager' in window && window.Notification;
    var pmsg = h('p', { class: 'muted', style: 'margin-top:8px' });
    if (!pushOk) {
      pmsg.textContent = 'Este navegador no permite avisos con la web cerrada. Usa Chrome en Android (o instala el panel como app).';
    } else {
      var pb = h('button', { class: 'btn', type: 'button', style: 'margin-top:10px' });
      var b64 = function (t) { t = t.replace(/-/g, '+').replace(/_/g, '/'); var r = atob(t + '==='.slice((t.length + 3) % 4)), o = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o; };
      var reg = function () { return navigator.serviceWorker.register('/sw.js').then(function () { return navigator.serviceWorker.ready; }); };
      var paintPush = function () {
        reg().then(function (r) { return r.pushManager.getSubscription(); }).then(function (sub) {
          pb.textContent = sub ? 'Desactivar avisos con la web cerrada' : 'Activar avisos con la web cerrada';
          pb.className = sub ? 'btn ghost' : 'btn'; pb.dataset.on = sub ? '1' : '';
          pmsg.textContent = sub ? 'Activados en este teléfono: te avisamos aunque el panel esté cerrado.' : 'Toca el botón y acepta el permiso de notificaciones. Hazlo en cada teléfono donde quieras recibirlos.';
        }).catch(function () { pmsg.textContent = 'No se pudo preparar los avisos en este navegador.'; });
      };
      pb.addEventListener('click', function () {
        pb.disabled = true;
        reg().then(function (r) {
          return r.pushManager.getSubscription().then(function (sub) {
            if (pb.dataset.on) return sub ? api('push/unsubscribe', { body: { endpoint: sub.endpoint } }).then(function () { return sub.unsubscribe(); }).then(function () { toast('Avisos desactivados'); }) : null;
            return Notification.requestPermission().then(function (perm) {
              if (perm !== 'granted') throw new Error('Permiso de notificaciones denegado. Actívalo en los ajustes del navegador.');
              return api('push/key').then(function (k) { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(k.key) }); });
            }).then(function (sub) { return api('push/subscribe', { body: sub.toJSON() }).then(function () { toast('Avisos activados'); }); });
          });
        }).catch(function (e) { toast(e.message || 'No se pudo', true); }).then(function () { pb.disabled = false; paintPush(); });
      });
      var tb2 = h('button', { class: 'btn ghost', type: 'button', text: 'Enviar aviso de prueba' });
      tb2.addEventListener('click', function () {
        tb2.disabled = true; beep();
        api('push/test', { body: {} }).then(function (r) { toast(r.sent ? 'Aviso enviado: cierra la app y espera unos segundos' : 'No hay teléfono activado: toca "Activar avisos con la web cerrada"', !r.sent); })
          .catch(function (e) { toast(e.message, true); }).then(function () { tb2.disabled = false; });
      });
      paintPush(); row.append(pb, tb2);
    }
    box.append(row, pmsg); return box;
  }
  function securityCard() {
    var body = h('div', null, h('p', { class: 'muted', text: 'Consultando…' }));
    var box = h('div', { class: 'card' }, h('h2', { text: 'Seguridad: verificación en 2 pasos' }), body);
    function paint() {
      mfaFactors().then(function (f) {
        body.replaceChildren(
          f.ok ? h('p', { text: 'Activada en tu cuenta. ' }) : h('p', { class: 'note', text: 'No la tienes activa. Actívala antes de vender: protege el panel aunque alguien robe tu contraseña.' }),
          h('p', { class: 'muted', text: me.mfa_enforced ? 'El servidor ya EXIGE el código para entrar al panel.' : 'Aún es opcional. Cuando todos los del equipo la tengan, agrega ADMIN_MFA = 1 en Cloudflare para hacerla obligatoria.' }),
          f.ok ? null : h('button', { class: 'btn sm', text: 'Activar ahora', onclick: function () { var b = h('div', { class: 'mfabox' }); body.replaceChildren(b); mfaEnroll(b, paint); } }));
      }).catch(function () { body.replaceChildren(h('p', { class: 'muted', text: 'No disponible.' })); });
    }
    paint(); return box;
  }
  function mfaGate() {
    var box = h('div', { class: 'card mfabox' }, h('p', { class: 'muted', text: 'Comprobando…' }));
    view.replaceChildren(h('h1', { text: 'Verificación en 2 pasos' }), box);
    function again() { api('me').then(function (m) { me = m; if (m.mfa_required) return mfaGate(); start(); }).catch(function (e) { toast(e.message, true); }); }
    mfaFactors().then(function (f) {
      if (!f.ok) { box.replaceChildren(h('p', { text: 'El panel exige verificación en 2 pasos. Vamos a activarla en tu cuenta.' }), h('div', { class: 'mfabox' })); mfaEnroll(box.querySelector('.mfabox'), again); return; }
      var code = h('input', { inputmode: 'numeric', maxlength: '6', placeholder: '000000', 'aria-label': 'Código de 6 dígitos', autocomplete: 'one-time-code' });
      box.replaceChildren(h('p', { text: 'Escribe el código de 6 dígitos de tu app autenticadora.' }), code,
        h('button', { class: 'btn', text: 'Entrar', onclick: function () {
          sb.auth.mfa.challengeAndVerify({ factorId: f.ok.id, code: code.value.replace(/\s+/g, '') }).then(function (v) { if (v.error) throw v.error; return sb.auth.refreshSession(); }).then(again)
            .catch(function (e) { toast(e.message || 'Código incorrecto', true); });
        } }));
    });
  }

  // ---------- Proveedor en el Resumen ----------
  function providerCard() {
    var box = h('div', { class: 'card' }, h('h2', { text: 'Proveedor de recargas ' }), h('p', { class: 'muted', text: 'Consultando…' }));
    api('provider').then(function (r) {
      var rows = [];
      if (!r.configured) rows.push(h('p', { class: 'note', text: 'Sin conectar. Conecta la llave del proveedor en Cloudflare para activar la entrega automática; mientras tanto todo se entrega a mano.' }));
      else {
        rows.push(h('p', null, 'Modo: ', h('b', { text: r.live ? 'REAL (gasta saldo)' : 'PRUEBA (no gasta saldo)' })));
        if (r.error) rows.push(h('p', { class: 'note', text: 'No pude leer el saldo (' + r.error + '). Revisa la llave.' }));
        else rows.push(h('p', null, 'Saldo disponible: ', h('b', { text: (r.balance == null ? '—' : r.balance) + ' ' + (r.currency || '') })));
        if (r.low) rows.push(h('p', { class: 'note', text: 'Saldo bajo (menos de ' + r.min_balance + '). Recarga tu cuenta del proveedor para no dejar pedidos sin entregar.' }));
        if (!r.live) rows.push(h('p', { class: 'muted small', text: 'Las compras reales están pausadas porque PROVIDER_LIVE vale 0 en Cloudflare. Borra esa variable para activarlas.' }));
      }
      box.replaceChildren.apply(box, [h('h2', { text: 'Proveedor de recargas ' })].concat(rows));
    }).catch(function () { box.replaceChildren(h('h2', { text: 'Proveedor de recargas ' }), h('p', { class: 'muted', text: 'No disponible ahora.' })); });
    return box;
  }

  // ---------- Precios por país ----------
  function pricesChip(r, ex) {
    var mine = (ex && ex.prices ? ex.prices : []).filter(function (x) { return x.product_id === r.id; });
    if (!mine.length) return 'Sin precios por país';
    return mine.map(function (x) { return x.country + ' ' + usd(x.price_usd); }).join(' · ');
  }
  function pricesDialog(prod, allPrices, reload) {
    var cur = {};
    allPrices.filter(function (x) { return x.product_id === prod.id; }).forEach(function (x) { cur[x.country] = Number(x.price_usd); });
    var fields = CTRY_KEYS.map(function (k) {
      return { k: k, label: CTRY[k] + ' (precio en USD)', type: 'number', step: '0.01', hint: k === 'VE' ? 'Se muestra en bolívares con la tasa del día.' : CTRY_CUR[k] === 'USD' ? 'Se cobra en dólares.' : 'Se muestra en ' + CTRY_CUR[k] + ' con la tasa del día.' };
    });
    form('Precios de ' + prod.name, fields, cur, function (data) {
      var jobs = CTRY_KEYS.filter(function (k) {
        var v = String(data[k] == null ? '' : data[k]).trim();
        return v === '' ? cur[k] != null : Number(v) !== cur[k];
      });
      return jobs.reduce(function (p, k) {
        return p.then(function () { return api('prices', { body: { product_id: prod.id, country: k, price_usd: data[k] } }); });
      }, Promise.resolve()).then(function () { toast('Precios guardados'); return reload(); });
    }, 'Guardar precios');
  }

  // ---------- Resumen ----------
  // ---------- Movimiento, gráficas y detalles (micro-interacciones) ----------
  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var NSVG = 'http://www.w3.org/2000/svg';
  function sv(n, a) { var e = document.createElementNS(NSVG, n); for (var k in (a || {})) e.setAttribute(k, a[k]); return e; }
  function stagger(root, sel) { Array.prototype.forEach.call(root.querySelectorAll(sel), function (e, i) { e.style.setProperty('--i', i); }); }
  function fmtN(kind, v) {
    if (kind === 'usd') return '$' + Number(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return Math.round(v).toLocaleString('es-VE');
  }
  function countUp(el) {
    var to = Number(el.dataset.count || 0), kind = el.dataset.fmt || 'int';
    if (REDUCE || !isFinite(to) || to === 0) { el.textContent = fmtN(kind, to); return; }
    var t0 = null, dur = 1100;
    function step(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = k === 1 ? 1 : 1 - Math.pow(2, -10 * k);
      el.textContent = fmtN(kind, to * e);
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function num(kind, v, cls) { return h('span', { class: cls || 'big', 'data-count': String(v || 0), 'data-fmt': kind, text: fmtN(kind, 0) }); }
  // Onda al tocar un botón y luz que sigue al dedo o al mouse
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('.btn');
    if (!b || b.disabled || REDUCE) return;
    var r = b.getBoundingClientRect(), d = Math.max(r.width, r.height), x = h('span', { class: 'rip' });
    x.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (e.clientX - r.left - d / 2) + 'px;top:' + (e.clientY - r.top - d / 2) + 'px';
    b.append(x); setTimeout(function () { x.remove(); }, 650);
  });
  document.addEventListener('pointermove', function (e) {
    var c = e.target.closest && e.target.closest('.spot'); if (!c) return;
    var r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  });

  function areaChart(daily) {
    var W = 320, H = 130, P = { l: 6, r: 6, t: 14, b: 20 }, vals = daily.map(function (d) { return Number(d.usd) || 0; });
    var max = Math.max.apply(null, vals.concat([1])), n = vals.length;
    var X = function (i) { return P.l + (W - P.l - P.r) * (n === 1 ? 0.5 : i / (n - 1)); };
    var Y = function (v) { return P.t + (H - P.t - P.b) * (1 - v / max); };
    var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Ventas de los últimos 14 días' });
    var defs = sv('defs'), g1 = sv('linearGradient', { id: 'gline', x1: 0, x2: 1, y1: 0, y2: 0 }), g2 = sv('linearGradient', { id: 'garea', x1: 0, x2: 0, y1: 0, y2: 1 });
    g1.append(sv('stop', { offset: 0, 'stop-color': '#22d3ee' }), sv('stop', { offset: 1, 'stop-color': '#5cff7a' }));
    g2.append(sv('stop', { offset: 0, 'stop-color': '#16D94A', 'stop-opacity': .35 }), sv('stop', { offset: 1, 'stop-color': '#16D94A', 'stop-opacity': 0 }));
    defs.append(g1, g2); svg.append(defs);
    [0.25, 0.5, 0.75].forEach(function (f) { var y = P.t + (H - P.t - P.b) * f; svg.append(sv('line', { class: 'grid', x1: P.l, x2: W - P.r, y1: y, y2: y })); });
    var d = 'M' + X(0) + ' ' + Y(vals[0]);
    for (var i = 1; i < n; i++) { var cx = (X(i - 1) + X(i)) / 2; d += ' C' + cx + ' ' + Y(vals[i - 1]) + ' ' + cx + ' ' + Y(vals[i]) + ' ' + X(i) + ' ' + Y(vals[i]); }
    svg.append(sv('path', { class: 'ar', d: d + ' L' + X(n - 1) + ' ' + (H - P.b) + ' L' + X(0) + ' ' + (H - P.b) + ' Z' }));
    var line = sv('path', { class: 'ln', d: d }); svg.append(line);
    var tip = h('div', { class: 'tip' }), box = h('div', { class: 'chart' }), dots = [];
    vals.forEach(function (v, i) {
      var dot = sv('circle', { class: 'dot', cx: X(i), cy: Y(v), r: 4 }); dots.push(dot); svg.append(dot);
      var w = (W - P.l - P.r) / Math.max(1, n - 1);
      var hit = sv('rect', { class: 'hit', x: X(i) - w / 2, y: 0, width: w, height: H });
      function on() {
        dots.forEach(function (x) { x.classList.remove('on'); }); dot.classList.add('on');
        var dt = new Date(daily[i].d + 'T12:00:00');
        tip.replaceChildren(h('b', { text: usd(v) }), ' · ' + dt.toLocaleDateString('es-VE', { day: 'numeric', month: 'short' }) + ' · ' + daily[i].n + ' pedidos');
        tip.style.left = (X(i) / W * 100) + '%'; tip.style.top = (Y(v) / H * 100) + '%'; tip.classList.add('on');
      }
      hit.addEventListener('pointerenter', on); hit.addEventListener('pointerdown', on);
      svg.append(hit);
    });
    [0, n - 1].forEach(function (i) {
      var dt = new Date(daily[i].d + 'T12:00:00');
      var tx = sv('text', { class: 'lbl', x: X(i), y: H - 4, 'text-anchor': i === 0 ? 'start' : 'end' });
      tx.textContent = dt.toLocaleDateString('es-VE', { day: 'numeric', month: 'short' }); svg.append(tx);
    });
    svg.addEventListener('pointerleave', function () { tip.classList.remove('on'); dots.forEach(function (x) { x.classList.remove('on'); }); });
    box.append(svg, tip);
    setTimeout(function () { try { var L = Math.ceil(line.getTotalLength()); line.style.setProperty('--len', L); } catch (e) {} }, 0);
    line.style.setProperty('--len', 900);
    return box;
  }

  function donut(by) {
    var groups = [
      ['Completados', ['completed'], '#16D94A'], ['Por entregar', ['paid', 'delivering'], '#22d3ee'],
      ['Por pagar', ['pending', 'awaiting_review'], '#ffd24a'], ['Cancelados', ['rejected', 'refunded', 'disputed'], '#ff5d6c']
    ].map(function (g) { return { n: g[0], c: g[2], v: g[1].reduce(function (a, k) { return a + Number(by[k] || 0); }, 0) }; });
    var total = groups.reduce(function (a, g) { return a + g.v; }, 0), R = 52, C = 2 * Math.PI * R;
    var svg = sv('svg', { viewBox: '0 0 132 132', role: 'img', 'aria-label': 'Pedidos por estado' });
    svg.append(sv('circle', { cx: 66, cy: 66, r: R, fill: 'none', stroke: 'rgba(255,255,255,.06)', 'stroke-width': 14 }));
    var off = 0, segs = [], leg = h('div', { class: 'leg' });
    groups.forEach(function (g, i) {
      var len = total ? C * g.v / total : 0, c = sv('circle', { class: 'sg', cx: 66, cy: 66, r: R, stroke: g.c, 'stroke-dasharray': '0 ' + C, 'stroke-dashoffset': -off });
      svg.append(c); segs.push([c, len]); off += len;
      var row = h('div', null, h('i', { style: 'background:' + g.c }), g.n, h('span', { text: String(g.v) }));
      row.addEventListener('pointerenter', function () { segs.forEach(function (s2, j) { s2[0].style.opacity = j === i ? 1 : .25; }); });
      row.addEventListener('pointerleave', function () { segs.forEach(function (s2) { s2[0].style.opacity = 1; }); });
      leg.append(row);
    });
    requestAnimationFrame(function () { requestAnimationFrame(function () { segs.forEach(function (s2) { s2[0].setAttribute('stroke-dasharray', Math.max(0, s2[1] - (total ? 2 : 0)) + ' ' + C); }); }); });
    var mid = h('div', { class: 'mid' }, h('div', null, num('int', total, 'cnt'), h('small', { text: 'pedidos' })));
    mid.firstChild.firstChild.style.cssText = 'font-size:1.5rem;font-weight:800;display:block';
    return h('div', { class: 'donut' }, h('div', { class: 'dwrap' }, svg, mid), leg);
  }

  var NAVMAP = { comprobantes: 'proofs', recargas: 'topups', reembolsos: 'refunds', entregas: 'deliveries' };
  function paintBadges(s) {
    var pend = (s && s.overview && s.overview.pending) || {}, counts = { pedidos: s ? Number(s.orders_pending || 0) : 0 };
    Object.keys(NAVMAP).forEach(function (k) { counts[k] = Number(pend[NAVMAP[k]] || 0); });
    Array.prototype.forEach.call(nav.children, function (a) {
      var c = counts[a.dataset.id] || 0, bd = a.querySelector('.bd');
      if (!c) { if (bd) bd.remove(); return; }
      if (!bd) { bd = h('span', { class: 'bd' }); a.append(bd); }
      if (bd.textContent !== String(c)) { bd.textContent = String(c); bd.style.animation = 'none'; void bd.offsetWidth; bd.style.animation = ''; }
    });
  }
  var _pb = paintBadges; paintBadges = function (s) { _pb(s); paintDock(); };
  function skeleton() { return h('div', { class: 'skgrid' }, [1, 2, 3, 4, 5].map(function () { return h('div', { class: 'sk' }); })); }

  function viewStats() {
    view.replaceChildren(skeleton());
    return api('stats').then(function (s) {
      paintBadges(s);
      var ov = s.overview || null, pend = (ov && ov.pending) || {}, root = h('div', null), g = 0;
      var todoN = Number(s.orders_pending || 0) + Number(pend.proofs || 0) + Number(pend.topups || 0) + Number(pend.refunds || 0) + Number(pend.deliveries || 0);
      var first = null;
      [['comprobantes', pend.proofs], ['recargas', pend.topups], ['reembolsos', pend.refunds], ['entregas', pend.deliveries], ['pedidos', s.orders_pending]].forEach(function (x) { if (!first && Number(x[1] || 0) > 0 && allowed.some(function (a) { return a.id === x[0]; })) first = x[0]; });
      var hello = (me && me.username) || 'equipo';
      root.append(h('div', { class: 'hero rise' },
        h('span', { class: 'live' }, h('i'), 'En vivo'),
        h('h2', null, 'Hola, ', h('em', { text: hello })),
        h('p', { text: todoN ? ('Tienes ' + todoN + (todoN === 1 ? ' cosa' : ' cosas') + ' por atender ahora mismo.') : 'Todo al día. Nada pendiente por ahora.' }),
        first ? h('a', { class: 'btn sm', href: '#' + first, text: 'Ir a lo pendiente' }) : null));

      if (has('catalog.read')) {
        var mslot = h('div', { style: 'margin-top:12px' }); root.append(mslot);
        (function paintMaint() { api('maintenance').then(function (m) { mslot.replaceChildren(maintCard(m, paintMaint)); }).catch(function () {}); })();
      }
      var todo = h('div', { class: 'todo', style: 'margin-top:12px' });
      [['comprobantes', 'Comprobantes', pend.proofs], ['recargas', 'Recargas de saldo', pend.topups], ['reembolsos', 'Reembolsos', pend.refunds], ['entregas', 'Entregas con problema', pend.deliveries]].forEach(function (x) {
        if (!allowed.some(function (a) { return a.id === x[0]; })) return;
        var n = Number(x[2] || 0);
        todo.append(h('a', { href: '#' + x[0], class: 'rise' + (n ? ' hot' : ' zero') }, num('int', n, 'cnt'), h('span', { text: x[1] })));
      });
      if (todo.children.length) root.append(todo);
      if (allowed.some(function (a) { return a.id === 'apariencia'; })) root.append(h('a', { href: '#apariencia', class: 'btn block rise', style: 'margin-top:12px;text-align:center', text: '🎨 Apariencia de la tienda (temas y Navidad)' }));

      if (window.NXTrade) {
        var tslot = h('div', { style: 'margin-top:12px' }); root.append(tslot);
        api('stats/orders?days=90').then(function (d) { tslot.replaceChildren(NXTrade.chart(d.orders || [])); }).catch(function () {});
      }
      var bento = h('div', { class: 'bento', style: 'margin-top:12px' });
      var daily = ov && ov.daily && ov.daily.length ? ov.daily : null;
      var sum14 = daily ? daily.reduce(function (a, d) { return a + Number(d.usd || 0); }, 0) : 0;
      bento.append(h('div', { class: 'tile spot w2 rise' }, h('h3', { text: 'Pedidos por estado' }), ov && ov.by_status ? donut(ov.by_status) : h('p', { class: 'muted', text: 'Ejecuta la migración 0015 en Supabase para ver esta gráfica.' })));
      [['Usuarios', s.users, 'int', 'user'], ['Ingresos totales', s.revenue_usd, 'usd', 'wallet'], ['Por entregar', s.orders_paid, 'int', 'bolt'], ['Completados', s.orders_completed, 'int', 'shield'],
       ['Juegos activos', s.games_active, 'int', 'gamepad'], ['Paquetes activos', s.products_active, 'int', 'list']].forEach(function (x) {
        bento.append(h('div', { class: 'tile spot rise' }, h('span', { class: 'ico' }, icon(x[3])), h('h3', { text: x[0] }), num(x[2], x[1])));
      });
      root.append(bento);

      if (ov && ov.recent && ov.recent.length) {
        var feed = h('div', { class: 'feed' });
        ov.recent.forEach(function (o) {
          var st = ES.status[o.status] || [o.status, 'wait'];
          feed.append(h('a', { href: '#pedidos' }, h('span', { class: 'av' }, icon('bolt')),
            h('span', { class: 'tx' }, h('b', { text: (o.game || 'Juego') + ' · ' + (o.product || 'Paquete') }), h('small', { text: when(o.created_at) + (o.country ? ' · ' + o.country : '') })),
            h('span', { class: 'am', text: usd(o.amount_usd) }), badge(st)));
        });
        root.append(h('div', { class: 'card spot rise', style: 'margin-top:12px' }, h('h2', { text: 'Actividad reciente' }), feed));
      }

      root.append(h('h2', { class: 'rise', style: 'margin:22px 0 0;font-size:1.05rem;color:var(--tx2);letter-spacing:.08em;text-transform:uppercase', text: 'Sistema' }));
      root.append(alertsCard());
      root.append(providerCard());
      root.append(securityCard());
      if (!s.products_active) root.append(h('p', { class: 'note', text: 'Todavía no hay paquetes activos, así que la tienda no muestra nada que comprar. Ve a “Precios” y activa tus paquetes.' }));
      if (has('rates.write')) {
        var rt = s.rates || {}, fm = function (q) { return rt[q] ? Number(rt[q].rate).toLocaleString('es-VE', { maximumFractionDigits: 2 }) : 'Sin tasa'; };
        var qsel = h('select', { 'aria-label': 'Moneda de la tasa' }, [['VES', 'Bolívares (Venezuela)'], ['DOP', 'Pesos dominicanos (R. Dominicana)'], ['MXN', 'Pesos mexicanos (México)']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
        var inp = h('input', { type: 'number', step: '0.01', min: '0', placeholder: 'Unidades por 1 USD', 'aria-label': 'Tasa por 1 USD' });
        var msg = h('p', { class: 'msg', role: 'status' });
        root.append(h('div', { class: 'card spot rise' }, h('h2', { text: 'Tasas del día' }),
          h('div', { class: 'chips' }, [h('span', { class: 'chip', text: 'USD→Bs ' + fm('VES') }), h('span', { class: 'chip', text: 'USD→RD$ ' + fm('DOP') }), h('span', { class: 'chip', text: 'USD→MX$ ' + fm('MXN') })]),
          h('p', { text: 'Cada pedido guarda la tasa que había al crearse. Panamá y Estados Unidos pagan en dólares y no necesitan tasa.' }), qsel, inp, msg,
          h('button', { class: 'btn sm', text: 'Guardar tasa', onclick: function () {
            msg.textContent = '';
            api('rate', { body: { quote: qsel.value, rate: inp.value } }).then(function () { toast('Tasa guardada'); viewStats(); }).catch(function (e) { msg.textContent = e.message; });
          } })));
      }
      if (s.can_reset) {
        var rs = h('div', { class: 'card rise', style: 'margin-top:12px' },
          h('h2', { text: 'Limpiar estadísticas' }),
          h('p', { class: 'muted', text: s.stats_from ? 'Las cifras y gráficas cuentan desde ' + fdt(s.stats_from) + '. Tus pedidos y pagos siguen guardados.' : 'Quita de las gráficas e ingresos las ventas de prueba. No borra pedidos ni pagos: solo empieza a contar desde ahora.' }),
          h('div', { class: 'row' },
            h('button', { type: 'button', class: 'btn sm', text: 'Limpiar y empezar de cero', onclick: function () {
              var t = prompt('Las gráficas e ingresos empezarán de cero desde este momento. Tus pedidos NO se borran.\n\nEscribe LIMPIAR para confirmar:');
              if (t === null) return;
              api('stats/reset', { body: { confirm: t } }).then(function () { toast('Estadísticas en cero'); viewStats(); }).catch(function (e) { toast(e.message, true); });
            } }),
            s.stats_from ? h('button', { type: 'button', class: 'btn ghost sm', text: 'Volver a contar todo', onclick: function () {
              api('stats/reset', { body: { restore: true } }).then(function () { toast('Contando todo otra vez'); viewStats(); }).catch(function (e) { toast(e.message, true); });
            } }) : null));
        root.append(rs);
      }

      view.replaceChildren(h('div', { class: 'ahead' }, h('div', null, h('h1', { text: 'Resumen' }), h('p', { class: 'muted', text: 'Cómo va NEXORA, en vivo.' }))), root);
      stagger(root, '.rise');
      Array.prototype.forEach.call(root.querySelectorAll('[data-count]'), countUp);
    }).catch(fail);
  }

  // ---------- Pedidos ----------
  function viewOrders() {
    loading();
    var state = ORD || (ORD = { status: '' });
    var list = h('div', { class: 'alist' });
    var fil = h('div', { class: 'fchips', role: 'group', 'aria-label': 'Filtrar por estado' });
    function load() {
      list.replaceChildren(h('p', { class: 'muted', text: 'Cargando…' }));
      Array.prototype.forEach.call(fil.children, function (b) { b.classList.toggle('on', b.dataset.s === state.status); });
      api('orders' + (state.status ? '?status=' + state.status : '')).then(function (rows) {
        list.replaceChildren();
        if (!rows.length) list.append(h('div', { class: 'empty', text: 'No hay pedidos en esta vista.' }));
        rows.forEach(function (o) { list.append(orderCard(o, load)); });
      }).catch(fail);
    }
    [['', 'Todos']].concat(Object.keys(ES.status).map(function (k) { return [k, ES.status[k][0]]; })).forEach(function (o) {
      fil.append(h('button', { type: 'button', 'data-s': o[0], text: o[1], onclick: function () { state.status = o[0]; load(); } }));
    });
    show('Pedidos', 'Confirma pagos, entrega y atiende cada pedido.', null, h('div', null, fil, list));
    load();
  }

  function orderCard(o, reload) {
    var p = o.products || {}, g = p.games || {}, pd = o.player_details || {};
    var st = ES.status[o.status] || [o.status, 'wait'];
    var lines = [
      h('small', { text: 'Jugador: ' + (pd.player_id || '—') + (pd.server ? ' · Servidor ' + pd.server : '') }),
      h('small', { text: 'Total ' + usd(o.amount_usd) + (Number(o.discount_usd) > 0 ? ' (cupón −' + usd(o.discount_usd) + ')' : '') + (o.rate_applied ? ' · ≈ Bs ' + (o.amount_usd * o.rate_applied).toLocaleString('es-VE', { maximumFractionDigits: 2 }) : '') })
    ];
    (o.payments || []).forEach(function (pm) {
      lines.push(h('small', { class: 'pay', text: 'Pago: ' + (ES.method[pm.method] || pm.method) + ' · ref ' + pm.reference + ' · ' + Number(pm.amount) + ' ' + pm.currency }));
    });
    var acts = h('div', { class: 'aact wrap2' });
    if ((o.status === 'pending' || o.status === 'awaiting_review') && has('payments.write')) {
      acts.append(h('button', { class: 'btn sm', text: 'Confirmar pago', onclick: function () { confirmPay(o, reload); } }));
    }
    if (has('orders.write')) {
      (NEXT[o.status] || []).forEach(function (to) {
        if (to === 'refunded' && !has('payments.write')) return;
        acts.append(h('button', { class: 'btn ghost sm', text: TOLABEL[to], onclick: function () {
          if ((to === 'rejected' || to === 'refunded' || to === 'disputed') && !confirm('¿' + TOLABEL[to] + ' el pedido #' + short(o.id) + '?')) return;
          api('orders/' + o.id + '/status', { body: { status: to } }).then(function (r) { toast(r && r.refund_pending ? 'Solicitud enviada: otra persona debe aprobarla en Reembolsos' : 'Pedido actualizado'); reload(); }).catch(function (e) { toast(e.message, true); });
        } }));
      });
    }
    return h('div', { class: 'arow col' },
      h('div', { class: 'otop' }, h('div', { class: 'ainfo' },
        h('b', { text: '#' + short(o.id) + ' · ' + (g.name || 'Juego') + ' · ' + (p.name || 'Paquete') }),
        h('small', { text: (o.username || 'Usuario') + ' · ' + when(o.created_at) })), badge(st)),
      h('div', { class: 'olines' }, lines), acts);
  }

  function confirmPay(o, reload) {
    var hint = 'Pedido: ' + usd(o.amount_usd) + (o.rate_applied ? ' ≈ Bs ' + (o.amount_usd * o.rate_applied).toLocaleString('es-VE', { maximumFractionDigits: 2 }) : '');
    form('Confirmar pago · #' + short(o.id), [
      { k: 'method', label: 'Método de pago', type: 'select', opts: Object.keys(ES.method).map(function (k) { return [k, ES.method[k]]; }), def: 'pago_movil' },
      { k: 'reference', label: 'Referencia del pago', max: 64, upper: true, hint: 'Una misma referencia no puede pagar dos pedidos.' },
      { k: 'amount', label: 'Monto recibido', type: 'number', step: '0.01', def: Number(o.amount_usd), hint: hint },
      { k: 'currency', label: 'Moneda recibida', type: 'select', opts: [['USD', 'USD'], ['VES', 'Bs (VES)'], ['DOP', 'RD$ (DOP)'], ['MXN', 'MX$ (MXN)'], ['USDT', 'USDT']], def: 'USD' }
    ], null, function (data) {
      return api('orders/' + o.id + '/payment', { body: data }).then(function () { toast('Pago confirmado'); reload(); });
    }, 'Confirmar pago');
  }

  // ---------- Usuarios ----------
  function viewUsers() {
    view.replaceChildren(h('p', { class: 'muted', text: 'Cargando…' }));
    var list = h('div', { class: 'alist' }), timer;
    var q = h('input', { type: 'search', placeholder: 'Buscar por usuario o correo…', 'aria-label': 'Buscar usuario', autocomplete: 'off' });
    function load() {
      api('users' + (q.value.trim() ? '?q=' + encodeURIComponent(q.value.trim()) : '')).then(function (rows) {
        list.replaceChildren();
        if (!rows.length) list.append(h('div', { class: 'empty', text: 'No se encontraron usuarios.' }));
        rows.forEach(function (u) {
          list.append(h('div', { class: 'arow' },
            h('div', { class: 'ainfo' },
              h('b', { text: (u.username || u.display_name || '(sin nombre)') + ' · ' + (ES.role[u.role] || u.role) }),
              h('small', { text: (u.email || 'sin correo') + ' · alta ' + when(u.created_at) }),
              chips([u.country ? cname(u.country) : 'Sin país', 'Saldo ' + usd(u.balance_usd), (u.coins || 0) + ' NexoCoins', u.points + ' puntos', u.spins + ' giros'])),
            h('div', { class: 'aact' }, u.banned ? badge(['Suspendido', 'bad']) : null,
              h('button', { class: 'btn ghost sm', text: 'Gestionar', onclick: function () { manageUser(u, load); } }))));
        });
      }).catch(fail);
    }
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(load, 300); });
    show('Usuarios', 'Cuentas registradas (las 200 más recientes).', null, h('div', null, h('div', { class: 'tools' }, q), list));
    load();
  }

  function manageUser(u, refresh) {
    openDialog(function (dlg, close) {
      var msg = h('p', { class: 'msg', role: 'status' });
      var info = h('p', { class: 'muted' });
      function setInfo() { info.textContent = 'Saldo ' + usd(u.balance_usd) + ' · ' + (u.coins || 0) + ' NexoCoins · ' + u.points + ' puntos · ' + u.spins + ' giros · ' + (u.banned ? 'SUSPENDIDO' : 'Activa'); }
      setInfo();
      function run(body, ok) {
        msg.textContent = '';
        return api('users/' + u.id, { body: body }).then(function (r) { ok(r); setInfo(); toast('Listo'); refresh(); }).catch(function (e) { msg.textContent = e.message; });
      }
      dlg.append(h('h2', { text: u.username || u.display_name || 'Usuario' }), h('p', { class: 'muted', text: u.email || '' }), info);
      if (has('users.grant')) {
        var kind = h('select', null, [['balance', 'Saldo (USD)'], ['coins', 'NexoCoins'], ['points', 'Puntos'], ['spins', 'Giros de ruleta']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
        var amt = h('input', { type: 'number', step: '0.01', placeholder: 'Ej: 5 (negativo para restar)' });
        dlg.append(h('label', null, 'Ajustar', kind), h('label', null, 'Cantidad', amt),
          h('button', { type: 'button', class: 'btn sm', text: 'Aplicar ajuste', onclick: function () {
            run({ action: 'adjust', kind: kind.value, amount: Number(amt.value) }, function (r) { u.balance_usd = r.balance_usd; u.points = r.points; u.spins = r.spins; u.coins = r.coins; amt.value = ''; });
          } }));
        var cs = h('select', null, [['', 'Sin país']].concat((window.NXCountries || []).map(function (c) { return [c[0], c[1]]; })).map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
        cs.value = u.country || '';
        dlg.append(h('label', null, 'País del cliente', cs),
          h('button', { type: 'button', class: 'btn ghost sm', text: 'Guardar país', onclick: function () {
            if (!cs.value) { msg.textContent = 'Elige un país.'; return; }
            run({ action: 'country', country: cs.value }, function (r) { u.country = r.country; });
          } }));
        if (u.role !== 'owner' && u.id !== myId) {
          var ban = h('button', { type: 'button', class: 'btn ghost sm', text: u.banned ? 'Reactivar cuenta' : 'Suspender cuenta' });
          ban.addEventListener('click', function () {
            if (!u.banned && !confirm('¿Suspender a ' + (u.username || 'este usuario') + '? No podrá comprar ni iniciar sesión.')) return;
            run({ action: 'ban', banned: !u.banned }, function (r) { u.banned = r.banned; ban.textContent = u.banned ? 'Reactivar cuenta' : 'Suspender cuenta'; });
          });
          dlg.append(h('div', { class: 'row left' }, ban));
        }
      }
      if (me.role === 'owner' && u.id !== myId) {
        var role = h('select', null, Object.keys(ES.role).map(function (k) { return h('option', { value: k, text: ES.role[k] }); }));
        role.value = u.role;
        dlg.append(h('label', null, 'Rol', role),
          h('button', { type: 'button', class: 'btn ghost sm', text: 'Guardar rol', onclick: function () {
            run({ action: 'role', role: role.value }, function (r) { u.role = r.role; });
          } }));
      }
      dlg.append(msg, h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost', text: 'Cerrar', onclick: close })));
    });
  }

  // ---------- Comprobantes de pago ----------
  function viewProofs() {
    loading();
    return api('proofs?status=pending').then(function (rows) {
      var list = h('div', { class: 'alist' });
      if (!rows.length) list.append(h('div', { class: 'empty', text: 'No hay comprobantes por revisar. 🎉' }));
      rows.forEach(function (p) {
        var m = p.payment_methods || {}, o = p.orders || {};
        var exp = p.expected != null ? (m.currency === 'VES' ? 'Bs ' : '') + Number(p.expected).toLocaleString('es-VE', { minimumFractionDigits: 2 }) + (m.currency === 'USD' ? ' USD' : m.currency === 'USDT' ? ' USDT' : '') : '—';
        var game = (o.products && o.products.games && o.products.games.name) || 'Juego';
        var pd = o.player_details || {};
        var img = h('div', { class: 'proofimg' });
        var see = h('button', { class: 'btn ghost sm', text: 'Ver captura', onclick: function () {
          see.disabled = true;
          api('proofs/' + p.id + '/image').then(function (r) {
            var im = h('img', { alt: 'Captura del pago', src: r.url, class: 'prev' }); img.replaceChildren(im);
          }).catch(function (e) { toast(e.message, true); see.disabled = false; });
        } });
        list.append(h('div', { class: 'arow col' },
          h('div', { class: 'ainfo' },
            h('b', { text: 'Ref ' + p.reference + ' · ' + (m.name || 'Método') }),
            h('small', { text: (p.username || 'usuario') + ' · ' + game + ' · ' + ((o.products && o.products.name) || '') + (o.quantity > 1 ? ' ×' + o.quantity : '') + ' · ID ' + (pd.player_id || '—') + ' · ' + when(p.created_at) }),
            chips(['Debe pagar ' + exp, 'Pedido ' + usd(o.amount_usd)])),
          p.has_image ? h('div', { class: 'olines' }, see, img) : h('small', { class: 'muted', text: 'Sin captura.' }),
          h('div', { class: 'aact' },
            h('button', { class: 'btn sm', text: 'Aprobar pago', onclick: function () {
              form('Aprobar pago · ref ' + p.reference, [
                { k: 'amount', label: 'Monto recibido (' + (m.currency || '') + ')', type: 'number', step: '0.01', hint: 'Revisa que coincida con tu banco. Esto libera el pedido.' }
              ], { amount: p.expected != null ? String(p.expected) : '' }, function (d) {
                return api('proofs/' + p.id + '/review', { body: { action: 'approve', amount: d.amount } }).then(function () { toast('Pago aprobado'); return viewProofs(); });
              }, 'Aprobar');
            } }),
            h('button', { class: 'btn ghost sm', text: 'Rechazar', onclick: function () {
              form('Rechazar comprobante', [
                { k: 'reason', label: 'Motivo (lo ve el cliente)', max: 200, hint: 'Ej: la referencia no coincide.' }
              ], null, function (d) {
                return api('proofs/' + p.id + '/review', { body: { action: 'reject', reason: d.reason } }).then(function () { toast('Rechazado'); return viewProofs(); });
              }, 'Rechazar');
            } }))));
      });
      show('Comprobantes', 'Pagos esperando revisión. Si conectas el bot de pagos, los que coincidan se aprueban solos.', null, list);
    }).catch(fail);
  }

  // ---------- Auditoría ----------
  function viewAudit() {
    view.replaceChildren(h('p', { class: 'muted', text: 'Cargando…' }));
    return api('audit').then(function (rows) {
      var list = h('div', { class: 'alist' });
      if (!rows.length) list.append(h('div', { class: 'empty', text: 'Todavía no hay movimientos registrados.' }));
      rows.forEach(function (x) {
        list.append(h('div', { class: 'arow col' },
          h('div', { class: 'ainfo' }, h('b', { text: x.action }), h('small', { text: (x.actor_name || 'sistema') + ' · ' + x.object_type + (x.object_id ? ' #' + short(x.object_id) : '') + ' · ' + when(x.created_at) })),
          h('details', null, h('summary', { text: 'Ver cambios' }),
            h('pre', { class: 'diff', text: 'Antes: ' + JSON.stringify(x.before) + '\nDespués: ' + JSON.stringify(x.after) }))));
      });
      show('Auditoría', 'Quién cambió qué y cuándo (últimos 150 movimientos).', null, list);
    }).catch(fail);
  }

  // ---------- Navegación ----------
  // ---------- Apariencia de Nexora: temas, programación y textos de banners ----------
  var TZS = [['America/Caracas', 'Venezuela (Caracas)'], ['America/Santo_Domingo', 'Rep. Dominicana'], ['America/Panama', 'Panamá'], ['America/Mexico_City', 'México (CDMX)'], ['America/New_York', 'Estados Unidos (Este)'], ['UTC', 'UTC']];
  var THEME_NAMES = { general: 'Nexora General', navidad: 'Nexora Navideña' };
  function viewAppearance() {
    view.replaceChildren(skeleton());
    return api('appearance').then(function (a) {
      var canW = has('catalog.write'), st = JSON.parse(JSON.stringify(a)), tab = 'general';
      var root = h('div', { class: 'appear' });

      // 1) Tema activo
      var tcard = h('div', { class: 'card' }, h('h2', { text: 'Temas de la tienda' }));
      var act = a.active || { theme: a.theme, scheduled: false };
      tcard.append(h('p', { class: 'muted', text: 'Ahora los clientes ven: ' + THEME_NAMES[act.theme] + (act.scheduled ? ' (por la programación automática)' : '') + '.' }));
      var grid = h('div', { class: 'themegrid' });
      ['general', 'navidad'].forEach(function (k) {
        var isAct = act.theme === k;
        var thumb = h('div', { class: 'thumb t-' + k }, h('i', { class: 'tl' }), h('i', { class: 'tb' }));
        var btns = h('div', { class: 'tbtns' },
          h('button', { class: 'btn ghost sm', type: 'button', text: 'Vista previa', onclick: function () { window.open('/?tema=' + k, '_blank', 'noopener'); } }),
          canW ? h('button', { class: 'btn sm', type: 'button', text: a.theme === k ? 'Tema elegido' : 'Activar tema', disabled: a.theme === k, onclick: function (ev) {
            ev.target.disabled = true;
            api('appearance', { body: { theme: k } }).then(function () { toast('Tema activado'); return viewAppearance(); }).catch(function (e) { toast(e.message, true); ev.target.disabled = false; });
          } }) : null);
        grid.append(h('div', { class: 'themeopt' + (isAct ? ' on' : '') }, thumb, h('b', { text: THEME_NAMES[k] }), isAct ? h('span', { class: 'tagon', text: 'Activo ahora' }) : null, btns));
      });
      tcard.append(grid);
      if (act.scheduled && a.theme !== act.theme) tcard.append(h('p', { class: 'note', text: 'La programación está activa: cuando termine, la tienda volverá a "' + THEME_NAMES[a.theme] + '".' }));
      root.append(tcard);

      // 2) Programación
      var sc = st.schedule;
      var scard = h('div', { class: 'card' }, h('h2', { text: 'Programación automática' }), h('p', { class: 'muted', text: 'Activa un tema solo entre dos fechas y la tienda vuelve sola al tema elegido arriba cuando termina.' }));
      var en = h('input', { type: 'checkbox', class: 'sw' }); en.checked = !!sc.enabled;
      var th = h('select', null, ['navidad', 'general'].map(function (k) { return h('option', { value: k, text: THEME_NAMES[k] }); })); th.value = sc.theme || 'navidad';
      var d1 = h('input', { type: 'datetime-local', value: sc.start || '' }), d2 = h('input', { type: 'datetime-local', value: sc.end || '' });
      var tz = h('select', null, TZS.map(function (z) { return h('option', { value: z[0], text: z[1] }); })); tz.value = sc.tz || 'America/Caracas';
      var msg = h('p', { class: 'msg' });
      var nowTxt = h('p', { class: 'muted', text: a.now_local ? 'Hora actual en esa zona: ' + a.now_local.replace('T', ' ') : '' });
      scard.append(
        h('label', { class: 'trow' + (en.checked ? ' on' : ''), style: 'margin-top:8px' }, h('span', { class: 'tt' }, h('b', { text: 'Activar y desactivar automáticamente' })), en),
        h('label', { text: 'Tema que se programa' }, th),
        h('label', { text: 'Desde' }, d1), h('label', { text: 'Hasta' }, d2),
        h('label', { text: 'Zona horaria' }, tz), nowTxt,
        h('button', { class: 'btn ghost sm', type: 'button', text: 'Usar diciembre (1 dic – 7 ene)', onclick: function () {
          var n = new Date(), y = n.getMonth() === 0 && n.getDate() > 7 ? n.getFullYear() : (n.getMonth() === 0 ? n.getFullYear() - 1 : n.getFullYear());
          if (n.getMonth() === 0 && n.getDate() <= 7) y = n.getFullYear() - 1; else y = n.getFullYear();
          th.value = 'navidad'; d1.value = y + '-12-01T00:00'; d2.value = (y + 1) + '-01-07T00:00'; en.checked = true; en.dispatchEvent(new Event('change'));
        } }), msg);
      en.addEventListener('change', function () { en.parentNode.classList.toggle('on', en.checked); });
      if (canW) scard.append(h('button', { class: 'btn', type: 'button', text: 'Guardar programación', style: 'margin-top:10px', onclick: function (ev) {
        ev.target.disabled = true; msg.textContent = '';
        api('appearance', { body: { schedule: { enabled: en.checked, theme: th.value, start: d1.value, end: d2.value, tz: tz.value } } })
          .then(function () { toast('Programación guardada'); return viewAppearance(); }).catch(function (e) { msg.textContent = e.message; ev.target.disabled = false; });
      } }));
      root.append(scard);

      // 3) Textos de los banners
      var ccard = h('div', { class: 'card' }, h('h2', { text: 'Textos de los banners' }), h('p', { class: 'muted', text: 'Edita lo que dicen el banner principal (hasta 4 diapositivas) y el banner promocional. Los enlaces pueden ser internos (como /juegos) o empezar con https://. No pongas descuentos que no existan.' }));
      var tabs = h('div', { class: 'fchips' }), body = h('div'), cmsg = h('p', { class: 'msg' });
      function field(label, o, k, max, ph) { var i = h('input', { value: o[k] || '', maxlength: max, placeholder: ph || '' }); i.disabled = !canW; i.addEventListener('input', function () { o[k] = i.value; }); return h('label', { text: label }, i); }
      function paint() {
        tabs.replaceChildren(); ['general', 'navidad'].forEach(function (k) { tabs.append(h('button', { class: 'chip' + (tab === k ? ' on' : ''), type: 'button', text: THEME_NAMES[k], onclick: function () { tab = k; paint(); } })); });
        var c = st.content[tab]; body.replaceChildren();
        c.hero.forEach(function (sl, i) {
          var box = h('div', { class: 'slideed' }, h('h3', { text: 'Banner principal ' + (i + 1) }),
            field('Línea 1', sl, 't1', 30), field('Línea 2 (en verde)', sl, 't2', 30), field('Subtítulo', sl, 'sub', 80), field('Texto del botón', sl, 'cta', 24), field('Enlace del botón', sl, 'link', 200, '/juegos'));
          if (canW && c.hero.length > 1) box.append(h('button', { class: 'btn ghost sm', type: 'button', text: 'Quitar este banner', onclick: function () { c.hero.splice(i, 1); paint(); } }));
          body.append(box);
        });
        if (canW && c.hero.length < 4) body.append(h('button', { class: 'btn ghost sm', type: 'button', text: '+ Agregar banner', onclick: function () { c.hero.push({ t1: 'Nuevo', t2: 'banner', sub: '', cta: 'Ver más', link: '/juegos' }); paint(); } }));
        var pr = c.promo;
        body.append(h('div', { class: 'slideed' }, h('h3', { text: 'Banner promocional' }),
          field('Línea 1', pr, 't1', 30), field('Línea 2 (en verde)', pr, 't2', 30), field('Subtítulo', pr, 'sub', 80), field('Texto del botón', pr, 'cta', 24), field('Enlace del botón', pr, 'link', 200, '/cuenta#recompensas'), field('Etiqueta redonda (opcional, ej. +10%)', pr, 'badge', 14)));
      }
      paint();
      ccard.append(tabs, body, cmsg);
      if (canW) ccard.append(h('button', { class: 'btn', type: 'button', text: 'Guardar textos', style: 'margin-top:10px', onclick: function (ev) {
        ev.target.disabled = true; cmsg.textContent = '';
        api('appearance', { body: { content: st.content } }).then(function () { toast('Textos guardados'); ev.target.disabled = false; }).catch(function (e) { cmsg.textContent = e.message; ev.target.disabled = false; });
      } }));
      root.append(ccard);
      show('Apariencia de Nexora', 'Cambia el diseño de toda la tienda sin tocar código', null, root);
    }).catch(function (e) { view.replaceChildren(h('p', { class: 'msg', text: e.message || 'No se pudo cargar. ¿Ya ejecutaste el SQL 0018?' })); });
  }


  // ---------- Regiones de un juego (ej. Free Fire LATAM, Brazil, Global) ----------
  function regionsDialog(game, reload) {
    openDialog(function (dlg, close) {
      var msg = h('p', { class: 'msg', role: 'status' });
      var box = h('div', { class: 'alist' });
      var sel = h('select', { 'aria-label': 'Región en el proveedor' }, h('option', { value: '', text: 'Cargando regiones…' }));
      var label = h('input', { maxlength: '40', placeholder: 'Ej: Brazil, Global, Indonesia', 'aria-label': 'Nombre de la región' });
      var margin = h('input', { type: 'number', min: '0', max: '500', step: '1', value: '25', 'aria-label': 'Margen en porcentaje' });
      var pub = h('input', { type: 'checkbox', checked: true });
      var mine = h('input', { maxlength: '40', value: game.region_label || 'LATAM', 'aria-label': 'Nombre de la región principal' });
      var games = [];
      function stLabel(x) { return x.status === 'active' ? ['Visible', 'ok'] : x.status === 'paused' ? ['Pausada', 'wait'] : ['Borrador', 'wait']; }
      function draw() {
        box.replaceChildren();
        var list = [game].concat(games.filter(function (g) { return g.region_of === game.id; }));
        list.forEach(function (g) {
          box.append(h('div', { class: 'arow' },
            h('div', { class: 'ainfo' }, h('b', { text: (g.region_label || (g.id === game.id ? 'Principal' : g.name))}), h('small', { text: g.name + ' · Proveedor: ' + (g.provider_game || 'sin conectar') })),
            h('div', { class: 'aact wrap2' }, badge(stLabel(g)),
              h('button', { class: 'btn sm', type: 'button', text: 'Precios', onclick: function () { close(); pricesEditor(g, reload); } }),
              g.id !== game.id ? h('button', { class: 'btn ghost sm', type: 'button', text: g.status === 'active' ? 'Ocultar' : 'Publicar', onclick: function () {
                api('games/' + g.id, { body: { status: g.status === 'active' ? 'paused' : 'active' } }).then(function () { toast('Listo'); g.status = g.status === 'active' ? 'paused' : 'active'; draw(); }).catch(function (e) { msg.textContent = e.message; });
              } }) : null)));
        });
      }
      api('games').then(function (r) { games = r; draw(); }).catch(function (e) { msg.textContent = e.message; });
      api('provider/games').then(function (rows) {
        sel.replaceChildren(h('option', { value: '', text: 'Elige la región del proveedor…' }));
        rows.forEach(function (g) { sel.append(h('option', { value: g.code, text: g.name + ' (' + g.code + ')' })); });
      }).catch(function (e) { msg.textContent = e.message; });
      sel.addEventListener('change', function () { if (!label.value && sel.value) { var t = sel.options[sel.selectedIndex].text.replace(/\s*\(.*\)\s*$/, ''); var nm = t.replace(new RegExp('^' + game.name.replace(/[^a-z0-9]/gi, '.?') + '\\s*', 'i'), '').trim(); label.value = nm || ''; } });
      dlg.append(h('h2', { text: 'Regiones · ' + game.name }),
        h('p', { class: 'muted', text: 'El cliente elige su región en una tarjeta antes de ver los paquetes. Cada región tiene sus propios paquetes y precios.' }),
        h('label', { text: 'Nombre de la región principal (este juego)' }),
        h('div', { class: 'row' }, mine, h('button', { type: 'button', class: 'btn ghost sm', text: 'Guardar', onclick: function () {
          api('games/' + game.id, { body: { region_label: mine.value.trim() || 'LATAM' } }).then(function () { game.region_label = mine.value.trim() || 'LATAM'; toast('Guardado'); draw(); }).catch(function (e) { msg.textContent = e.message; });
        } })),
        box,
        h('h3', { text: 'Añadir una región' }),
        h('label', { text: 'Región en el proveedor' }), sel,
        h('label', { text: 'Nombre que verá el cliente' }), label,
        h('label', { text: 'Margen sobre el costo (%)' }), margin,
        h('label', { class: 'chk' }, pub, ' Publicarla de una vez (si no, queda en borrador)'),
        msg,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn ghost', text: 'Cerrar', onclick: function () { close(); reload(); } }),
          h('button', { type: 'button', class: 'btn', text: 'Añadir región', onclick: function (ev) {
            if (!sel.value) { msg.textContent = 'Elige la región del proveedor.'; return; }
            if (!label.value.trim()) { msg.textContent = 'Escribe el nombre de la región.'; return; }
            ev.target.disabled = true; msg.textContent = 'Creando región y trayendo paquetes…';
            api('provider/region', { body: { parent_id: game.id, game: sel.value, label: label.value.trim(), margin_pct: Number(margin.value), publish: pub.checked, parent_label: mine.value.trim() || 'LATAM' } }).then(function (r) {
              toast('Región creada con ' + r.created + ' paquetes'); close(); reload();
            }).catch(function (e) { ev.target.disabled = false; msg.textContent = e.message; });
          } })));
    });
  }

  // ---------- Gift Cards: traer una marca del proveedor con sus denominaciones ----------
  function giftDialog(brand, reload) {
    openDialog(function (dlg, close) {
      var q = h('input', { type: 'search', placeholder: 'Buscar marca (Netflix, Steam, Google Play…)', 'aria-label': 'Buscar marca' });
      var sel = h('select', { 'aria-label': 'Marca en el proveedor', size: '6' }, h('option', { value: '', text: 'Cargando marcas…' }));
      var margin = h('input', { type: 'number', min: '0', max: '500', step: '0.5', value: '8', 'aria-label': 'Margen en porcentaje' });
      var pub = h('input', { type: 'checkbox' }), reprice = h('input', { type: 'checkbox' }), pauseM = h('input', { type: 'checkbox' });
      var msg = h('p', { class: 'msg', role: 'status' });
      var prev = h('div', { class: 'alist' });
      var brands = [];
      function fill() {
        var t = q.value.trim().toLowerCase();
        sel.replaceChildren();
        brands.filter(function (b) { return !t || b.name.toLowerCase().indexOf(t) >= 0; }).slice(0, 200).forEach(function (b) { sel.append(h('option', { value: b.id, text: b.name })); });
        if (brand && brand.provider_game) sel.value = brand.provider_game;
      }
      api('provider/giftcards').then(function (r) { brands = r; fill(); if (brand && sel.value) look(); }).catch(function (e) { msg.textContent = e.message; });
      q.addEventListener('input', fill);
      function look() {
        if (!sel.value) return;
        prev.replaceChildren(h('p', { class: 'muted', text: 'Leyendo productos…' }));
        api('provider/giftcards/preview', { body: { category_id: Number(sel.value) } }).then(function (r) {
          prev.replaceChildren(h('p', { class: 'muted small', text: r.products.length + ' productos (costo en USD)' }));
          r.products.forEach(function (c) { prev.append(h('div', { class: 'arow' }, h('div', { class: 'ainfo' }, h('b', { text: c.name }), chips(['Costo $' + c.cost, c.stock === 0 ? 'Sin stock' : (c.stock != null ? 'Stock ' + c.stock : null)])))); });
        }).catch(function (e) { prev.replaceChildren(); msg.textContent = e.message; });
      }
      sel.addEventListener('change', look);
      dlg.append(h('h2', { text: brand ? 'Actualizar · ' + brand.name : 'Añadir marca de gift cards' }),
        h('p', { class: 'muted', text: 'Trae las denominaciones y su costo desde el proveedor. Las nuevas se crean con costo + margen. Los precios que ya editaste no cambian salvo que lo marques.' }),
        h('label', { text: 'Marca' }), q, sel,
        h('label', { text: 'Margen sobre el costo (%)' }), margin,
        h('label', { class: 'chk' }, pub, ' Publicar la marca y las denominaciones nuevas (si no, quedan en borrador)'),
        h('label', { class: 'chk' }, reprice, ' Recalcular también el precio de las que ya existen'),
        h('label', { class: 'chk' }, pauseM, ' Pausar las que ya no están en el proveedor'),
        msg, prev,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn ghost', text: 'Cerrar', onclick: close }),
          h('button', { type: 'button', class: 'btn', text: 'Importar', onclick: function (ev) {
            if (!sel.value) { msg.textContent = 'Elige una marca.'; return; }
            ev.target.disabled = true; msg.textContent = 'Importando…';
            api('provider/giftcards/import', { body: { category_id: Number(sel.value), name: (brands.filter(function (b) { return String(b.id) === String(sel.value); })[0] || {}).name, image: (brands.filter(function (b) { return String(b.id) === String(sel.value); })[0] || {}).image, margin_pct: Number(margin.value), publish: pub.checked, reprice: reprice.checked, pause_missing: pauseM.checked } }).then(function (r) {
              toast((r.created_game ? 'Marca creada · ' : '') + 'nuevos ' + r.created + ' · actualizados ' + r.updated); close(); reload();
            }).catch(function (e) { ev.target.disabled = false; msg.textContent = e.message; });
          } })));
    });
  }

  // ---------- Modo de mantenimiento (pantalla completa para visitantes) ----------
  function fdt(iso) { if (!iso) return '—'; var d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleString('es-VE', { timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  function statusRows(m) {
    var act = m.active || {};
    var st = act.on ? (act.by === 'schedule' ? 'ACTIVO (por programación)' : 'ACTIVO') : 'DESACTIVADO';
    var rows = [['Estado actual', st], ['Última activación', fdt(m.since)], ['Última desactivación', fdt(m.off_at)], ['Cambiado por', m.by || '—']];
    if (m.schedule && m.schedule.enabled) rows.push(['Programado', (m.schedule.start || '?').replace('T', ' ') + ' → ' + (m.schedule.end || '?').replace('T', ' ') + ' (' + m.schedule.tz + ')']);
    return h('dl', { class: 'mstat' }, rows.map(function (r) { return [h('dt', { text: r[0] }), h('dd', { text: r[1] })]; }).reduce(function (a, b) { return a.concat(b); }, []));
  }
  function maintSwitch(m, again, say) {
    var on = !!(m.active && m.active.on), manual = !!m.on, canW = has('catalog.write');
    var btn = h('button', { type: 'button', class: 'mbtn ' + (manual ? 'is-on' : 'is-off') });
    btn.append(h('span', { class: 'mdot' }), h('span', { class: 'mtxt' }, h('b', { text: manual ? 'Desactivar mantenimiento' : 'Activar mantenimiento' }), h('small', { text: manual ? 'La tienda se reabre al instante' : 'Los visitantes verán la pantalla completa' })));
    btn.disabled = !canW;
    btn.addEventListener('click', function () {
      var want = !manual;
      if (want && !confirm('Los visitantes verán solo la pantalla de mantenimiento hasta que lo desactives. El panel admin sigue disponible. ¿Activar?')) return;
      btn.disabled = true;
      api('maintenance', { body: { on: want } }).then(function () { toast(want ? 'Mantenimiento ACTIVADO: la tienda ya muestra la pantalla completa' : 'Mantenimiento desactivado: tienda abierta'); again(); }).catch(function (e) { btn.disabled = false; if (say) say.textContent = e.message; else toast(e.message, true); });
    });
    var st = h('span', { class: 'mpill ' + (on ? 'on' : 'off'), text: on ? (manual ? 'ACTIVO' : 'ACTIVO · PROGRAMADO') : 'DESACTIVADO' });
    return h('div', { class: 'mctl' }, st, btn);
  }
  // Tarjeta corta (Resumen)
  function maintCard(m, again) {
    var act = m.active || {};
    var say = h('p', { class: 'msg', role: 'status' });
    return h('div', { class: 'card rise maint' + (act.on ? ' on' : '') },
      h('h2', { text: act.on ? '🛠 Modo mantenimiento ACTIVO' : 'Modo mantenimiento' }),
      h('p', { class: 'muted', text: act.on ? 'Los visitantes ven solo la pantalla de mantenimiento. Tú sigues entrando al panel.' : 'Cuando lo actives, los visitantes verán una pantalla completa y no podrán usar la tienda.' }),
      h('div', { class: 'row' }, maintSwitch(m, again, say), h('a', { class: 'btn ghost sm', href: '#mantenimiento', text: 'Configurar' })), say);
  }
  function viewMaint() {
    view.replaceChildren(skeleton());
    return api('maintenance').then(function (m) {
      var canW = has('catalog.write'), say = h('p', { class: 'msg', role: 'status' });
      var S = m.socials || {}, sc = m.schedule || {};
      var f = {};
      function tx(key, label, max, area) { var i = h(area ? 'textarea' : 'input', area ? { rows: '3', maxlength: String(max) } : { maxlength: String(max) }); i.value = m[key] || ''; i.disabled = !canW; f[key] = i; return h('label', { text: label }, i); }
      function ur(key, label, ph) { var i = h('input', { type: 'url', placeholder: ph, maxlength: '300' }); i.value = S[key] || ''; i.disabled = !canW; f['s_' + key] = i; return h('label', { text: label }, i); }
      var img = h('input', { placeholder: 'https://… o /img/mant-art.webp?v=58 (vacío = imagen de NEXORA)', maxlength: '300' }); img.value = m.image || ''; img.disabled = !canW;
      var en = h('input', { type: 'checkbox' }); en.checked = !!sc.enabled; en.disabled = !canW;
      var st = h('input', { type: 'datetime-local' }); st.value = sc.start || ''; st.disabled = !canW;
      var ed = h('input', { type: 'datetime-local' }); ed.value = sc.end || ''; ed.disabled = !canW;
      var tzs = h('select'); [['America/Caracas', 'Venezuela (Caracas)'], ['America/Bogota', 'Colombia'], ['America/Mexico_City', 'México'], ['America/Santiago', 'Chile'], ['America/Argentina/Buenos_Aires', 'Argentina'], ['America/Lima', 'Perú'], ['Europe/Madrid', 'España'], ['UTC', 'UTC']].forEach(function (o) { var op = h('option', { value: o[0], text: o[1] }); tzs.append(op); });
      tzs.value = sc.tz || 'America/Caracas'; if (!tzs.value) tzs.value = 'America/Caracas'; tzs.disabled = !canW;
      function save(ev) {
        say.textContent = ''; ev.target.disabled = true;
        api('maintenance', { body: {
          title: f.title.value, message: f.message.value, sub: f.sub.value, footer: f.footer.value, image: img.value,
          socials: { discord: f.s_discord.value, telegram: f.s_telegram.value, whatsapp: f.s_whatsapp.value },
          schedule: { enabled: en.checked, start: st.value, end: ed.value, tz: tzs.value }
        } }).then(function () { toast('Cambios guardados'); viewMaint(); }).catch(function (e) { ev.target.disabled = false; say.textContent = e.message; });
      }
      var body = h('div', { class: 'maintview' },
        h('div', { class: 'card rise maint' + ((m.active || {}).on ? ' on' : '') },
          h('h2', { text: 'Interruptor' }),
          h('p', { class: 'muted', text: 'Activo: los visitantes solo ven la pantalla de mantenimiento (también si cambian la dirección o usan la API). El panel admin, el login y los pagos del bot siguen funcionando.' }),
          h('div', { class: 'row' }, maintSwitch(m, viewMaint, say), h('a', { class: 'btn ghost sm', href: '/mantenimiento?preview=1', target: '_blank', rel: 'noopener', text: 'Vista previa' })),
          statusRows(m)),
        h('div', { class: 'card rise' }, h('h2', { text: 'Textos de la pantalla' }),
          tx('title', 'Título', 80), tx('message', 'Mensaje principal', 240, true), tx('sub', 'Mensaje secundario', 120), tx('footer', 'Texto inferior', 120),
          h('label', { text: 'Imagen o mascota de fondo' }, img)),
        h('div', { class: 'card rise' }, h('h2', { text: 'Redes sociales' }), h('p', { class: 'muted', text: 'Solo se muestran las que tengan enlace (https://).' }),
          ur('discord', 'Discord', 'https://discord.gg/…'), ur('telegram', 'Telegram', 'https://t.me/…'), ur('whatsapp', 'WhatsApp', 'https://wa.me/…')),
        h('div', { class: 'card rise' }, h('h2', { text: 'Programación automática' }),
          h('p', { class: 'muted', text: 'Se activa y se desactiva solo en esas fechas, sin que tengas que entrar. El interruptor manual sigue mandando si lo activas.' }),
          h('label', { class: 'mchk' }, en, h('b', { text: 'Usar programación automática' })),
          h('label', { text: 'Inicio' }, st), h('label', { text: 'Fin' }, ed), h('label', { text: 'Zona horaria' }, tzs),
          m.now_local ? h('p', { class: 'muted', text: 'Hora actual en esa zona: ' + String(m.now_local).replace('T', ' ') }) : null),
        canW ? h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', text: 'Guardar cambios', onclick: save })) : null, say);
      show('Modo de mantenimiento', 'Pantalla completa para los visitantes mientras haces cambios', null, body);
    }).catch(fail);
  }

  CFG.giftcards = {
    name: 'games', title: 'Gift Cards', desc: 'Marcas de tarjetas de regalo. Cada denominación es un paquete con su precio.', canWrite: false, noNew: true, newTitle: 'Gift Card', editTitle: 'Editar marca', empty: 'Aún no hay marcas. Usa “Añadir marca del proveedor”.',
    filter: function (r) { return r.kind === 'giftcard'; },
    values: CFG.games.values,
    toolbar: function (ex, st, draw) { return has('catalog.write') ? h('div', { class: 'row', style: 'margin-bottom:10px' }, h('button', { class: 'btn sm', type: 'button', text: '+ Añadir marca del proveedor', onclick: function () { giftDialog(null, function () { manager(CFG.giftcards); }); } })) : null; },
    actions: function (r, ex, reload) {
      if (!has('catalog.write')) return null;
      return h('div', { class: 'aact wrap2' },
        h('button', { class: 'btn sm', text: 'Editar precios', onclick: function () { pricesEditor(r, reload); } }),
        h('button', { class: 'btn ghost sm', text: r.icon_url ? 'Cambiar logo' : 'Poner logo', onclick: function () { pickLogo(r, reload); } }),
        h('button', { class: 'btn ghost sm', text: 'Actualizar del proveedor', onclick: function () { giftDialog(r, reload); } }));
    },
    item: function (r) { return { title: r.name, sub: '/' + r.slug + (r.icon_url ? ' · con logo' : ' · sin logo'), chips: [r.provider_game ? 'Proveedor #' + r.provider_game : null], badge: r.status === 'active' ? ['Visible', 'ok'] : r.status === 'paused' ? ['Pausada', 'wait'] : ['Borrador', 'wait'] }; },
    fields: function (row) {
      return CFG.games.fields(row).filter(function (f) { return ['name', 'slug', 'icon_url', 'status', 'sort_order'].indexOf(f.k) >= 0; });
    }
  };

  var SECTIONS = [
    { id: 'resumen', label: 'Resumen', icon: 'panel', perm: 'stats', go: viewStats },
    { id: 'pedidos', label: 'Pedidos', icon: 'list', perm: 'orders.read', go: viewOrders },
    { id: 'entregas', label: 'Entregas', icon: 'bolt', perm: 'orders.read', go: viewDeliveries },
    { id: 'recargas', label: 'Recargas de saldo', icon: 'wallet', perm: 'payments.write', go: viewTopups },
    { id: 'reembolsos', label: 'Reembolsos', icon: 'wallet', perm: 'payments.write', go: viewRefunds },
    { id: 'usuarios', label: 'Usuarios', icon: 'user', perm: 'users.read', go: viewUsers },
    { id: 'juegos', label: 'Juegos', icon: 'gamepad', perm: 'catalog.read', go: function () { CFG.games.canWrite = has('catalog.write'); return manager(CFG.games); } },
    { id: 'giftcards', label: 'Gift Cards', icon: 'star', perm: 'catalog.read', go: function () { CFG.giftcards.canWrite = has('catalog.write'); return manager(CFG.giftcards); } },
    { id: 'mantenimiento', label: 'Mantenimiento', icon: 'shield', perm: 'catalog.read', go: viewMaint },
    { id: 'precios', label: 'Precios', icon: 'wallet', perm: 'catalog.read', go: function () { CFG.products.canWrite = has('catalog.write'); return manager(CFG.products); } },
    { id: 'comprobantes', label: 'Comprobantes', icon: 'shield', perm: 'payments.write', go: viewProofs },
    { id: 'pagos', label: 'Métodos de pago', icon: 'wallet', perm: 'payments.write', go: function () { CFG.paymethods.canWrite = true; return manager(CFG.paymethods); } },
    { id: 'cupones', label: 'Cupones', icon: 'crown', perm: 'coupons.write', go: function () { CFG.coupons.canWrite = true; return manager(CFG.coupons); } },
    { id: 'canjes', label: 'Canjes', icon: 'star', perm: 'codes.write', go: function () { CFG.codes.canWrite = true; return manager(CFG.codes); } },
    { id: 'apariencia', label: 'Apariencia', icon: 'star', perm: 'catalog.read', go: viewAppearance },
    { id: 'ruleta', label: 'Ruleta', icon: 'bolt', perm: 'wheel.write', go: function () { CFG.prizes.canWrite = true; return manager(CFG.prizes); } },
    { id: 'auditoria', label: 'Auditoría', icon: 'shield', perm: 'audit.read', go: viewAudit }
  ];
  var allowed = [];

  function route() {
    var id = (location.hash || '').slice(1);
    var s = allowed.filter(function (x) { return x.id === id; })[0];
    // Teléfono: sin sección elegida se muestra solo el menú en lista. Pantalla grande: abre Resumen.
    if (!s && allowed.length && window.matchMedia && window.matchMedia('(max-width:859px)').matches) {
      document.body.classList.add('adm-home'); document.body.classList.remove('adm-sec');
      Array.prototype.forEach.call(nav.children, function (a) { a.classList.remove('on'); });
      window.scrollTo(0, 0);
      var home = allowed.filter(function (x) { return x.id === 'resumen'; })[0];
      if (home) { home.go(); enter(); } else view.replaceChildren();
      return;
    }
    s = s || allowed[0];
    if (!s) { view.replaceChildren(h('div', { class: 'empty', text: 'Tu rol no tiene secciones disponibles.' })); return; }
    document.body.classList.remove('adm-home'); document.body.classList.add('adm-sec');
    Array.prototype.forEach.call(nav.children, function (a) { a.classList.toggle('on', a.dataset.id === s.id); });
    s.go(); enter(); live(s);
  }
  // Las colas (pedidos, recargas, comprobantes, entregas) se actualizan solas cada 12 s mientras la pestaña está visible.
  var liveT = null;
  function live(s) {
    clearInterval(liveT);
    if (['pedidos', 'recargas', 'comprobantes', 'entregas'].indexOf(s.id) < 0) return;
    liveT = setInterval(function () {
      if (document.hidden || document.querySelector('dialog[open]')) return;
      var a = document.activeElement;
      if (a && view.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return; // no te interrumpe si estás escribiendo
      QUIET = true; try { s.go(); } finally { setTimeout(function () { QUIET = false; }, 5000); }
    }, 12000);
  }
  var dock = null;
  function buildDock() {
    if (dock) dock.remove();
    var pick = ['resumen', 'pedidos', 'comprobantes', 'recargas', 'entregas'].filter(function (id) { return allowed.some(function (a) { return a.id === id; }); }).slice(0, 4);
    dock = h('nav', { class: 'dock', 'aria-label': 'Accesos rápidos' });
    pick.forEach(function (id) {
      var sec = allowed.filter(function (a) { return a.id === id; })[0];
      var short = { resumen: 'Inicio', pedidos: 'Pedidos', comprobantes: 'Pagos', recargas: 'Saldo', entregas: 'Entregas' }[id];
      dock.append(h('a', { href: id === 'resumen' ? '#' : '#' + id, 'data-id': id }, icon(sec.icon), short));
    });
    dock.append(h('button', { type: 'button', onclick: function () {
      var go = function () { nav.scrollIntoView({ behavior: REDUCE ? 'auto' : 'smooth', block: 'start' }); };
      if (location.hash) { location.hash = ''; setTimeout(go, 120); } else go();
    } }, icon('panel'), 'Más'));
    document.body.append(dock);
  }
  function paintDock() {
    if (!dock) return;
    var id = (location.hash || '').slice(1) || 'resumen';
    Array.prototype.forEach.call(dock.children, function (e) { e.classList.toggle('on', e.dataset && e.dataset.id === id); });
    Array.prototype.forEach.call(dock.querySelectorAll('.bd'), function (b) { b.remove(); });
    Array.prototype.forEach.call(dock.querySelectorAll('a'), function (a) {
      var src = nav.querySelector('a[data-id="' + a.dataset.id + '"] .bd'); if (src) a.append(h('span', { class: 'bd', text: src.textContent }));
    });
  }
  function enter() { paintDock(); view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); }

  function start() {
    allowed = SECTIONS.filter(function (s) { return has(s.perm); });
    nav.replaceChildren();
    allowed.forEach(function (s) {
      var a = h('a', { href: '#' + s.id, 'data-id': s.id }, icon(s.icon), s.label);
      nav.append(a);
    });
    stagger(nav, 'a');
    buildDock();
    // Los avisos rojos del menú se actualizan solos cada 45 segundos mientras la pestaña está abierta.
    // En vivo: revisa cada 10 s (solo con la pestaña visible). Si entra algo nuevo: aviso, sonido y vibración.
    var lastN = null, base = document.title;
    function pendingTotal(st) { var p = (st && st.overview && st.overview.pending) || {}; return Number(st.orders_pending || 0) + Number(p.proofs || 0) + Number(p.topups || 0) + Number(p.refunds || 0) + Number(p.deliveries || 0); }
    function beep() { try { var C = window.AudioContext || window.webkitAudioContext, c = new C(); if (c.resume) c.resume(); [0, .32, .64].forEach(function (d, i) { var o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = i === 1 ? 1175 : 880; var t = c.currentTime + d; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(.9, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .28); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + .3); }); } catch (e) {} }
    function alertNew(n) {
      toast('🔔 ' + n + (n === 1 ? ' pendiente nuevo' : ' pendientes nuevos'));
      if (localStorageGet('nx_snd') !== '0') beep();
      try { if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 500]); } catch (e) {}
      try { if (window.Notification && Notification.permission === 'granted') new Notification('NEXORA', { body: 'Tienes pagos por revisar', tag: 'nx-new' }); } catch (e) {}
      var id = (location.hash || '').slice(1);
      if (['resumen', 'comprobantes', 'recargas', 'pedidos', ''].indexOf(id) > -1 && !document.querySelector('dialog[open], .dlg, .modal')) route();
    }
    function refreshBadges() {
      if (document.hidden || !has('stats')) return;
      api('stats').then(function (st) {
        paintBadges(st); var n = pendingTotal(st);
        document.title = (n ? '(' + n + ') ' : '') + base.replace(/^\(\d+\) /, '');
        if (lastN !== null && n > lastN) alertNew(n - lastN);
        lastN = n;
      }).catch(function () {});
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshBadges(); });
    refreshBadges(); setInterval(refreshBadges, 10000);
    window.addEventListener('hashchange', route);
    var bk = document.getElementById('aback');
    if (bk) bk.addEventListener('click', function () { location.hash = ''; });
    route();
  }

  window.NX.ready.then(function (o) {
    if (!o.sb || !o.session) { location.replace('/login'); return; }
    sb = o.sb; myId = o.session.user.id;
    return api('me').then(function (m) { me = m; if (m.mfa_required) mfaGate(); else start(); }).catch(function (e) {
      view.replaceChildren(h('div', { class: 'empty' }, e.status === 403 ? 'Esta cuenta no tiene acceso al panel. ' : (e.message + ' '), h('a', { href: '/', text: 'Volver al inicio', style: 'color:var(--hi);text-decoration:underline' })));
    });
  });
})();
