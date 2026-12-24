// Ajustes del perfil: foto (se recorta y comprime en el teléfono), color del marco, IDs guardados y avisos.
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var token = null, sbc = null;
  function say(t, ok) { var m = $('#avmsg'); m.textContent = t || ''; m.className = 'msg' + (ok ? ' ok' : ''); }
  function fresh() { return sbc ? sbc.auth.getSession().then(function (r) { if (r.data && r.data.session) token = r.data.session.access_token; }).catch(function () {}) : Promise.resolve(); }
  function api(p, o) { return fresh().then(function () { return NXApi(p, o, token); }); }

  // Recorte cuadrado al centro, 512×512 en WEBP de alta calidad: pesa muy poco y se ve igual. Al redibujarla se borran los datos ocultos (ubicación, etc.).
  function compress(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var side = Math.min(img.width, img.height), out = Math.min(512, side);
        var c = document.createElement('canvas'); c.width = c.height = out;
        var x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
        x.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
        URL.revokeObjectURL(url);
        var tries = [['image/webp', 0.92], ['image/webp', 0.82], ['image/jpeg', 0.88], ['image/jpeg', 0.75]], i = 0;
        (function next() {
          var t = tries[i++]; if (!t) return rej(new Error('No se pudo preparar la foto.'));
          c.toBlob(function (b) { if (b && b.type === t[0] && b.size <= 290 * 1024) res(b); else next(); }, t[0], t[1]);
        })();
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('No pudimos leer esa imagen.')); };
      img.src = url;
    });
  }
  function kb(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  $('#avpick').addEventListener('click', function () { $('#avfile').click(); });
  $('#avfile').addEventListener('change', function () {
    var f = this.files && this.files[0]; this.value = ''; if (!f) return;
    say('Comprimiendo…', true); $('#avpick').disabled = true;
    compress(f).then(function (b) {
      var fd = new FormData(); fd.append('foto', b, 'foto');
      return api('/api/avatar', { method: 'POST', body: fd }).then(function (r) { NXAvatar.set(r); say('¡Lista! De ' + kb(f.size) + ' quedó en ' + kb(b.size) + '.', true); });
    }).catch(function (e) { say(e.message); }).then(function () { $('#avpick').disabled = false; });
  });
  $('#avdel').addEventListener('click', function () {
    api('/api/avatar', { method: 'DELETE' }).then(function (r) { NXAvatar.set(r); say('Foto quitada.', true); }).catch(function (e) { say(e.message); });
  });

  var frames = $('#frames');
  [['azul', 'Azul'], ['naranja', 'Naranja'], ['verde', 'Verde'], ['turquesa', 'Turquesa'], ['coral', 'Coral'], ['plata', 'Plata']].forEach(function (f) {
    var b = document.createElement('button'); b.type = 'button'; b.dataset.frame = f[0]; b.setAttribute('aria-label', f[1]);
    b.addEventListener('click', function () { NXAvatar.set({ avatar_frame: f[0] }); mark(); api('/api/avatar/frame', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ frame: f[0] }) }).catch(function (e) { say(e.message); }); });
    frames.append(b);
  });
  function mark() { var cur = NXAvatar.get().f || 'azul'; Array.prototype.forEach.call(frames.children, function (b) { b.classList.toggle('on', b.dataset.frame === cur); }); }

  function drawIds() {
    var box = $('#myids'), all = {}; try { all = JSON.parse(localStorage.getItem('nx_ids')) || {}; } catch (e) {}
    box.replaceChildren();
    var keys = Object.keys(all);
    if (!keys.length) { var p = document.createElement('p'); p.className = 'muted'; p.textContent = 'Todavía no hay IDs guardados.'; box.append(p); return; }
    keys.forEach(function (k) {
      var v = all[k], row = document.createElement('div'); row.className = 'pdrow';
      var d = document.createElement('div'), l = document.createElement('small'), b = document.createElement('b');
      l.textContent = v.n || k; b.textContent = v.p + (v.s ? ' · ' + v.s : ''); d.append(l, b);
      var x = document.createElement('button'); x.type = 'button'; x.className = 'pdcopy'; x.textContent = 'Borrar';
      x.addEventListener('click', function () { delete all[k]; localStorage.setItem('nx_ids', JSON.stringify(all)); drawIds(); });
      row.append(d, x); box.append(row);
    });
  }
  var sw = $('#alertsw');
  var on = true; try { on = localStorage.getItem('nx_alert') !== '0'; } catch (e) {}
  sw.setAttribute('aria-checked', String(on));
  sw.addEventListener('click', function () { on = !on; sw.setAttribute('aria-checked', String(on)); try { localStorage.setItem('nx_alert', on ? '1' : '0'); } catch (e) {} });

  drawIds();
  NXAvatar.paint(); mark();
  NX.ready.then(function (o) {
    if (!o.session) return; token = o.session.access_token; sbc = o.sb || null;
    api('/api/me').then(function (m) { NXAvatar.set(m); mark(); }).catch(function () {});
  });
})();
