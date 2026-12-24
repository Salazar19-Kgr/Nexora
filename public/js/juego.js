(function () {
  var game = null;
  var $ = function (s) { return document.querySelector(s); };
  var slug = new URLSearchParams(location.search).get('g') || '';
  var data = null, sel = null, token = null, busy = false, qty = 1;
  function unitTotal() { return sel ? Math.round(Number(sel.price_usd) * qty * 100) / 100 : 0; }
  function usd(n) { return '$' + Number(n).toFixed(2); }
  var SYM = { VES: 'Bs ', DOP: 'RD$ ', MXN: 'MX$ ' };
  function ves(n, r) { return r ? (SYM[data && data.currency] || 'Bs ') + (Number(n) * r).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''; }
  var NAMES = {}; (window.NXCountries || []).forEach(function (c) { NAMES[c[0]] = c[1]; });
  function guestCountry() { try { return localStorage.getItem('nx_country') || ''; } catch (e) { return ''; } }
  function setGuestCountry(v) { try { localStorage.setItem('nx_country', v); } catch (e) {} }
  function say(t, ok) { var m = $('#msg'); m.textContent = t || ''; m.className = 'msg' + (ok ? ' ok' : ''); }

  var coins = 0;
  NX.ready.then(function (o) { token = o.session ? o.session.access_token : null; if (token) NXApi('/api/me', null, token).then(function (m) { coins = Number(m.coins) || 0; refreshCoins(); }).catch(function () {}); });

  function fail(t) { $('#gname').textContent = 'Juego no disponible'; say(t); }
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) { fail('Elige un juego desde la lista.'); return; }

  var isGift = false, regionChosen = /[?&]r=1\b/.test(location.search);
  function loadGame() {
    return NX.ready.then(function (o) {
      token = o.session ? o.session.access_token : null;
      var gc = guestCountry();
      return NXApi('/api/games/' + slug + (!token && gc ? '?country=' + encodeURIComponent(gc) : ''), null, token);
    });
  }
  // Regiones (ej. Free Fire LATAM, Brazil, Global): tarjetas para elegir; al tocar una se cargan sus paquetes.
  function drawRegions(d) {
    var box = $('#reglist'), st = $('#regstep');
    var rs = d.regions || [];
    st.hidden = rs.length < 2;
    var must = rs.length > 1 && !regionChosen; // con regiones, primero se elige la región (obligatorio)
    $('#pkstep').hidden = must;
    if (must) { $('#step2').hidden = true; var bb = $('#buybar'); if (bb) bb.hidden = true; }
    $('#regstep').querySelector('h2').lastChild.textContent = must ? 'Elige tu región' : 'Tu región';
    $('#pkn').textContent = rs.length > 1 ? '2' : '1';
    $('#s2n').textContent = rs.length > 1 ? '3' : '2';
    box.replaceChildren();
    rs.forEach(function (r) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'regc' + (r.on && regionChosen ? ' on' : ''); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', r.on && regionChosen ? 'true' : 'false'); if (!(r.on && regionChosen)) b.classList.remove('on');
      var t = document.createElement('b'); t.textContent = r.label;
      b.append(NXArt.logo(d.game, 'sm'), t);
      b.addEventListener('click', function () {
        if ((r.on && regionChosen) || busy) return;
        regionChosen = true; slug = r.slug; sel = null; $('#step2').hidden = true; $('#buybar').hidden = true;
        try { history.replaceState(null, '', '/juego?r=1&g=' + encodeURIComponent(slug)); } catch (e) {}
        loadGame().then(render).catch(function (e) { fail(e.message || 'No se pudo cargar la región.'); });
      });
      box.append(b);
    });
  }
  loadGame().then(render).catch(function (e) { fail(e.status === 404 ? 'Este juego no existe o no está disponible.' : 'No se pudo cargar el juego. Intenta de nuevo.'); });

  function render(d) {
    data = d; var g = d.game;
    isGift = g.kind === 'giftcard';
    drawRegions(d);
    if (isGift) {
      $('#acct').hidden = true; $('#gnote').hidden = false; $('#s2t').textContent = 'Tu pedido'; $('#buy').textContent = 'Comprar gift card';
      var bk = document.querySelector('.back'); if (bk) { bk.href = '/giftcards'; bk.lastChild.textContent = 'Gift Cards'; }
    }
    if (isGift) {
      var gn = $('#gnote'); gn.replaceChildren();
      var t1 = document.createElement('b'); t1.textContent = '¿Qué es esta tarjeta?';
      var p1 = document.createElement('p'); p1.textContent = g.description || 'Tarjeta de regalo digital: recibes un código con saldo para canjear en la tienda oficial de la marca.';
      var p2 = document.createElement('p'); p2.textContent = 'El monto del nombre (por ejemplo 15 USD) es el saldo que recibes en tu cuenta, no el precio de un plan. Cuando se confirme tu pago, el código aparece en tu pedido y lo copias con un toque. No necesitas escribir ningún ID.';
      gn.append(t1, p1, p2);
    }
    drawCountry(d);
    document.title = g.name + ' · NEXORA';
    $('#gname').textContent = g.name; $('#gcat').textContent = g.category || '';
    $('#glogo').replaceChildren(NXArt.logo(g, 'big'));
    $('#server_row').hidden = !(g.required_fields || []).includes('server');
    var box = $('#server'), opts = g.servers || [];
    if (opts.length && box.tagName !== 'SELECT') { var sl = document.createElement('select'); sl.id = 'server'; box.replaceWith(sl); box = sl; }
    if (box.tagName === 'SELECT') { var prev = box.value; box.replaceChildren(new Option('Elige tu servidor', '')); opts.forEach(function (o) { box.add(new Option(o.label, o.value)); }); box.value = prev; }
    game = g; try { var saved = (JSON.parse(localStorage.getItem('nx_ids')) || {})[g.slug]; if (saved) { if (!$('#player_id').value) $('#player_id').value = saved.p || ''; if (!$('#server').value) $('#server').value = saved.s || ''; } } catch (e) {}
    var list = $('#plist'); list.replaceChildren(); sel = null;
    if (!d.country) { var e0 = document.createElement('div'); e0.className = 'empty'; e0.textContent = 'Elige tu país para ver los precios.'; list.append(e0); return; }
    if (!d.products.length) { var e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Este juego aún no tiene paquetes disponibles en tu país.'; list.append(e); return; }
    d.products.forEach(function (p) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'prow'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
      var nm = document.createElement('b'); nm.className = 'pn'; nm.textContent = p.name;
      var pr = document.createElement('span'); pr.className = 'pp'; pr.textContent = usd(p.price_usd);
      var sm = document.createElement('small'); sm.className = 'ps'; sm.textContent = d.rate ? '≈ ' + ves(p.price_usd, d.rate) : '';
      if (isGift) b.append(nm, pr, sm); else b.append(NXArt.gem(), nm, pr, sm);
      if ((p.max_qty || 1) > 1) {
        // Cantidad (ej. varios pases semanales): aparece al elegir el paquete, junto al precio.
        var qb = document.createElement('div'); qb.className = 'qty'; qb.hidden = true;
        var mk = function (txt, label, fn) { var x = document.createElement('span'); x.className = 'qb'; x.setAttribute('role', 'button'); x.tabIndex = 0; x.setAttribute('aria-label', label); x.textContent = txt;
          var act = function (e) { e.stopPropagation(); e.preventDefault(); fn(); };
          x.addEventListener('click', act); x.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') act(e); }); return x; };
        var num = document.createElement('b'); num.className = 'qn'; num.textContent = '1';
        var set = function (n) { qty = Math.max(1, Math.min(p.max_qty, n)); num.textContent = String(qty); pr.textContent = qty > 1 ? usd(Number(p.price_usd) * qty) : usd(p.price_usd); sm.textContent = data && data.rate ? '≈ ' + ves(Number(p.price_usd) * qty, data.rate) : ''; refreshCoins(); };
        qb.append(mk('−', 'Quitar uno', function () { set(qty - 1); }), num, mk('+', 'Agregar otro', function () { set(qty + 1); }));
        qb.addEventListener('click', function (e) { e.stopPropagation(); });
        b.append(qb); b._qb = qb; b._reset = function () { qty = 1; num.textContent = '1'; pr.textContent = usd(p.price_usd); sm.textContent = data && data.rate ? '≈ ' + ves(p.price_usd, data.rate) : ''; };
      }
      b.addEventListener('click', function () { choose(p, b); });
      list.append(b);
    });
  }

  function drawCountry(d) {
    var box = $('#cbar'); box.replaceChildren();
    var lab = document.createElement('label'); lab.textContent = d.locked ? 'Precios para: ' : 'Tu país: ';
    if (d.locked) {
      var chip = document.createElement('span'); chip.className = 'cflag'; chip.textContent = NAMES[d.country] || d.country; lab.append(chip);
    } else {
      var sel = document.createElement('select'); sel.setAttribute('aria-label', 'País');
      var f = document.createElement('option'); f.value = ''; f.textContent = 'Selecciona tu país…'; sel.append(f);
      (window.NXCountries || []).forEach(function (c) { var op = document.createElement('option'); op.value = c[0]; op.textContent = c[1]; sel.append(op); });
      sel.value = d.country || '';
      sel.addEventListener('change', function () { if (sel.value) { setGuestCountry(sel.value); location.reload(); } });
      lab.append(sel);
    }
    box.append(lab);
    if (d.locked && !d.country) { var m = document.createElement('p'); m.className = 'muted'; m.textContent = 'Recarga la página para elegir tu país.'; box.append(m); }
  }

  // NexoCoins: 1 moneda = $0.01, hasta el 25 % del precio (el servidor lo recalcula).
  function coinMax() { return sel && coins ? Math.min(coins, Math.floor(unitTotal() * 25)) : 0; }
  function refreshCoins() {
    var row = $('#coinrow'); if (!row) return;
    row.hidden = !(coins > 0 && sel);
    if (!sel) return;
    var on = $('#usecoins').checked, dsc = on ? coinMax() / 100 : 0;
    var tot = Math.max(unitTotal() - dsc, 0);
    $('#total').textContent = usd(tot); $('#totves').textContent = data && data.rate ? '≈ ' + ves(tot, data.rate) : '';
    row.classList.toggle('on', on);
    if (coins > 0) $('#coinhint').textContent = on ? 'Usando ' + coinMax() + ' NexoCoins' : 'Tienes ' + coins + ' · ahorras hasta ' + usd(coinMax() / 100);
    $('#sPrice').textContent = usd(unitTotal()) + (qty > 1 ? '  (' + qty + ' × ' + usd(sel.price_usd) + ')' : ''); $('#sDiscRow').hidden = !on; $('#sDisc').textContent = '−' + usd(dsc);
    $('#sTot').textContent = usd(tot); $('#sVes').textContent = data && data.rate ? 'Equivale a ' + ves(tot, data.rate) : '';
  }
  var ci = $('#coico'); if (ci && window.NXArt) ci.append(NXArt.coin('coin'));
  $('#usecoins').addEventListener('change', refreshCoins);

  // Verificación de ID (solo si el proveedor está activo y hay sesión). Es informativa: no bloquea la compra.
  var canCheck = false;
  NX.ready.then(function (o) {
    if (!o.session) return;
    return NXApi('/api/verify-player/status').then(function (r) { canCheck = !!(r && r.available); refreshCheck(); });
  }).catch(function () {});
  function refreshCheck() { var b = $('#chkid'); if (b) b.hidden = !(canCheck && sel); }
  $('#chkid').addEventListener('click', function () {
    var out = $('#idres'), pid = $('#player_id').value.trim();
    out.className = 'msg'; if (!pid) { out.textContent = 'Escribe tu ID primero.'; return; }
    out.textContent = 'Verificando…';
    NXApi('/api/check-id', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ product_id: sel.id, player_id: pid, server: $('#server').value.trim() }) }, token)
      .then(function (r) {
        if (r.status === 'valid') { out.className = 'msg ok'; out.textContent = r.nickname ? '✓ Cuenta encontrada: ' + r.nickname : '✓ ID válido'; }
        else if (r.status === 'invalid') out.textContent = 'No encontramos ese ID' + (r.message ? ' (' + r.message + ')' : '') + '. Revísalo antes de pagar.';
        else out.textContent = 'No pudimos verificarlo ahora. Revisa bien tu ID.';
      }).catch(function (e) { out.textContent = e.message; });
  });

  function choose(p, el) {
    if (sel !== p) qty = 1;
    sel = p;
    Array.prototype.forEach.call(document.querySelectorAll('.prow'), function (x) { if (x._qb) { x._qb.hidden = x !== el; if (x !== el && x._reset) x._reset(); } });
    Array.prototype.forEach.call(document.querySelectorAll('.prow'), function (x) { x.classList.toggle('on', x === el); x.setAttribute('aria-checked', x === el ? 'true' : 'false'); });
    var first = $('#step2').hidden; $('#step2').hidden = false; $('#buybar').hidden = false;
    refreshCoins(); refreshCheck(); $('#idres').textContent = '';
    say('');
    if (first) setTimeout(function () { $('#step2').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  }

  $('#buy').addEventListener('click', function () {
    if (busy || !sel) return;
    if (window.NXMaint && NXMaint.on) { say(NXMaint.message || 'Estamos en mantenimiento. Intenta de nuevo en unos minutos.'); return; }
    var pid = $('#player_id').value.trim(), srv = $('#server').value.trim();
    if (isGift) pid = 'giftcard';
    if (!pid) { say('Escribe tu ID de jugador.'); $('#player_id').focus(); return; }
    if (!isGift && !$('#server_row').hidden && !srv) { say('Escribe tu servidor.'); $('#server').focus(); return; }
    NX.ready.then(function (o) {
      token = o.session ? o.session.access_token : null;
      if (!token) {
        var a = document.createElement('a'); a.href = '/login'; a.textContent = 'Inicia sesión'; a.style.color = 'var(--hi)'; a.style.textDecoration = 'underline';
        var m = $('#msg'); m.className = 'msg'; m.replaceChildren(a, document.createTextNode(' para continuar con tu compra.')); return;
      }
      busy = true; $('#buy').disabled = true; say('Creando tu pedido…', true);
      NXApi('/api/orders', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ product_id: sel.id, quantity: qty, coupon: $('#coupon').value.trim(), use_coins: $('#usecoins').checked, player: { player_id: pid, server: srv } })
      }, token).then(function (r) {
        try { if (pid && game && game.slug) { var all = JSON.parse(localStorage.getItem('nx_ids')) || {}; all[game.slug] = { n: game.name, p: pid, s: srv }; localStorage.setItem('nx_ids', JSON.stringify(all)); } } catch (e) {}
        location.href = '/pago?o=' + encodeURIComponent(r.order_id); })
        .catch(function (e) { busy = false; $('#buy').disabled = false; say(e.message); });
    });
  });
})();
