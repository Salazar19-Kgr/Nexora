// Rango de mineral y EXP en el perfil.
(function () {
  var side = document.querySelector('.acct .side'), who = side && side.querySelector('.who'); if (!who) return;
  var COL = ['#9aa0a6', '#d98b52', '#8e99a8', '#dfe6ee', '#f2c14e', '#a9d6e5', '#f3f0e6', '#ffa62b', '#3b82f6', '#2ecc8f', '#ef4444', '#7fe8ff'];
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
  function gem(c) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 48 48'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path d="M14 6h20l10 13-20 25L4 19z" fill="' + c + '"/><path d="M14 6l-2 13H4zM34 6l2 13h8zM12 19h24L24 44z" fill="#fff" opacity=".22"/><path d="M14 6h20l2 13H12z" fill="#fff" opacity=".38"/>';
    return s;
  }
  NX.ready.then(function (o) {
    if (!o.session) return;
    var tk = o.session.access_token, box = el('div', 'rk'), msg = el('p', 'rk-msg');
    function paint(r) {
      var c = COL[Math.min(r.step, COL.length - 1)], top = el('div', 'rk-top'), t = el('div'), bar = el('div', 'rk-bar'), fill = el('i');
      box.style.setProperty('--m', c);
      t.append(el('strong', '', r.name), el('small', '', r.next_name ? r.exp + ' / ' + r.next_need + ' EXP · siguiente: ' + r.next_name : r.exp + ' EXP · rango máximo'));
      top.append(gem(c), t);
      fill.style.width = (r.next_name ? Math.max(3, (r.exp - r.need) / (r.next_need - r.need) * 100) : 100) + '%'; bar.append(fill);
      box.replaceChildren(top, bar, el('small', 'rk-note', 'Ganas 10 EXP por cada $1 en pedidos completados. Cada rango trae un cofre sorpresa.'));
      if (r.chests > 0) {
        var b = el('button', 'rk-chest', r.chests > 1 ? 'Abrir ' + r.chests + ' cofres' : 'Abrir cofre sorpresa'); b.type = 'button';
        b.addEventListener('click', function () {
          b.disabled = true;
          NXApi('/api/rank/claim', { method: 'POST' }, tk).then(function (d) {
            msg.textContent = d.coins ? '¡Ganaste ' + d.coins + ' NexoCoins!' : 'Ese cofre ya estaba abierto.';
            var n = document.getElementById('coins'); if (n && d.coins) n.textContent = Number(n.textContent || 0) + d.coins;
            b.remove();
          }).catch(function (e) { msg.textContent = e.message; b.disabled = false; });
        });
        box.append(b);
      }
      box.append(msg);
    }
    NXApi('/api/rank', null, tk).then(function (r) { paint(r); who.after(box); }).catch(function () {});
  });
})();
