// Apartados de la cuenta. En el teléfono cada cosa se muestra sola: menú, perfil, recompensas, pedidos, configuración y soporte.
(function () {
  var panel = document.querySelector('.acct .panel'); if (!panel) return;
  var path = location.pathname.replace(/\.html$/, '').replace(/\/+$/, '');
  var VIEWS = {
    '/cuenta': { def: 'menu', t: { menu: ['Mi perfil', 'Tu espacio en NEXORA'], resumen: ['Mi perfil', 'Tu saldo y tu actividad'], billetera: ['Billetera de Saldo', 'Recarga y revisa tu saldo'], recompensas: ['Recompensas', 'Códigos y ruleta de premios'] } },
    '/ajustes': { def: 'perfil', t: { perfil: ['Configuración', 'Tus datos y tu seguridad'], seguridad: ['Configuración', 'Tus datos y tu seguridad'], soporte: ['Soporte', 'Estamos para ayudarte'] } },
    '/pedidos': { def: 'pedidos', t: {} }
  };
  var V = VIEWS[path]; if (!V) return;
  var back = document.createElement('a'); back.className = 'aback'; back.href = '/cuenta'; back.textContent = '‹ Mi cuenta'; panel.prepend(back);
  var bar = null;
  if (path === '/ajustes') {
    bar = document.createElement('div'); bar.className = 'atabs'; bar.setAttribute('role', 'tablist');
    [['perfil', 'Perfil'], ['seguridad', 'Seguridad']].forEach(function (d) {
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.k = d[0]; b.textContent = d[1];
      b.addEventListener('click', function () { history.replaceState(null, '', path + '#' + d[0]); go(); }); bar.append(b);
    });
    panel.querySelector('.ph').after(bar);
  }
  function go() {
    var k = location.hash.slice(1);
    if (k === 'saldo') k = 'billetera';
    if (k === 'pedidos') k = 'resumen';
    if (!V.t[k]) k = V.def;
    var sec = k === 'menu' ? 'resumen' : k;
    document.body.dataset.view = k;
    Array.prototype.forEach.call(panel.querySelectorAll('[data-sec]'), function (el) { el.hidden = el.dataset.sec !== sec; });
    var tx = V.t[k];
    if (tx) { panel.querySelector('.ph h1').textContent = tx[0]; panel.querySelector('.ph p').textContent = tx[1]; }
    if (bar) { bar.hidden = k === 'soporte'; Array.prototype.forEach.call(bar.children, function (b) { var on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }); }
    var cur = path + (k === V.def ? '' : '#' + k);
    if (path === '/cuenta' && k === 'menu') cur = '/cuenta#resumen';
    if (k === 'seguridad') cur = '/ajustes';
    Array.prototype.forEach.call(document.querySelectorAll('.side nav a'), function (a) { a.classList.toggle('on', a.getAttribute('href') === cur); });
    var top = function () { window.scrollTo({ top: 0, behavior: 'instant' }); }; top(); setTimeout(top, 80); if (document.readyState !== 'complete') window.addEventListener('load', function () { setTimeout(top, 0); }, { once: true });
  }
  window.addEventListener('hashchange', go);
  go();
})();
