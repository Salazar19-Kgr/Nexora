(function () {
  var $ = function (s) { return document.querySelector(s); };
  var tiles = $('#tiles'), cats = $('#cats'), games = [], cat = '', q = '';
  function tile(g) {
    var a = document.createElement('a'); a.className = 'tile'; a.href = '/juego?g=' + encodeURIComponent(g.slug);
    var wrap = document.createElement('div'); wrap.className = 'tw'; wrap.append(NXArt.logo(g));
    // Solo se muestran etiquetas con datos reales (descuento activo / ventas completadas).
    if (g.discount_pct > 0) { var box = document.createElement('div'); box.className = 'bdg'; var d = document.createElement('span'); d.className = 'b-off'; d.textContent = '-' + g.discount_pct + '%'; box.append(d); wrap.append(box); }
    var nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = g.name;
    a.append(wrap, nm);
    if (g.sold > 0) { var s = document.createElement('div'); s.className = 'sold'; s.textContent = g.sold.toLocaleString('es-VE') + '+ vendidas'; a.append(s); }
    return a;
  }
  function render() {
    var list = games.filter(function (g) { return (!cat || g.category === cat) && (!q || g.name.toLowerCase().includes(q)); });
    tiles.replaceChildren();
    if (!list.length) { var e = document.createElement('div'); e.className = 'empty'; e.textContent = 'No hay tarjetas que coincidan.'; tiles.append(e); return; }
    list.forEach(function (g) { tiles.append(tile(g)); });
  }
  function chips() {
    var set = []; games.forEach(function (g) { if (g.category && set.indexOf(g.category) < 0) set.push(g.category); });
    cats.replaceChildren();
    if (set.length < 2) return;
    ['Todos'].concat(set).forEach(function (c, i) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = c; if (!i) b.className = 'on';
      b.addEventListener('click', function () { cat = i ? c : ''; Array.prototype.forEach.call(cats.children, function (x) { x.classList.toggle('on', x === b); }); render(); });
      cats.append(b);
    });
  }
  $('#q').addEventListener('input', function (e) { q = e.target.value.trim().toLowerCase(); render(); });
  NXApi('/api/games?kind=giftcard').then(function (d) { games = d; chips(); if (!d.length) { tiles.replaceChildren(); var e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Muy pronto: estamos preparando las gift cards.'; tiles.append(e); return; } render(); })
    .catch(function () { tiles.replaceChildren(); var e = document.createElement('div'); e.className = 'empty'; e.textContent = 'No se pudo cargar las gift cards. Intenta de nuevo en unos minutos.'; tiles.append(e); });
})();
