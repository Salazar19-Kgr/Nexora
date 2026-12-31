(function () {
  var $ = function (s) { return document.querySelector(s); };
  var oid = new URLSearchParams(location.search).get('o') || '';
  var token = null, sbc = null, order = null, methods = [], method = null, blob = null, timer = null;

  function say(t, ok) { var m = $('#msg'); m.textContent = t || ''; m.className = 'msg' + (ok ? ' ok' : ''); }
  function usd(n) { return '$' + Number(n).toFixed(2); }
  function fmt(n) { return Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  var SYM = { VES: 'Bs ', DOP: 'RD$ ', MXN: 'MX$ ' };
  function expected(m) {
    if (SYM[m.currency]) return SYM[m.currency] + fmt(Math.round(Number(order.amount_usd) * Number(order.rate_applied || 0) * 100) / 100);
    return (m.currency === 'USDT' ? '' : '$') + fmt(order.amount_usd) + (m.currency === 'USDT' ? ' USDT' : '');
  }
  function copy(text, btn) {
    function done() { var t = btn.textContent; btn.textContent = '¡Copiado!'; setTimeout(function () { btn.textContent = t; }, 1400); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done);
    else { var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); done(); }
  }
  function show(id, on) { $(id).hidden = !on; }

  if (!/^[0-9a-f-]{36}$/i.test(oid)) { $('#sum').textContent = 'Pedido no válido.'; return; }

  NX.ready.then(function (o) {
    if (!o.session) { location.replace('/login'); return; }
    token = o.session.access_token; sbc = o.sb || null; load(true);
  });

  // El token de sesión dura ~1 h: se renueva antes de cada consulta para que la pantalla no quede muerta si se queda abierta.
  function fresh() {
    if (!sbc) return Promise.resolve();
    return sbc.auth.getSession().then(function (r) { if (r && r.data && r.data.session) token = r.data.session.access_token; }).catch(function () {});
  }
  function load(first) {
    fresh().then(function () { return NXApi('/api/orders/' + oid, null, token); }).then(function (d) {
      var prev = order && order.status; order = d; drawSummary(); route(first, prev);
    }).catch(function (e) {
      if (order && e.status !== 404) { clearTimeout(timer); timer = setTimeout(function () { load(false); }, 2500); return; }
      $('#sum').textContent = e.status === 404 ? 'No encontramos este pedido.' : e.message;
    });
  }

  var sumKey = '';
  function drawSummary() {
    var key = JSON.stringify([order.products, order.player_details, order.amount_usd, order.discount_usd, order.quantity]); if (key === sumKey) return; sumKey = key;
    var g = (order.products && order.products.games) || {};
    var s = $('#sum'); s.replaceChildren();
    var logo = NXArt.logo(g, 'mid');
    var t = document.createElement('div'); t.className = 'st-txt';
    var b = document.createElement('b'); b.textContent = (g.name || 'Juego') + ' · ' + ((order.products && order.products.name) || 'Paquete') + (order.quantity > 1 ? ' ×' + order.quantity : '');
    var sm = document.createElement('small'); var pd = order.player_details || {};
    sm.textContent = g.slug === 'steam' ? 'Regalo de Steam · Región ' + (pd.server || '—') : g.kind === 'giftcard' ? 'Gift Card · recibes un código' : 'ID ' + (pd.player_id || '—') + (pd.server ? ' · Servidor ' + pd.server : '');
    t.append(b, sm);
    if (g.slug === 'steam' && order.status === 'pending') { var av = document.createElement('small'); av.textContent = 'Se entrega como regalo: acepta la solicitud de amistad en Steam. Revisa que la región sea la de tu cuenta antes de pagar.'; t.append(av); }
    var p = document.createElement('div'); p.className = 'st-tot';
    var tb = document.createElement('b'); tb.textContent = usd(order.amount_usd);
    p.append(tb);
    if (Number(order.discount_usd) > 0) { var ds = document.createElement('small'); ds.textContent = 'Cupón −' + usd(order.discount_usd); p.append(ds); }
    s.append(logo, t, p);
  }

  function status(icon, cls, title, text, extra) {
    var s = $('#s-status'); s.hidden = false;
    var live = s.firstElementChild, busyNow = cls === 'wait' || cls === 'ok work';
    // Mientras se verifica o se entrega la tarjeta NO se vuelve a crear: solo cambian los textos y el círculo sigue girando.
    if (live && live.dataset.key === cls + '|' + title) return;
    if (live && busyNow && live.dataset.busy && extra) {
      live.dataset.key = cls + '|' + title; live.className = 'card stat-card ' + cls;
      live.querySelector('.bigic').replaceChildren(NXArt.icon(icon, 'ic'));
      live.querySelector('h2').textContent = title; live.querySelector('p').textContent = text;
      var old = live.querySelectorAll('.tl li');
      Array.prototype.forEach.call(extra.children, function (li, i) { if (old[i]) old[i].className = li.className; });
      return;
    }
    s.replaceChildren();
    var c = document.createElement('div'); c.className = 'card stat-card ' + cls; c.dataset.key = cls + '|' + title; if (busyNow) c.dataset.busy = '1';
    var i = document.createElement('div'); i.className = 'bigic'; i.append(NXArt.icon(icon, 'ic'));
    var h = document.createElement('h2'); h.textContent = title;
    var p = document.createElement('p'); p.className = 'muted'; p.textContent = text;
    c.append(i, h, p); if (extra) c.append(extra); s.append(c);
  }
  // Aviso de entrega (se puede apagar en Configuración)
  function notify() {
    try {
      if (localStorage.getItem('nx_alert') === '0') return;
      if (navigator.vibrate) navigator.vibrate([90, 60, 140]);
      var A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      var a = new A(); [660, 880, 1320].forEach(function (hz, i) { var o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.12; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + 0.27); });
    } catch (e) { /* sin sonido */ }
  }
  function link(href, text) { var a = document.createElement('a'); a.className = 'btn'; a.href = href; a.textContent = text; a.style.marginTop = '12px'; return a; }
  function steps(active) {
    var ol = document.createElement('ol'); ol.className = 'tl';
    ['Pago recibido', 'Verificando', 'Entregando', 'Listo'].forEach(function (t, i) { var li = document.createElement('li'); li.textContent = t; if (i < active) li.className = 'done'; else if (i === active) li.className = 'cur'; ol.append(li); });
    return ol;
  }

  function route(first, prev) {
    var st = order.status;
    clearTimeout(timer);
    ['#s-methods', '#s-pay', '#s-proof'].forEach(function (x) { show(x, false); });
    if (st === 'pending') { show('#s-status', false); $('#s-status').replaceChildren(); }
    if (st === 'pending') {
      var pr = order.proof;
      if (pr && pr.status === 'rejected') say('Tu comprobante anterior fue rechazado' + (pr.reject_reason ? ': ' + pr.reject_reason : '.') + ' Envía uno nuevo.');
      else if (first) say('');
      if (order.country === 'GL') { balPay(true); return; }
      if (first || !methods.length) loadMethods(); else drawMethods();
      return;
    }
    say('');
    if (st === 'awaiting_review') { status('clock', 'wait', 'Verificando tu pago', 'Recibimos tu comprobante. En cuanto confirmemos el pago, tu recarga se libera sola. Puedes cerrar esta página.', steps(1)); poll(); }
    else if ((st === 'paid' || st === 'delivering') && steam()) {
      if (order.gift_failed) status('back', 'bad', 'No se pudo entregar el regalo', 'Suele pasar si la región no coincide o el enlace venció. Escríbenos con un enlace nuevo o pide tu reembolso.', link('/ajustes#soporte', 'Ir a soporte'));
      else status('check', 'ok work', 'Pago confirmado', 'Recibirás una solicitud de amistad en Steam. Acéptala para que te llegue el juego. Puedes cerrar esta página.', steps(2));
      poll(); }
    else if (st === 'completed' && steam()) { if (prev && prev !== 'completed') notify(); var sw = document.createElement('div'); sw.append(steps(4), link('/steam', 'Ver más juegos de Steam')); status('check', 'ok', '¡Regalo enviado!', 'Revisa tus regalos y tu biblioteca en Steam. Gracias por elegir NEXORA.', sw); }
    else if (st === 'paid' || st === 'delivering') { status('check', 'ok work', 'Pago confirmado', 'Estamos entregando tu recarga. Esta pantalla se actualiza sola.', steps(2)); poll(); }
    else if (st === 'completed' && order.delivery_items && order.delivery_items.length) {
      var wrap = document.createElement('div'), box = document.createElement('div'); box.className = 'gcodes';
      order.delivery_items.forEach(function (code) {
        var row = document.createElement('div'); row.className = 'gcode';
        var c = document.createElement('code'); c.textContent = code;
        var cb = document.createElement('button'); cb.type = 'button'; cb.className = 'btn ghost sm'; cb.textContent = 'Copiar';
        cb.addEventListener('click', function () { copy(code, cb); });
        row.append(c, cb); box.append(row);
      });
      wrap.append(box, link('/giftcards', 'Comprar otra gift card'));
      status('check', 'ok', '¡Tu gift card está lista!', 'Este es tu código. Guárdalo y no lo compartas: quien lo tenga puede canjearlo. También lo encuentras en Pedidos.', wrap);
    }
    else if (st === 'completed') { if (prev && prev !== 'completed') notify(); var dw = document.createElement('div'); dw.append(steps(4), link('/juegos', 'Recargar otro juego')); status('check', 'ok' + (prev && prev !== 'completed' ? ' celebrate' : ''), '¡Recarga entregada!', 'Disfruta tus diamantes. Gracias por elegir NEXORA.', dw); }
    else if (st === 'refunded') status('back', 'bad', 'Pedido reembolsado', 'Este pedido fue reembolsado. Si tienes dudas escríbenos a soporte.', link('/ajustes#soporte', 'Ir a soporte'));
    else if (st === 'disputed') status('clock', 'wait', 'Pedido en revisión', 'Estamos revisando este pedido con prioridad. Escríbenos si necesitas ayuda.', link('/ajustes#soporte', 'Ir a soporte'));
    else status('back', 'bad', 'Pedido cancelado', 'Este pedido fue rechazado o cancelado.', link('/juegos', 'Hacer otro pedido'));
  }
  function steam() { return !!(order && order.products && order.products.games && order.products.games.slug === 'steam'); }
  function poll() { var fast = order && (order.status === 'paid' || order.status === 'delivering'); timer = setTimeout(function () { load(false); }, fast ? (steam() ? 10000 : 1200) : 3000); }
  ['online','pageshow','focus'].forEach(function (ev) { addEventListener(ev, function () { if (order && order.status !== 'pending' && order.status !== 'completed') { clearTimeout(timer); load(false); } }); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && order && order.status !== 'pending' && order.status !== 'completed') { clearTimeout(timer); load(false); } });

  function loadMethods() {
    NXApi('/api/payment-methods', null, token).then(function (m) { methods = m; drawMethods(); balPay(); })
      .catch(function (e) { say(e.message); });
  }
  var balT = null;
  function balPay(only) {
    var bx = $('#balpay'); if (!bx) return;
    if (only) { show('#s-methods', true); var ml = $('#mlist'); if (ml) ml.hidden = true; var hh = document.querySelector('#s-methods h2'); if (hh) hh.textContent = 'Paga con tu saldo'; }
    NXApi('/api/me', null, token).then(function (me) {
      var bal = Number(me.balance_usd || 0), due = Number(order.amount_usd);
      bx.replaceChildren();
      if (!(bal >= due && due > 0)) {
        if (!only) { bx.hidden = true; return; }
        var need = document.createElement('p'); need.className = 'muted';
        need.textContent = 'Tu saldo es ' + usd(bal) + ' y este pedido cuesta ' + usd(due) + '. Te faltan ' + usd(Math.max(due - bal, 0)) + '. Recarga tu saldo (con Binance) y vuelve aquí: tu pedido te espera.';
        bx.append(need, link('/cuenta#saldo', 'Recargar saldo')); bx.hidden = false;
        clearTimeout(balT); balT = setTimeout(function () { if (!document.hidden) balPay(true); else document.addEventListener('visibilitychange', function f() { if (!document.hidden) { document.removeEventListener('visibilitychange', f); balPay(true); } }); }, 6000);
        return;
      }
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn block'; b.textContent = 'Pagar con saldo (' + usd(bal) + ' disponible)';
      b.addEventListener('click', function () {
        if (!confirm('Se descontarán ' + usd(due) + ' de tu saldo.')) return;
        b.disabled = true; say('Pagando con saldo…', true);
        NXApi('/api/orders/' + oid + '/pay-balance', { method: 'POST' }, token).then(function () { say(''); load(false); })
          .catch(function (err) { b.disabled = false; say(err.message); });
      });
      bx.append(b); bx.hidden = false;
    }).catch(function () {});
  }
  function drawMethods() {
    var l = $('#mlist'); l.replaceChildren(); show('#s-methods', true);
    if (!methods.length) { var e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Aún no hay métodos de pago disponibles. Escríbenos por soporte.'; l.append(e); return; }
    methods.forEach(function (m) {
      var ok = Number(order.amount_usd) >= Number(m.min_usd || 0);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'prow mrow'; b.disabled = !ok; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
      if (method && method.id === m.id) { b.classList.add('on'); b.setAttribute('aria-checked', 'true'); }
      var ic = document.createElement('span'); ic.className = 'mico k-' + String(m.kind || '').replace(/[^a-z0-9_-]/gi, ''); ic.setAttribute('aria-hidden', 'true'); ic.append(NXArt.methodIcon(m.kind));
      var i = document.createElement('div'); i.className = 'pi';
      var nm = document.createElement('b'); nm.textContent = m.name;
      var sm = document.createElement('small'); sm.textContent = ok ? (m.currency === 'USDT' ? 'Equivale a ' + usd(order.amount_usd) : 'Pagas en ' + m.currency) : ('Mínimo ' + usd(m.min_usd));
      i.append(nm, sm);
      var pr = document.createElement('span'); pr.className = 'pp'; pr.textContent = ok ? expected(m) : '';
      b.append(ic, i, pr);
      b.addEventListener('click', function () { pickMethod(m); });
      l.append(b);
    });
    if (method) pickMethod(method, true);
  }
  function pickMethod(m, keep) {
    method = m;
    Array.prototype.forEach.call(document.querySelectorAll('#mlist .prow'), function (x, i) { var on = methods[i] && methods[i].id === m.id; x.classList.toggle('on', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); });
    drawSum(m);
    $('#amt').textContent = expected(m); $('#mname').textContent = m.name; $('#instr').textContent = m.instructions; $('#pdata').replaceChildren(NXArt.payData(m.instructions));
    show('#s-pay', true); show('#s-proof', true);
    if (!keep) setTimeout(function () { $('#s-pay').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  }
  function drawSum(m) {
    var b = $('#psum'); b.replaceChildren(); b.hidden = false;
    function row(l, v, c) { var r = document.createElement('div'); r.className = 'srow' + (c ? ' ' + c : ''); var a = document.createElement('span'); a.textContent = l; var x = document.createElement('b'); x.textContent = v; r.append(a, x); return r; }
    var h = document.createElement('h3'); h.textContent = 'Resumen de pago'; b.append(h);
    var base = Number(order.amount_usd) + Number(order.discount_usd || 0);
    b.append(row('Precio', usd(base)));
    if (Number(order.discount_usd) > 0) { var d = row('Descuento', '−' + usd(order.discount_usd)); d.lastChild.className = 'dsc'; b.append(d); }
    b.append(row('Total a pagar', expected(m), 'tot'));
  }
  $('#cp-amt').addEventListener('click', function (e) { copy($('#amt').textContent.replace(/^[^0-9]+/, '').replace(/\s*USDT$/, ''), e.target); });
  $('#cp-ins').addEventListener('click', function (e) { copy($('#instr').textContent, e.target); });

  // ---- captura: se reduce en el teléfono antes de subirla
  $('#pick').addEventListener('click', function () { $('#file').click(); });
  $('#file').addEventListener('change', function () {
    var f = this.files && this.files[0]; blob = null; $('#prev').hidden = true;
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { say('La captura debe ser una imagen JPG, PNG o WEBP.'); return; }
    say('Preparando imagen…', true);
    shrink(f).then(function (b) {
      if (b.size > 5 * 1024 * 1024) { say('La imagen es demasiado pesada (máximo 5 MB).'); return; }
      blob = b; var u = URL.createObjectURL(b); $('#prev').src = u; $('#prev').hidden = false; $('#picklbl').textContent = 'Cambiar captura'; say('');
    });
  });
  function shrink(f) {
    return new Promise(function (res) {
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        var m = 1600, k = Math.min(1, m / Math.max(img.width, img.height));
        if (k === 1 && f.size < 1.5 * 1024 * 1024) { URL.revokeObjectURL(url); return res(f); }
        var c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { res(b || f); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); res(f); };
      img.src = url;
    });
  }

  $('#pf').addEventListener('submit', function (e) {
    e.preventDefault();
    var ref = $('#ref').value.replace(/\s+/g, '');
    if (!method) return say('Elige un método de pago.');
    if (ref.length < 4) return say('Escribe el número de referencia de tu pago.');
    if (!blob) return say('Sube la captura de tu pago.');
    var fd = new FormData(); fd.append('method_id', method.id); fd.append('reference', ref); fd.append('proof', blob, 'captura.jpg');
    $('#send').disabled = true; say('Enviando comprobante…', true);
    NXApi('/api/orders/' + oid + '/proof', { method: 'POST', body: fd }, token)
      .then(function () { say(''); load(false); })
      .catch(function (err) { $('#send').disabled = false; say(err.message); });
  });
})();
