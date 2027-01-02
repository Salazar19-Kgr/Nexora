// Apartado de rangos: fondo animado, rango actual y la escalera completa.
(function () {
  var K = window.NXRank, root = document.getElementById('rg'), cv = document.getElementById('rg-bg'); if (!K || !root) return;
  var reduce = matchMedia('(prefers-reduced-motion:reduce)').matches, color = '#72dcff';
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
  function paint(d) {
    var exp = d ? d.exp : 0, cur = d ? K.index(exp) : -1, i = Math.max(cur, 0), c = K.R[i], nx = K.R[i + 1];
    color = c[3]; root.style.setProperty('--m', c[3]); root.style.setProperty('--l', c[2]);
    var hero = el('section', 'rg-hero'), stage = el('div', 'rg-stage'), bar = el('div', 'rk-bar'), fill = el('i');
    stage.append(el('i', 'rg-rays'), el('i', 'rg-orb'), el('i', 'rg-orb two'), K.emblem(i));
    fill.style.width = !d ? '0%' : nx ? Math.max(3, (exp - c[1]) / (nx[1] - c[1]) * 100) + '%' : '100%'; bar.append(fill);
    hero.append(stage, el('small', '', d ? 'TU RANGO' : 'EMPIEZAS EN'), el('h1', '', d ? d.name : c[0]), el('p', '', d ? K.money(exp) + ' recargados · ' + exp + ' EXP' : 'Inicia sesión para ver tu progreso.'), bar,
      el('p', 'rg-next', d && d.next_name ? 'Te faltan ' + K.money(d.next_need - exp) + ' para ' + d.next_name : 'Ganas 10 EXP por cada $1 en pedidos completados.'));
    var list = el('div', 'rg-list');
    K.R.forEach(function (r, k) {
      var it = el('article', 'rg-it' + (k === cur ? ' on' : k > cur ? ' no' : '')), tx = el('div'), gift = el('span', 'rg-gift');
      it.style.setProperty('--m', r[3]); it.style.setProperty('--l', r[2]);
      gift.append(el('b', '', '?'), document.createTextNode('Recompensa sorpresa · pronto'));
      tx.append(el('h2', '', r[0]), el('p', '', 'Desde ' + K.money(r[1]) + ' recargados'), el('em', '', k === cur ? 'Tu rango actual' : k < cur ? 'Conseguido' : 'Bloqueado'), gift);
      it.append(K.emblem(k), tx); list.append(it);
    });
    root.replaceChildren(hero, el('h3', '', 'Todos los rangos'), list, el('p', 'rg-more', 'Después de Diamante siguen Diamante II, III y más.'));
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('in', e.isIntersecting); }); }, { threshold: .15 });
    Array.prototype.forEach.call(list.children, function (n) { io.observe(n); });
  }
  (function background() {
    if (!cv || reduce) return;
    var x = cv.getContext('2d'), W, H, P = [], last = 0;
    function size() { W = cv.width = innerWidth; H = cv.height = innerHeight; }
    size(); addEventListener('resize', size);
    for (var i = 0; i < 26; i++) P.push({ x: Math.random(), y: Math.random(), s: 3 + Math.random() * 11, v: .2 + Math.random() * .8, a: Math.random() * 6 });
    (function draw(t) {
      requestAnimationFrame(draw);
      if (document.hidden || t - last < 33) return; last = t; x.clearRect(0, 0, W, H);
      P.forEach(function (p) {
        p.y -= p.v * .0022; p.a += p.v * .025; if (p.y < -.05) { p.y = 1.05; p.x = Math.random(); }
        var w = Math.abs(Math.cos(p.a)) * p.s * .7 + 1;
        x.save(); x.translate(p.x * W, p.y * H); x.rotate(Math.sin(p.a * .6) * .5); x.globalAlpha = .12 + p.v * .3;
        x.fillStyle = color; x.beginPath(); x.moveTo(0, -p.s); x.lineTo(w, 0); x.lineTo(0, p.s); x.lineTo(-w, 0); x.fill();
        x.fillStyle = '#fff'; x.globalAlpha *= .6; x.beginPath(); x.moveTo(0, -p.s); x.lineTo(w, 0); x.lineTo(0, 0); x.fill(); x.restore();
      });
    })(0);
  })();
  NX.ready.then(function (o) {
    if (!o.session) return paint(null);
    NXApi('/api/rank', null, o.session.access_token).then(paint).catch(function () { paint(null); });
  });
})();
