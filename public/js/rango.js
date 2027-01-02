// Resumen del rango en el perfil; el detalle vive en /rangos.
(function () {
  var side = document.querySelector('.acct .side'), who = side && side.querySelector('.who'); if (!who) return;
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
  NX.ready.then(function (o) {
    if (!o.session) return;
    NXApi('/api/rank', null, o.session.access_token).then(function (d) {
      var K = NXRank, i = K.index(d.exp), c = K.R[i], badge = el('a', 'rk-badge'), box = el('a', 'rk'), head = el('p'), left = el('strong', '', d.name), bar = el('div', 'rk-bar'), fill = el('i');
      side.style.setProperty('--m', c[3]); side.style.setProperty('--l', c[2]);
      badge.href = box.href = '/rangos'; badge.setAttribute('aria-label', 'Rango ' + d.name); badge.append(K.emblem(i));
      left.append(el('span', '', '›')); head.append(left, el('small', '', d.next_name ? 'Faltan ' + K.money(d.next_need - d.exp) + ' para ' + d.next_name : 'Rango máximo'));
      fill.style.width = d.next_name ? Math.max(3, (d.exp - d.need) / (d.next_need - d.need) * 100) + '%' : '100%'; bar.append(fill);
      box.append(head, bar);
      who.append(badge); who.classList.add('ranked'); who.after(box);
    }).catch(function () {});
  });
})();
