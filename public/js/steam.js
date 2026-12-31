(function () {
  var $ = function (s) { return document.querySelector(s); };
  var app = Number(new URLSearchParams(location.search).get('app')) || 0;
  function usd(n) { return '$' + Number(n).toFixed(2); }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; }
  if (app) detail(); else list();
  notice();

  function picker(sel, title) {
    var btn = el('button', '', 'st-pick'); btn.type = 'button'; btn.setAttribute('aria-haspopup', 'dialog');
    sel.hidden = true; sel.after(btn);
    function parts(o) { var p = o.textContent.split(' — '); return [el('span', p[0]), el('b', p[1] || '')]; }
    function sync() { var o = sel.options[sel.selectedIndex]; btn.replaceChildren.apply(btn, o ? parts(o) : []); }
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      var veil = el('div', '', 'st-veil st-sheetveil'), box = el('div', '', 'st-sheet'), list = el('div', '', 'st-opts'), on = null;
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title);
      function close() { veil.remove(); document.removeEventListener('keydown', esc); btn.focus({ preventScroll: true }); }
      function esc(e) { if (e.key === 'Escape') close(); }
      Array.prototype.forEach.call(sel.options, function (o, i) {
        if (o.value === '') return; // la frase "Elige…" no es una opción
        var b = el('button', '', 'st-opt' + (i === sel.selectedIndex ? ' on' : '')); b.type = 'button';
        b.append.apply(b, parts(o)); if (i === sel.selectedIndex) { on = b; b.setAttribute('aria-current', 'true'); }
        b.addEventListener('click', function () { sel.selectedIndex = i; sel.dispatchEvent(new Event('change')); sync(); close(); });
        list.append(b);
      });
      box.append(el('h2', title), list); veil.append(box); document.body.append(veil);
      veil.addEventListener('click', function (e) { if (e.target === veil) close(); });
      document.addEventListener('keydown', esc);
      (on || list.firstChild).focus({ preventScroll: true }); if (on) on.scrollIntoView({ block: 'nearest' });
    });
    sel.addEventListener('change', sync);
    return sync;
  }

  // Aviso de entrega: se abre al entrar en Steam; al aceptar queda como botón flotante y se puede volver a abrir.
  function notice() {
    var veil = $('#veil'), card = $('#ncard'), fab = $('#fab'), seen = false, busy = false;
    try { seen = sessionStorage.getItem('nx_steam_aviso') === '1'; } catch (e) {}
    function open() { card.classList.remove('go'); veil.hidden = false; fab.hidden = true; $('#nok').focus({ preventScroll: true }); card.scrollTop = 0; }
    function close() {
      if (busy) return; busy = true; card.classList.add('go');
      try { sessionStorage.setItem('nx_steam_aviso', '1'); } catch (e) {}
      setTimeout(function () { veil.hidden = true; fab.hidden = false; busy = false; }, 320);
    }
    $('#nok').addEventListener('click', close);
    fab.addEventListener('click', open);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !veil.hidden) close(); });
    if (seen) fab.hidden = false; else open();
  }

  function list() {
    var page = 1, term = '', t = null, seq = 0;
    function load(add) {
      var mine = ++seq; $('#more').hidden = true; $('#lmsg').textContent = add ? 'Cargando más…' : 'Cargando…'; $('#lmsg').className = 'msg ok';
      if (!add) $('#grid').replaceChildren();
      NXApi('/api/steam/games?page=' + page + (term ? '&search=' + encodeURIComponent(term) : '')).then(function (d) {
        if (mine !== seq) return;
        d.games.forEach(function (g) {
          var a = el('a', '', 'st-item'); a.href = '/steam?app=' + g.appid;
          var src = g.cover || g.image, im = el(src ? 'img' : 'div', '', src ? '' : 'ph0');
          if (src) { im.src = src; im.alt = ''; im.loading = 'lazy'; im.onerror = function () { if (g.image && im.src !== g.image) im.src = g.image; else { im.onerror = null; im.removeAttribute('src'); } }; }
          a.append(im, el('b', g.name), el('small', g.from_usd ? 'desde ' + usd(g.from_usd) : 'Ver precio'));
          $('#grid').append(a);
        });
        $('#lmsg').textContent = !$('#grid').children.length ? 'No encontramos ese juego.' : '';
        $('#more').hidden = !d.more;
      }).catch(function (e) { if (mine === seq) { $('#lmsg').className = 'msg'; $('#lmsg').textContent = e.message; } });
    }
    $('#q').addEventListener('input', function () {
      clearTimeout(t); t = setTimeout(function () { term = $('#q').value.trim(); page = 1; $('#ltitle').textContent = term ? 'Resultados' : 'Populares en Steam'; load(false); }, 400);
    });
    $('#more').addEventListener('click', function () { page++; load(true); });
    load(false);
  }

  function detail() {
    var data = null, busy = false;
    $('#list').hidden = true; $('#game').hidden = false;
    function say(t, ok) { var m = $('#msg'); m.textContent = t || ''; m.className = 'msg' + (ok ? ' ok' : ''); }
    function edition() { return data.editions[$('#ed').selectedIndex]; }
    function region() { var e = edition(); return e && e.regions.filter(function (r) { return r.code === $('#rg').value; })[0]; }
    function price() { var r = region(); $('#price').textContent = r ? usd(r.usd) : '—'; }
    function regions() {
      var keep = $('#rg').value; $('#rg').replaceChildren();
      var first = el('option', 'Elige tu región'); first.value = ''; $('#rg').append(first);
      edition().regions.forEach(function (r) { var o = el('option', r.label + ' — ' + usd(r.usd)); o.value = r.code; $('#rg').append(o); });
      $('#rg').value = keep; if ($('#rg').selectedIndex < 0) $('#rg').value = '';
      price(); sync();
    }
    // Listas con la interfaz de Nexora: el <select> guarda el valor y en pantalla se ve un botón y un panel propios.
    var pickers = [picker($('#ed'), 'Elige la edición'), picker($('#rg'), 'Elige tu región')];
    function sync() { pickers.forEach(function (f) { f(); }); }
    function load() {
      return NXApi('/api/steam/games/' + app).then(function (d) {
        data = d; $('#gname').textContent = d.game.name;
        if (d.game.image) { $('#hero').src = d.game.image; $('#hero').hidden = false; }
        if (!d.editions.length) { $('#gname').textContent = d.game.name + ' · no disponible por ahora'; return; }
        var i = Math.max(0, $('#ed').selectedIndex); $('#ed').replaceChildren();
        d.editions.forEach(function (e) { $('#ed').append(el('option', e.name)); });
        $('#ed').selectedIndex = Math.min(i, d.editions.length - 1);
        regions(); $('#form').hidden = false;
      }).catch(function (e) { $('#gname').textContent = e.message; });
    }
    $('#ed').addEventListener('change', regions);
    $('#rg').addEventListener('change', price);
    $('#form').addEventListener('submit', function (ev) {
      ev.preventDefault(); if (busy) return;
      var r = region(), link = $('#inv').value.trim();
      if (!r) return say('Elige la región de la cuenta que recibe.');
      if (!/^https:\/\/s\.team\/p\/[A-Za-z0-9-]+\/[A-Za-z0-9]+\/?$/.test(link)) return say('Pega tu enlace de invitación de Steam (empieza por https://s.team/p/).');
      if (!$('#ok').checked) return say('Confirma la región antes de comprar.');
      NX.ready.then(function (o) {
        if (!o.session) { location.href = '/login'; return; }
        busy = true; $('#buy').disabled = true; say('Creando tu pedido…', true);
        NXApi('/api/steam/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ appid: app, sub_id: edition().sub_id, region: r.code, invite_url: link, price: r.usd }) }, o.session.access_token)
          .then(function (res) { location.href = '/pago?o=' + encodeURIComponent(res.order_id); })
          .catch(function (e) { busy = false; $('#buy').disabled = false; say(e.message); if (e.status === 409) load(); });
      });
    });
    load();
  }
})();
