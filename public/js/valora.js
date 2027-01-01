// Pide una valoración cuando el pedido queda completado (una por pedido).
(function () {
  var m = /[?&](?:id|o|order)=([0-9a-f-]{36})/i.exec(location.search), main = document.querySelector('main'); if (!m || !main) return;
  var id = m[1];
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
  NX.ready.then(function (o) {
    if (!o.session) return;
    function token() { return o.sb.auth.getSession().then(function (r) { return r.data.session ? r.data.session.access_token : o.session.access_token; }); }
    function check() {
      if (document.hidden) return setTimeout(check, 10000);
      token().then(function (tk) { return NXApi('/api/review?order=' + id, null, tk); }).then(function (d) {
        if (d.stars) return;
        if (!d.completed) return setTimeout(check, 10000);
        show();
      }).catch(function (e) { if (e.status !== 401 && e.status !== 404) setTimeout(check, 20000); });
    }
    function show() {
      var box = el('section', 'vl'), row = el('div', 'vl-stars'), txt = el('textarea'), go = el('button', 'btn block', 'Enviar valoración'), msg = el('p', 'rk-msg'), n = 0;
      go.type = 'button'; go.disabled = true; txt.maxLength = 300; txt.placeholder = 'Comentario (opcional)'; txt.setAttribute('aria-label', 'Comentario');
      for (var i = 1; i <= 5; i++) (function (v) {
        var s = el('button', '', '★'); s.type = 'button'; s.setAttribute('aria-label', v + ' de 5 estrellas');
        s.addEventListener('click', function () { n = v; go.disabled = false; [].forEach.call(row.children, function (c, k) { c.classList.toggle('on', k < v); }); });
        row.append(s);
      })(i);
      go.addEventListener('click', function () {
        go.disabled = true;
        token().then(function (tk) { return NXApi('/api/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ order: id, stars: n, comment: txt.value }) }, tk); })
          .then(function () { box.replaceChildren(el('h3', '', '¡Gracias por tu valoración!')); })
          .catch(function (e) { msg.textContent = e.message; go.disabled = false; });
      });
      box.append(el('h3', '', '¿Cómo te fue con tu recarga?'), row, txt, go, msg); main.append(box);
    }
    check();
  });
})();
