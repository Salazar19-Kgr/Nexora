/* NEXORA · gráfica de trading para el Resumen del admin.
   Cada pedido pagado es una "operación": su monto es el precio.
   Vela = primer pedido (apertura), más grande (máximo), más pequeño (mínimo) y último (cierre) del periodo.
   Barras de abajo = ingresos del periodo (el "volumen"). Líneas: Bollinger (20,2) y media móvil (7) del cierre. */
(function () {
  'use strict';
  var TF = [['1H', 3600e3], ['4H', 4 * 3600e3], ['1D', 86400e3], ['1W', 7 * 86400e3]];
  var UP = '#18e06f', DN = '#ff5468', GRID = 'rgba(160,200,175,.12)', TXT = '#8fa89a';

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function usd(n) { return '$' + Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  // El periodo se corta en hora de Venezuela (UTC-4), para que "1D" coincida con tu día.
  var OFF = -4 * 3600e3;
  function bucketOf(t, size) { return Math.floor((t + OFF) / size) * size - OFF; }
  function fmtT(t, size) {
    var d = new Date(t + OFF), p = function (n) { return (n < 10 ? '0' : '') + n; };
    var s = p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1);
    return size < 86400e3 ? s + ' ' + p(d.getUTCHours()) + ':00' : s;
  }
  function candles(orders, size) {
    var m = new Map();
    orders.forEach(function (o) {
      var k = bucketOf(o.t, size), c = m.get(k);
      if (!c) { c = { t: k, o: o.a, h: o.a, l: o.a, c: o.a, v: 0, n: 0 }; m.set(k, c); }
      if (o.a > c.h) c.h = o.a; if (o.a < c.l) c.l = o.a; c.c = o.a; c.v += o.a; c.n++;
    });
    return Array.from(m.values()).sort(function (a, b) { return a.t - b.t; });
  }
  function sma(arr, n, i) { if (i < n - 1) return null; var s = 0; for (var k = i - n + 1; k <= i; k++) s += arr[k].c; return s / n; }
  function boll(arr, n, i) {
    if (i < n - 1) return null; var mid = sma(arr, n, i), v = 0;
    for (var k = i - n + 1; k <= i; k++) v += Math.pow(arr[k].c - mid, 2);
    var sd = Math.sqrt(v / n); return { up: mid + 2 * sd, mid: mid, dn: mid - 2 * sd };
  }

  function chart(orders, opts) {
    opts = opts || {};
    var st = { tf: 2, boll: true, ma: true, vol: true, view: 48, off: 0, cur: -1 };
    var card = el('div', 'card spot rise trade');
    var head = el('div', 'tr-head');
    var ttl = el('div', 'tr-ttl'); ttl.append(el('h3', null, 'Ventas · gráfica de operaciones'));
    var total = el('div', 'tr-total'); ttl.append(total);
    var tfs = el('div', 'tr-tf');
    TF.forEach(function (x, i) { var b = el('button', null, x[0]); b.type = 'button'; b.addEventListener('click', function () { st.tf = i; st.off = 0; st.cur = -1; draw(); }); tfs.append(b); });
    head.append(ttl, tfs);
    var tools = el('div', 'tr-tools');
    [['boll', 'BOLL (20,2)'], ['ma', 'MA 7'], ['vol', 'Ingresos']].forEach(function (x) {
      var b = el('button', 'on', x[1]); b.type = 'button';
      b.addEventListener('click', function () { st[x[0]] = !st[x[0]]; b.classList.toggle('on', st[x[0]]); draw(); }); tools.append(b);
    });
    var zo = el('button', null, '−'), zi = el('button', null, '+'), live = el('button', null, '⟳ Hoy');
    [zo, zi, live].forEach(function (b) { b.type = 'button'; });
    zo.setAttribute('aria-label', 'Ver más velas'); zi.setAttribute('aria-label', 'Ver menos velas');
    zo.addEventListener('click', function () { st.view = Math.min(200, Math.round(st.view * 1.5)); draw(); });
    zi.addEventListener('click', function () { st.view = Math.max(8, Math.round(st.view / 1.5)); draw(); });
    live.addEventListener('click', function () { st.off = 0; st.cur = -1; draw(); });
    tools.append(zo, zi, live);
    var info = el('div', 'tr-info');
    var wrap = el('div', 'tr-wrap'), cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Gráfica de velas de las ventas');
    wrap.append(cv);
    var foot = el('p', 'tr-foot', 'Cada vela resume los pedidos del periodo: apertura = primero, cierre = último, mecha = el más grande y el más pequeño. Las barras son lo que ingresó. Arrastra para moverte.');
    card.append(head, tools, info, wrap, foot);

    var data = [], geo = null;
    function draw() {
      Array.prototype.forEach.call(tfs.children, function (b, i) { b.classList.toggle('on', i === st.tf); });
      var size = TF[st.tf][1];
      data = candles(orders, size);
      var sum = orders.reduce(function (a, o) { return a + o.a; }, 0);
      total.textContent = usd(sum) + ' · ' + orders.length + (orders.length === 1 ? ' pedido' : ' pedidos');
      var dpr = Math.min(window.devicePixelRatio || 1, 3), W = wrap.clientWidth || 320, H = Math.max(260, Math.min(380, Math.round(W * 0.62)));
      cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
      var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      if (!data.length) {
        g.fillStyle = TXT; g.font = '14px system-ui,sans-serif'; g.textAlign = 'center';
        g.fillText('Aún no hay ventas que graficar.', W / 2, H / 2); info.textContent = ''; geo = null; return;
      }
      var padR = 52, padT = 10, padB = 22, volH = st.vol ? Math.round(H * 0.2) : 0, plotH = H - padT - padB - volH - (st.vol ? 6 : 0), plotW = W - padR;
      var n = Math.min(st.view, data.length), end = data.length - Math.max(0, Math.min(st.off, data.length - n)), start = end - n;
      var vis = data.slice(start, end), bw = plotW / n;
      var lo = Infinity, hi = -Infinity, vmax = 0;
      vis.forEach(function (c, k) {
        var i = start + k; lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); vmax = Math.max(vmax, c.v);
        if (st.boll) { var b = boll(data, 20, i); if (b) { lo = Math.min(lo, b.dn); hi = Math.max(hi, b.up); } }
      });
      if (hi === lo) { hi += 1; lo = Math.max(0, lo - 1); }
      var pad = (hi - lo) * 0.08; hi += pad; lo = Math.max(0, lo - pad);
      var Y = function (v) { return padT + (hi - v) / (hi - lo) * plotH; };
      var X = function (k) { return k * bw + bw / 2; };
      g.font = '11px system-ui,sans-serif'; g.textBaseline = 'middle';
      // cuadrícula + eje de precio
      for (var gi = 0; gi <= 4; gi++) {
        var val = lo + (hi - lo) * gi / 4, y = Y(val);
        g.strokeStyle = GRID; g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(0, y); g.lineTo(plotW, y); g.stroke(); g.setLineDash([]);
        g.fillStyle = TXT; g.textAlign = 'left'; g.fillText(val.toFixed(val >= 100 ? 0 : 2), plotW + 6, y);
      }
      // etiquetas de tiempo
      g.textAlign = 'center'; g.textBaseline = 'alphabetic'; var step = Math.max(1, Math.round(n / Math.max(2, Math.floor(plotW / 64))));
      for (var k = 0; k < n; k += step) { g.fillStyle = TXT; g.fillText(fmtT(vis[k].t, size), X(k), H - 5); }
      // volumen (ingresos)
      if (st.vol) {
        var vy = H - padB - volH;
        vis.forEach(function (c, k) {
          var h2 = vmax ? c.v / vmax * volH : 0, up = c.c >= c.o;
          g.fillStyle = up ? 'rgba(24,224,111,.35)' : 'rgba(255,84,104,.35)';
          g.fillRect(X(k) - bw * 0.35, vy + volH - h2, bw * 0.7, h2);
        });
      }
      g.save(); g.beginPath(); g.rect(0, padT, plotW, plotH); g.clip();
      // bandas de Bollinger
      function line(fn, color, w) {
        g.beginPath(); var on = false; g.strokeStyle = color; g.lineWidth = w || 1.2;
        vis.forEach(function (c, k) { var v = fn(start + k); if (v == null) { on = false; return; } var x = X(k), y = Y(v); if (!on) { g.moveTo(x, y); on = true; } else g.lineTo(x, y); });
        g.stroke();
      }
      if (st.boll) {
        g.beginPath(); var first = true, ups = [], dns = [];
        vis.forEach(function (c, k) { var b = boll(data, 20, start + k); if (b) { ups.push([X(k), Y(b.up)]); dns.push([X(k), Y(b.dn)]); } });
        if (ups.length > 1) {
          g.fillStyle = 'rgba(120,160,255,.07)'; g.beginPath(); ups.forEach(function (p, i) { i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); });
          for (var d = dns.length - 1; d >= 0; d--) g.lineTo(dns[d][0], dns[d][1]); g.closePath(); g.fill();
        }
        line(function (i) { var b = boll(data, 20, i); return b && b.up; }, '#f5b50a', 1.1);
        line(function (i) { var b = boll(data, 20, i); return b && b.mid; }, '#b48cff', 1.1);
        line(function (i) { var b = boll(data, 20, i); return b && b.dn; }, '#4aa8ff', 1.1);
      }
      if (st.ma) line(function (i) { return sma(data, 7, i); }, '#ffffff', 1.3);
      // velas
      vis.forEach(function (c, k) {
        var up = c.c >= c.o, col = up ? UP : DN, x = X(k), w = Math.max(2, bw * 0.62);
        g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(x, Y(c.h)); g.lineTo(x, Y(c.l)); g.stroke();
        var yo = Y(c.o), yc = Y(c.c), top = Math.min(yo, yc), bh = Math.max(1.5, Math.abs(yo - yc));
        g.fillRect(x - w / 2, top, w, bh);
      });
      g.restore();
      // precio actual
      var last = data[data.length - 1], ly = Y(last.c);
      if (end === data.length && ly >= padT && ly <= padT + plotH) {
        var lc = last.c >= last.o ? UP : DN;
        g.strokeStyle = lc; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(0, ly); g.lineTo(plotW, ly); g.stroke(); g.setLineDash([]);
        g.fillStyle = lc; g.fillRect(plotW + 1, ly - 9, padR - 2, 18); g.fillStyle = '#04100a'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(last.c.toFixed(last.c >= 100 ? 0 : 2), plotW + 5, ly);
      }
      geo = { start: start, n: n, bw: bw, plotW: plotW, padT: padT, plotH: plotH, W: W, H: H, X: X, Y: Y, vis: vis };
      // cursor
      var ci = st.cur >= 0 && st.cur < n ? st.cur : n - 1;
      if (st.cur >= 0 && st.cur < n) {
        var cx = X(st.cur); g.strokeStyle = 'rgba(255,255,255,.35)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(cx, padT); g.lineTo(cx, padT + plotH); g.stroke(); g.setLineDash([]);
      }
      var c0 = vis[ci], up0 = c0.c >= c0.o, chg = c0.o ? (c0.c - c0.o) / c0.o * 100 : 0;
      info.replaceChildren();
      function kv(k2, v2, cls) { var s = el('span'); s.append(el('em', null, k2 + ' '), el('b', cls || null, v2)); return s; }
      var cl = up0 ? 'up' : 'dn';
      info.append(el('span', 'tr-t', fmtT(c0.t, size)), kv('Apertura', usd(c0.o), cl), kv('Máx', usd(c0.h), cl), kv('Mín', usd(c0.l), cl), kv('Cierre', usd(c0.c), cl),
        kv('Cambio', (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%', cl), kv('Ingresó', usd(c0.v)), kv('Pedidos', String(c0.n)));
    }
    // interacción: cruz al tocar, arrastrar para moverse
    var drag = null;
    function idx(e) { if (!geo) return -1; var r = cv.getBoundingClientRect(), x = e.clientX - r.left, k = Math.floor(x / geo.bw); return k >= 0 && k < geo.n ? k : -1; }
    cv.style.touchAction = 'pan-y';
    cv.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, off: st.off, moved: false }; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* nada */ } });
    cv.addEventListener('pointermove', function (e) {
      if (drag && geo) {
        var dk = Math.round((e.clientX - drag.x) / geo.bw);
        if (Math.abs(e.clientX - drag.x) > 6) drag.moved = true;
        if (drag.moved) { st.off = Math.max(0, Math.min(Math.max(0, data.length - geo.n), drag.off + dk)); }
      }
      var k = idx(e); if (k !== st.cur || (drag && drag.moved)) { st.cur = k; draw(); }
    });
    cv.addEventListener('pointerup', function () { drag = null; });
    cv.addEventListener('pointerleave', function () { if (!drag) { st.cur = -1; draw(); } });
    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function () { if (card.isConnected) draw(); }) : null;
    if (ro) ro.observe(wrap);
    setTimeout(draw, 0);
    return card;
  }
  window.NXTrade = { chart: chart };
})();
