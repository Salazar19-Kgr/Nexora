// Pestañas de la cuenta: cada sección (data-sec) se muestra sola, según el # de la dirección.
(function () {
  var panel = document.querySelector('.panel[data-tabs]'); if (!panel) return;
  var defs = panel.getAttribute('data-tabs').split(',').map(function (x) { var p = x.split(':'); return { k: p[0], t: p[1] }; });
  var bar = document.createElement('div'); bar.className = 'atabs'; bar.setAttribute('role', 'tablist');
  defs.forEach(function (d) {
    var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.k = d.k; b.textContent = d.t;
    b.addEventListener('click', function () { go(d.k, true); }); bar.append(b);
  });
  var ph = panel.querySelector('.ph'); ph.after(bar);
  function go(k, push) {
    if (!defs.some(function (d) { return d.k === k; })) k = defs[0].k;
    Array.prototype.forEach.call(panel.querySelectorAll('[data-sec]'), function (el) { el.hidden = el.dataset.sec !== k; });
    Array.prototype.forEach.call(bar.children, function (b) { var on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    Array.prototype.forEach.call(document.querySelectorAll('.side nav a'), function (a) {
      var h = a.getAttribute('href') || ''; var p = h.split('#');
      if (p[0] === location.pathname) a.classList.toggle('on', (p[1] || defs[0].k) === k);
    });
    if (push) history.replaceState(null, '', location.pathname + (k === defs[0].k ? '' : '#' + k));
  }
  window.addEventListener('hashchange', function () { go(location.hash.slice(1)); });
  go(location.hash.slice(1));
})();
