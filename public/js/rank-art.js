// Escalera de rangos e insignias de minerales dibujadas en SVG (lingotes, cristales y gemas talladas).
(function () {
  // nombre, EXP, claro, base, oscuro, forma, símbolo
  var R = [['Aluminio', 0, '#f4f7fa', '#b9c3cc', '#4d5763', 'bar', 'Al'], ['Hierro', 50, '#c3cad4', '#6f7886', '#252b34', 'bar', 'Fe'], ['Cobre', 150, '#ffd7b8', '#d07a42', '#5a2a10', 'bar', 'Cu'], ['Bronce', 300, '#f6dca6', '#ac7f39', '#4a300c', 'bar', 'Br'],
    ['Plata', 600, '#ffffff', '#c3d0de', '#56667a', 'bar', 'Ag'], ['Oro', 1000, '#fff6bd', '#f2bc2c', '#7c4f00', 'bar', 'Au'], ['Platino', 1700, '#ffffff', '#b4dee9', '#346d7e', 'bar', 'Pt'], ['Titanio', 2700, '#dbe9f8', '#6d8db4', '#1c2d47', 'bar', 'Ti'],
    ['Cuarzo', 4000, '#ffffff', '#dfe9ea', '#6f8388', 'crystal'], ['Topacio', 6000, '#fff0c9', '#ff9d1f', '#7d3c00', 'pear'], ['Zafiro', 9000, '#cfe3ff', '#2f74f0', '#08205e', 'oval'], ['Esmeralda', 13000, '#ccffe8', '#12b878', '#023d2b', 'step'],
    ['Rubí', 19000, '#ffd3cf', '#e5322d', '#5c0605', 'cushion'], ['Diamante', 28000, '#ffffff', '#72dcff', '#0f5c8c', 'dia']];
  var uid = 0;
  function mix(a, b, t) { var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), o = 0; [16, 8, 0].forEach(function (s) { o |= Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t) << s; }); return '#' + (o + 16777216).toString(16).slice(1); }
  function poly(pts, fill, ex) { return '<polygon points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="' + fill + '" stroke="' + fill + '" stroke-width=".3" ' + (ex || '') + '/>'; }
  function spark(x, y, s, d) { return '<path class="rk-tw" style="animation-delay:' + d + 's" d="M' + x + ' ' + (y - s) + 'Q' + x + ' ' + y + ' ' + (x + s) + ' ' + y + 'Q' + x + ' ' + y + ' ' + x + ' ' + (y + s) + 'Q' + x + ' ' + y + ' ' + (x - s) + ' ' + y + 'Q' + x + ' ' + y + ' ' + x + ' ' + (y - s) + 'Z" fill="#fff"/>'; }
  // Color de una cara según hacia dónde mira; la luz viene de arriba a la izquierda.
  function tone(r, x, y, boost) { var v = (Math.cos(Math.atan2(y - 50, x - 50) + 2.2) + 1) / 2 + (boost || 0); v = Math.max(0, Math.min(1, v)); return v < .5 ? mix(r[4], r[3], v * 2) : mix(r[3], r[2], (v - .5) * 2); }
  function cut(r, out, k) {
    var n = out.length, inn = out.map(function (p) { return [50 + (p[0] - 50) * k, 50 + (p[1] - 50) * k]; }), h = '';
    for (var i = 0; i < n; i++) {
      var a = out[i], b = out[(i + 1) % n], c = inn[i], d = inn[(i + 1) % n], m = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2];
      h += poly([a, c, m], tone(r, a[0], a[1], i % 2 ? .18 : -.08)) + poly([a, m, b], tone(r, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, i % 2 ? -.18 : .22)) + poly([b, m, d], tone(r, b[0], b[1], i % 2 ? .05 : -.15));
    }
    h += poly(inn, r[3]);
    for (var j = 0; j < n; j++) h += poly([[50, 50], inn[j], inn[(j + 1) % n]], tone(r, inn[j][0], inn[j][1], j % 2 ? .3 : -.22), 'opacity=".75"');
    return h + poly([inn[n - 2], inn[n - 1], inn[0], [50, 48]], '#fff', 'opacity=".4"');
  }
  function ring(n, rx, ry, pw) { var o = []; for (var i = 0; i < n; i++) { var t = i / n * 6.2832 - 1.5708, c = Math.cos(t), s = Math.sin(t); o.push([50 + rx * Math.sign(c) * Math.pow(Math.abs(c), pw || 1), 50 + ry * Math.sign(s) * Math.pow(Math.abs(s), pw || 1)]); } return o; }
  function ingot(r, x, y, sym) {
    return poly([[x + 10, y], [x + 42, y], [x + 36, y + 9], [x + 4, y + 9]], mix(r[3], r[2], .75)) + poly([[x + 4, y + 9], [x + 36, y + 9], [x + 40, y + 24], [x, y + 24]], r[3]) +
      poly([[x + 42, y], [x + 36, y + 9], [x + 40, y + 24], [x + 47, y + 14]], r[4]) + poly([[x + 6, y + 11], [x + 35, y + 11], [x + 36, y + 13], [x + 5, y + 13]], r[2], 'opacity=".8"') +
      (sym ? '<text x="' + (x + 20) + '" y="' + (y + 21.5) + '" text-anchor="middle" font-family="ui-monospace,monospace" font-weight="800" font-size="10" fill="' + r[4] + '">' + sym + '</text>' : '');
  }
  function prism(r, x, base, w, h, tilt) {
    var top = base - h, k = w * .55, g = '<g transform="rotate(' + tilt + ' ' + x + ' ' + base + ')" opacity=".96">';
    return g + poly([[x - w, base], [x - w, top + k], [x - w * .3, top + k * 1.35], [x - w * .3, base + 4]], mix(r[3], r[2], .65)) + poly([[x - w * .3, base + 4], [x - w * .3, top + k * 1.35], [x + w * .5, top + k * 1.2], [x + w * .5, base + 3]], r[3]) +
      poly([[x + w * .5, base + 3], [x + w * .5, top + k * 1.2], [x + w, top + k], [x + w, base]], r[4]) + poly([[x - w, top + k], [x, top], [x - w * .3, top + k * 1.35]], '#fff') + poly([[x - w * .3, top + k * 1.35], [x, top], [x + w * .5, top + k * 1.2]], mix(r[3], r[2], .8)) + poly([[x + w * .5, top + k * 1.2], [x, top], [x + w, top + k]], mix(r[3], r[4], .5)) + '</g>';
  }
  function body(r) {
    if (r[5] === 'bar') return ingot(r, 26, 27) + ingot(r, 5, 50, r[6]) + ingot(r, 48, 50);
    if (r[5] === 'crystal') return prism(r, 31, 76, 9, 38, -26) + prism(r, 70, 76, 9, 42, 24) + prism(r, 50, 78, 13, 66, -2) + prism(r, 39, 80, 7, 28, -12) + prism(r, 63, 80, 7, 24, 14) + '<path d="M18 78l14-6 18 5 19-5 14 7-12 9H30z" fill="' + r[4] + '"/>';
    if (r[5] === 'pear') return cut(r, [[50, 10], [61, 28], [73, 47], [76, 64], [66, 80], [50, 86], [34, 80], [24, 64], [27, 47], [39, 28]], .56);
    if (r[5] === 'oval') return cut(r, ring(12, 29, 38), .56);
    if (r[5] === 'cushion') return cut(r, ring(12, 35, 34, .62), .55);
    if (r[5] === 'step') {
      var h = '';
      [1, .76, .52].forEach(function (k, lv) {
        var o = [[35, 13], [65, 13], [80, 28], [80, 72], [65, 87], [35, 87], [20, 72], [20, 28]].map(function (p) { return [50 + (p[0] - 50) * k, 50 + (p[1] - 50) * k]; });
        o.forEach(function (p, i) { var q = o[(i + 1) % 8]; h += poly([p, q, [50, 50]], tone(r, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, lv % 2 ? -.25 : .12)); });
      });
      return h + poly([[38, 39], [56, 33], [41, 55]], '#fff', 'opacity=".4"');
    }
    var t = [[30, 24], [43, 24], [57, 24], [70, 24]], g = [[12, 42], [31, 42], [50, 42], [69, 42], [88, 42]], o = [50, 88], S = [r[2], r[3], mix(r[3], r[2], .6), r[4], mix(r[3], r[4], .4)];
    return poly([g[0], t[0], g[1]], S[1]) + poly([t[0], t[1], g[1]], S[0]) + poly([t[1], g[2], g[1]], S[2]) + poly([t[1], t[2], g[2]], '#fff') + poly([t[2], g[3], g[2]], S[2]) + poly([t[2], t[3], g[3]], S[1]) + poly([t[3], g[4], g[3]], S[4]) +
      poly([g[0], g[1], o], S[1]) + poly([g[1], g[2], o], S[0]) + poly([g[2], g[3], o], S[4]) + poly([g[3], g[4], o], S[3]);
  }
  window.NXRank = {
    R: R,
    money: function (n) { return '$' + (n / 10).toFixed(2); },
    index: function (exp) { var i = 0; while (i < R.length - 1 && exp >= R[i + 1][1]) i++; return i; },
    emblem: function (i) {
      var r = R[i], g = 'rk' + (uid++), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'rk-em');
      s.innerHTML = '<defs><radialGradient id="' + g + '"><stop offset="0" stop-color="' + r[3] + '" stop-opacity=".65"/><stop offset="1" stop-color="' + r[3] + '" stop-opacity="0"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#' + g + ')"/><ellipse cx="50" cy="90" rx="30" ry="5" fill="#000" opacity=".45"/>' +
        body(r) + spark(22, 22, 7, 0) + spark(80, 34, 5, .7) + (i > 7 ? spark(70, 12, 4, 1.3) + spark(16, 66, 4, 1.9) : '');
      return s;
    }
  };
})();
