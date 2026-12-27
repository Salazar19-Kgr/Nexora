(function () {
  var $ = function (s) { return document.querySelector(s); };

  (function () { var sel = document.getElementById('country'); if (!sel || sel.options.length > 1) return; (window.NXCountries || []).forEach(function (c) { var o = document.createElement('option'); o.value = c[0]; o.textContent = c[1]; sel.append(o); }); })();
  var mode = document.body.dataset.mode;
  var msg = $('#msg'), go = $('#go');
  if (window.NXCaptcha) NXCaptcha.init('#cap');
  function needCap() { if (window.NXCaptcha && NXCaptcha.required() && !NXCaptcha.token()) { say('Completa la verificación de seguridad (no soy un robot).'); busy(false); return true; } return false; }

  var ICONS = {
    google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
    discord: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#5865F2" d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#fff"/><path fill="#0866FF" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg>'
  };
  var CEO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" fill="none" stroke="#5cb6ff" stroke-width="1.7" stroke-linejoin="round"/><path d="M7.6 14.2l1-4.4 2.2 2.2 1.2-3.2 1.2 3.2 2.2-2.2 1 4.4z" fill="#5cb6ff"/></svg>';
  var NAMES = { google: 'Google', discord: 'Discord', facebook: 'Facebook' };

  function say(t, ok) { msg.textContent = t || ''; msg.className = 'msg' + (ok ? ' ok' : ''); }
  function busy(b) { go.disabled = b; }

  document.querySelectorAll('[data-eye]').forEach(function (b) {
    b.addEventListener('click', function () {
      var i = document.getElementById(b.dataset.eye);
      var show = i.type === 'password';
      i.type = show ? 'text' : 'password';
      b.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
    });
  });

  var box = $('#socials');
  function named(el, text) { var i = document.createElement('i'); i.innerHTML = el.innerHTML; var n = document.createElement('span'); n.textContent = text; el.replaceChildren(i, n); }
  ['google', 'krypton', 'discord', 'facebook'].forEach(function (p) {
    if (p === 'krypton') {
      var k = document.createElement('a');
      k.href = '/api/auth/krypton/start'; k.className = 'soc krypton';
      k.innerHTML = '<img src="/img/krypton.png" alt="" width="26" height="26">';
      k.setAttribute('aria-label', 'Continuar con KRYPTON PLATFORM');
      named(k, 'KRYPTON'); box.append(k);
      return;
    }
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'soc ' + p; b.innerHTML = ICONS[p];
    named(b, NAMES[p]);
    b.setAttribute('aria-label', 'Continuar con ' + NAMES[p]);
    b.addEventListener('click', function () {
      say('');
      window.NX.ready.then(function (o) {
        if (!o.sb) return say('El servicio de cuentas no está disponible todavía.');
        o.sb.auth.signInWithOAuth({ provider: p, options: { redirectTo: location.origin + '/' } }).then(function (r) {
          if (r.error) say('No se pudo iniciar con ' + NAMES[p] + '.');
        });
      });
    });
    box.append(b);
  });
  if (mode === 'login') {
    var c = document.createElement('a');
    c.href = '/ceo'; c.className = 'soc ceo'; c.innerHTML = CEO_ICON;
    c.setAttribute('aria-label', 'Iniciar sesión como SSECEO'); c.title = 'Iniciar sesión como SSECEO';
    named(c, 'SSECEO'); box.classList.add('five'); box.append(c);
  }

  // Regreso desde KRYPTON
  var params = new URLSearchParams(location.search), back = params.get('krypton');
  var step = (params.get('paso') || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (back) {
    history.replaceState(null, '', location.pathname);
    var WHY = {
      usa_clave: 'Ya tienes cuenta con ese correo. Entra una vez con tu contraseña y quedará unida a KRYPTON.',
      suspendida: 'Tu cuenta está suspendida. Escríbenos por soporte.',
      equipo: 'Las cuentas del equipo entran con usuario y contraseña.',
      correo: 'KRYPTON no pudo confirmar tu correo. Entra con otra opción.',
      cancelado: 'No se autorizó el acceso con KRYPTON.',
      vencido: 'El intento venció. Vuelve a tocar KRYPTON.',
      espera: 'Demasiados intentos. Espera un momento.'
    };
    if (back !== 'ok') say((WHY[back] || 'No se pudo iniciar con KRYPTON.') + (step ? ' (Código: ' + step + ')' : ''));
    else {
      window.NX.ready.then(function (o) {
        if (!o.sb) return say('El servicio de cuentas no está disponible todavía.');
        return post('/api/auth/krypton/session', {}).then(function (r) {
          if (!r.ok) return say((r.d.error || 'No se pudo iniciar sesión.') + ' (Código: PASE-' + (r.d.code || 'sin-cookie') + ')');
          return o.sb.auth.setSession({ access_token: r.d.access_token, refresh_token: r.d.refresh_token }).then(function (s) {
            if (s.error) return say('No se pudo iniciar sesión. (Código: NAVEGADOR)');
            location.href = '/';
          });
        }).catch(function () { say('No se pudo iniciar sesión. (Código: RED)'); });
      });
    }
  }

  function post(path, body) {
    return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); });
  }

  $('#f').addEventListener('submit', function (e) {
    e.preventDefault(); say(''); busy(true);
    window.NX.ready.then(function (o) {
      if (!o.sb) { say('El servicio de cuentas no está disponible todavía.'); return busy(false); }
      return mode === 'login' ? login(o.sb) : signup(o.sb);
    }).catch(function () { say('Error de conexión. Intenta de nuevo.'); busy(false); });
  });

  function login(sb) {
    var ident = $('#ident').value.trim(), pw = $('#pw').value;
    if (!ident || !pw) { say('Completa usuario y contraseña.'); return busy(false); }
    if (needCap()) return;
    return post('/api/login', { identifier: ident, password: pw, captcha: window.NXCaptcha ? NXCaptcha.token() : null }).then(function (r) {
      if (window.NXCaptcha) NXCaptcha.reset();
      if (!r.ok) { say(r.d.error || 'No se pudo iniciar sesión.'); return busy(false); }
      return sb.auth.setSession({ access_token: r.d.access_token, refresh_token: r.d.refresh_token }).then(function (s) {
        if (s.error) { say('No se pudo iniciar sesión.'); return busy(false); }
        // Si venías de KRYPTON, deja la cuenta unida. Si no, el servidor no hace nada.
        return fetch('/api/auth/krypton/link', { method: 'POST', headers: { authorization: 'Bearer ' + r.d.access_token } })
          .catch(function () {}).then(function () { location.href = '/'; });
      });
    });
  }

  function signup(sb) {
    var user = $('#user').value.trim(), email = $('#email').value.trim(), pw = $('#pw').value, pw2 = $('#pw2').value, country = $('#country').value;
    if (!/^[A-Za-z0-9_]{3,20}$/.test(user)) { say('Usuario: 3 a 20 letras, números o guion bajo.'); return busy(false); }
    if (!(window.NXCountries || []).some(function (c) { return c[0] === country; })) { say('Elige tu país. Es obligatorio.'); return busy(false); }
    if (!/^\S+@\S+\.\S+$/.test(email)) { say('Escribe un correo válido.'); return busy(false); }
    if (pw.length < 8) { say('La contraseña debe tener al menos 8 caracteres.'); return busy(false); }
    if (pw !== pw2) { say('Las contraseñas no coinciden.'); return busy(false); }
    if (needCap()) return;
    return fetch('/api/username?u=' + encodeURIComponent(user)).then(function (r) { return r.ok ? r.json() : null; }).then(function (a) {
      if (!a) { say('El servicio de cuentas no está disponible ahora. Intenta más tarde.'); return busy(false); }
      if (!a.available) { say('Ese nombre de usuario ya está en uso.'); return busy(false); }
      return sb.auth.signUp({ email: email, password: pw, options: { data: { username: user, country: country }, emailRedirectTo: location.origin + '/', captchaToken: window.NXCaptcha ? (NXCaptcha.token() || undefined) : undefined } }).then(function (r) {
        if (window.NXCaptcha) NXCaptcha.reset();
        if (r.error) { say(r.error.message && /registered|exists/i.test(r.error.message) ? 'Ese correo ya tiene una cuenta.' : 'No se pudo crear la cuenta.'); return busy(false); }
        if (r.data.session) { location.href = '/'; return; }
        say('Cuenta creada. Revisa tu correo para confirmarla.', true);
        busy(false);
      });
    });
  }

  var fg = $('#forgot');
  if (fg) fg.addEventListener('click', function () {
    var v = $('#ident').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(v)) return say('Escribe tu correo arriba y vuelve a tocar este enlace.');
    window.NX.ready.then(function (o) {
      if (!o.sb) return say('El servicio de cuentas no está disponible todavía.');
      if (needCap()) return;
      o.sb.auth.resetPasswordForEmail(v, { redirectTo: location.origin + '/', captchaToken: window.NXCaptcha ? (NXCaptcha.token() || undefined) : undefined }).then(function () {
        if (window.NXCaptcha) NXCaptcha.reset();
        say('Si el correo existe, te enviamos un enlace para restablecerla.', true);
      });
    });
  });
})();
