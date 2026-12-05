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
  // Agrupa las categorías del proveedor en pocas, siempre iguales (así no salen "RPG / Fantasía" y "RPG / Fantasia" por separado).
  var ORDER = ['Battle Royale', 'MOBA', 'RPG', 'Estrategia', 'Sandbox / Social', 'Supervivencia'];
  function grp(c) {
    var t = String(c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!t) return '';
    if (/battle|shooter|disparo|tiro/.test(t)) return 'Battle Royale';
    if (/moba/.test(t)) return 'MOBA';
    if (/rpg|gacha|fantas|rol/.test(t)) return 'RPG';
    if (/estrateg|strateg/.test(t)) return 'Estrategia';
    if (/superviv/.test(t)) return 'Supervivencia';
    if (/sandbox|social|multijugador|casual/.test(t)) return 'Sandbox / Social';
    return String(c).trim();
  }
  function render() {
    var list = games.filter(function (g) { return (!cat || grp(g.category) === cat) && (!q || g.name.toLowerCase().includes(q)); });
    tiles.replaceChildren();
    if (!list.length) { var e = document.createElement('div'); e.className = 'empty'; e.textContent = 'No hay tarjetas que coincidan.'; tiles.append(e); return; }
    list.forEach(function (g) { tiles.append(tile(g)); });
  }
  function chips() {
    var set = []; games.forEach(function (g) { var k = grp(g.category); if (k && set.indexOf(k) < 0) set.push(k); });
    set.sort(function (a, b) { var x = ORDER.indexOf(a), y = ORDER.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.localeCompare(b); });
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
