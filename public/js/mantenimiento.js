(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var preview = /[?&]preview=1\b/.test(location.search);

  // ---- Contenido (siempre con textContent: nada de HTML que venga del servidor) ----
  var ICONS = {
    discord: '<path d="M20 4.5A17 17 0 0 0 15.8 3.2l-.5 1a15.7 15.7 0 0 0-4.6 0l-.5-1A17 17 0 0 0 4 4.5C1.3 8.5.6 12.4.9 16.2a17 17 0 0 0 5.2 2.6l1.1-1.8a11 11 0 0 1-1.7-.8l.4-.3a12 12 0 0 0 12.2 0l.4.3c-.5.3-1.1.6-1.7.8l1.1 1.8a17 17 0 0 0 5.2-2.6c.4-4.4-.7-8.3-3.1-11.7zM8.5 14c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2zm7 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2z"/>',
    telegram: '<path d="M21.9 4.1 2.8 11.4c-1.3.5-1.3 1.3-.2 1.6l4.9 1.5 1.9 5.8c.2.6.4.8.8.8s.6-.2.9-.5l2.4-2.3 4.9 3.6c.9.5 1.5.2 1.7-.8l3.2-15.1c.3-1.3-.5-1.9-1.4-1.4zM9 14.1l9.3-5.9c.4-.3.8-.1.5.2l-7.7 7-.3 3.2z"/>',
    whatsapp: '<path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2zm5.8 14.2c-.2.7-1.4 1.3-2 1.3-.5.1-1.2.1-3.7-.9-3.1-1.3-5-4.5-5.2-4.7-.1-.2-1.2-1.600-1.200-3s.8-2.100 1-2.400c.3-.3.600-.3.800-.3h.600c.2 0 .500-.1.700.5l.9 2.200c.1.200.1.400 0 .600l-.4.600-.4.500c-.1.200-.3.400-.1.700.2.300.8 1.300 1.700 2.100 1.200 1 2.200 1.400 2.500 1.500.3.2.5.1.7-.1l1-1.200c.2-.3.4-.2.700-.1l2.100 1c.3.2.5.200.6.400.1.100.1.800-.1 1.500z"/>'
  };
  var NAMES = { discord: 'Discord', telegram: 'Telegram', whatsapp: 'WhatsApp' };

  function fmtUntil(u) {
    if (!u || !u.at) return '';
    var m = String(u.at).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
    if (!m) return '';
    var h = +m[4], ap = h >= 12 ? 'p. m.' : 'a. m.'; h = h % 12 || 12;
    return 'Regresamos el ' + m[3] + '/' + m[2] + '/' + m[1] + ' a las ' + h + ':' + m[5] + ' ' + ap;
  }
  function apply(d) {
    if (!d) return;
    if (d.title) { $('#title').textContent = d.title; document.title = 'NEXORA · ' + d.title; }
    if (d.message) $('#message').textContent = d.message;
    if (d.sub) $('#sub').textContent = d.sub;
    if (d.footer) $('#footer').textContent = d.footer;
    if (d.image && /^(https:\/\/|\/img\/)/.test(d.image)) $('#art').src = d.image;
    var un = $('#until'), t = fmtUntil(d.until);
    un.hidden = !t; un.textContent = t;
    var box = $('#socials'); box.textContent = '';
    ['discord', 'telegram', 'whatsapp'].forEach(function (k) {
      var u = d.socials && d.socials[k];
      if (!u || !/^https:\/\//.test(u)) return;
      var a = document.createElement('a');
      a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', NAMES[k]);
      a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[k] + '</svg>';
      box.append(a);
    });
  }

  // ---- Estado: se consulta cada 20 s; al terminar el mantenimiento vuelve solo a la tienda ----
  function poll(first) {
    fetch('/api/maintenance', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d) return;
      if (d.on) apply(d);
      else if (!preview) location.replace('/');
      else if (first) $('#until').hidden = true;
    }).catch(function () {});
  }
  poll(true);
  setInterval(poll, 20000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });

  // ---- Chispas (se desactivan con prefers-reduced-motion) ----
  (function () {
    var cv = $('#sparks');
    if (!cv || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var cx = cv.getContext('2d'), W = 0, H = 0, P = [], N = 36;
    function size() { W = cv.width = innerWidth; H = cv.height = innerHeight; }
    function mk(init) { return { x: Math.random() * W, y: init ? Math.random() * H : H + 10, r: Math.random() * 1.8 + .4, v: Math.random() * .6 + .2, a: Math.random() * .6 + .2, d: Math.random() * 2 - 1 }; }
    size(); addEventListener('resize', size);
    for (var i = 0; i < N; i++) P.push(mk(true));
    (function loop() {
      if (!document.hidden) {
        cx.clearRect(0, 0, W, H);
        P.forEach(function (p, i) {
          p.y -= p.v; p.x += p.d * .25;
          if (p.y < -10) P[i] = mk(false);
          cx.beginPath(); cx.fillStyle = 'rgba(92,255,122,' + p.a + ')'; cx.shadowColor = '#5cff7a'; cx.shadowBlur = 8;
          cx.arc(p.x, p.y, p.r, 0, 6.283); cx.fill();
        });
      }
      requestAnimationFrame(loop);
    })();
  })();

  // ---- Acceso oculto: 5 clics seguidos en el logo ----
  var adm = $('#adm'), clicks = 0, tmr = null, capOn = false;
  $('#logo').addEventListener('click', function () {
    clicks++; clearTimeout(tmr); tmr = setTimeout(function () { clicks = 0; }, 2500);
    if (clicks >= 5) { clicks = 0; openAdm(); }
  });
  function openAdm() {
    adm.hidden = false; say('');
    if (!capOn && window.NXCaptcha) { capOn = true; NXCaptcha.init('#cap'); }
    setTimeout(function () { $('#au').focus(); }, 50);
  }
  function closeAdm() { adm.hidden = true; $('#ap').value = ''; say(''); $('#logo').focus(); }
  $('#ax').addEventListener('click', closeAdm);
  adm.addEventListener('mousedown', function (e) { if (e.target === adm) closeAdm(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !adm.hidden) closeAdm(); });
  function say(t, ok) { var m = $('#am'); m.textContent = t || ''; m.className = 'am' + (ok ? ' ok' : ''); }
  function busy(b) { $('#ag').disabled = b; }

  $('#af').addEventListener('submit', function (e) {
    e.preventDefault(); say(''); busy(true);
    var u = $('#au').value.trim(), p = $('#ap').value;
    if (!u || !p) { say('Completa usuario y contraseña.'); return busy(false); }
    if (window.NXCaptcha && NXCaptcha.required() && !NXCaptcha.token()) { say('Completa la verificación de seguridad.'); return busy(false); }
    var sbc = null;
    fetch('/api/config').then(function (r) { return r.json(); }).then(function (cfg) {
      sbc = window.supabase.createClient(cfg.url, cfg.anonKey);
      return fetch('/api/maintenance/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: u, password: p, captcha: window.NXCaptcha ? NXCaptcha.token() : null }) });
    }).then(function (r) {
      if (window.NXCaptcha) NXCaptcha.reset();
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
    }).then(function (r) {
      if (!r.ok) { say(r.d.error || 'No se pudo iniciar sesión.'); busy(false); return; }
      return sbc.auth.setSession({ access_token: r.d.access_token, refresh_token: r.d.refresh_token }).then(function (s) {
        if (s.error) { say('No se pudo iniciar sesión.'); return busy(false); }
        // La autorización real la decide el servidor: solo el personal con permisos entra al panel.
        return fetch('/api/admin/me', { headers: { authorization: 'Bearer ' + r.d.access_token } }).then(function (a) {
          if (!a.ok) { return sbc.auth.signOut().then(function () { say('Esta cuenta no tiene acceso administrativo.'); busy(false); }); }
          say('Acceso concedido…', true);
          location.href = '/admin';
        });
      });
    }).catch(function () { say('Error de conexión. Intenta de nuevo.'); busy(false); });
  });
})();
