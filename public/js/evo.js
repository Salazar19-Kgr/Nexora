// Capa visual: solo fondo animado, color por sección. La barra inferior es la original de la web.
// Sin pantallas de carga, carruseles ni animaciones de entrada.
(function () {
  var root = document.documentElement, path = location.pathname.replace(/\.html$/, '');
  var SEC = /^\/(juegos|juego|pago)$/.test(path) ? 'juegos' : path === '/giftcards' ? 'gift' : path === '/steam' ? 'steam' : /^\/(cuenta|rangos|ajustes|pedidos|login|registro)$/.test(path) ? 'cuenta' : 'inicio';
  root.dataset.sec = SEC;
  var reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  function el(t) { return document.createElement(t); }
  function particles() {
    if (reduce) return;
    var c = el('canvas'); c.id = 'evo-fx'; document.body.append(c);
    var x = c.getContext('2d'), W, H, P = [], col, last = 0;
    function size() { W = c.width = innerWidth; H = c.height = innerHeight; col = getComputedStyle(root).getPropertyValue('--acc').trim() || '#3b9dff'; }
    size(); addEventListener('resize', size);
    for (var i = 0; i < 22; i++) P.push({ x: Math.random() * W, y: Math.random() * H, v: .3 + Math.random() * 1.4, l: 6 + Math.random() * 34 });
    // 30 cuadros por segundo: mismo efecto con la mitad de trabajo.
    (function draw(t) {
      requestAnimationFrame(draw);
      if (document.hidden || t - last < 32) return;
      last = t; x.clearRect(0, 0, W, H); x.strokeStyle = col; x.lineWidth = 1.6;
      P.forEach(function (p) { x.globalAlpha = .12 + p.v * .16; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x + p.l, p.y); x.stroke(); p.x += p.v * 4.4; if (p.x > W) { p.x = -p.l; p.y = Math.random() * H; } });
    })(0);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', particles); else particles();
})();
