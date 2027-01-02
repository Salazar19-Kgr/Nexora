// Resumen del rango en el perfil; el detalle vive en /rangos.
(function () {
  var side = document.querySelector('.acct .side'), who = side && side.querySelector('.who'); if (!who) return;
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
  NX.ready.then(function (o) {
    if (!o.session) return;
    NXApi('/api/rank', null, o.session.access_token).then(function (d) {
      var K = NXRank, i = K.index(d.exp), c = K.R[i], nx = K.R[i + 1], box = el('a', 'rk'), top = el('div', 'rk-top'), t = el('div'), bar = el('div', 'rk-bar'), fill = el('i');
      box.href = '/rangos'; box.style.setProperty('--m', c[3]); box.style.setProperty('--l', c[2]);
      t.append(el('small', '', 'TU RANGO'), el('strong', '', d.name), el('small', '', K.money(d.exp) + ' recargados · ' + d.exp + ' EXP'));
      top.append(K.emblem(i), t);
      fill.style.width = d.next_name ? Math.max(3, (d.exp - d.need) / (d.next_need - d.need) * 100) + '%' : '100%'; bar.append(fill);
      box.append(top, bar, el('small', 'rk-note', d.next_name ? 'Recarga ' + K.money(d.next_need - d.exp) + ' más para subir a ' + (nx ? nx[0] : d.next_name) + '.' : 'Alcanzaste el rango máximo.'), el('span', 'rk-all', 'Ver todos los rangos ›'));
      who.after(box);
    }).catch(function () {});
  });
})();
