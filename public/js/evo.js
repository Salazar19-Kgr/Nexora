// Evolución de Nexora: capa de animación. Solo añade; no cambia compras, sesión ni datos.
(function () {
  var root = document.documentElement, path = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  if (path === '/admin') return;
  var SEC = { '/juegos': 'juegos', '/juego': 'juegos', '/giftcards': 'gift', '/steam': 'steam', '/cuenta': 'cuenta', '/ajustes': 'cuenta', '/pedidos': 'cuenta' }[path] || 'inicio';
  var TABS = ['/', '/juegos', '/giftcards', '/steam', '/cuenta'], ORDER = { inicio: 0, juegos: 1, gift: 2, steam: 3, cuenta: 4 };
  root.dataset.sec = SEC;
  try { var prev = sessionStorage.getItem('ev_i'); if (prev !== null && ORDER[SEC] < Number(prev)) root.dataset.dir = 'back'; sessionStorage.setItem('ev_i', ORDER[SEC]); } catch (e) {}
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var TXT = { inicio: ['Entra al juego', 'Recarga sin límites'], juegos: ['Elige tu arena', 'Recarga y domina'], gift: ['Abre tu premio', 'Regala diversión'], steam: ['Tu sala de juegos', 'Regalos Steam'], cuenta: ['Perfil de jugador', 'Sube de nivel'] };
  function el(t, c) { var e = document.createElement(t); if (c) e.className = c; return e; }

  function band(main) {
    var t = TXT[SEC]; if (!t) return;
    var b = el('div', 'ev-band'); b.setAttribute('aria-hidden', 'true');
    ['a', 'b'].forEach(function (c, i) { var d = el('div', c); d.textContent = new Array(9).join(t[i] + ' • '); var w = el('p'); w.append(d); b.append(w); });
    main.prepend(b);
  }
  function rail(main) {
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
    band(main); rail(main); reveals(main); particles(); nav(); swipe();
  });
})();
