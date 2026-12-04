(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var box = $('#topup'); if (!box) return;
  var token = null, methods = [], amount = 0, method = null;
  function usd(n) { return '$' + Number(n || 0).toFixed(2); }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  var api = function (p, o) { return NXApi(p, o, token); };
  var sheet = $('#sheet'), opener = $('#openbal'), lastFocus = null;
  function openSheet() {
    lastFocus = document.activeElement; sbal(); sheet.hidden = false;
    requestAnimationFrame(function () { sheet.classList.add('open'); });
    document.body.classList.add('noscroll'); var f = sheet.querySelector('.chip'); if (f) f.focus({ preventScroll: true });
  }
  function closeSheet() {
    sheet.classList.remove('open'); document.body.classList.remove('noscroll');
    setTimeout(function () { sheet.hidden = true; }, 260); if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function sbal() { var b = $('#bal'), t = $('#sbal'); if (b && t) t.textContent = b.textContent; }
  if (opener) opener.addEventListener('click', openSheet);
  sheet.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
  if (location.hash === '#saldo') setTimeout(openSheet, 400);
  var msg = $('#tmsg');
  function say(t, ok) { msg.textContent = t || ''; msg.className = 'msg' + (ok ? ' ok' : ''); }

  var AMOUNTS = [5, 10, 20, 50, 100, 250], chips = $('#tamts'), mlist = $('#tmeth'), pay = $('#tpay');
  var mname = function () { return method ? method.name : ''; };
  AMOUNTS.forEach(function (a) {
    var b = el('button', 'chip', '$' + a); b.type = 'button';
    b.addEventListener('click', function () { amount = a; var cu = $('#tcustom'); if (cu) cu.value = ''; Array.prototype.forEach.call(chips.children, function (x) { x.classList.toggle('on', x === b); }); refresh(); });
    chips.append(b);
  });
  var custom = $('#tcustom');
  if (custom) custom.addEventListener('input', function () {
    var v = Math.round(parseFloat(custom.value) * 100) / 100;
    Array.prototype.forEach.call(chips.children, function (x) { x.classList.remove('on'); });
    amount = isFinite(v) && v >= 1 ? v : 0; refresh();
  });

  function drawMethods() {
    mlist.replaceChildren();
    if (!methods.length) { mlist.append(el('p', 'muted', 'Aún no hay métodos para recargar en tu país. Vuelve pronto.')); return; }
    methods.forEach(function (m) {
      var b = el('button', 'prow mrow'); b.type = 'button';
      if (method && method.id === m.id) b.classList.add('on');
      var ic = el('span', 'mico'); ic.append(NXArt.methodIcon(m.kind));
      var i = el('div', 'pi'); i.append(el('b', null, m.name), el('small', null, 'Pagas en ' + m.currency));
      b.append(ic, i);
      b.addEventListener('click', function () { method = m; Array.prototype.forEach.call(mlist.children, function (x) { x.classList.toggle('on', x === b); }); refresh(); });
      mlist.append(b);
    });
  }

  function refresh() {
    pay.hidden = !(amount && method); if (pay.hidden) return;
    $('#tins').textContent = method.instructions || '';
    $('#tdue').textContent = 'Calculando…';
    var sm = $('#tsum'); sm.replaceChildren(el('span', null, 'Recargas'), el('b', null, usd(amount)), el('span', null, 'con ' + mname()));
    $('#tinsbox').hidden = !method.instructions;
    api('/api/topups/amount?amount=' + amount + '&currency=' + method.currency).then(function (d) {
      $('#tdue').textContent = 'Envía exactamente ' + (method.currency === 'USD' || method.currency === 'USDT' ? d.pay.toFixed(2) + ' ' + method.currency : d.pay.toLocaleString('es', { minimumFractionDigits: 2 }) + ' ' + method.currency) + ' (' + usd(amount) + ').';
    }).catch(function (e) { $('#tdue').textContent = e.message; });
  }

  // Estado de las recargas. Si hay alguna en revisión, se consulta cada pocos segundos y el saldo se actualiza solo.
  var seen = null, tick = null;
  function setBal(v) { var t = usd(v), b = $('#bal'), s = $('#sbal'); if (b) b.textContent = t; if (s) s.textContent = t; }
  function syncBal() { return api('/api/me').then(function (me) { if (me && me.balance_usd != null) setBal(me.balance_usd); return me; }).catch(function () {}); }
  function loadMine() {
    return api('/api/topups').then(function (rows) {
      var l = $('#tlist'); l.replaceChildren(); $('#tlh').hidden = !rows.length;
      var pending = false, credited = 0;
      rows.slice(0, 6).forEach(function (r) {
        if (r.status === 'pending') pending = true;
        if (seen && seen[r.id] === 'pending' && r.status === 'approved') credited += Number(r.amount_usd);
        var lab = r.status === 'approved' ? 'Aprobada' : r.status === 'rejected' ? 'Rechazada' : 'En revisión';
        var row = el('div', 'trow t-' + r.status), left = el('div', 'tl');
        left.append(el('b', null, usd(r.amount_usd)), el('small', null, 'Ref. ' + r.reference + (r.status === 'rejected' && r.reject_reason ? ' · ' + r.reject_reason : '')));
        row.append(left, el('span', 'tbadge', lab)); l.append(row);
      });
      seen = {}; rows.forEach(function (r) { seen[r.id] = r.status; });
      if (credited) { say('¡Listo! Te acreditamos ' + usd(credited) + ' a tu saldo.', true); syncBal(); try { if (navigator.vibrate) navigator.vibrate(120); } catch (e) {} }
      clearTimeout(tick);
      if (pending) tick = setTimeout(function () { if (!document.hidden) loadMine(); else loadMine.later = true; }, 4000);
      else tick = setTimeout(function () { if (!document.hidden) syncBal(); }, 20000);
    }).catch(function () {});
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { syncBal(); loadMine(); } });

  $('#tform').addEventListener('submit', function (e) {
    e.preventDefault();
    var ref = $('#tref').value.replace(/\s+/g, '');
    if (!amount) return say('Elige el monto.');
    if (!method) return say('Elige cómo pagaste.');
    if (ref.length < 4) return say('Escribe la referencia de tu pago.');
    var b = $('#tsend'); b.disabled = true; say('Enviando…', true);
    api('/api/topups', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ amount: amount, method_id: method.id, reference: ref }) })
      .then(function () { say('Listo. Revisamos tu pago y el saldo aparecerá aquí solo en cuanto lo aprobemos.', true); $('#tref').value = ''; loadMine(); })
      .catch(function (err) { say(err.message); }).then(function () { b.disabled = false; });
  });

  NX.ready.then(function (o) {
    if (!o.session) return; token = o.session.access_token;
    api('/api/payment-methods').then(function (m) { methods = m; drawMethods(); }).catch(function () { drawMethods(); });
    loadMine();
    var cp = $('#tcopy'); if (cp) cp.addEventListener('click', function () { var t = method && method.instructions || ''; if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { cp.textContent = '¡Copiado!'; setTimeout(function () { cp.textContent = 'Copiar datos'; }, 1500); }); });
  });
})();
