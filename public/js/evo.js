// Evolución de Nexora: capa de animación. Solo añade; no cambia compras, sesión ni datos.
(function () {
  var root = document.documentElement, path = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  if (path === '/admin') return;
  var SEC = { '/juegos': 'juegos', '/juego': 'juegos', '/giftcards': 'gift', '/steam': 'steam', '/cuenta': 'cuenta', '/ajustes': 'cuenta', '/pedidos': 'cuenta' }[path] || 'inicio';
  var TABS = ['/', '/juegos', '/giftcards', '/steam', '/cuenta'], ORDER = { inicio: 0, juegos: 1, gift: 2, steam: 3, cuenta: 4 };
  root.dataset.sec = SEC;
  try { var prev = sessionStorage.getItem('ev_i'); if (prev !== null && ORDER[SEC] < Number(prev)) root.dataset.dir = 'back'; sessionStorage.setItem('ev_i', ORDER[SEC]); } catch (e) {}
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function el(t, c) { var e = document.createElement(t); if (c) e.className = c; return e; }

  // Pantalla de carga propia de cada sección (canvas, ~1,1 s, se salta al tocar).
  function loader() {
    // Nunca al entrar a Nexora: solo al pasar de una sección a otra.
    if (reduce || SEC === 'inicio' || SEC === 'juegos' || document.referrer.indexOf(location.origin) !== 0) return;
    var c = el('canvas', 'ev-load'), x = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight, cx = W / 2, cy = H / 2, T = 1150, t0 = 0, done = false;
    var col = { inicio: '#3b9dff', juegos: '#ff7a1a', gift: '#ffc94d', steam: '#5fd8ff', cuenta: '#2fe0c4' }[SEC];
    var label = { inicio: 'INICIANDO NEXORA', juegos: 'FIJANDO OBJETIVO', gift: 'ABRIENDO BOTÍN', steam: 'ESCANEANDO BIBLIOTECA', cuenta: 'IDENTIFICANDO JUGADOR' }[SEC];
    root.append(c);
    function end() { if (done) return; done = true; c.classList.add('ev-out'); setTimeout(function () { c.remove(); }, 450); }
    c.addEventListener('click', end); setTimeout(end, T + 600);
    function poly(r, n, rot) { x.beginPath(); for (var i = 0; i <= n; i++) { var a = rot + i * 6.2832 / n; x[i ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)); } x.stroke(); }
    var art = {
      inicio: function (k, t) { for (var i = 0; i < 4; i++) { x.globalAlpha = Math.min(1, k * 4 - i * .5); poly(40 + i * 26 + (1 - k) * 260, 6, t / (500 + i * 200) * (i % 2 ? -1 : 1)); } x.globalAlpha = 1; x.font = '900 46px system-ui'; x.fillStyle = '#fff'; x.fillText('N', cx, cy + 16); },
      juegos: function (k, t) { var r = 70 + (1 - k) * 220; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); for (var i = 0; i < 4; i++) { var a = i * 1.5708 + (1 - k) * 4; x.beginPath(); x.moveTo(cx + (r - 24) * Math.cos(a), cy + (r - 24) * Math.sin(a)); x.lineTo(cx + (r + 24) * Math.cos(a), cy + (r + 24) * Math.sin(a)); x.stroke(); } x.fillStyle = col; if (k > .65) { x.globalAlpha = .9; for (var j = 0; j < 7; j++) x.fillRect(Math.random() * W - 40, Math.random() * H, 40 + Math.random() * 180, 2 + Math.random() * 9); x.globalAlpha = 1; } },
      gift: function (k, t) { var s = 46, o = Math.max(0, k - .6) * 2.5, sh = k < .6 ? Math.sin(t / 22) * k * 9 : 0; x.strokeRect(cx - s + sh, cy - s / 2, s * 2, s * 1.4); x.strokeRect(cx - s - 8 + sh, cy - s / 2 - 22 - o * 90, s * 2 + 16, 22); for (var i = 0; i < 46 * o; i++) { var a = i * 2.39996, d = o * (60 + (i % 7) * 34); x.fillStyle = i % 3 ? col : '#fff'; x.fillRect(cx + d * Math.cos(a), cy + d * Math.sin(a), 4, 4); } },
      steam: function (k, t) { for (var i = 1; i < 5; i++) { x.globalAlpha = .35; x.beginPath(); x.arc(cx, cy, i * 36, 0, 7); x.stroke(); } var a = t / 130; for (var j = 0; j < 26; j++) { x.globalAlpha = (26 - j) / 40; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, 144, a - j * .05 - .05, a - j * .05); x.fillStyle = col; x.fill(); } x.globalAlpha = 1; x.fillStyle = '#fff'; [[50, -60], [-80, 20], [30, 90], [-40, -100], [100, 40]].slice(0, Math.ceil(k * 5)).forEach(function (p) { x.fillRect(cx + p[0], cy + p[1], 7, 7); }); },
      cuenta: function (k, t) { for (var i = 0; i < 6; i++) { x.beginPath(); x.arc(cx, cy + 14, 14 + i * 13, 3.5 - (i % 2) * .3, 3.5 - (i % 2) * .3 + 5 * Math.min(1, k * 2 - i * .1)); x.stroke(); } var y = cy - 100 + ((t / 3) % 220); x.fillStyle = col; x.globalAlpha = .85; x.fillRect(cx - 115, y, 230, 3); x.globalAlpha = .14; x.fillRect(cx - 115, y - 40, 230, 40); x.globalAlpha = 1; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { x.beginPath(); x.moveTo(cx + q[0] * 115, cy + q[1] * 80); x.lineTo(cx + q[0] * 115, cy + q[1] * 112); x.lineTo(cx + q[0] * 83, cy + q[1] * 112); x.stroke(); }); }
    };
    (function draw(now) {
      if (done) return; if (!t0) t0 = now || 0;
      var t = (now || 0) - t0, k = Math.min(1, t / T), e = 1 - Math.pow(1 - k, 3);
      x.fillStyle = '#03060c'; x.fillRect(0, 0, W, H);
      x.strokeStyle = col; x.globalAlpha = .1; x.lineWidth = 1; for (var gy = (t / 18) % 32; gy < H; gy += 32) { x.beginPath(); x.moveTo(0, gy); x.lineTo(W, gy); x.stroke(); }
      x.globalAlpha = 1; x.lineWidth = 3; x.textAlign = 'center'; x.shadowColor = col; x.shadowBlur = 16;
      art[SEC](e, t);
      x.shadowBlur = 0; x.font = '700 13px ui-monospace,monospace'; x.fillStyle = '#fff'; x.fillText(label + '  ' + Math.round(k * 100) + '%', cx, cy + 200);
      for (var i = 0; i < 24; i++) { x.fillStyle = i < k * 24 ? col : '#17223a'; x.fillRect(cx - 120 + i * 10, cy + 218, 7, 10); }
      if (k >= 1) return end(); requestAnimationFrame(draw);
    })();
  }
  // Toques: chispas donde se pulsa, e inclinación 3D de la tarjeta.
  function touchfx() {
    if (reduce) return;
    var SEL = '.tile,.cat,.bcard,.st-item,.stat,.btn,.cta,.fchips button,.tabbar a,.side a';
    document.addEventListener('pointerdown', function (e) {
      for (var i = 0; i < 12; i++) {
        var p = el('i', 'ev-spark'), a = i * .5236, d = 30 + Math.random() * 38; p.style.left = e.clientX + 'px'; p.style.top = e.clientY + 'px';
        p.style.setProperty('--x', (Math.cos(a) * d).toFixed(0) + 'px'); p.style.setProperty('--y', (Math.sin(a) * d).toFixed(0) + 'px'); p.style.setProperty('--r', (i * 30) + 'deg');
        document.body.append(p); setTimeout(p.remove.bind(p), 550);
      }
      var t = e.target.closest(SEL); if (!t || t.closest('.tabbar,.ev-rail')) return;
      var r = t.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width - .5, dy = (e.clientY - r.top) / r.height - .5;
      t.animate([{ transform: 'perspective(500px) rotateX(0) rotateY(0)' }, { transform: 'perspective(500px) rotateX(' + (-dy * 22) + 'deg) rotateY(' + (dx * 22) + 'deg) scale(.95)' }, { transform: 'perspective(500px) rotateX(0) rotateY(0)' }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
    }, { passive: true });
  }
  loader();
  function rail(main) {
    if (location.pathname.indexOf('/juegos') === 0) return;
    var tiles = main.querySelector('#tiles'); if (!tiles) return;
    var r = el('div', 'ev-rail'); r.setAttribute('aria-label', 'Destacados');
    function focus() { var mid = r.scrollLeft + r.clientWidth / 2; Array.prototype.forEach.call(r.children, function (c) { var d = (c.offsetLeft + c.offsetWidth / 2 - mid) / r.clientWidth; c.style.transform = 'rotateY(' + (-d * 42).toFixed(1) + 'deg) scale(' + Math.max(.74, 1.14 - Math.abs(d) * .6).toFixed(3) + ')'; c.style.opacity = Math.max(.45, 1 - Math.abs(d) * .7); }); }
    var i = 1, auto;
    var mo = new MutationObserver(function () {
      var items = tiles.querySelectorAll('a.tile'); if (!items.length || r.children.length) return;
      Array.prototype.slice.call(items, 0, 10).forEach(function (a) { var c = a.cloneNode(true); c.className = 'tile'; c.dataset.ev = 1; r.append(c); });
      tiles.before(r);
      var go = function (n) { var c = r.children[n]; if (c) r.scrollTo({ left: c.offsetLeft - (r.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' }); };
      setTimeout(function () { go(1); focus(); }, 60);
      if (!reduce) auto = setInterval(function () { i = (i + 1) % r.children.length; go(i); }, 1800);
      r.addEventListener('touchstart', function () { clearInterval(auto); }, { passive: true });
    });
    r.addEventListener('scroll', function () { requestAnimationFrame(focus); }, { passive: true });
    mo.observe(tiles, { childList: true });
  }
  function reveals(main) {
    if (reduce || !window.IntersectionObserver) return;
    var SEL = '.tile,.cat,.bcard,.perk,.st-item,.stat,.panel .card,.orders>*';
    var io = new IntersectionObserver(function (es) { es.forEach(function (x) { if (!x.isIntersecting) return; var t = x.target; io.unobserve(t); t.classList.add('ev-go'); setTimeout(function () { t.classList.remove('ev-in', 'ev-go'); }, 900); }); });
    var n = 0;
    function scan() { main.querySelectorAll(SEL).forEach(function (e) { if (e.dataset.ev) return; e.dataset.ev = 1; var left = n++ % 2; e.style.setProperty('--from', left ? '-70px' : '70px'); e.style.setProperty('--rot', left ? '-4deg' : '4deg'); e.style.transitionDelay = (n % 6) * 55 + 'ms'; e.classList.add('ev-in'); io.observe(e); }); }
    scan(); new MutationObserver(scan).observe(main, { childList: true, subtree: true });
  }
  function particles() {
    if (reduce) return;
    var c = el('canvas'); c.id = 'evo-fx'; document.body.append(c);
    var x = c.getContext('2d'), W, H, P = [], on = true;
    function size() { W = c.width = innerWidth; H = c.height = innerHeight; }
    size(); addEventListener('resize', size);
    for (var i = 0; i < 38; i++) P.push({ x: Math.random() * W, y: Math.random() * H, v: .3 + Math.random() * 1.4, l: 6 + Math.random() * 34 });
    (function draw() {
      if (!document.hidden) {
        x.clearRect(0, 0, W, H); x.strokeStyle = getComputedStyle(root).getPropertyValue('--acc'); x.lineWidth = 1.6;
        P.forEach(function (p) { x.globalAlpha = .12 + p.v * .16; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x + p.l, p.y); x.stroke(); p.x += p.v * 2.2; if (p.x > W) { p.x = -p.l; p.y = Math.random() * H; } });
      }
      requestAnimationFrame(draw);
    })();
  }
  function nav() {
    var bar = document.querySelector('.tabbar'); if (!bar) return;
    var on = bar.querySelector('a.on'), pill = el('i', 'ev-pill'); bar.prepend(pill);
    var links = Array.prototype.slice.call(bar.querySelectorAll('a')), to = links.indexOf(on), from = to;
    try { var p = sessionStorage.getItem('ev_pill'); if (p !== null) from = Number(p); sessionStorage.setItem('ev_pill', to); } catch (e) {}
    function at(i) { var a = links[i]; if (!a) { pill.style.display = 'none'; return; } pill.style.width = a.offsetWidth + 'px'; pill.style.transform = 'translateX(' + a.offsetLeft + 'px)'; }
    at(from); requestAnimationFrame(function () { requestAnimationFrame(function () { at(to); }); });
  }
  function swipe() {
    var i = TABS.indexOf(path); if (i < 0) return;
    var x0, y0, skip;
    addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; skip = !!e.target.closest('.ev-rail,#hero,.mq,.fchips,input,select,textarea,dialog,.st-veil,.tabbar'); }, { passive: true });
    addEventListener('touchend', function (e) { var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; if (skip || Math.abs(dx) < 90 || Math.abs(dy) > 60) return; var n = TABS[i + (dx < 0 ? 1 : -1)]; if (n) location.href = n; }, { passive: true });
  }
  document.addEventListener('DOMContentLoaded', function () {
    var main = document.querySelector('main'); if (!main) return;
    rail(main); reveals(main); particles(); nav(); swipe(); touchfx();
  });
})();
