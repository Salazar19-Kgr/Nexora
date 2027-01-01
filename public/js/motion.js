// Movimiento de NEXORA: entradas horizontales al hacer scroll, indicador deslizante de la barra inferior y letrero de juegos.
(function () {
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var path = location.pathname.replace(/\/+$/, '') || '/';
  if (/^\/(admin|ceo)/.test(path)) return;
  var still = /^\/pago/.test(path); // en el pago nada entra de lado
  document.documentElement.dataset.page = path.slice(1).replace('.html', '') || 'inicio';

  // 1) Entradas laterales (alternan izquierda/derecha) cuando el elemento aparece en pantalla.
  // Se comprueba la posición directamente: así ningún contenido puede quedarse invisible.
  var pend = [], due = 0;
  function check() {
    due = 0;
    var h = window.innerHeight || document.documentElement.clientHeight;
    pend = pend.filter(function (e) {
      if (!e.isConnected) return false;
      if (e.getBoundingClientRect().top < h * 0.96) { e.classList.add('in'); return false; }
      return true;
    });
  }
  function queue() { if (!due) due = setTimeout(check, 60); }
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  window.addEventListener('load', queue);
  function reveal(root) {
    var n = 0;
    (root || document).querySelectorAll('.sec-h2,.promo2,.perks,.bcard,.cat:not(.sk),.tiles .tile:not(.skel),.nx-card,.stat,.card').forEach(function (e) {
      if (e.dataset.rv || e.closest('.tabbar,.nxhead,dialog')) return;
      e.dataset.rv = (n++ % 2 ? 'r' : 'l');
      if (reduce || still || e.closest('.acct')) return;
      e.classList.add('rv'); pend.push(e);
    });
    if (pend.length) queue();
  }
  window.NXReveal = reveal;
  reveal();
  new MutationObserver(function () { reveal(); }).observe(document.body, { childList: true, subtree: true });

  // 2) Indicador que se desliza entre las pestañas de la barra inferior
  function tabInd() {
    var bar = document.querySelector('.tabbar'); if (!bar || bar.querySelector('.tabind')) return;
    var ind = document.createElement('i'); ind.className = 'tabind'; ind.setAttribute('aria-hidden', 'true'); bar.prepend(ind);
    function place(first) {
      var on = bar.querySelector('a.on'); if (!on) { ind.style.opacity = 0; return; }
      var b = bar.getBoundingClientRect(), r = on.getBoundingClientRect();
      if (first) ind.style.transition = 'none';
      ind.style.setProperty('--c', getComputedStyle(on).getPropertyValue('--c')); ind.style.opacity = 1; ind.style.width = r.width + 'px'; ind.style.transform = 'translateX(' + (r.left - b.left) + 'px)';
      if (first) { void ind.offsetWidth; ind.style.transition = ''; }
    }
    place(true); window.addEventListener('resize', function () { place(true); });
    var again = function () { place(true); };
    window.addEventListener('load', again); window.addEventListener('pageshow', again);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(again);
    if ('ResizeObserver' in window) { var ro = new ResizeObserver(again); ro.observe(bar); Array.prototype.forEach.call(bar.querySelectorAll('a'), function (x) { ro.observe(x); }); }
    bar.addEventListener('click', function (e) {
      var a = e.target.closest('a'); if (!a || a.classList.contains('on')) return;
      var b = bar.getBoundingClientRect(), r = a.getBoundingClientRect();
      ind.style.width = r.width + 'px'; ind.style.transform = 'translateX(' + (r.left - b.left) + 'px)';
    });
  }
  if (document.querySelector('.tabbar')) tabInd(); else new MutationObserver(function (m, o) { if (document.querySelector('.tabbar')) { o.disconnect(); tabInd(); } }).observe(document.body, { childList: true });

  // 3) Letrero horizontal con los juegos (dos filas en sentidos opuestos). Lo llama la portada con los juegos ya cargados.
  window.NXMarquee = function (games) {
    var host = document.getElementById('mq'); if (!host || !games || games.length < 4 || typeof NXArt === 'undefined') return;
    host.replaceChildren();
    var list = games.slice(0, 24), half = Math.ceil(list.length / 2);
    [list.slice(0, half), list.slice(half)].forEach(function (row, i) {
      var track = document.createElement('div'); track.className = 'mqrow ' + (i ? 'rev' : '');
      var inner = document.createElement('div'); inner.className = 'mqin';
      for (var k = 0; k < 2; k++) row.forEach(function (g) {
        var a = document.createElement('a'); a.className = 'mqi'; a.href = '/juego?g=' + encodeURIComponent(g.slug); if (k) { a.tabIndex = -1; a.setAttribute('aria-hidden', 'true'); }
        var w = document.createElement('span'); w.className = 'mqimg'; w.append(NXArt.logo(g, 'mid'));
        var t = document.createElement('span'); t.className = 'mqt'; t.textContent = g.name;
        a.append(w, t); inner.append(a);
      });
      inner.style.animationDuration = Math.max(28, row.length * 4.5) + 's';
      track.append(inner); host.append(track);
    });
    host.hidden = false;
  };
})();
