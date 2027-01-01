// Juegos como selección de personaje. Solo presenta: lee las tarjetas que ya pinta juegos.js
// (respeta búsqueda y filtros) y enlaza al mismo destino. No toca pedidos ni pagos.
(function () {
  function start() {
    var tiles = document.getElementById('tiles'), main = document.querySelector('main');
    if (!tiles || !main || location.pathname.indexOf('/juegos') !== 0) return;
    var reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
    function el(t, c) { var e = document.createElement(t); if (c) e.className = c; return e; }
    var st = el('section', 'sel'), cv = el('canvas'), ring = el('div', 'sel-ring'), info = el('div', 'sel-info'),
      name = el('h2'), go = el('a', 'sel-go'), dots = el('div', 'sel-n');
    go.textContent = 'RECARGAR'; info.append(name, go); st.append(cv, ring, info, dots);
    main.insertBefore(st, main.querySelector('.search'));
    var cards = [], pos = 0, target = 0, cur = -1, drag = null, moved = 0;
    function build() {
      cards.forEach(function (c) { c.remove(); }); cards = [];
      tiles.querySelectorAll('a.tile').forEach(function (t) {
        var c = el('div', 'sel-card'), w = t.querySelector('.tw'); if (!w) return;
        c.append(w.cloneNode(true)); c.dataset.h = t.getAttribute('href');
        c.dataset.n = (t.querySelector('.nm') || t).textContent; ring.append(c); cards.push(c);
      });
      pos = target = 0; cur = -1; st.hidden = !cards.length;
    }
    function decode(txt) {
      var i = 0, g = '<>/#01X+=', id = name.dataset.id = String(Math.random());
      (function f() {
        if (name.dataset.id !== id) return;
        name.textContent = txt.slice(0, i) + txt.slice(i).replace(/\S/g, function () { return g[Math.random() * g.length | 0]; });
        if (i++ < txt.length) setTimeout(f, 22);
      })();
    }
    function place() {
      var n = cards.length; if (!n) return;
      cards.forEach(function (c, i) {
        var d = i - pos; d = ((d % n) + n + n / 2) % n - n / 2;
        var a = Math.abs(d);
        c.style.visibility = a > 2.6 ? 'hidden' : 'visible';
        c.style.transform = 'translateX(' + d * 118 + 'px) translateZ(' + -a * 150 + 'px) rotateY(' + -Math.max(-1, Math.min(1, d)) * 48 + 'deg)';
        c.style.opacity = Math.max(0, 1 - a * .34); c.style.zIndex = 50 - Math.round(a * 10);
        c.classList.toggle('on', a < .5);
      });
      var k = ((Math.round(pos) % n) + n) % n;
      if (k !== cur) { cur = k; decode(cards[k].dataset.n); go.href = cards[k].dataset.h; dots.textContent = (k + 1) + ' / ' + n; }
    }
    st.addEventListener('pointerdown', function (e) { if (e.target === go) return; drag = { x: e.clientX, p: pos, t: performance.now() }; moved = 0; st.setPointerCapture(e.pointerId); e.stopPropagation(); });
    st.addEventListener('pointermove', function (e) { if (!drag) return; moved = e.clientX - drag.x; pos = target = drag.p - moved / 118; });
    st.addEventListener('pointerup', function (e) {
      if (!drag) return; var v = moved / Math.max(1, performance.now() - drag.t);
      if (Math.abs(moved) < 8) { var r = st.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2; if (Math.abs(dx) < 80) { if (cards[cur]) location.href = cards[cur].dataset.h; } else target = Math.round(pos) + (dx > 0 ? 1 : -1); }
      else target = Math.round(pos - v * 2.2);
      drag = null;
    });
    // El gesto del carrusel no debe cambiar de sección.
    ['touchstart', 'touchend'].forEach(function (t) { st.addEventListener(t, function (e) { e.stopPropagation(); }, { passive: true }); });
    var x = cv.getContext('2d'), W, H, parts = [], col = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#ff7a1a';
    for (var i = 0; i < 60; i++) parts.push([Math.random(), Math.random(), .3 + Math.random()]);
    function draw(t) {
      if (!drag) pos += (target - pos) * .13;
      place();
      if (cv.clientWidth !== W) { W = cv.width = cv.clientWidth; H = cv.height = cv.clientHeight; }
      if (!reduce && W) {
        x.clearRect(0, 0, W, H); var cx = W / 2, fy = H * .68;
        x.strokeStyle = col; x.fillStyle = col;
        var beam = x.createLinearGradient(0, 0, 0, fy); beam.addColorStop(0, 'transparent'); beam.addColorStop(1, col);
        x.globalAlpha = .2; x.fillStyle = beam; x.beginPath(); x.moveTo(cx - 40, 0); x.lineTo(cx + 40, 0); x.lineTo(cx + 120, fy); x.lineTo(cx - 120, fy); x.fill();
        for (var r = 0; r < 3; r++) {
          x.globalAlpha = .8 - r * .22; x.lineWidth = 3 - r; x.setLineDash([30 + r * 14, 14]); x.lineDashOffset = (r % 2 ? 1 : -1) * t / (28 + r * 10);
          x.beginPath(); x.ellipse(cx, fy, 112 + r * 34, 24 + r * 9, 0, 0, 7); x.stroke();
        }
        x.setLineDash([]); x.fillStyle = col;
        parts.forEach(function (p) { var y = (p[1] - t / 9000 * p[2]) % 1; if (y < 0) y += 1; x.globalAlpha = y * .8; x.fillRect(p[0] * W, y * fy + 20, 2, 2 + p[2] * 6); });
        x.globalAlpha = 1;
      }
      requestAnimationFrame(draw);
    }
    new MutationObserver(build).observe(tiles, { childList: true }); build(); requestAnimationFrame(draw);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
