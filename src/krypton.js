// "Continuar con KRYPTON": OAuth 2 + PKCE contra KRYPTON ID y sesión propia de NEXORA.
const BASE = "https://krypton-ecosystem.prds33735435.workers.dev";
const FLOW = "__Host-kx";   // state + verifier (10 min)
const SESS = "__Host-ks";   // sesión de paso al navegador (60 s)
const LINK = "__Host-kl";   // vinculación pendiente con una cuenta con contraseña (10 min)

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
const cookie = (name, value, age) => `${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
const readCookie = (request, name) => {
  const m = (request.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]*)"));
  return m ? m[1] : "";
};
const redirect = (to, cookies = []) => {
  const h = new Headers({ location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(null, { status: 302, headers: h });
};

// Solo el equipo entra únicamente con contraseña; cualquier otro rol es un cliente.
const STAFF = ["owner", "admin", "operator", "finance", "support"];
// Código corto del paso que falló, para mostrarlo en pantalla. Nunca lleva datos ni claves.
const paso = (name, res, body) =>
  [name, res && res.status, body && (body.error_code || body.error || body.code)].filter(Boolean).join("-").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48);
const bodyOf = (res) => res.clone().json().catch(() => null);

// El teléfono puede pedir la vuelta de KRYPTON dos veces seguidas y el código solo se canjea una.
// La repetición (mismo código y misma cookie) recibe la respuesta de la primera. Dura 60 s, en memoria.
const vueltas = new Map();

export function kryptonAuth({ json, authHeaders, sb, dbHit, clientIp }) {
  const callbackUrl = (request) => new URL("/api/auth/krypton/callback", request.url).toString();
  // Service binding en producción: un Worker no puede llamar por URL a otro *.workers.dev de la misma cuenta.
  const krypton = (env, path, init) =>
    env.KRYPTON ? env.KRYPTON.fetch(new Request(BASE + path, init)) : fetch(BASE + path, init);
  const auth = (env, path, key, method, body) =>
    fetch(`${env.SUPABASE_URL}/auth/v1/${path}`, { method, headers: authHeaders(key), body: JSON.stringify(body) });

  async function start(env, request) {
    if (!env.KRYPTON_CLIENT_ID) return redirect("/login?krypton=no_disponible");
    const state = random(), verifier = random();
    const q = new URLSearchParams({
      response_type: "code",
      client_id: env.KRYPTON_CLIENT_ID,
      redirect_uri: callbackUrl(request),
      scope: "openid email profile",
      state,
      code_challenge: b64u(await crypto.subtle.digest("SHA-256", enc.encode(verifier))),
      code_challenge_method: "S256",
    });
    return redirect(`${BASE}/oauth/authorize?${q}`, [cookie(FLOW, `${state}.${verifier}`, 600)]);
  }

  // Devuelve el usuario de NEXORA para esta identidad, o el motivo del rechazo.
  async function nexoraUser(env, who) {
    const service = env.SUPABASE_SERVICE_ROLE_KEY;
    const email = who.email.toLowerCase();
    const made = await auth(env, "admin/users", service, "POST", {
      email,
      email_confirm: true,
      password: random() + "aA1!",
      app_metadata: { krypton_sub: who.sub },
      user_metadata: { full_name: who.name || undefined, avatar_url: who.picture || undefined },
    });
    const created = made.ok;
    if (!created && made.status !== 422) return { error: "servicio", step: paso("CUENTA", made, await bodyOf(made)) };

    const linkRes = await auth(env, "admin/generate_link", service, "POST", { type: "magiclink", email });
    if (!linkRes.ok) return { error: "servicio", step: paso("ENLACE", linkRes, await bodyOf(linkRes)) };
    const link = await linkRes.json();
    const meta = link.app_metadata || {};

    if (!created && meta.krypton_sub !== who.sub) {
      // NEXORA no confirma correos en el registro con contraseña: una cuenta así pudo crearla
      // otra persona con este correo. Solo se enlaza si el correo lo verificó una red social.
      const providers = meta.providers || [];
      const social = providers.length > 0 && !providers.includes("email");
      if (!social) return { error: "usa_clave", pending: { sub: who.sub, email } };
    }

    const rows = await sb(env, `profiles?id=eq.${link.id}&select=role,banned`, { service: true });
    if (rows[0] && rows[0].banned) return { error: "suspendida" };
    if (rows[0] && STAFF.includes(rows[0].role)) return { error: "equipo" };

    if (!created && meta.krypton_sub !== who.sub) {
      const up = await auth(env, `admin/users/${link.id}`, service, "PUT", { app_metadata: { krypton_sub: who.sub } });
      if (!up.ok) return { error: "servicio", step: paso("MARCA", up, await bodyOf(up)) };
    }
    return { hash: link.hashed_token, type: link.verification_type || "magiclink" };
  }

  async function callback(env, request) {
    const code = new URL(request.url).searchParams.get("code");
    const flow = readCookie(request, FLOW);
    if (!code || !flow) return run(env, request);
    for (const [k, v] of vueltas) if (v.at < Date.now() - 60000) vueltas.delete(k);
    const key = `${code}.${flow}`;
    const seen = vueltas.get(key);
    if (seen) {
      for (let i = 0; i < 100 && !seen.headers; i++) await new Promise((r) => setTimeout(r, 100));
      if (seen.headers) return new Response(null, { status: 302, headers: new Headers(seen.headers) });
      return redirect("/login?krypton=servicio&paso=REPETIDA");
    }
    const entry = { at: Date.now() };
    vueltas.set(key, entry);
    const res = await run(env, request);
    entry.headers = new Headers(res.headers);
    return res;
  }

  async function run(env, request) {
    try {
      return await finish(env, request);
    } catch (e) {
      const why = String((e && e.message) || "error").replace(/[^A-Za-z0-9_]/g, "").slice(0, 40);
      return redirect(`/login?krypton=servicio&paso=INTERNO-${why}`, [cookie(FLOW, "", 0)]);
    }
  }

  async function finish(env, request) {
    const url = new URL(request.url);
    const clear = cookie(FLOW, "", 0);
    const stop = (why, step) => redirect(`/login?krypton=${why}${step ? `&paso=${step}` : ""}`, [clear]);
    if (!(await dbHit(env, `krypton:${clientIp(request)}`, 20, 60))) return stop("espera");

    const [state, verifier] = readCookie(request, FLOW).split(".");
    const code = url.searchParams.get("code");
    if (!state || !verifier || url.searchParams.get("state") !== state) return stop("vencido");
    if (!code) return stop("cancelado");

    const tokenRes = await krypton(env, "/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: env.KRYPTON_CLIENT_ID,
        code,
        redirect_uri: callbackUrl(request),
        code_verifier: verifier,
      }).toString(),
    });
    if (!tokenRes.ok) {
      const why = await bodyOf(tokenRes);
      const detail = String((why && why.error_description) || "").replace(/\s+/g, "_");
      return stop("servicio", paso("TOKEN", tokenRes, { error: [why && why.error, detail].filter(Boolean).join("-") }));
    }
    const token = await tokenRes.json();
    const infoRes = await krypton(env, "/oauth/userinfo", { headers: { authorization: `Bearer ${token.access_token}` } });
    if (!infoRes.ok) return stop("servicio", paso("PERFIL", infoRes, await bodyOf(infoRes)));
    const who = await infoRes.json();
    if (!who.sub || !who.email || who.email_verified !== true || /@nexora\.invalid$/i.test(who.email)) return stop("correo");

    const user = await nexoraUser(env, who);
    if (user.pending) return redirect("/login?krypton=usa_clave", [clear, cookie(LINK, encodeURIComponent(JSON.stringify(user.pending)), 600)]);
    if (user.error) return stop(user.error, user.step);

    const res = await auth(env, "verify", env.SUPABASE_ANON_KEY, "POST", { type: user.type, token_hash: user.hash });
    if (!res.ok) return stop("servicio", paso("SESION", res, await bodyOf(res)));
    const s = await res.json();
    if (!s.access_token || !s.refresh_token) return stop("servicio", "SESION-VACIA");
    const pass = encodeURIComponent(JSON.stringify([s.access_token, s.refresh_token]));
    return redirect("/login?krypton=ok", [clear, cookie(SESS, pass, 60)]);
  }

  function session(env, request) {
    if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Origen no permitido" }, 403);
    let pair = null;
    try { pair = JSON.parse(decodeURIComponent(readCookie(request, SESS))); } catch {}
    if (!pair) return json({ error: "La sesión venció. Intenta de nuevo." }, 401);
    const res = json({ access_token: pair[0], refresh_token: pair[1] });
    res.headers.append("set-cookie", cookie(SESS, "", 0));
    return res;
  }

  // Une una cuenta con contraseña con KRYPTON. Exige las dos pruebas: la sesión de NEXORA
  // (la contraseña recién escrita) y el mismo correo verificado por KRYPTON hace menos de 10 min.
  async function link(env, request) {
    if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Origen no permitido" }, 403);
    let pending = null;
    try { pending = JSON.parse(decodeURIComponent(readCookie(request, LINK))); } catch {}
    if (!pending || !pending.sub || !pending.email) return json({ linked: false });
    if (!(await dbHit(env, `krypton-link:${clientIp(request)}`, 10, 60))) return json({ linked: false }, 429);
    const bearer = request.headers.get("authorization") || "";
    const me = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization: bearer } });
    if (!me.ok) return json({ linked: false }, 401);
    const user = await me.json();
    if (String(user.email || "").toLowerCase() !== pending.email) return json({ linked: false });
    const rows = await sb(env, `profiles?id=eq.${user.id}&select=role,banned`, { service: true });
    if (rows[0] && (rows[0].banned || STAFF.includes(rows[0].role))) return json({ linked: false });
    const up = await auth(env, `admin/users/${user.id}`, env.SUPABASE_SERVICE_ROLE_KEY, "PUT", { app_metadata: { krypton_sub: pending.sub } });
    if (!up.ok) return json({ linked: false }, 502);
    const res = json({ linked: true });
    res.headers.append("set-cookie", cookie(LINK, "", 0));
    return res;
  }

  return { start, callback, session, link };
}
