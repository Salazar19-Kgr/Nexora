// NEXORA · Worker de Cloudflare
// Sirve public/ y la API en /api/*. Los secretos viven SOLO en Cloudflare:
//   SUPABASE_ANON_KEY  (publishable)   SUPABASE_SERVICE_ROLE_KEY (secret)
// Regla del panel: los botones ocultos NO protegen nada. Cada acción se valida aquí, por rol.

import { kryptonAuth } from "./krypton.js";
import { rankApi } from "./rank.js";
import { steamApi, STEAM_SLUG } from "./steam.js";

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m, s = 400) => new HttpError(s, m);

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });

function authHeaders(key) {
  if (!key) throw new Error("sin_clave");
  const h = { apikey: key, "content-type": "application/json" };
  if (key.startsWith("ey")) h.authorization = `Bearer ${key}`; // llaves JWT antiguas
  return h;
}

async function sb(env, path, { method = "GET", body, service = false, headers = {} } = {}) {
  const key = service ? env.SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_ANON_KEY;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { ...authHeaders(key), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const b = await res.json().catch(() => ({}));
    const e = new Error(`supabase_${res.status}_${b.code || "x"}`);
    e.pg = { status: res.status, code: b.code || null, message: b.message || "" };
    throw e;
  }
  if (res.status === 204) return null;
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}

async function rpc(env, fn, args) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: authHeaders(env.SUPABASE_SERVICE_ROLE_KEY),
    body: JSON.stringify(args),
  });
  const b = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error(`rpc_${fn}`);
    e.pg = { status: res.status, code: (b && b.code) || null, message: (b && b.message) || "" };
    throw e;
  }
  return b;
}

// Países habilitados. VE y DO compran directo con métodos de su país; el resto ("GL") solo con saldo (Binance).
const COUNTRIES = "VE DO AL DE AD AO AI AG SA AR AM AW AU AT AZ BS BB BH BE BZ BJ BM BY BA BW BR BN BG BF BI BT CV KH CM BQ QA TD CZ CL CY VA CO KM CG KR CR CI HR CW DK DM EC SV AE ER SK SI ES US EE SZ ET PH FI FJ FR GA GM GE GH GI GD GR GL GP GU GT GF GG GN GQ GW GY HT HN HU IN ID IE IM CX NF IS AX KY CC CK FO FK MP MH PN SB TC VG VI IL IT JM JP JE JO KZ KE KG KI LA LS LV LB LR LY LI LT LU MK MG MY MW MV ML MT MQ MU MR YT MX FM MD MC MN ME MS MZ MM NA NR NI NE NG NU NO NC NZ OM PK PW PA PG PY PE PF PL PT PR HK MO GB CF CD RE RW RO RU EH WS AS BL KN SM MF PM VC SH LC ST SN RS SC SL SX SO LK ZA SD SS SE CH SR SJ TH TW TZ TJ IO PS TL TG TK TO TT TM TR TV UA UG UY UZ VU VN WF YE DJ ZM ZW".split(" ");
const ZONES = ["VE", "DO", "GL"];
const zoneOf = (c) => (c === "VE" || c === "DO" ? c : "GL");
const LOCAL_CUR = { VE: "VES", DO: "DOP", GL: "USD" };
const CURRENCIES = ["USD", "VES", "USDT", "DOP", "MXN"];
const RATE_CUR = ["VES", "DOP", "MXN"];
const asCountry = (v) => { const c = String(v || "").toUpperCase(); return COUNTRIES.includes(c) ? c : null; };
const asZone = (v) => { const c = String(v || "").toUpperCase(); return ZONES.includes(c) ? c : null; };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrFail = (v) => { if (!UUID.test(String(v))) throw bad("Identificador no válido."); return String(v).toLowerCase(); };

const PG_MSG = {
  cuenta_suspendida: [403, "Tu cuenta está suspendida. Escríbenos por soporte."],
  producto_no_disponible: [404, "Producto no disponible."],
  cantidad_invalida: [400, "Esa cantidad no está disponible para este paquete."],
  cupon_invalido: [400, "Cupón inválido, vencido o sin usos."],
  cupon_usado: [409, "Ya usaste este cupón."],
  coins_insuficientes: [409, "No tienes suficientes NexoCoins."],
  codigo_invalido: [400, "Código inválido o vencido."],
  codigo_ya_usado: [409, "Ya canjeaste este código."],
  sin_giros: [409, "No tienes giros disponibles."],
  ruleta_vacia: [409, "La ruleta aún no tiene premios."],
  pedido_no_pagable: [409, "El pedido ya no está pendiente de pago."],
  usuario_no_existe: [404, "Usuario no encontrado."],
  pedido_no_existe: [404, "Pedido no encontrado."],
  metodo_invalido: [400, "Ese método de pago no está disponible."],
  monto_minimo: [400, "El pedido es menor al mínimo de ese método de pago."],
  comprobante_pendiente: [409, "Ya enviaste un comprobante para este pedido. Está en revisión."],
  referencia_usada: [409, "Esa referencia ya fue usada en otro pago."],
  comprobante_no_pendiente: [409, "Ese comprobante ya fue revisado."],
  accion_invalida: [400, "Acción no válida."],
  monto_invalido: [400, "El mínimo de recarga es 1 dólar."],
  metodo_no_disponible: [404, "Ese método de pago no está disponible."],
  demasiadas_recargas: [429, "Ya tienes 3 recargas en revisión. Espera a que las aprobemos."],
  referencia_repetida: [409, "Esa referencia ya fue usada en otra recarga."],
  recarga_no_existe: [404, "Recarga no encontrada."],
  recarga_decidida: [409, "Esa recarga ya fue revisada."],
  saldo_insuficiente: [402, "No tienes saldo suficiente para este pedido."],
  pedido_no_pagable: [409, "Este pedido ya no se puede pagar."],
  reembolso_pendiente: [409, "Ya hay una solicitud de reembolso pendiente para este pedido."],
  reembolso_decidido: [409, "Esa solicitud ya fue resuelta."],
  misma_persona: [403, "Otra persona debe aprobar o rechazar tu solicitud de reembolso."],
  pais_requerido: [409, "Elige tu país para continuar."],
};

// ---------- Sesión ----------
async function userFromToken(env, request) {
  const h = request.headers.get("authorization") || "";
  const t = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!t) return null;
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${t}` },
  });
  return r.ok ? r.json() : null;
}

async function needUser(env, request) {
  const user = await userFromToken(env, request);
  if (!user) throw bad("Inicia sesión para continuar.", 401);
  return user;
}

const MAX_JSON = 256 * 1024;
async function readBody(request) {
  if (Number(request.headers.get("content-length") || 0) > MAX_JSON) throw bad("Datos demasiado grandes.", 413);
  const txt = await request.text().catch(() => "");
  if (txt.length > MAX_JSON) throw bad("Datos demasiado grandes.", 413);
  let b = null; try { b = JSON.parse(txt); } catch (e) { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) throw bad("Datos inválidos.");
  return b;
}

// ---------- Tienda pública ----------
// Ventas redondeadas hacia abajo a un escalón ("50+"), para no exponer cifras exactas ni inventar nada.
const SOLD_BANDS = [10000, 5000, 1000, 500, 100, 50, 10];
const soldBand = (n) => SOLD_BANDS.find((b) => n >= b) || 0;
// Logos servidos desde nuestro dominio con caché larga (el nombre del archivo cambia si cambia la imagen).
const iconPath = (env, u) => {
  const pre = `${env.SUPABASE_URL}/storage/v1/object/public/game-art/`;
  return u && u.startsWith(pre) ? "/api/icon/" + u.slice(pre.length) : u;
};
async function artFile(env, name) {
  const r = await fetch(`${env.SUPABASE_URL}/storage/v1/object/public/game-art/${name}`, { cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 31536000, "300-599": 0 } } });
  if (!r.ok) return new Response("", { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(r.body, { headers: { "content-type": r.headers.get("content-type") || "image/webp", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}

// Lista de servidores de un juego (si el proveedor la publica). Se guarda 1 hora.
const SRV_CACHE = new Map();
async function gameServers(env, gameId) {
  const row = await sb(env, `games?id=eq.${gameId}&select=provider_game`, { service: true });
  const code = row[0] && row[0].provider_game;
  if (!code) return [];
  const hit = SRV_CACHE.get(code);
  if (hit && Date.now() - hit.t < 3600000) return hit.v;
  const r = await gd(env, "/v1/games/servers", { game: code }, "POST", { auth: false, expect: [403] });
  const v = r.__status === 403 || !r.servers ? [] : Object.entries(r.servers).slice(0, 80).map(([k, l]) => ({ value: String(k).slice(0, 64), label: String(l).slice(0, 64) }));
  SRV_CACHE.set(code, { t: Date.now(), v });
  return v;
}

async function listGames(env, kind = "game") {
  kind = kind === "giftcard" ? "giftcard" : "game";
  const [games, stats, prices] = await Promise.all([
    sb(env, `games?status=eq.active&kind=eq.${kind}&select=id,slug,name,category,description,icon_url,required_fields,created_at,region_of&order=sort_order.asc`),
    rpc(env, "game_stats", {}).catch(() => []),
    sb(env, `products?status=eq.active&select=game_id,price_usd,games!inner(slug)&games.slug=neq.${STEAM_SLUG}&limit=3000`).catch(() => []),
  ]);
  const by = new Map((stats || []).map((r) => [r.game_id, r]));
  const parentOf = new Map(games.filter((g) => g.region_of).map((g) => [g.id, g.region_of]));
  const low = new Map();
  for (const r of prices || []) {
    const v = Number(r.price_usd), gid = parentOf.get(r.game_id) || r.game_id; // el "desde" de un juego con regiones es el menor de todas sus regiones
    if (v > 0 && (!low.has(gid) || v < low.get(gid))) low.set(gid, v);
  }
  const fresh = Date.now() - 14 * 86400000;
  return games.filter((g) => !g.region_of && g.slug !== STEAM_SLUG).map((g) => ({ ...g, icon_url: iconPath(env, g.icon_url) })).map(({ created_at, region_of, ...g }, i) => {
    const st = by.get(g.id) || {};
    return { ...g, rank: i, from_usd: low.get(g.id) || null, sold: soldBand(Number(st.sold) || 0), discount_pct: Math.min(Number(st.discount_pct) || 0, 90), is_new: new Date(created_at).getTime() > fresh };
  });
}

async function listProducts(env, slug) {
  if (slug === STEAM_SLUG) return [];
  const g = await sb(env, `games?slug=eq.${encodeURIComponent(slug)}&status=eq.active&select=id`);
  if (!g.length) return [];
  return sb(env, `products?game_id=eq.${g[0].id}&status=eq.active&select=id,name,price_usd&order=price_usd.asc`);
}

async function latestRate(env, quote = "VES") {
  if (!RATE_CUR.includes(quote)) return null;
  const r = await sb(env, `exchange_rates?quote=eq.${quote}&order=fetched_at.desc&limit=1&select=rate`, { service: true });
  return r[0] ? Number(r[0].rate) : null;
}

// País del usuario con sesión (verdad del servidor) o, para visitantes, el que eligió en la pantalla.
async function countryOf(env, request, url) {
  const user = await userFromToken(env, request);
  if (user) {
    const p = await sb(env, `profiles?id=eq.${user.id}&select=country`, { service: true });
    return { user, country: (p[0] && p[0].country) || null, locked: true };
  }
  return { user: null, country: asCountry(url.searchParams.get("country")), locked: false };
}

async function gamePage(env, request, url, slug) {
  const g = await sb(env, `games?slug=eq.${encodeURIComponent(slug)}&status=eq.active&select=id,slug,name,category,description,icon_url,required_fields,kind,region_of,region_label`);
  if (!g.length || slug === STEAM_SLUG) throw bad("Juego no encontrado.", 404);
  g[0].icon_url = iconPath(env, g[0].icon_url);
  if ((g[0].required_fields || []).includes("server")) g[0].servers = await gameServers(env, g[0].id).catch(() => []);
  // Regiones: el juego principal + sus regiones activas (ej. Free Fire LATAM, Brazil, Global).
  const rootId = g[0].region_of || g[0].id;
  const sib = await sb(env, `games?status=eq.active&or=(id.eq.${rootId},region_of.eq.${rootId})&select=id,slug,name,region_label,region_of&order=sort_order.asc,name.asc`);
  const regions = sib.length > 1 ? sib.sort((a, b) => (a.region_of ? 1 : 0) - (b.region_of ? 1 : 0)).map((r) => ({ slug: r.slug, label: r.region_label || (r.region_of ? r.name : "Principal"), on: r.id === g[0].id })) : [];
  const { country, locked } = await countryOf(env, request, url);
  if (!country) return json({ game: g[0], regions, products: [], rate: null, country: null, locked, currency: null });
  const zone = zoneOf(country);
  const currency = LOCAL_CUR[zone];
  const [rows, rate] = await Promise.all([
    sb(env, `products?game_id=eq.${g[0].id}&status=eq.active&select=id,name,price_usd,max_qty,product_prices(country,price_usd)`, { service: true }),
    latestRate(env, currency),
  ]);
  const products = rows
    .map((p) => ({ id: p.id, name: p.name, price_usd: ((p.product_prices || []).find((x) => x.country === zone) || {}).price_usd, max_qty: p.max_qty || 1 }))
    .filter((p) => p.price_usd != null)
    .sort((a, b) => Number(a.price_usd) - Number(b.price_usd));
  return json({ game: g[0], regions, products, rate, country, zone, direct: zone !== "GL", locked, currency });
}


// ---------- Apariencia de la tienda: tema activo, programación y textos de banners ----------
const THEMES = ["general", "navidad"];
const DEFAULT_APPEARANCE = {
  theme: "general",
  schedule: { enabled: false, theme: "navidad", start: "", end: "", tz: "America/Caracas" },
  content: {
    general: {
      hero: [
        { t1: "Recarga", t2: "sin límites", sub: "Juega más, disfruta más", cta: "Explorar juegos", link: "/juegos" },
        { t1: "Gira y", t2: "gana premios", sub: "La ruleta de NEXORA te espera", cta: "Ir a la ruleta", link: "/cuenta#recompensas" },
        { t1: "Tu saldo,", t2: "tu ritmo", sub: "Recarga saldo y paga con un toque", cta: "Ver mi saldo", link: "/cuenta#saldo" },
      ],
      promo: { t1: "Premios en", t2: "la ruleta", sub: "Gira y gana saldo, puntos y NexoCoins", cta: "Ir a la ruleta", link: "/cuenta#recompensas", badge: "" },
    },
    navidad: {
      hero: [
        { t1: "Esta Navidad", t2: "juega sin límites", sub: "Recarga y disfruta tus juegos favoritos", cta: "Explorar ofertas", link: "/ofertas" },
        { t1: "Gira y gana", t2: "esta Navidad", sub: "La ruleta de NEXORA te espera", cta: "Ir a la ruleta", link: "/cuenta#recompensas" },
      ],
      promo: { t1: "Ruleta", t2: "navideña", sub: "Gira y gana premios en esta temporada", cta: "Girar ahora", link: "/cuenta#recompensas", badge: "" },
    },
  },
};
const clone = (o) => JSON.parse(JSON.stringify(o));
function cleanText(v, max, label) {
  const t = String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, "").trim();
  if (t.length > max) throw bad(`${label}: máximo ${max} letras.`);
  return t;
}
function cleanLink(v, label) {
  const t = String(v == null ? "" : v).trim();
  if (!t) return "/juegos";
  if (t.length > 200 || !(/^\/(?!\/)[A-Za-z0-9\-._~\/?#=&%]*$/.test(t) || /^https:\/\/[^\s<>"']+$/.test(t))) throw bad(`${label}: usa una dirección interna (como /juegos) o una que empiece con https://`);
  return t;
}
function cleanSlide(x, i) {
  return { t1: cleanText(x && x.t1, 30, `Banner ${i + 1} línea 1`), t2: cleanText(x && x.t2, 30, `Banner ${i + 1} línea 2`), sub: cleanText(x && x.sub, 80, `Banner ${i + 1} subtítulo`), cta: cleanText(x && x.cta, 24, `Banner ${i + 1} botón`) || "Ver más", link: cleanLink(x && x.link, `Banner ${i + 1} enlace`) };
}
function cleanContent(c) {
  const out = {};
  for (const th of THEMES) {
    const src = (c && c[th]) || {};
    const hero = Array.isArray(src.hero) ? src.hero.slice(0, 4) : [];
    if (!hero.length) throw bad("Cada tema necesita al menos un banner principal.");
    const pr = src.promo || {};
    out[th] = {
      hero: hero.map(cleanSlide),
      promo: { ...cleanSlide(pr, 0), badge: cleanText(pr.badge, 14, "Etiqueta del banner promocional") },
    };
  }
  return out;
}
function validTz(tz) { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; } }
function localNow(tz, at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function resolveTheme(a, at = new Date()) {
  const sc = a.schedule || {};
  if (sc.enabled && sc.start && sc.end && validTz(sc.tz)) {
    const now = localNow(sc.tz, at);
    if (now >= sc.start && now < sc.end && THEMES.includes(sc.theme)) return { theme: sc.theme, scheduled: true };
  }
  return { theme: THEMES.includes(a.theme) ? a.theme : "general", scheduled: false };
}
async function loadAppearance(env) {
  const base = clone(DEFAULT_APPEARANCE);
  try {
    const r = await sb(env, "site_settings?key=eq.appearance&select=value", { service: true });
    const v = r[0] && r[0].value;
    if (v) {
      if (THEMES.includes(v.theme)) base.theme = v.theme;
      if (v.schedule) base.schedule = { ...base.schedule, ...v.schedule };
      if (v.content) for (const th of THEMES) if (v.content[th]) base.content[th] = { ...base.content[th], ...v.content[th] };
    }
  } catch (e) { /* sin la migración 0018 se usan los valores de fábrica */ }
  return base;
}
async function publicTheme(env) {
  const a = await loadAppearance(env);
  const r = resolveTheme(a);
  return new Response(JSON.stringify({ theme: r.theme, content: a.content[r.theme] }), { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=20" } });
}
async function appearanceGet(env, ctx) {
  need(ctx, "catalog.read");
  const a = await loadAppearance(env);
  return json({ ...a, active: resolveTheme(a), now_local: validTz(a.schedule.tz) ? localNow(a.schedule.tz) : null });
}
async function appearanceSave(env, ctx, body) {
  need(ctx, "catalog.write");
  const cur = await loadAppearance(env);
  const next = clone(cur);
  if (body.theme !== undefined) { if (!THEMES.includes(body.theme)) throw bad("Tema no válido."); next.theme = body.theme; }
  if (body.schedule !== undefined) {
    const sc = body.schedule || {};
    const re = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    const tz = String(sc.tz || "America/Caracas");
    if (!validTz(tz)) throw bad("Zona horaria no válida.");
    const enabled = !!sc.enabled;
    const start = String(sc.start || ""), end = String(sc.end || "");
    if (enabled && (!re.test(start) || !re.test(end))) throw bad("Pon la fecha de inicio y la de fin.");
    if (enabled && end <= start) throw bad("La fecha de fin debe ser posterior al inicio.");
    if (!THEMES.includes(sc.theme || "navidad")) throw bad("Tema programado no válido.");
    next.schedule = { enabled, theme: sc.theme || "navidad", start: re.test(start) ? start : "", end: re.test(end) ? end : "", tz };
  }
  if (body.content !== undefined) next.content = cleanContent(body.content);
  try { await sb(env, "site_settings?on_conflict=key", { method: "POST", service: true, headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: { key: "appearance", value: next, updated_at: new Date().toISOString(), updated_by: ctx.user.id } }); } catch (e) { const c = e && e.pg ? e.pg.code : null, st = e && e.pg ? e.pg.status : 0; throw bad(c === "42P01" || c === "PGRST205" || st === 404 ? "Supabase no encuentra la tabla site_settings. Corre el SQL 0018 y luego: notify pgrst, 'reload schema';" : "No se pudo guardar (" + (c || st || "error") + (e && e.pg && e.pg.message ? ": " + String(e.pg.message).slice(0, 120) : "") + ").", 409); }
  await audit(env, ctx.user.id, "appearance.update", "site_settings", null, null, { theme: next.theme, scheduled: next.schedule.enabled });
  return json({ ...next, active: resolveTheme(next), now_local: localNow(next.schedule.tz) });
}

// ---------- Modo mantenimiento: pantalla completa para visitantes, controlada desde el admin ----------
// Se guarda en site_settings (clave "maintenance"), así sobrevive a reinicios y despliegues.
// Está activo si el interruptor manual está en ON o si la programación (hora de Caracas u otra zona) está en curso.
const MAINT_DEF = {
  on: false,
  title: "SITIO EN MANTENIMIENTO",
  message: "El equipo de KRYTON está haciendo modificaciones en el sistema para ofrecerte una experiencia aún mejor.",
  sub: "¡Volveremos en unos momentos!",
  footer: "Gracias por tu paciencia",
  image: "",
  socials: { discord: "", telegram: "", whatsapp: "" },
  schedule: { enabled: false, start: "", end: "", tz: "America/Caracas" },
  since: null, off_at: null, by: null,
};
let maintCache = { at: 0, v: clone(MAINT_DEF) };
function mergeMaint(x) {
  const v = clone(MAINT_DEF);
  if (!x || typeof x !== "object") return v;
  v.on = x.on === true;
  for (const k of ["title", "message", "sub", "footer"]) if (typeof x[k] === "string" && x[k].trim()) v[k] = x[k].trim().slice(0, k === "message" ? 240 : 120);
  if (typeof x.image === "string") v.image = x.image;
  if (x.socials && typeof x.socials === "object") for (const k of ["discord", "telegram", "whatsapp"]) if (typeof x.socials[k] === "string") v.socials[k] = x.socials[k];
  if (x.schedule && typeof x.schedule === "object") v.schedule = { ...v.schedule, ...x.schedule };
  v.since = x.since || null; v.off_at = x.off_at || null; v.by = x.by || null;
  return v;
}
async function loadMaintenance(env, fresh = false) {
  if (!fresh && Date.now() - maintCache.at < 8000) return maintCache.v;
  let v = clone(MAINT_DEF);
  try {
    const r = await sb(env, "site_settings?key=eq.maintenance&select=value", { service: true });
    v = mergeMaint(r[0] && r[0].value);
  } catch (e) { /* sin la tabla site_settings no hay mantenimiento */ }
  maintCache = { at: Date.now(), v };
  return v;
}
// ¿Está activo ahora? (manual o por programación)
function maintActive(m, at = new Date()) {
  if (m.on) return { on: true, by: "manual" };
  const sc = m.schedule || {};
  if (sc.enabled && sc.start && sc.end && validTz(sc.tz)) {
    const now = localNow(sc.tz, at);
    if (now >= sc.start && now < sc.end) return { on: true, by: "schedule" };
  }
  return { on: false, by: null };
}
async function maintState(env) { const m = await loadMaintenance(env); return { m, ...maintActive(m) }; }
async function assertOpen(env) {
  const st = await maintState(env);
  if (st.on) throw bad(st.m.message, 503);
}
const publicMaint = (st) => ({
  on: st.on, title: st.m.title, message: st.m.message, sub: st.m.sub, footer: st.m.footer, image: st.m.image,
  socials: st.m.socials, until: st.on && st.by === "schedule" ? { at: st.m.schedule.end, tz: st.m.schedule.tz } : null,
});
async function publicMaintenance(env) {
  const st = await maintState(env);
  return new Response(JSON.stringify(st.on ? publicMaint(st) : { on: false }), { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
const adminMaint = (m) => ({ ...m, active: maintActive(m), now_local: validTz(m.schedule.tz) ? localNow(m.schedule.tz) : null });
async function maintenanceGet(env, ctx) {
  need(ctx, "catalog.read");
  return json(adminMaint(await loadMaintenance(env, true)));
}
const socialUrl = (label, v) => {
  v = String(v == null ? "" : v).trim();
  if (!v) return "";
  if (!/^https:\/\/[^\s"'<>]{4,300}$/.test(v)) throw bad(`${label}: escribe un enlace que empiece con https://`);
  return v;
};
async function maintenanceSave(env, ctx, body) {
  need(ctx, "catalog.write");
  limit(`maint:${ctx.user.id}`, 30, 60000);
  body = body && typeof body === "object" ? body : {};
  const cur = await loadMaintenance(env, true);
  const next = clone(cur);
  for (const [k, lab, max] of [["title", "Título", 80], ["message", "Mensaje principal", 240], ["sub", "Mensaje secundario", 120], ["footer", "Texto inferior", 120]]) {
    if (body[k] !== undefined) { const t = String(body[k] || "").trim(); if (t.length > max) throw bad(`${lab} es demasiado largo (máx. ${max}).`); next[k] = t || MAINT_DEF[k]; }
  }
  if (body.image !== undefined) {
    const im = String(body.image || "").trim();
    if (im && !/^(https:\/\/|\/img\/)[^\s"'<>]{2,300}$/.test(im)) throw bad("La imagen debe ser un enlace https:// o una ruta /img/…");
    next.image = im;
  }
  if (body.socials !== undefined) {
    const so = body.socials && typeof body.socials === "object" ? body.socials : {};
    next.socials = { discord: socialUrl("Discord", so.discord), telegram: socialUrl("Telegram", so.telegram), whatsapp: socialUrl("WhatsApp", so.whatsapp) };
  }
  if (body.schedule !== undefined) {
    const sc = body.schedule && typeof body.schedule === "object" ? body.schedule : {};
    const re = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    const tz = String(sc.tz || "America/Caracas");
    if (!validTz(tz)) throw bad("Zona horaria no válida.");
    const enabled = !!sc.enabled, start = String(sc.start || ""), end = String(sc.end || "");
    if (enabled && (!re.test(start) || !re.test(end))) throw bad("Pon la fecha de inicio y la de fin del mantenimiento.");
    if (enabled && end <= start) throw bad("La fecha de fin debe ser posterior al inicio.");
    next.schedule = { enabled, start: re.test(start) ? start : "", end: re.test(end) ? end : "", tz };
  }
  const who = String(ctx.username || ctx.user.id).slice(0, 60), nowIso = new Date().toISOString();
  if (body.on !== undefined) {
    const on = body.on === true;
    if (on !== cur.on) {
      next.on = on; next.by = who;
      if (on) { next.since = nowIso; next.off_at = null; } else { next.off_at = nowIso; }
    }
  }
  try { await sb(env, "site_settings?on_conflict=key", { method: "POST", service: true, headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: { key: "maintenance", value: next, updated_at: nowIso, updated_by: ctx.user.id } }); }
  catch (e) { throw bad("No se pudo guardar el modo mantenimiento.", 409); }
  maintCache = { at: Date.now(), v: next };
  await audit(env, ctx.user.id, next.on !== cur.on ? (next.on ? "maintenance.on" : "maintenance.off") : "maintenance.update", "site_settings", null, null, { on: next.on, scheduled: next.schedule.enabled });
  return json(adminMaint(next));
}

// Páginas que siguen disponibles en mantenimiento: panel admin, login, acceso CEO y la propia pantalla.
const MAINT_PAGE_OK = /^\/(admin|login|ceo|mantenimiento)(\.html)?\/?$/;
const IS_ASSET = /\.(css|js|webp|png|jpe?g|gif|avif|svg|ico|json|webmanifest|woff2?|txt|map|xml)$/i;
// Operaciones públicas que se cierran con el mantenimiento activo (catálogo, compra y recarga). /api/admin, login y bot de pagos siguen abiertos.
function maintGated(m, p) {
  if (/^\/api\/games(\/|$)/.test(p)) return m === "GET";
  if (p === "/api/orders" || p === "/api/steam/orders") return m === "POST";
  if (/^\/api\/steam\/games(\/|$)/.test(p)) return m === "GET";
  if (/^\/api\/orders\/[0-9a-f-]{36}\/(pay-balance|proof)$/i.test(p)) return true;
  return /^\/api\/(payment-methods|check-id|verify-player\/status|topups(\/amount)?|spin|redeem)$/.test(p);
}
async function maintenancePage(env, request, url, st) {
  let res = await env.ASSETS.fetch(new Request(new URL("/mantenimiento", url.origin).toString(), { method: "GET", headers: { accept: "text/html" } }));
  if (res.status >= 300 && res.status < 400 && res.headers.get("location")) res = await env.ASSETS.fetch(new Request(new URL(res.headers.get("location"), url.origin).toString()));
  const h = new Headers(res.headers);
  h.set("cache-control", "no-store"); h.set("retry-after", "600"); h.set("x-robots-tag", "noindex");
  return new Response(request.method === "HEAD" ? null : res.body, { status: 503, headers: h });
}

async function createOrder(env, request) {
  const user = await needUser(env, request);
  limit(`order:${user.id}`, 15, 60000);
  if (!(await dbHit(env, `order:${user.id}`, 20, 60))) throw bad("Demasiados intentos. Espera un momento e inténtalo de nuevo.", 429);
  await assertOpen(env);
  const input = await readBody(request);
  if (!input.product_id || typeof input.player !== "object" || !input.player) throw bad("Datos incompletos.");
  const pid = uuidOrFail(input.product_id);
  // Gift cards no piden ID de jugador: el código se entrega en el pedido.
  const kr = await sb(env, `products?id=eq.${pid}&select=games(kind,slug)`, { service: true });
  // Los regalos de Steam solo se piden por /api/steam/orders (precio vigente y enlace validado).
  if (kr[0] && kr[0].games && kr[0].games.slug === STEAM_SLUG) throw bad("Compra este juego desde la sección Steam.", 409);
  const isGift = !!(kr[0] && kr[0].games && kr[0].games.kind === "giftcard");
  const playerId = isGift ? "giftcard" : String(input.player.player_id || "").trim().slice(0, 64);
  if (!playerId) throw bad("Falta el ID del jugador.");
  const coupon = String(input.coupon || "").trim().slice(0, 32) || null;
  const qty = input.quantity == null ? 1 : Number(input.quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 10) throw bad("Cantidad inválida.");
  // El precio y el descuento los calcula la base de datos, nunca el navegador.
  const r = await rpc(env, "create_order", {
    p_user: user.id,
    p_product: pid,
    p_player: isGift ? { player_id: "giftcard", server: "" } : { player_id: playerId, server: String(input.player.server || "").trim().slice(0, 64) },
    p_coupon: coupon,
    p_use_coins: input.use_coins === true,
    p_qty: qty,
  });
  return json(r);
}

// ---------- Pago: métodos, pedido y comprobante ----------
const KINDS = ["pago_movil", "transferencia", "zelle", "binance", "usdt", "efectivo", "otro"];
const money = (n) => Math.round(Number(n) * 100) / 100;
const expectedIn = (order, currency) =>
  RATE_CUR.includes(currency) ? money(Number(order.amount_usd) * Number(order.rate_applied || 0)) : money(order.amount_usd);

async function paymentMethods(env, request) {
  const user = await needUser(env, request);
  const p = await sb(env, `profiles?id=eq.${user.id}&select=country`, { service: true });
  const country = p[0] && p[0].country;
  if (!country) throw bad("Elige tu país para continuar.", 409);
  return json(await sb(env, `payment_methods?active=eq.true&country=eq.${zoneOf(country)}&select=id,name,kind,currency,instructions,min_usd&order=sort_order.asc,name.asc`, { service: true }));
}

let lastPoke = 0;
async function myOrder(env, request, id, ectx) {
  const user = await needUser(env, request);
  id = uuidOrFail(id);
  const rows = await sb(env,
    `orders?id=eq.${id}&user_id=eq.${user.id}&select=${encodeURIComponent("id,status,quantity,amount_usd,discount_usd,rate_applied,country,player_details,created_at,products(name,games(name,slug,icon_url,category,kind))")}`,
    { service: true });
  if (!rows.length) throw bad("Pedido no encontrado.", 404);
  // Mientras el pedido se está entregando, cada consulta del cliente empuja la entrega (sin esperar al reloj de 1 minuto).
  if ((rows[0].status === "paid" || rows[0].status === "delivering") && Date.now() - lastPoke > 1500) { lastPoke = Date.now(); kick(ectx, env); }
  const wantItems = rows[0].status === "completed" && rows[0].products && rows[0].products.games && rows[0].products.games.kind === "giftcard";
  const [fr, proofs] = await Promise.all([
    wantItems ? sb(env, `fulfillments?order_id=eq.${id}&select=delivery_items`, { service: true }) : Promise.resolve(null),
    sb(env, `payment_proofs?order_id=eq.${id}&select=status,reject_reason,created_at,payment_methods(name)&order=created_at.desc&limit=1`, { service: true }),
  ]);
  const items = fr && fr[0] && Array.isArray(fr[0].delivery_items) ? fr[0].delivery_items : null;
  let giftFailed = false;
  if (rows[0].status === "delivering" && rows[0].products && rows[0].products.games && rows[0].products.games.slug === STEAM_SLUG) {
    const f = await sb(env, `fulfillments?order_id=eq.${id}&select=status`, { service: true });
    giftFailed = !!(f[0] && f[0].status === "failed");
  }
  return json({ ...rows[0], proof: proofs[0] || null, delivery_items: items, gift_failed: giftFailed });
}

function imageType(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["image/jpeg", "jpg"];
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ["image/png", "png"];
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return ["image/webp", "webp"];
  return null;
}

async function storageUpload(env, path, bytes, type, bucket = "proofs") {
  const r = await fetch(`${env.SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: { ...authHeaders(env.SUPABASE_SERVICE_ROLE_KEY), "content-type": type, "x-upsert": "false", "cache-control": "max-age=31536000" },
    body: bytes,
  });
  if (!r.ok) throw new Error("storage_upload");
}
async function storageRemove(env, path, bucket = "proofs") {
  try {
    await fetch(`${env.SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, { method: "DELETE", headers: authHeaders(env.SUPABASE_SERVICE_ROLE_KEY) });
  } catch (e) { /* mejor esfuerzo */ }
}

// Aviso al Telegram del dueño (sin datos sensibles: solo que hay algo por revisar). Si no está configurado, no hace nada.
// ---- Avisos push (Web Push sin contenido: el navegador del dueño muestra un aviso genérico) ----
const b64u = (buf) => { let t = ""; new Uint8Array(buf).forEach((c) => (t += String.fromCharCode(c))); return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const enc8 = (s) => new TextEncoder().encode(s);
let _vapid = null;
async function vapidKeys(env) {
  if (_vapid) return _vapid;
  let r = await sb(env, "push_config?id=eq.1&select=pub,jwk", { service: true });
  if (!r.length) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const pub = b64u(await crypto.subtle.exportKey("raw", kp.publicKey));
    await sb(env, "push_config?on_conflict=id", { method: "POST", service: true, headers: { prefer: "resolution=ignore-duplicates,return=minimal" }, body: { id: 1, pub, jwk } });
    r = await sb(env, "push_config?id=eq.1&select=pub,jwk", { service: true });
  }
  const key = await crypto.subtle.importKey("jwk", r[0].jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  _vapid = { pub: r[0].pub, key };
  return _vapid;
}
async function pushOne(env, v, sub) {
  const aud = new URL(sub.endpoint).origin;
  const head = b64u(enc8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc8(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:prds33735435@gmail.com" })));
  const sig = b64u(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, v.key, enc8(`${head}.${body}`)));
  const res = await fetch(sub.endpoint, { method: "POST", headers: { authorization: `vapid t=${head}.${body}.${sig}, k=${v.pub}`, ttl: "86400", urgency: "high" } });
  if (res.status === 404 || res.status === 410) await sb(env, `push_subs?id=eq.${sub.id}`, { method: "DELETE", service: true });
}
async function pushAll(env, userId = null) {
  try {
    const subs = await sb(env, `push_subs?select=id,endpoint&limit=50${userId ? `&user_id=eq.${userId}` : ""}`, { service: true });
    if (!subs.length) return 0;
    const v = await vapidKeys(env);
    await Promise.all(subs.map((x) => pushOne(env, v, x).catch(() => {})));
    return subs.length;
  } catch (e) { return 0; /* un fallo de avisos nunca debe afectar al cliente */ }
}
async function pushTest(env, ctx) { return json({ sent: await pushAll(env, ctx.user.id) }); }
async function pushKey(env) { return json({ key: (await vapidKeys(env)).pub }); }
async function pushSubscribe(env, ctx, body) {
  const ep = String((body && body.endpoint) || "");
  if (!/^https:\/\/[^\s]{10,600}$/.test(ep)) throw bad("Suscripción no válida.");
  let host = ""; try { host = new URL(ep).hostname.toLowerCase(); } catch (e) {}
  if (!/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com)$/.test(host)) throw bad("Servicio de avisos no reconocido.");
  await sb(env, "push_subs?on_conflict=endpoint", { method: "POST", service: true, headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: { user_id: ctx.user.id, endpoint: ep } });
  return json({ ok: true });
}
async function pushUnsubscribe(env, ctx, body) {
  const ep = String((body && body.endpoint) || "");
  if (ep) await sb(env, `push_subs?endpoint=eq.${encodeURIComponent(ep)}&user_id=eq.${ctx.user.id}`, { method: "DELETE", service: true });
  return json({ ok: true });
}

async function notifyAdmin(env, text) {
  await pushAll(env);
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
    });
  } catch (e) { /* un fallo de Telegram nunca debe afectar al cliente */ }
}
const tell = (ectx, env, text) => { const p = notifyAdmin(env, text); if (ectx && ectx.waitUntil) ectx.waitUntil(p); };

async function submitProof(env, request, id) {
  const user = await needUser(env, request);
  limit(`proof:${user.id}`, 8, 60000);
  if (!(await dbHit(env, `proof:${user.id}`, 10, 60))) throw bad("Demasiados intentos. Espera un momento e inténtalo de nuevo.", 429);
  id = uuidOrFail(id);
  if (Number(request.headers.get("content-length") || 0) > 6 * 1024 * 1024) throw bad("La captura es demasiado pesada (máximo 5 MB).", 413);
  const form = await request.formData().catch(() => null);
  if (!form) throw bad("Datos inválidos.");
  const own = await sb(env, `orders?id=eq.${id}&user_id=eq.${user.id}&select=country`, { service: true });
  if (!own.length) throw bad("Pedido no encontrado.", 404);
  if (own[0].country === "GL") throw bad("En tu país los pedidos se pagan con saldo. Recarga tu saldo y paga desde ahí.", 409);
  const methodId = uuidOrFail(form.get("method_id"));
  const reference = coerce({ t: "text", label: "Referencia", req: true, upper: true, max: 64, re: /^[A-Z0-9._-]{4,64}$/ }, String(form.get("reference") || "").replace(/\s+/g, ""));
  const file = form.get("proof");
  if (!file || typeof file === "string" || !file.size) throw bad("Adjunta la captura del pago.");
  if (file.size > 5 * 1024 * 1024) throw bad("La captura es demasiado pesada (máximo 5 MB).", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = imageType(bytes);
  if (!kind) throw bad("La captura debe ser una imagen JPG, PNG o WEBP.");
  const path = `${user.id}/${id}-${rnd(8).toLowerCase()}.${kind[1]}`;
  await storageUpload(env, path, bytes, kind[0]);
  try {
    const r = await rpc(env, "submit_proof", { p_user: user.id, p_order: id, p_method: methodId, p_ref: reference, p_path: path });
    return json(r, 201);
  } catch (e) {
    await storageRemove(env, path);
    throw e;
  }
}

function sameSecret(a, b) {
  if (!a || !b) return Promise.resolve(false);
  const enc = new TextEncoder();
  return Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]).then(([x, y]) => {
    const u = new Uint8Array(x), v = new Uint8Array(y);
    let d = 0;
    for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
    return d === 0;
  });
}

// El bot (SMS del banco, API de Binance, etc.) avisa aquí cada pago recibido. Requiere BOT_SECRET en Cloudflare.
async function botPayment(env, request) {
  if (!env.BOT_SECRET) return json({ error: "No encontrado" }, 404);
  if (!(await sameSecret(request.headers.get("x-bot-key") || "", env.BOT_SECRET))) return json({ error: "No autorizado." }, 401);
  const b = await readBody(request);
  const kind = coerce({ t: "enum", label: "Tipo", list: KINDS, req: true }, b.kind);
  const reference = coerce({ t: "text", label: "Referencia", req: true, upper: true, max: 64, re: /^[A-Z0-9._-]{4,64}$/ }, b.reference);
  const amount = coerce({ t: "num", label: "Monto", req: true, min: 0.01, max: 100000000 }, b.amount);
  const currency = coerce({ t: "enum", label: "Moneda", list: CURRENCIES, req: true }, b.currency);
  const r = await rpc(env, "register_incoming", { p_kind: kind, p_ref: reference, p_amount: amount, p_currency: currency, p_source: String(b.source || "bot").slice(0, 40) });
  return json(r);
}

// ---------- Cuenta del usuario: perfil, canje y ruleta ----------
async function myProfile(env, id) {
  const rows = await sb(env, `profiles?id=eq.${id}&select=username,balance_usd,points,spins,coins,banned,country,avatar_url,avatar_frame`, { service: true });
  return rows[0] || { username: null, balance_usd: 0, points: 0, spins: 0, coins: 0, banned: false, country: null };
}

async function me(env, request) {
  const user = await needUser(env, request);
  const p = await myProfile(env, user.id);
  return json({ avatar_url: p.avatar_url || null, avatar_frame: p.avatar_frame || "azul", username: p.username, balance_usd: p.balance_usd, points: p.points, spins: p.spins, coins: p.coins, country: p.country });
}

// Foto de perfil: el teléfono ya la recorta y comprime; aquí solo se aceptan WEBP/JPEG pequeños.
const AVATARS = "avatars", FRAMES = ["azul", "naranja", "verde", "turquesa", "coral", "plata"];
async function avatarSave(env, request) {
  const user = await needUser(env, request);
  limit(`avatar:${user.id}`, 6, 60000);
  if (!(await dbHit(env, `avatar:${user.id}`, 20, 3600))) throw bad("Cambiaste la foto muchas veces. Intenta más tarde.", 429);
  if (Number(request.headers.get("content-length") || 0) > 400 * 1024) throw bad("La foto es demasiado pesada.", 413);
  const form = await request.formData().catch(() => null);
  const file = form && form.get("foto");
  if (!file || typeof file === "string" || !file.size) throw bad("Elige una foto.");
  if (file.size > 300 * 1024) throw bad("La foto es demasiado pesada.", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const t = imageType(bytes);
  if (!t || t[1] === "png") throw bad("Formato de imagen no válido.");
  const name = `${crypto.randomUUID()}.${t[1]}`;
  await storageUpload(env, name, bytes, t[0], AVATARS);
  const url = `${env.SUPABASE_URL}/storage/v1/object/public/${AVATARS}/${name}`;
  await avatarSet(env, user.id, url);
  return json({ avatar_url: url });
}
async function avatarSet(env, id, url) {
  const old = (await myProfile(env, id)).avatar_url;
  await sb(env, `profiles?id=eq.${id}`, { method: "PATCH", service: true, body: { avatar_url: url } });
  if (old) await storageRemove(env, old.split("/").pop(), AVATARS);
}
async function avatarRemove(env, request) {
  const user = await needUser(env, request);
  await avatarSet(env, user.id, null);
  return json({ avatar_url: null });
}
async function avatarFrame(env, request) {
  const user = await needUser(env, request);
  limit(`frame:${user.id}`, 30, 60000);
  const frame = String((await readBody(request)).frame || "");
  if (!FRAMES.includes(frame)) throw bad("Color no válido.");
  await sb(env, `profiles?id=eq.${user.id}`, { method: "PATCH", service: true, body: { avatar_frame: frame } });
  return json({ avatar_frame: frame });
}

// El país se elige una sola vez (el cliente no puede cambiarlo después; lo cambia un administrador).
async function setCountry(env, request) {
  limit(`country:${clientIp(request)}`, 10, 60000);
  const user = await needUser(env, request);
  const b = await readBody(request);
  const country = asCountry(b.country);
  if (!country) throw bad("Elige un país de la lista.");
  const rows = await sb(env, `profiles?id=eq.${user.id}&country=is.null`, { method: "PATCH", service: true, headers: { prefer: "return=representation" }, body: { country } });
  if (!rows.length) throw bad("Tu país ya está definido. Si necesitas cambiarlo, escríbenos por soporte.", 409);
  return json({ country });
}

async function redeem(env, request) {
  const user = await needUser(env, request);
  limit(`redeem:${user.id}`, 8, 60000);
  const b = await readBody(request);
  const code = String(b.code || "").trim().slice(0, 32);
  if (!code) throw bad("Escribe un código.");
  return json(await rpc(env, "redeem_code", { p_user: user.id, p_code: code }));
}

async function wheelInfo(env, request) {
  const rows = await sb(env, "wheel_prizes?active=eq.true&select=id,label,prize_type,value,weight&order=created_at.asc,id.asc", { service: true });
  const total = rows.reduce((t, x) => t + Number(x.weight), 0);
  const prizes = rows.map((x) => ({ id: x.id, label: x.label, prize_type: x.prize_type, value: Number(x.value), pct: total ? Math.round((Number(x.weight) * 1000) / total) / 10 : 0 }));
  const user = await userFromToken(env, request);
  const spins = user ? (await myProfile(env, user.id)).spins : 0;
  return json({ prizes, spins });
}

async function spin(env, request) {
  const user = await needUser(env, request);
  limit(`spin:${user.id}`, 20, 60000);
  const prize = await rpc(env, "spin_wheel", { p_user: user.id });
  const p = await myProfile(env, user.id);
  return json({ prize, spins: p.spins, balance_usd: p.balance_usd, points: p.points, coins: p.coins });
}

// ---------- Inicio de sesión con correo O usuario ----------
// Si en Supabase está activada la protección CAPTCHA, el token de Turnstile se reenvía tal cual (Supabase lo verifica).
const captchaMeta = (t) => { const v = String(t || "").slice(0, 2100); return v ? { gotrue_meta_security: { captcha_token: v } } : {}; };

async function login(env, request) {
  limit(`login:${clientIp(request)}`, 12, 60000);
  if (!(await dbHit(env, `login:${clientIp(request)}`, 20, 60))) throw bad("Demasiados intentos. Espera un momento e inténtalo de nuevo.", 429);
  const input = await request.json().catch(() => null);
  const ident = String((input && input.identifier) || "").trim().slice(0, 120);
  const password = String((input && input.password) || "").slice(0, 200);
  if (!ident || !password) return json({ error: "Completa usuario y contraseña." }, 400);
  const fail = () => json({ error: "Usuario o contraseña incorrectos." }, 401);

  let email = ident;
  if (/@nexora\.invalid$/i.test(ident)) return fail(); // correo interno del acceso SSECEO: solo entra por /ceo
  if (!ident.includes("@")) {
    if (!/^[A-Za-z0-9_]{3,20}$/.test(ident)) return fail();
    const rows = await sb(env, `profiles?username=eq.${encodeURIComponent(ident)}&select=id`, { service: true });
    if (!rows.length) return fail();
    const u = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${rows[0].id}`, { headers: authHeaders(env.SUPABASE_SERVICE_ROLE_KEY) });
    if (!u.ok) return fail();
    email = (await u.json()).email;
  }
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: authHeaders(env.SUPABASE_ANON_KEY),
    body: JSON.stringify({ email, password, ...captchaMeta(input && input.captcha) }),
  });
  if (!res.ok) return fail();
  const s = await res.json();
  if (s.user && s.user.id) {
    const p = await sb(env, `profiles?id=eq.${s.user.id}&select=banned`, { service: true });
    if (p[0] && p[0].banned) return json({ error: "Tu cuenta está suspendida. Escríbenos por soporte." }, 403);
  }
  return json({ access_token: s.access_token, refresh_token: s.refresh_token });
}

const RESERVED_NAMES = /^(admin|administrador|administrator|owner|ceo|ssceo|root|system|sistema|staff|soporte|support|ayuda|help|moderador|moderator|nexora|nexora_?(admin|oficial|official|soporte|support|team|staff)|kryton|kryton_?team|oficial|official|null|undefined)$/i;
async function usernameAvailable(env, url, request) {
  if (request) limit(`uname:${clientIp(request)}`, 30, 60000);
  const u = (url.searchParams.get("u") || "").trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(u)) return json({ available: false });
  if (RESERVED_NAMES.test(u)) return json({ available: false });
  const rows = await sb(env, `profiles?username=eq.${encodeURIComponent(u)}&select=id`, { service: true });
  return json({ available: rows.length === 0 });
}

// ======================================================================
//  PANEL DE ADMINISTRACIÓN
// ======================================================================
const ALL_PERMS = [
  "stats", "catalog.read", "catalog.write", "users.read", "users.grant", "orders.read", "orders.write",
  "payments.write", "rates.write", "coupons.write", "codes.write", "wheel.write", "audit.read",
];
const PERMS = {
  owner: ["*"],
  admin: ["stats", "catalog.read", "catalog.write", "users.read", "users.grant", "orders.read", "orders.write", "payments.write", "rates.write", "coupons.write", "codes.write", "wheel.write", "audit.read"],
  operator: ["stats", "catalog.read", "users.read", "orders.read", "orders.write"],
  finance: ["stats", "catalog.read", "users.read", "orders.read", "payments.write", "rates.write"],
  support: ["catalog.read", "users.read", "orders.read"],
};
const ROLES = ["owner", "admin", "operator", "finance", "support", "customer"];

const has = (ctx, perm) => ctx.perms.includes("*") || ctx.perms.includes(perm);
const need = (ctx, perm) => { if (!has(ctx, perm)) throw bad("Tu rol no permite esta acción.", 403); };

// Verificación en 2 pasos del panel: con ADMIN_MFA=1 solo entra quien ya verificó su código (el token trae aal2).
const mfaOn = (env) => String(env.ADMIN_MFA || "") === "1";
function tokenAal(request) {
  try {
    const t = (request.headers.get("authorization") || "").slice(7).split(".")[1];
    const j = JSON.parse(atob(t.replace(/-/g, "+").replace(/_/g, "/")));
    return j.aal || "aal1";
  } catch (e) { return "aal1"; }
}
async function staff(env, request, soft = false) {
  const user = await userFromToken(env, request);
  if (!user) throw bad("Inicia sesión.", 401);
  const rows = await sb(env, `profiles?id=eq.${user.id}&select=role,banned,username`, { service: true });
  const p = rows[0];
  if (!p || p.banned || !PERMS[p.role]) throw bad("Sin permiso.", 403);
  const pending = mfaOn(env) && tokenAal(request) !== "aal2";
  if (pending && !soft) throw bad("Verifica tu código de 2 pasos para entrar al panel.", 428);
  return { user, role: p.role, username: p.username, perms: PERMS[p.role], mfaPending: pending };
}

async function audit(env, actor, action, type, id, before, after) {
  try {
    await sb(env, "audit_logs", {
      method: "POST", service: true, headers: { prefer: "return=representation" },
      body: { actor, action, object_type: type, object_id: id ? String(id) : null, before: before || null, after: after || null },
    });
  } catch (e) { /* la auditoría no debe tumbar la acción ya hecha */ }
}

const rnd = (n) => {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, (x) => a[x % a.length]).join("");
};

// --- Validación de campos (lista blanca: solo se guarda lo que está aquí) ---
function coerce(s, raw) {
  const empty = raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "");
  if (empty) {
    if ("def" in s) return s.def;
    if (s.req) throw bad(`${s.label} es obligatorio.`);
    return null;
  }
  switch (s.t) {
    case "text": {
      let v = String(raw).trim();
      if (s.upper) v = v.toUpperCase();
      if (v.length > (s.max || 120)) throw bad(`${s.label} es demasiado largo.`);
      if (s.re && !s.re.test(v)) throw bad(`${s.label} tiene un formato no válido.`);
      return v;
    }
    case "num": {
      const n = Number(raw);
      if (!Number.isFinite(n)) throw bad(`${s.label} debe ser un número.`);
      if (s.int && !Number.isInteger(n)) throw bad(`${s.label} debe ser un número entero.`);
      if (s.min != null && n < s.min) throw bad(`${s.label} no puede ser menor que ${s.min}.`);
      if (s.max != null && n > s.max) throw bad(`${s.label} no puede ser mayor que ${s.max}.`);
      return Math.round(n * 10000) / 10000;
    }
    case "enum":
      if (!s.list.includes(String(raw))) throw bad(`${s.label} no es válido.`);
      return String(raw);
    case "bool": return raw === true || raw === "true" || raw === 1;
    case "uuid": return uuidOrFail(raw);
    case "ts": {
      const d = new Date(raw);
      if (isNaN(d)) throw bad(`${s.label} no es una fecha válida.`);
      return d.toISOString();
    }
    case "fields": {
      const arr = (Array.isArray(raw) ? raw : String(raw).split(",")).map((x) => String(x).trim()).filter(Boolean);
      if (!arr.length || arr.some((x) => !["player_id", "server"].includes(x))) throw bad(`${s.label} no es válido.`);
      return arr;
    }
  }
  throw bad("Campo no válido.");
}

function clean(spec, body, mode) {
  const out = {};
  for (const [k, s] of Object.entries(spec)) {
    if (mode === "update" && (s.once || !(k in body))) continue;
    out[k] = coerce(s, body[k]);
  }
  return out;
}

const ST = ["draft", "active", "paused"];
const RES = {
  games: {
    table: "games", read: "catalog.read", write: "catalog.write", order: "sort_order.asc,name.asc", select: "*",
    spec: {
      slug: { t: "text", label: "Slug", req: true, once: true, max: 40, re: /^[a-z0-9-]{2,40}$/ },
      name: { t: "text", label: "Nombre", req: true, max: 80 },
      category: { t: "text", label: "Categoría", req: true, max: 60 },
      description: { t: "text", label: "Descripción", max: 300 },
      icon_url: { t: "text", label: "Logo (enlace https://…)", max: 300, re: /^(https:\/\/|\/img\/)[^\s"'<>]+$/ },
      required_fields: { t: "fields", label: "Datos requeridos", def: ["player_id"] },
      status: { t: "enum", label: "Estado", list: ST, def: "draft" },
      provider_game: { t: "text", label: "Código del juego en el proveedor", max: 40, re: /^[A-Za-z0-9_-]{1,40}$/ },
      kind: { t: "enum", label: "Tipo", list: ["game", "giftcard"], def: "game", once: true },
      region_label: { t: "text", label: "Nombre de la región", max: 40 },
      sort_order: { t: "num", label: "Orden", int: true, min: 0, max: 9999, def: 100 },
    },
  },
  products: {
    table: "products", read: "catalog.read", write: "catalog.write", order: "created_at.desc", select: "*,games(name,slug)",
    spec: {
      game_id: { t: "uuid", label: "Juego", req: true },
      sku: { t: "text", label: "SKU", max: 60, upper: true, once: true, re: /^[A-Z0-9_-]{3,60}$/ },
      name: { t: "text", label: "Nombre del paquete", req: true, max: 80 },
      external_sku: { t: "text", label: "Nombre del paquete en el proveedor", max: 80 },
      cost: { t: "num", label: "Costo", min: 0, max: 1000000, def: 0 },
      cost_currency: { t: "enum", label: "Moneda del costo", list: ["USD", "VES", "USDT"], def: "USD" },
      price_usd: { t: "num", label: "Precio en USD", req: true, min: 0, max: 100000 },
      delivery_type: { t: "enum", label: "Entrega", list: ["manual", "code", "api"], def: "manual" },
      old_price_usd: { t: "num", label: "Precio anterior (USD)", min: 0.01, max: 100000 },
      max_qty: { t: "num", label: "Cantidad máxima por pedido", min: 1, max: 10, int: true, def: 1 },
      status: { t: "enum", label: "Estado", list: ST, def: "active" },
    },
    async beforeCreate(env, out) {
      if (out.sku) return;
      const g = await sb(env, `games?id=eq.${out.game_id}&select=slug`, { service: true });
      if (!g.length) throw bad("Juego no encontrado.");
      const base = `${g[0].slug}-${out.name}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 48).replace(/-+$/, "");
      out.sku = `${base}-${rnd(3)}`;
    },
  },
  paymethods: {
    table: "payment_methods", read: "payments.write", write: "payments.write", order: "sort_order.asc,name.asc", select: "*",
    spec: {
      name: { t: "text", label: "Nombre", req: true, max: 60 },
      kind: { t: "enum", label: "Tipo", list: KINDS, req: true },
      country: { t: "enum", label: "País", list: ZONES, req: true },
      currency: { t: "enum", label: "Moneda", list: CURRENCIES, req: true },
      instructions: { t: "text", label: "Datos para pagar", req: true, max: 800 },
      min_usd: { t: "num", label: "Mínimo en USD", min: 0, max: 100000, def: 0 },
      active: { t: "bool", label: "Activo", def: true },
      sort_order: { t: "num", label: "Orden", int: true, min: 0, max: 9999, def: 100 },
    },
  },
  coupons: {
    table: "coupons", read: "coupons.write", write: "coupons.write", order: "created_at.desc", select: "*,games(name)",
    spec: {
      code: { t: "text", label: "Código", req: true, upper: true, once: true, max: 32, re: /^[A-Z0-9_-]{3,32}$/ },
      kind: { t: "enum", label: "Tipo", list: ["percent", "fixed"], req: true },
      value: { t: "num", label: "Valor", req: true, min: 0.01, max: 100000 },
      min_amount_usd: { t: "num", label: "Compra mínima", min: 0, max: 100000, def: 0 },
      max_uses: { t: "num", label: "Usos máximos", int: true, min: 1, max: 10000000 },
      game_id: { t: "uuid", label: "Juego" },
      expires_at: { t: "ts", label: "Vence" },
      active: { t: "bool", label: "Activo", def: true },
    },
    check(o) { if (o.kind === "percent" && o.value > 100) throw bad("El porcentaje no puede pasar de 100."); },
  },
  codes: {
    table: "redeem_codes", read: "codes.write", write: "codes.write", order: "created_at.desc", select: "*",
    spec: {
      code: { t: "text", label: "Código", req: true, upper: true, once: true, max: 32, re: /^[A-Z0-9_-]{3,32}$/ },
      reward_type: { t: "enum", label: "Premio", list: ["balance", "points", "spins", "coins"], req: true },
      reward_value: { t: "num", label: "Cantidad", req: true, min: 0.01, max: 100000 },
      max_uses: { t: "num", label: "Usos máximos", int: true, min: 1, max: 10000000 },
      expires_at: { t: "ts", label: "Vence" },
      active: { t: "bool", label: "Activo", def: true },
    },
    check(o) { if (o.reward_type !== "balance" && !Number.isInteger(o.reward_value)) throw bad("Puntos, giros y NexoCoins deben ser números enteros."); },
  },
  prizes: {
    table: "wheel_prizes", read: "wheel.write", write: "wheel.write", order: "created_at.asc", select: "*",
    spec: {
      label: { t: "text", label: "Nombre del premio", req: true, max: 40 },
      prize_type: { t: "enum", label: "Tipo", list: ["none", "balance", "points", "spins", "coins"], req: true },
      value: { t: "num", label: "Cantidad", min: 0, max: 100000, def: 0 },
      weight: { t: "num", label: "Peso (probabilidad)", int: true, req: true, min: 1, max: 1000 },
      active: { t: "bool", label: "Activo", def: true },
    },
    check(o) {
      if (o.prize_type !== "none" && !(o.value > 0)) throw bad("Este premio necesita una cantidad mayor que 0.");
      if ((o.prize_type === "points" || o.prize_type === "spins" || o.prize_type === "coins") && !Number.isInteger(o.value)) throw bad("Puntos, giros y NexoCoins deben ser enteros.");
    },
  },
};

async function upsertPrice(env, productId, country, price) {
  await sb(env, "product_prices?on_conflict=product_id,country", {
    method: "POST", service: true, headers: { prefer: "resolution=merge-duplicates,return=minimal" },
    body: { product_id: productId, country, price_usd: price, updated_at: new Date().toISOString() },
  });
}

// Precios por país: GET lista todos; POST fija (o borra si el precio va vacío) el precio de un paquete en un país.
async function pricesList(env, ctx) {
  need(ctx, "catalog.read");
  return json(await sb(env, "product_prices?select=product_id,country,price_usd&limit=5000", { service: true }));
}
async function priceSet(env, ctx, body) {
  need(ctx, "catalog.write");
  const product = uuidOrFail(body.product_id);
  const country = asZone(body.country);
  if (!country) throw bad("Zona no válida (VE, DO o GL).");
  const prod = await sb(env, `products?id=eq.${product}&select=id`, { service: true });
  if (!prod.length) throw bad("Paquete no encontrado.", 404);
  const empty = body.price_usd === null || body.price_usd === undefined || String(body.price_usd).trim() === "";
  if (empty) {
    await sb(env, `product_prices?product_id=eq.${product}&country=eq.${country}`, { method: "DELETE", service: true });
    await audit(env, ctx.user.id, "price.remove", "product_prices", product, null, { country });
    return json({ product_id: product, country, price_usd: null });
  }
  const price = coerce({ t: "num", label: "Precio", req: true, min: 0, max: 100000 }, body.price_usd);
  await upsertPrice(env, product, country, price);
  if (country === "VE") await sb(env, `products?id=eq.${product}`, { method: "PATCH", service: true, body: { price_usd: price } });
  await audit(env, ctx.user.id, "price.set", "product_prices", product, null, { country, price });
  return json({ product_id: product, country, price_usd: price });
}

async function resList(env, ctx, name, url) {
  const r = RES[name];
  need(ctx, r.read);
  // Para un solo juego se piden solo sus paquetes (la lista completa puede ser muy larga con muchas regiones).
  const gid = name === "products" && url ? url.searchParams.get("game_id") : null;
  const f = gid ? `&game_id=eq.${uuidOrFail(gid)}` : "";
  let rows = await sb(env, `${r.table}?select=${encodeURIComponent(r.select)}&order=${r.order}&limit=${name === "products" ? 5000 : 500}${f}`, { service: true });
  if (name === "products" && !has(ctx, "catalog.write")) {
    rows = rows.map(({ cost, cost_currency, external_sku, ...x }) => x);
  }
  return json(rows);
}

async function resCreate(env, ctx, name, body) {
  const r = RES[name];
  need(ctx, r.write);
  const out = clean(r.spec, body, "create");
  if (r.check) r.check(out);
  if (r.beforeCreate) await r.beforeCreate(env, out);
  const rows = await sb(env, r.table, { method: "POST", service: true, headers: { prefer: "return=representation" }, body: out });
  if (name === "products") await upsertPrice(env, rows[0].id, "VE", out.price_usd);
  await audit(env, ctx.user.id, `${name}.create`, name, rows[0].id, null, rows[0]);
  return json(rows[0], 201);
}

async function resUpdate(env, ctx, name, id, body) {
  const r = RES[name];
  need(ctx, r.write);
  id = uuidOrFail(id);
  const cur = await sb(env, `${r.table}?id=eq.${id}&select=*`, { service: true });
  if (!cur.length) throw bad("No encontrado.", 404);
  const out = clean(r.spec, body, "update");
  if (!Object.keys(out).length) throw bad("No hay nada que cambiar.");
  if (r.check) r.check({ ...cur[0], ...out });
  const rows = await sb(env, `${r.table}?id=eq.${id}`, { method: "PATCH", service: true, headers: { prefer: "return=representation" }, body: out });
  if (name === "products" && "price_usd" in out) await upsertPrice(env, id, "VE", out.price_usd);
  await audit(env, ctx.user.id, `${name}.update`, name, id, cur[0], rows[0]);
  return json(rows[0]);
}

// --- Usuarios ---
async function usersList(env, ctx, url) {
  need(ctx, "users.read");
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 60);
  const [profiles, auth] = await Promise.all([
    sb(env, "profiles?select=id,username,display_name,role,balance_usd,points,spins,coins,banned,country,created_at&order=created_at.desc&limit=200", { service: true }),
    fetch(`${env.SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=200`, { headers: authHeaders(env.SUPABASE_SERVICE_ROLE_KEY) })
      .then((r) => (r.ok ? r.json() : { users: [] })).catch(() => ({ users: [] })),
  ]);
  const mail = new Map((auth.users || []).map((u) => [u.id, { email: u.email, last: u.last_sign_in_at }]));
  let rows = profiles.map((p) => ({ ...p, email: (mail.get(p.id) || {}).email || null, last_sign_in: (mail.get(p.id) || {}).last || null }));
  if (q) rows = rows.filter((u) => [u.username, u.display_name, u.email].some((v) => v && String(v).toLowerCase().includes(q)));
  return json(rows);
}

async function isCeo(env, id) {
  try {
    const r = await sb(env, `ceo_access?id=eq.1&select=user_id`, { service: true });
    return !!(r[0] && r[0].user_id === id);
  } catch (e) { return false; }
}

async function userAction(env, ctx, id, body) {
  id = uuidOrFail(id);
  const cur = await sb(env, `profiles?id=eq.${id}&select=id,role,banned,balance_usd,points,spins,coins,username`, { service: true });
  if (!cur.length) throw bad("Usuario no encontrado.", 404);
  const target = cur[0];
  const action = String(body.action || "");

  if (action === "role") {
    if (!ctx.perms.includes("*")) throw bad("Solo el propietario puede cambiar roles.", 403);
    if (id === ctx.user.id) throw bad("No puedes cambiar tu propio rol.");
    if (await isCeo(env, id)) throw bad("La cuenta SSECEO no se puede modificar desde aquí.", 403);
    const role = String(body.role || "");
    if (!ROLES.includes(role)) throw bad("Rol no válido.");
    const rows = await sb(env, `profiles?id=eq.${id}`, { method: "PATCH", service: true, headers: { prefer: "return=representation" }, body: { role } });
    await audit(env, ctx.user.id, "user.role", "profiles", id, { role: target.role }, { role });
    return json({ role: rows[0].role });
  }
  if (action === "ban") {
    need(ctx, "users.grant");
    if (id === ctx.user.id) throw bad("No puedes suspenderte a ti mismo.");
    if (target.role === "owner" || (await isCeo(env, id))) throw bad("No se puede suspender al propietario.", 403);
    const banned = body.banned === true;
    await sb(env, `profiles?id=eq.${id}`, { method: "PATCH", service: true, headers: { prefer: "return=representation" }, body: { banned } });
    await audit(env, ctx.user.id, banned ? "user.ban" : "user.unban", "profiles", id, { banned: target.banned }, { banned });
    return json({ banned });
  }
  if (action === "country") {
    need(ctx, "users.grant");
    const country = asCountry(body.country);
    if (!country) throw bad("País no válido.");
    await sb(env, `profiles?id=eq.${id}`, { method: "PATCH", service: true, body: { country } });
    await audit(env, ctx.user.id, "user.country", "profiles", id, null, { country });
    return json({ country });
  }
  if (action === "adjust") {
    need(ctx, "users.grant");
    const kind = String(body.kind || "");
    if (!["balance", "points", "spins", "coins"].includes(kind)) throw bad("Tipo no válido.");
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100000) throw bad("Escribe una cantidad válida (distinta de 0).");
    if (kind !== "balance" && !Number.isInteger(amount)) throw bad("Puntos y giros deben ser enteros.");
    if (kind === "balance" && Math.abs(amount) > 50 && !ctx.perms.includes("*")) throw bad("Ajustes de saldo mayores a $50 solo los hace el propietario.", 403);
    const after = await rpc(env, "admin_adjust", { p_user: id, p_kind: kind, p_amount: amount });
    await audit(env, ctx.user.id, "user.adjust", "profiles", id,
      { balance_usd: target.balance_usd, points: target.points, spins: target.spins, coins: target.coins }, { ...after, ajuste: { kind, amount } });
    return json(after);
  }
  throw bad("Acción no válida.");
}

// --- Pedidos y pagos ---
const STATUSES = ["pending", "awaiting_review", "paid", "delivering", "completed", "rejected", "refunded", "disputed"];
const NEXT = {
  pending: ["awaiting_review", "rejected"],
  awaiting_review: ["rejected"],
  paid: ["delivering", "completed", "refunded", "disputed"],
  delivering: ["completed", "refunded", "disputed"],
  completed: ["refunded", "disputed"],
  disputed: ["completed", "refunded"],
  rejected: [],
  refunded: [],
};

async function ordersList(env, ctx, url) {
  need(ctx, "orders.read");
  const st = url.searchParams.get("status");
  let f = "";
  if (st) { if (!STATUSES.includes(st)) throw bad("Estado no válido."); f = `&status=eq.${st}`; }
  const rows = await sb(env,
    `orders?select=${encodeURIComponent("id,user_id,quantity,amount_usd,discount_usd,status,created_at,country,player_details,rate_applied,products(name,sku,games(name)),payments(id,method,reference,amount,currency,created_at)")}&order=created_at.desc&limit=100${f}`,
    { service: true });
  const ids = [...new Set(rows.map((o) => o.user_id).filter(Boolean))];
  let names = new Map();
  if (ids.length) {
    const ps = await sb(env, `profiles?id=in.(${ids.join(",")})&select=id,username`, { service: true });
    names = new Map(ps.map((p) => [p.id, p.username]));
  }
  return json(rows.map((o) => ({ ...o, username: names.get(o.user_id) || null })));
}

async function orderStatus(env, ctx, id, body) {
  need(ctx, "orders.write");
  id = uuidOrFail(id);
  const to = String(body.status || "");
  if (!STATUSES.includes(to)) throw bad("Estado no válido.");
  if (to === "paid") throw bad("Para marcar un pedido como pagado registra el pago con su referencia.");
  if (to === "refunded") need(ctx, "payments.write");
  const cur = await sb(env, `orders?id=eq.${id}&select=id,status`, { service: true });
  if (!cur.length) throw bad("Pedido no encontrado.", 404);
  if (!NEXT[cur[0].status].includes(to)) throw bad("Ese cambio de estado no está permitido.", 409);
  if (to === "refunded" && refundDouble(env)) {
    const rid = await rpc(env, "refund_request", { p_order: id, p_actor: ctx.user.id, p_reason: String(body.reason || "") });
    await audit(env, ctx.user.id, "refund.request", "orders", id, { status: cur[0].status }, { request: rid });
    return json({ status: cur[0].status, refund_pending: true });
  }
  const rows = await sb(env, `orders?id=eq.${id}&status=eq.${cur[0].status}`, {
    method: "PATCH", service: true, headers: { prefer: "return=representation" }, body: { status: to, updated_at: new Date().toISOString() },
  });
  if (!rows.length) throw bad("El pedido cambió mientras lo editabas. Recarga la lista.", 409);
  await audit(env, ctx.user.id, "order.status", "orders", id, { status: cur[0].status }, { status: to });
  return json({ status: to });
}

// Con REFUND_DOUBLE_APPROVAL=1 un reembolso necesita dos personas distintas (solicita y aprueba).
const refundDouble = (env) => String(env.REFUND_DOUBLE_APPROVAL || "") === "1";

async function refundsList(env, ctx) {
  need(ctx, "payments.write");
  const rows = await sb(env,
    `refund_requests?status=eq.pending&select=${encodeURIComponent("id,order_id,requested_by,reason,created_at,orders(amount_usd,status,country,products(name,games(name)))")}&order=created_at.asc&limit=100`,
    { service: true });
  const ids = [...new Set(rows.map((r) => r.requested_by).filter(Boolean))];
  let names = new Map();
  if (ids.length) {
    const ps = await sb(env, `profiles?id=in.(${ids.join(",")})&select=id,username`, { service: true });
    names = new Map(ps.map((p) => [p.id, p.username]));
  }
  return json({ double: refundDouble(env), rows: rows.map((r) => ({ ...r, requested_by_name: names.get(r.requested_by) || null, mine: r.requested_by === ctx.user.id })) });
}

async function refundDecide(env, ctx, id, action) {
  need(ctx, "payments.write");
  id = uuidOrFail(id);
  if (!["approve", "reject"].includes(action)) throw bad("Acción no válida.");
  const r = await rpc(env, "refund_decide", { p_id: id, p_actor: ctx.user.id, p_approve: action === "approve" });
  await audit(env, ctx.user.id, `refund.${action}`, "refund_requests", id, null, null);
  return json({ result: r });
}

// ---------- Saldo: recargas de 5/10/20/50 $ (las aprueba el equipo) y pago de pedidos con saldo ----------
// Recarga de saldo: cualquier monto desde $1 (sin tope práctico; 10 millones solo evita errores de dedo).
function topupAmountOk(v) {
  const n = Math.round(Number(v) * 100) / 100;
  if (!Number.isFinite(n) || n < 1) throw bad("El mínimo de recarga es 1 dólar.");
  if (n > 10000000) throw bad("Ese monto no es válido.");
  return n;
}

async function topupCreate(env, request) {
  const user = await needUser(env, request);
  limit(`topup:${user.id}`, 6, 60000);
  if (!(await dbHit(env, `topup:${user.id}`, 8, 60))) throw bad("Demasiados intentos. Espera un momento e inténtalo de nuevo.", 429);
  const b = await readBody(request);
  const amount = topupAmountOk(b.amount);
  const reference = coerce({ t: "text", label: "Referencia", req: true, upper: true, max: 64, re: /^[A-Z0-9._-]{4,64}$/ }, b.reference);
  const r = await rpc(env, "topup_create", { p_user: user.id, p_amount: amount, p_method: uuidOrFail(b.method_id), p_ref: reference });
  return json(r, 201);
}

async function topupsMine(env, request) {
  const user = await needUser(env, request);
  const rows = await sb(env, `topups?user_id=eq.${user.id}&select=id,amount_usd,reference,status,reject_reason,created_at&order=created_at.desc&limit=20`, { service: true });
  return json(rows);
}

async function topupAmount(env, request, url) {
  // Cuánto debe enviar el cliente en la moneda del método (VES/DOP/MXN se convierten con la tasa vigente).
  const user = await needUser(env, request);
  const amount = topupAmountOk(url.searchParams.get("amount"));
  const cur = String(url.searchParams.get("currency") || "USD");
  const rate = RATE_CUR.includes(cur) ? await latestRate(env, cur) : 1;
  if (!rate) throw bad("Aún no hay tasa para esa moneda.", 409);
  return json({ amount_usd: amount, currency: cur, pay: money(amount * rate) });
}

async function topupsList(env, ctx) {
  need(ctx, "payments.write");
  const rows = await sb(env,
    `topups?status=eq.pending&select=${encodeURIComponent("id,user_id,amount_usd,reference,created_at,payment_methods(name,kind,currency)")}&order=created_at.asc&limit=100`,
    { service: true });
  const ids = [...new Set(rows.map((r) => r.user_id))];
  let names = new Map();
  if (ids.length) {
    const ps = await sb(env, `profiles?id=in.(${ids.join(",")})&select=id,username`, { service: true });
    names = new Map(ps.map((p) => [p.id, p.username]));
  }
  return json({ rows: rows.map((r) => ({ ...r, username: names.get(r.user_id) || null })) });
}

async function topupDecide(env, ctx, id, action, body) {
  need(ctx, "payments.write");
  id = uuidOrFail(id);
  if (!["approve", "reject"].includes(action)) throw bad("Acción no válida.");
  const reason = action === "reject" ? String((body && body.reason) || "").slice(0, 200) || null : null;
  const r = await rpc(env, "topup_decide", { p_id: id, p_actor: ctx.user.id, p_approve: action === "approve", p_reason: reason });
  await audit(env, ctx.user.id, `topup.${action}`, "topups", id, null, { amount_usd: r.amount_usd });
  return json(r);
}

async function payBalance(env, request, id) {
  const user = await needUser(env, request);
  limit(`paybal:${user.id}`, 10, 60000);
  if (!(await dbHit(env, `paybal:${user.id}`, 12, 60))) throw bad("Demasiados intentos. Espera un momento e inténtalo de nuevo.", 429);
  await assertOpen(env);
  const r = await rpc(env, "pay_with_balance", { p_user: user.id, p_order: uuidOrFail(id) });
  return json(r);
}

async function orderPayment(env, ctx, id, body) {
  need(ctx, "payments.write");
  id = uuidOrFail(id);
  const method = coerce({ t: "enum", label: "Método", list: ["pago_movil", "transferencia", "zelle", "binance", "usdt", "efectivo", "otro"], req: true }, body.method);
  const reference = coerce({ t: "text", label: "Referencia", req: true, upper: true, max: 64, re: /^[A-Z0-9._-]{4,64}$/ }, body.reference);
  const amount = coerce({ t: "num", label: "Monto", req: true, min: 0.01, max: 100000000 }, body.amount);
  const currency = coerce({ t: "enum", label: "Moneda", list: CURRENCIES, req: true }, body.currency);
  const r = await rpc(env, "confirm_payment", {
    p_order: id, p_method: method, p_ref: reference, p_amount: amount, p_currency: currency, p_actor: `human:${ctx.user.id}`,
  });
  await audit(env, ctx.user.id, "payment.confirm", "orders", id, null, { method, reference, amount, currency });
  return json(r);
}

async function proofsList(env, ctx, url) {
  need(ctx, "payments.write");
  const st = url.searchParams.get("status") || "pending";
  if (!["pending", "verified", "rejected"].includes(st)) throw bad("Estado no válido.");
  const rows = await sb(env,
    `payment_proofs?status=eq.${st}&select=${encodeURIComponent("id,order_id,user_id,reference,proof_path,status,verified_by,reject_reason,created_at,payment_methods(name,kind,currency),orders(amount_usd,discount_usd,rate_applied,status,player_details,products(name,games(name)))")}&order=created_at.asc&limit=100`,
    { service: true });
  const ids = [...new Set(rows.map((r) => r.user_id))];
  let names = new Map();
  if (ids.length) {
    const ps = await sb(env, `profiles?id=in.(${ids.join(",")})&select=id,username`, { service: true });
    names = new Map(ps.map((p) => [p.id, p.username]));
  }
  return json(rows.map((r) => ({
    ...r, has_image: !!r.proof_path, proof_path: undefined, username: names.get(r.user_id) || null,
    expected: r.orders && r.payment_methods ? expectedIn(r.orders, r.payment_methods.currency) : null,
  })));
}

async function proofImage(env, ctx, id) {
  need(ctx, "payments.write");
  id = uuidOrFail(id);
  const rows = await sb(env, `payment_proofs?id=eq.${id}&select=proof_path`, { service: true });
  if (!rows.length || !rows[0].proof_path) throw bad("Sin captura.", 404);
  const r = await fetch(`${env.SUPABASE_URL}/storage/v1/object/sign/proofs/${rows[0].proof_path}`, {
    method: "POST", headers: authHeaders(env.SUPABASE_SERVICE_ROLE_KEY), body: JSON.stringify({ expiresIn: 300 }),
  });
  if (!r.ok) throw new Error("storage_sign");
  const j = await r.json();
  return json({ url: `${env.SUPABASE_URL}/storage/v1${j.signedURL}` });
}

async function proofReview(env, ctx, id, body) {
  need(ctx, "payments.write");
  id = uuidOrFail(id);
  const action = String(body.action || "");
  if (!["approve", "reject"].includes(action)) throw bad("Acción no válida.");
  let amount = null;
  if (action === "approve") amount = coerce({ t: "num", label: "Monto recibido", req: true, min: 0.01, max: 100000000 }, body.amount);
  const reason = String(body.reason || "").trim().slice(0, 200);
  const r = await rpc(env, "review_proof", { p_proof: id, p_action: action, p_actor: `human:${ctx.user.id}`, p_amount: amount, p_reason: reason });
  await audit(env, ctx.user.id, action === "approve" ? "proof.approve" : "proof.reject", "payment_proofs", id, null, { amount, reason });
  return json(r);
}

// Logo del juego: el staff sube la imagen (el panel la reduce a 512 px) y se guarda en el bucket público "game-art".
const GAME_ART = "game-art";
async function gameIcon(env, ctx, id, request) {
  need(ctx, "catalog.write");
  id = uuidOrFail(id);
  if (Number(request.headers.get("content-length") || 0) > 2 * 1024 * 1024) throw bad("La imagen es demasiado pesada (máximo 2 MB).", 413);
  const form = await request.formData().catch(() => null);
  const file = form && form.get("image");
  if (!file || typeof file === "string" || !file.size) throw bad("Elige una imagen.");
  if (file.size > 1.5 * 1024 * 1024) throw bad("La imagen es demasiado pesada (máximo 1.5 MB).", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const t = imageType(bytes);
  if (!t) throw bad("Formato no válido. Usa JPG, PNG o WebP.");
  const g = await sb(env, `games?id=eq.${id}&select=id,icon_url`, { service: true });
  if (!g.length) throw bad("Juego no encontrado.", 404);
  const name = `${id}-${Date.now().toString(36)}.${t[1]}`;
  try { await storageUpload(env, name, bytes, t[0], GAME_ART); }
  catch (e) { throw bad("No se pudo guardar la imagen. ¿Creaste el bucket game-art en Supabase?", 502); }
  const url = `${env.SUPABASE_URL}/storage/v1/object/public/${GAME_ART}/${name}`;
  await sb(env, `games?id=eq.${id}`, { method: "PATCH", service: true, body: { icon_url: url } });
  const old = String(g[0].icon_url || "");
  const prefix = `${env.SUPABASE_URL}/storage/v1/object/public/${GAME_ART}/`;
  if (old.startsWith(prefix)) await storageRemove(env, old.slice(prefix.length), GAME_ART);
  await audit(env, ctx.user.id, "game.icon", "games", id, { icon_url: old || null }, { icon_url: url });
  return json({ icon_url: url });
}

async function setRate(env, ctx, body) {
  need(ctx, "rates.write");
  const quote = body.quote === undefined ? "VES" : String(body.quote);
  if (!RATE_CUR.includes(quote)) throw bad("Moneda no válida para tasa.");
  const rate = coerce({ t: "num", label: "Tasa", req: true, min: 0.01, max: 100000000 }, body.rate);
  const rows = await sb(env, "exchange_rates", {
    method: "POST", service: true, headers: { prefer: "return=representation" },
    body: { base: "USD", quote, rate, source: `manual:${ctx.user.id}` },
  });
  await audit(env, ctx.user.id, "rate.set", "exchange_rates", rows[0].id, null, { quote, rate });
  return json({ quote, rate });
}

// Limpiar estadísticas: no borra nada, solo fija desde qué momento cuentan las cifras y gráficas. Solo el propietario.
async function statsReset(env, ctx, body) {
  if (!ctx.perms.includes("*")) throw bad("Solo el propietario puede limpiar las estadísticas.", 403);
  const restore = !!(body && body.restore);
  if (!restore && String((body && body.confirm) || "").trim().toUpperCase() !== "LIMPIAR") throw bad('Escribe LIMPIAR para confirmar.');
  const at = restore ? "" : new Date().toISOString();
  await sb(env, "site_settings?on_conflict=key", { method: "POST", service: true, headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: { key: "stats_from", value: { at, by: ctx.user.id }, updated_at: new Date().toISOString(), updated_by: ctx.user.id } });
  await audit(env, ctx.user.id, restore ? "stats.restore" : "stats.reset", "site_settings", null, null, { at });
  return json({ ok: true, stats_from: at || null });
}

// Pedidos pagados para la gráfica de trading del Resumen (solo monto y hora; respeta "Limpiar estadísticas").
async function statsOrders(env, ctx, url) {
  need(ctx, "stats");
  const days = Math.max(1, Math.min(365, Math.floor(Number(url.searchParams.get("days"))) || 90));
  let since = new Date(Date.now() - days * 86400000).toISOString();
  try {
    const r = await sb(env, "site_settings?key=eq.stats_from&select=value", { service: true });
    const at = r[0] && r[0].value && r[0].value.at;
    if (at && at > since) since = at;
  } catch (e) { /* sin baseline */ }
  const rows = await sb(env, `orders?status=in.(paid,delivering,completed)&created_at=gte.${encodeURIComponent(since)}&select=created_at,amount_usd&order=created_at.asc&limit=5000`, { service: true });
  return json({ since, orders: rows.map((o) => ({ t: Date.parse(o.created_at), a: Number(o.amount_usd) })).filter((o) => o.a > 0) });
}

async function stats(env, ctx) {
  need(ctx, "stats");
  const [s, ov, ...rs] = await Promise.all([
    rpc(env, "admin_stats", {}),
    rpc(env, "admin_overview", {}).catch(() => null), // si falta la migración 0015, el panel igual abre sin gráficas
    ...RATE_CUR.map((q) => sb(env, `exchange_rates?quote=eq.${q}&order=fetched_at.desc&limit=1&select=rate,fetched_at`, { service: true })),
  ]);
  const rates = {};
  RATE_CUR.forEach((q, i) => { rates[q] = rs[i][0] || null; });
  let from = null;
  try { const r = await sb(env, "site_settings?key=eq.stats_from&select=value", { service: true }); from = (r[0] && r[0].value && r[0].value.at) || null; } catch (e) { /* sin migración 0024 */ }
  return json({ ...s, ...(ov ? { overview: ov } : {}), rate: rates.VES, rates, stats_from: from, can_reset: ctx.perms.includes("*") });
}

async function auditList(env, ctx) {
  need(ctx, "audit.read");
  const rows = await sb(env, "audit_logs?select=id,actor,action,object_type,object_id,before,after,created_at&order=created_at.desc&limit=150", { service: true });
  const ids = [...new Set(rows.map((x) => x.actor).filter(Boolean))];
  let names = new Map();
  if (ids.length) {
    const ps = await sb(env, `profiles?id=in.(${ids.join(",")})&select=id,username,display_name`, { service: true });
    names = new Map(ps.map((p) => [p.id, p.username || p.display_name]));
  }
  return json(rows.map((x) => ({ ...x, actor_name: names.get(x.actor) || null })));
}

async function admin(env, request, url) {
  const ctx = await staff(env, request, /^\/api\/admin\/me\/?$/.test(url.pathname));
  limit(`adm:${ctx.user.id}`, 400, 60000);
  const seg = url.pathname.replace(/^\/api\/admin\/?/, "").split("/").filter(Boolean);
  const m = request.method;
  const [a, b, c] = seg;

  if (a === "me" && m === "GET") {
    if (ctx.mfaPending) return json({ role: ctx.role, username: ctx.username, perms: [], mfa_required: true });
    return json({ role: ctx.role, username: ctx.username, perms: ctx.perms.includes("*") ? ALL_PERMS : ctx.perms, mfa_enforced: mfaOn(env), telegram: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) });
  }
  if (a === "stats" && b === "orders" && m === "GET") return statsOrders(env, ctx, url);
  if (a === "stats" && m === "GET") return stats(env, ctx);
  if (a === "stats" && b === "reset" && m === "POST") { limit(`sreset:${ctx.user.id}`, 5, 60000); return statsReset(env, ctx, await readBody(request)); }
  if (a === "appearance" && !b && m === "GET") return appearanceGet(env, ctx);
  if (a === "appearance" && !b && m === "POST") return appearanceSave(env, ctx, await readBody(request));
  if (a === "maintenance" && !b && m === "GET") return maintenanceGet(env, ctx);
  if (a === "maintenance" && !b && m === "POST") return maintenanceSave(env, ctx, await readBody(request));
  if (a === "push" && b === "key" && m === "GET") { need(ctx, "stats"); return pushKey(env); }
  if (a === "push" && b === "subscribe" && m === "POST") { need(ctx, "stats"); return pushSubscribe(env, ctx, await readBody(request)); }
  if (a === "push" && b === "test" && m === "POST") { need(ctx, "stats"); limit(`pushtest:${ctx.user.id}`, 5, 60000); return pushTest(env, ctx); }
  if (a === "push" && b === "unsubscribe" && m === "POST") { need(ctx, "stats"); return pushUnsubscribe(env, ctx, await readBody(request)); }
  if (a === "games" && b && c === "icon" && m === "POST") return gameIcon(env, ctx, b, request);
  if (a === "topups" && !b && m === "GET") return topupsList(env, ctx);
  if (a === "topups" && b && c && m === "POST") return topupDecide(env, ctx, b, c, await readBody(request).catch(() => ({})));
  if (a === "refunds" && !b && m === "GET") return refundsList(env, ctx);
  if (a === "refunds" && b && c && m === "POST") return refundDecide(env, ctx, b, c);
  if (a === "provider" && !b && m === "GET") return providerInfo(env, ctx);
  if (a === "prices" && b === "bulk" && m === "POST") { limit(`pbulk:${ctx.user.id}`, 20, 60000); return priceBulk(env, ctx, await readBody(request)); }
  if (a === "prices" && b === "margin" && m === "POST") { limit(`pmar:${ctx.user.id}`, 20, 60000); return priceMargin(env, ctx, await readBody(request)); }
  if (a === "provider" && b === "games" && m === "GET") return providerGames(env, ctx);
  if (a === "provider" && b === "catalog" && m === "POST") return providerCatalog(env, ctx, await readBody(request));
  if (a === "provider" && b === "giftcards" && !c && m === "GET") return providerGiftBrands(env, ctx);
  if (a === "provider" && b === "giftcards" && c === "preview" && m === "POST") return providerGiftPreview(env, ctx, await readBody(request));
  if (a === "provider" && b === "giftcards" && c === "import" && m === "POST") { limit(`pgift:${ctx.user.id}`, 10, 60000); return providerGiftImport(env, ctx, await readBody(request)); }
  if (a === "provider" && b === "region" && m === "POST") { limit(`preg:${ctx.user.id}`, 10, 60000); return regionAdd(env, ctx, await readBody(request)); }
  if (a === "provider" && b === "import" && m === "POST") { limit(`pimp:${ctx.user.id}`, 10, 60000); return providerImport(env, ctx, await readBody(request)); }
  if (a === "deliveries" && !b && m === "GET") return deliveriesList(env, ctx, url);
  if (a === "deliveries" && b && c && m === "POST") return deliveryAction(env, ctx, b, c);
  if (a === "audit" && m === "GET") return auditList(env, ctx);
  if (a === "users" && !b && m === "GET") return usersList(env, ctx, url);
  if (a === "users" && b && m === "POST") return userAction(env, ctx, b, await readBody(request));
  if (a === "orders" && !b && m === "GET") return ordersList(env, ctx, url);
  if (a === "orders" && b && c === "status" && m === "POST") return orderStatus(env, ctx, b, await readBody(request));
  if (a === "orders" && b && c === "payment" && m === "POST") return orderPayment(env, ctx, b, await readBody(request));
  if (a === "proofs" && !b && m === "GET") return proofsList(env, ctx, url);
  if (a === "proofs" && b && c === "image" && m === "GET") return proofImage(env, ctx, b);
  if (a === "proofs" && b && c === "review" && m === "POST") return proofReview(env, ctx, b, await readBody(request));
  if (a === "rate" && m === "POST") return setRate(env, ctx, await readBody(request));
  if (a === "prices" && m === "GET") return pricesList(env, ctx);
  if (a === "prices" && m === "POST") return priceSet(env, ctx, await readBody(request));
  if (RES[a] && !b && m === "GET") return resList(env, ctx, a, url);
  if (RES[a] && !b && m === "POST") return resCreate(env, ctx, a, await readBody(request));
  if (RES[a] && b && m === "POST") return resUpdate(env, ctx, a, b, await readBody(request));
  throw bad("No encontrado.", 404);
}


// ======================================================================
//  ACCESO SSECEO: una sola cuenta de propietario
//  Crear el acceso exige CEO_SETUP_KEY (secreto de Cloudflare que solo tienes tú).
// ======================================================================
const CEO_EMAIL_DOMAIN = "nexora.invalid";
const ceoRow = async (env) => {
  const r = await sb(env, "ceo_access?id=eq.1&select=username,email,user_id,failed_attempts,locked_until", { service: true });
  return r[0] || null;
};
const setupEnabled = (env) => !!env.CEO_SETUP_KEY && String(env.CEO_SETUP_KEY).length >= 16;

async function ceoStatus(env) {
  let row = null;
  try { row = await ceoRow(env); } catch (e) { return json({ error: "Falta ejecutar la migración 0006_ceo.sql en Supabase." }, 503); }
  return json({ registered: !!row, setup_enabled: setupEnabled(env) });
}

async function ceoRegister(env, request) {
  limit(`ceoreg:${clientIp(request)}`, 5, 600000);
  if (!(await dbHit(env, `ceoreg:${clientIp(request)}`, 8, 3600))) throw bad("Demasiados intentos. Espera un momento e inténtalo de nuevo.", 429);
  if (!setupEnabled(env)) throw bad("Falta crear el secreto CEO_SETUP_KEY (mínimo 16 caracteres) en Cloudflare.", 503);
  const b = await readBody(request);
  if (!(await sameSecret(String(b.setup_key || ""), String(env.CEO_SETUP_KEY)))) throw bad("Clave de instalación incorrecta.", 403);
  const username = coerce({ t: "text", label: "Usuario", req: true, max: 30, re: /^[A-Za-z0-9_.-]{3,30}$/ }, b.username);
  const password = String(b.password || "");
  if (password.length < 8 || password.length > 72) throw bad("La contraseña debe tener entre 8 y 72 caracteres.");
  // Reclamo atómico: si ya existe, nadie más puede registrarse.
  const claimed = await rpc(env, "ceo_claim", { p_username: username });
  if (!claimed) throw bad("El acceso SSECEO ya fue creado. No se puede registrar otro.", 409);
  const email = `ceo-${rnd(20).toLowerCase()}@${CEO_EMAIL_DOMAIN}`;
  try {
    const r = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users`, {
      method: "POST", headers: authHeaders(env.SUPABASE_SERVICE_ROLE_KEY),
      body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { ceo: true } }),
    });
    if (!r.ok) throw new Error("auth_create");
    const u = await r.json();
    await sb(env, `profiles?id=eq.${u.id}`, { method: "PATCH", service: true, body: { role: "owner", display_name: username } });
    await sb(env, "ceo_access?id=eq.1", { method: "PATCH", service: true, body: { email, user_id: u.id } });
    await audit(env, u.id, "ceo.register", "ceo_access", "1", null, { username });
  } catch (e) {
    await sb(env, "ceo_access?id=eq.1", { method: "DELETE", service: true }).catch(() => {}); // deshacer para poder reintentar
    throw e;
  }
  return json({ ok: true }, 201);
}

async function ceoLogin(env, request) {
  limit(`ceologin:${clientIp(request)}`, 10, 60000);
  const b = await request.json().catch(() => null);
  const username = String((b && b.username) || "").trim().slice(0, 30);
  const password = String((b && b.password) || "").slice(0, 72);
  const ipKey = `ceo:${clientIp(request)}`;
  if (!(await dbHit(env, ipKey, 4, 900, false))) return json({ error: "Demasiados intentos desde esta conexión. Espera 15 minutos." }, 429);
  const row = await ceoRow(env);
  if (!row || !row.email) return json({ error: "Aún no hay un acceso SSECEO creado." }, 404);
  if (row.locked_until && new Date(row.locked_until) > new Date()) {
    const mins = Math.max(1, Math.ceil((new Date(row.locked_until) - Date.now()) / 60000));
    return json({ error: `Acceso bloqueado por seguridad. Intenta de nuevo en ${mins} min.` }, 429);
  }
  const fail = async () => {
    await dbHit(env, ipKey, 5, 900, true);
    // El bloqueo general solo se activa si muchas conexiones distintas fallan a la vez (ataque en grupo).
    if (!(await dbHit(env, "ceo:all", 40, 3600, true))) await rpc(env, "ceo_fail", {}).catch(() => {});
    return json({ error: "Usuario o contraseña incorrectos." }, 401);
  };
  if (!username || !password) return json({ error: "Completa usuario y contraseña." }, 400);
  if (username.toLowerCase() !== String(row.username).toLowerCase()) return fail();
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: authHeaders(env.SUPABASE_ANON_KEY), body: JSON.stringify({ email: row.email, password, ...captchaMeta(b && b.captcha) }),
  });
  if (!res.ok) return fail();
  const s = await res.json();
  await rpc(env, "ceo_ok", {}).catch(() => {});
  await sb(env, `rate_limits?key=eq.${encodeURIComponent(ipKey)}`, { method: "DELETE", service: true }).catch(() => {});
  await audit(env, row.user_id, "ceo.login", "ceo_access", "1", null, null);
  return json({ access_token: s.access_token, refresh_token: s.refresh_token });
}

// Acceso administrativo oculto de la pantalla de mantenimiento: un solo formulario, la validación es la de siempre.
// Si el usuario es el de SSECEO usa el login CEO (con sus bloqueos); si no, el login normal. El navegador nunca decide ni conoce credenciales.
async function maintLogin(env, request) {
  limit(`mlogin:${clientIp(request)}`, 12, 60000);
  const b = await request.json().catch(() => null);
  const ident = String((b && (b.identifier || b.username)) || "").trim().slice(0, 120);
  const password = String((b && b.password) || "").slice(0, 200);
  if (!ident || !password) return json({ error: "Completa usuario y contraseña." }, 400);
  let isCeo = false;
  if (!ident.includes("@")) { try { const row = await ceoRow(env); isCeo = !!(row && row.email && ident.toLowerCase() === String(row.username).toLowerCase()); } catch (e) { isCeo = false; } }
  const mk = (body) => new Request(request.url, { method: "POST", headers: request.headers, body: JSON.stringify(body) });
  return isCeo
    ? ceoLogin(env, mk({ username: ident, password, captcha: b.captcha }))
    : login(env, mk({ identifier: ident, password, captcha: b.captcha }));
}

// Diagnóstico: dice qué falla sin revelar ningún secreto.
async function health(env) {
  const out = {
    url_configurada: !!env.SUPABASE_URL,
    clave_publica_cargada: !!env.SUPABASE_ANON_KEY,
    clave_secreta_cargada: !!env.SUPABASE_SERVICE_ROLE_KEY,
  };
  async function probe(path, service) {
    const key = service ? env.SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_ANON_KEY;
    if (!key) return { ok: false, nota: "falta la clave en Cloudflare" };
    try {
      const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { headers: authHeaders(key) });
      if (r.ok) return { ok: true };
      const b = await r.json().catch(() => ({}));
      return { ok: false, estado: r.status, codigo: b.code || null, mensaje: b.message || null };
    } catch (e) {
      return { ok: false, nota: "no hay conexión con Supabase" };
    }
  }
  out.catalogo_con_clave_publica = await probe("games?select=id&limit=1", false);
  out.usuarios_con_clave_secreta = await probe("profiles?select=username&limit=1", true);
  out.admin_con_clave_secreta = await probe("coupons?select=id&limit=1", true);
  out.pagos_con_clave_secreta = await probe("payment_methods?select=id&limit=1", true);
  out.bot_configurado = !!env.BOT_SECRET;
  out.reembolso_doble_aprobacion = refundDouble(env);
  out.admin_2fa_obligatorio = mfaOn(env);
  out.proveedor_configurado = gdConfigured(env);
  out.proveedor_en_vivo = gdLive(env);
  out.entregas_con_clave_secreta = await probe("fulfillments?select=id&limit=1", true);
  out.ceo_listo = setupEnabled(env);
  return json(out);
}

// ======================================================================
//  PROVEEDOR DE RECARGAS  y entrega automática
//  Secreto en Cloudflare: G2BULK_API_KEY. Las compras son reales siempre; PROVIDER_LIVE=0 las pausa (emergencia)
//  (sin eso, los pedidos quedan en "manual" y nunca se gasta saldo del proveedor).
// ======================================================================
const gdConfigured = (env) => !!env.G2BULK_API_KEY;
const rank = () => rankApi({ json, bad, sb, rpc, needUser, readBody, limit });
const steam = () => steamApi({ json, bad, sb, rpc, gd, gdConfigured, gdLive, needUser, readBody, limit, dbHit, assertOpen, clientIp, upsertPriceRows, ZONES, fset });
// Real por defecto en cuanto existe G2BULK_API_KEY. Solo se pausa con PROVIDER_LIVE=0 (interruptor de emergencia).
const gdLive = (env) => gdConfigured(env) && String(env.PROVIDER_LIVE || "") !== "0";

class GdError extends Error {
  constructor(code, message, retry) { super(message || code); this.code = code; this.retry = !!retry; }
}

// Cliente del proveedor (https://api.g2bulk.com). La llave va solo en el servidor (cabecera X-API-Key).
async function gd(env, path, body, method = "POST", { auth = true, idem = null, expect = null } = {}) {
  if (auth && !gdConfigured(env)) throw new GdError("SIN_TOKEN", "Falta la llave del proveedor", false);
  const base = String(env.G2BULK_URL || "https://api.g2bulk.com").replace(/\/+$/, "");
  const headers = { accept: "application/json" };
  if (auth) headers["x-api-key"] = env.G2BULK_API_KEY;
  if (body) headers["content-type"] = "application/json";
  if (idem) headers["x-idempotency-key"] = idem;
  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), 15000);
  let res, txt;
  try { res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ac.signal }); txt = await res.text(); }
  catch (e) { throw new GdError("RED", "el proveedor no respondió", true); }
  finally { clearTimeout(tm); }
  let j = null;
  try { j = txt ? JSON.parse(txt) : null; } catch (e) { j = null; }
  if (res.ok || (expect && expect.includes(res.status))) return { ...(j || {}), __status: res.status };
  const msg = String((j && (j.message || j.error || (j.detail && j.detail.message))) || txt || "").slice(0, 200);
  const m = msg.toLowerCase();
  if (res.status === 401) throw new GdError("INVALID_TOKEN", msg, false);
  if (res.status === 403) throw new GdError("PERMISSION_DENIED", msg, false);
  if (res.status === 404) throw new GdError("NOT_FOUND", msg, false);
  if (res.status === 429 || res.status >= 500) throw new GdError("SERVICE_UNAVAILABLE", msg, true);
  if (m.includes("enough balance")) throw new GdError("INSUFFICIENT_BALANCE", msg, true);
  if (m.includes("enough stock") || m.includes("out of stock")) throw new GdError("OUT_OF_STOCK", msg, true);
  if (m.includes("invalid player")) throw new GdError("INVALID_PLAYER", msg, false);
  throw new GdError("BAD_REQUEST", msg, false);
}

const gdName = (s) => String(s || "").toLowerCase().replace(/diamonds?|diamantes?|[^a-z0-9]+/g, "");
const gameCode = (s) => { s = String(s || "").trim(); if (!/^[A-Za-z0-9_-]{1,40}$/.test(s)) throw bad("Código de juego no válido."); return s; };

async function providerInfo(env, ctx) {
  need(ctx, "stats");
  const out = { configured: gdConfigured(env), live: gdLive(env), balance: null, currency: "USD", min_balance: Number(env.PROVIDER_MIN_BALANCE) || 20, low: false, error: null };
  if (!out.configured) return json(out);
  try {
    const b = await gd(env, "/v1/getMe", null, "GET");
    out.balance = b.balance == null ? null : Number(b.balance);
    out.low = out.balance != null && out.balance < out.min_balance;
  } catch (e) { out.error = e.code || "error"; }
  return json(out);
}

// Lista de juegos del proveedor (para elegir el código al conectar un juego).
async function providerGames(env, ctx) {
  need(ctx, "catalog.write");
  let r;
  try { r = await gd(env, "/v1/games", null, "GET", { auth: false }); }
  catch (e) { throw bad(`el proveedor respondió: ${e.code}`, 502); }
  const rows = Array.isArray(r.games) ? r.games : [];
  return json(rows.map((g) => ({ code: String(g.code || "").slice(0, 40), name: String(g.name || g.title || g.code || "").slice(0, 80) })).filter((g) => /^[A-Za-z0-9_-]{1,40}$/.test(g.code)));
}

// El catálogo del proveedor casi no cambia: se guarda 5 minutos en memoria para no pedirlo en cada recarga (ahorra un viaje al proveedor).
const CAT_CACHE = new Map();
async function g2Catalogue(env, code, fresh = false) {
  const hit = CAT_CACHE.get(code);
  if (!fresh && hit && Date.now() - hit.t < 300000) return hit.v;
  const r = await gd(env, `/v1/games/${encodeURIComponent(code)}/catalogue`, null, "GET", { auth: false });
  const v = (Array.isArray(r.catalogues) ? r.catalogues : [])
    .map((c) => ({ name: String(c.name || "").trim().slice(0, 80), amount: Number(c.amount) }))
    .filter((c) => c.name && Number.isFinite(c.amount) && c.amount > 0);
  if (v.length) { CAT_CACHE.set(code, { t: Date.now(), v }); if (CAT_CACHE.size > 60) CAT_CACHE.delete(CAT_CACHE.keys().next().value); }
  return v;
}
async function g2CatalogueAdmin(env, code) {
  try { return await g2Catalogue(env, code, true); } catch (e) { throw bad(`el proveedor respondió: ${e.code || "error"}`, 502); }
}

// Vista previa del catálogo de un juego (costos del proveedor).
async function providerCatalog(env, ctx, body) {
  need(ctx, "catalog.write");
  return json(await g2CatalogueAdmin(env, gameCode(body && body.game)));
}

const upsertProducts = (env, rows) => rows.length
  ? sb(env, "products?on_conflict=id", { method: "POST", service: true, headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: rows })
  : null;
const upsertPriceRows = (env, rows) => rows.length
  ? sb(env, "product_prices?on_conflict=product_id,country", { method: "POST", service: true, headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: rows })
  : null;
const zonesOf = (z) => {
  const out = Array.isArray(z) && z.length ? [...new Set(z.map((x) => asZone(x)))] : ZONES.slice();
  if (out.some((x) => !x)) throw bad("Zona no válida (VE, DO o GL).");
  return out;
};
const priceFromCost = (cost, margin) => Math.ceil(Number(cost) * (1 + margin / 100) * 100) / 100;
const marginOf = (v) => {
  const m = Number(v);
  if (!Number.isFinite(m) || m < 0 || m > 500) throw bad("El margen debe estar entre 0 y 500 %.");
  return m;
};

// Importa los paquetes de un juego del proveedor: actualiza el costo de los que ya existen y crea los nuevos con costo + margen.
// Opciones: reprice (recalcula también el precio de los existentes), pause_missing (pausa los que ya no están en el proveedor), publish (los nuevos salen activos).
// Pocas llamadas a la base (máx. ~9) para no pasar el límite de subpeticiones de Cloudflare.
async function providerImport(env, ctx, body) {
  need(ctx, "catalog.write");
  const gameId = uuidOrFail(body && body.game_id);
  const code = gameCode(body && body.game);
  const margin = marginOf(body && body.margin_pct);
  const auto = !!(body && body.auto), reprice = !!(body && body.reprice), pauseMissing = !!(body && body.pause_missing), publish = !!(body && body.publish);
  const games = await sb(env, `games?id=eq.${gameId}&select=id,slug`, { service: true });
  if (!games.length) throw bad("Juego no encontrado.", 404);
  const cat = await g2CatalogueAdmin(env, code);
  if (!cat.length) throw bad("el proveedor no devolvió paquetes para ese juego.", 404);
  await sb(env, `games?id=eq.${gameId}`, { method: "PATCH", service: true, body: { provider_game: code } });
  const mine = await sb(env, `products?game_id=eq.${gameId}&select=*&limit=1000`, { service: true });
  const byExt = new Map(), byName = new Map();
  for (const p of mine) { if (p.external_sku) byExt.set(gdName(p.external_sku), p); byName.set(gdName(p.name), p); }
  const seen = new Set(), upd = [], ins = [], prices = [], zones = ZONES;
  let paused = 0;
  for (const c of cat) {
    const key = gdName(c.name);
    const hit = byExt.get(key) || byName.get(key);
    const price = priceFromCost(c.amount, margin);
    if (hit) {
      if (seen.has(hit.id)) continue;
      seen.add(hit.id);
      const row = { ...hit, cost: c.amount, cost_currency: "USD", external_sku: c.name };
      if (auto) row.delivery_type = "api";
      if (reprice) { row.price_usd = price; for (const z of zones) prices.push({ product_id: hit.id, country: z, price_usd: price, updated_at: new Date().toISOString() }); }
      upd.push(row);
    } else {
      const sku = `${games[0].slug}-${c.name}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 48).replace(/-+$/, "") + "-" + rnd(3);
      ins.push({ sku, game_id: gameId, name: c.name.slice(0, 80), price_usd: price, status: publish ? "active" : "draft", delivery_type: auto ? "api" : "manual", cost: c.amount, cost_currency: "USD", external_sku: c.name });
    }
  }
  if (pauseMissing) for (const p of mine) if (!seen.has(p.id) && p.external_sku && p.status !== "paused") { upd.push({ ...p, status: "paused" }); paused++; }
  await upsertProducts(env, upd);
  await upsertPriceRows(env, prices);
  if (ins.length) await sb(env, "products", { method: "POST", service: true, headers: { prefer: "return=minimal" }, body: ins });
  await audit(env, ctx.user.id, "provider.import", "games", gameId, null, { game: code, margin, updated: seen.size, created: ins.length, paused, auto, reprice, publish });
  return json({ updated: seen.size, created: ins.length, paused, total: cat.length });
}

// Edición masiva de precios y estado de los paquetes de un juego (una sola pantalla del admin).
async function priceBulk(env, ctx, body) {
  need(ctx, "catalog.write");
  const gameId = uuidOrFail(body && body.game_id);
  const zones = zonesOf(body && body.zones);
  const items = Array.isArray(body && body.items) ? body.items : [];
  if (!items.length || items.length > 400) throw bad("Nada que guardar.");
  const mine = new Map((await sb(env, `products?game_id=eq.${gameId}&select=*&limit=1000`, { service: true })).map((p) => [p.id, p]));
  const rows = [], prices = [];
  for (const it of items) {
    const p = mine.get(uuidOrFail(it && it.id));
    if (!p) throw bad("Un paquete no pertenece a este juego.", 404);
    const row = { ...p };
    if (it.price !== undefined && it.price !== null && String(it.price).trim() !== "") {
      const price = coerce({ t: "num", label: "Precio", req: true, min: 0.01, max: 100000 }, it.price);
      if (zones.includes("VE")) row.price_usd = price;
      for (const z of zones) prices.push({ product_id: p.id, country: z, price_usd: price, updated_at: new Date().toISOString() });
    }
    if (it.status !== undefined) {
      if (!["active", "paused", "draft"].includes(it.status)) throw bad("Estado no válido.");
      row.status = it.status;
    }
    if (it.name !== undefined) {
      const nm = String(it.name || "").trim();
      if (nm.length < 1 || nm.length > 80) throw bad("El nombre del paquete debe tener entre 1 y 80 letras.");
      row.name = nm; // solo es el texto que ve el cliente; el nombre del paquete en el proveedor (external_sku) no cambia
    }
    rows.push(row);
  }
  await upsertProducts(env, rows);
  await upsertPriceRows(env, prices);
  await audit(env, ctx.user.id, "price.bulk", "games", gameId, null, { count: rows.length, zones });
  return json({ saved: rows.length });
}

// Aplica un margen sobre el costo a todos los paquetes (con costo en USD) de un juego.
async function priceMargin(env, ctx, body) {
  need(ctx, "catalog.write");
  const gameId = uuidOrFail(body && body.game_id);
  const zones = zonesOf(body && body.zones);
  const margin = marginOf(body && body.margin_pct);
  const mine = (await sb(env, `products?game_id=eq.${gameId}&select=*&limit=1000`, { service: true })).filter((p) => p.cost_currency === "USD" && Number(p.cost) > 0);
  if (!mine.length) throw bad("Ningún paquete de este juego tiene costo en USD.");
  const rows = [], prices = [];
  for (const p of mine) {
    const price = priceFromCost(p.cost, margin);
    rows.push(zones.includes("VE") ? { ...p, price_usd: price } : p);
    for (const z of zones) prices.push({ product_id: p.id, country: z, price_usd: price, updated_at: new Date().toISOString() });
  }
  await upsertProducts(env, rows);
  await upsertPriceRows(env, prices);
  await audit(env, ctx.user.id, "price.margin", "games", gameId, null, { margin, count: rows.length, zones });
  return json({ saved: rows.length });
}


// ---------- Gift Cards : marcas = categorías de productos; denominaciones = productos ----------
const pickImg = (o) => {
  if (!o || typeof o !== "object") return null;
  for (const k of ["image_url", "image", "icon_url", "icon", "logo_url", "logo", "thumbnail", "thumb", "picture", "img", "photo"]) {
    const v = o[k];
    if (typeof v === "string" && /^https:\/\/[^\s"'<>]{4,300}$/.test(v.trim())) return v.trim();
  }
  return null;
};
const pickName = (o) => {
  if (!o || typeof o !== "object") return "";
  for (const k of ["name", "title", "category_name", "brand", "label"]) if (typeof o[k] === "string" && o[k].trim()) return o[k].trim().slice(0, 80);
  return "";
};
async function providerGiftBrands(env, ctx) {
  need(ctx, "catalog.write");
  let r;
  try { r = await gd(env, "/v1/category", null, "GET", { auth: false }); }
  catch (e) { throw bad(`el proveedor respondió: ${e.code}`, 502); }
  const rows = Array.isArray(r.categories) ? r.categories : [];
  return json(rows.map((c) => ({ id: Number(c.id), name: pickName(c) || String(c.id), image: pickImg(c), products: Number(c.products_count ?? c.product_count ?? c.total_products ?? 0) || null })).filter((c) => Number.isInteger(c.id) && c.id > 0));
}
async function g2Products(env, categoryId) {
  let r;
  try { r = await gd(env, `/v1/category/${categoryId}`, null, "GET", { auth: false }); }
  catch (e) { throw bad(`el proveedor respondió: ${e.code || "error"}`, 502); }
  const cat = r.category && typeof r.category === "object" ? r.category : r;
  const rows = (Array.isArray(r.products) ? r.products : [])
    .map((p) => {
      const st = p.stock ?? p.available ?? p.quantity ?? p.in_stock;
      return { id: Number(p.id), name: String(p.title || p.name || "").trim().slice(0, 80), cost: Number(p.unit_price), face: p.face_value == null ? null : Number(p.face_value), stock: st == null || typeof st === "boolean" ? (st === false ? 0 : null) : Number(st) };
    })
    .filter((p) => Number.isInteger(p.id) && p.id > 0 && p.name && Number.isFinite(p.cost) && p.cost > 0);
  return { name: pickName(cat), image: pickImg(cat) || pickImg(r), products: rows };
}
async function providerGiftPreview(env, ctx, body) {
  need(ctx, "catalog.write");
  const id = Number(body && body.category_id);
  if (!Number.isInteger(id) || id < 1) throw bad("Marca no válida.");
  return json(await g2Products(env, id));
}
const slugify = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
async function providerGiftImport(env, ctx, body) {
  need(ctx, "catalog.write");
  const catId = Number(body && body.category_id);
  if (!Number.isInteger(catId) || catId < 1) throw bad("Marca no válida.");
  const margin = marginOf(body && body.margin_pct);
  const reprice = !!(body && body.reprice), pauseMissing = !!(body && body.pause_missing), publish = !!(body && body.publish);
  const src = await g2Products(env, catId);
  if (!src.products.length) throw bad("el proveedor no devolvió productos para esa marca.", 404);
  const given = String((body && body.name) || "").trim().slice(0, 80);
  const img = (body && /^https:\/\/[^\s"'<>]{4,300}$/.test(String(body.image || "")) ? String(body.image) : null) || src.image;
  const nm = given || src.name || `Gift Card ${catId}`;
  let game = (await sb(env, `games?kind=eq.giftcard&provider_game=eq.${catId}&select=*&limit=1`, { service: true }))[0];
  let createdGame = false;
  if (!game) {
    const slug = (slugify(nm).slice(0, 34) || "gift-card") + "-" + catId;
    const row = { slug: slug.slice(0, 40), name: nm, category: "Gift Cards", description: null, icon_url: null, required_fields: ["player_id"], status: publish ? "active" : "draft", provider_game: String(catId), kind: "giftcard", sort_order: 100 };
    if (img) row.icon_url = img.slice(0, 300);
    game = (await sb(env, "games", { method: "POST", service: true, headers: { prefer: "return=representation" }, body: row }))[0];
    createdGame = true;
  }
  if (!createdGame) { // marca que ya existía: arregla el nombre genérico y pone el logo si no tenía
    const fix = {};
    if ((given || src.name) && /^Gift Card \d+$/.test(String(game.name))) fix.name = given || src.name;
    if (img && !game.icon_url) fix.icon_url = img.slice(0, 300);
    if (Object.keys(fix).length) { await sb(env, `games?id=eq.${game.id}`, { method: "PATCH", service: true, body: fix }); Object.assign(game, fix); }
  }
  const mine = await sb(env, `products?game_id=eq.${game.id}&select=*&limit=1000`, { service: true });
  const byExt = new Map(mine.filter((p) => p.external_sku).map((p) => [String(p.external_sku), p]));
  const seen = new Set(), upd = [], ins = [], prices = [];
  let paused = 0;
  for (const c of src.products) {
    const hit = byExt.get(String(c.id));
    const price = priceFromCost(c.cost, margin);
    if (hit) {
      seen.add(hit.id);
      const row = { ...hit, cost: c.cost, cost_currency: "USD", delivery_type: "api", name: hit.name || c.name };
      if (reprice) { row.price_usd = price; for (const z of ZONES) prices.push({ product_id: hit.id, country: z, price_usd: price, updated_at: new Date().toISOString() }); }
      if (c.stock === 0 && hit.status === "active") row.status = "paused";
      upd.push(row);
    } else {
      const sku = `GC-${catId}-${c.id}`;
      ins.push({ sku, game_id: game.id, name: c.name, price_usd: price, status: publish && c.stock !== 0 ? "active" : "draft", delivery_type: "api", cost: c.cost, cost_currency: "USD", external_sku: String(c.id) });
    }
  }
  if (pauseMissing) for (const p of mine) if (!seen.has(p.id) && p.external_sku && p.status !== "paused") { upd.push({ ...p, status: "paused" }); paused++; }
  await upsertProducts(env, upd);
  await upsertPriceRows(env, prices);
  if (ins.length) await sb(env, "products", { method: "POST", service: true, headers: { prefer: "return=minimal" }, body: ins });
  await audit(env, ctx.user.id, "provider.gift_import", "games", game.id, null, { category: catId, margin, updated: seen.size, created: ins.length, paused, createdGame });
  return json({ game_id: game.id, name: game.name, created_game: createdGame, updated: seen.size, created: ins.length, paused, total: src.products.length });
}

// ---------- Regiones de un juego: crea el juego-región y trae sus paquetes del proveedor ----------
async function regionAdd(env, ctx, body) {
  need(ctx, "catalog.write");
  const parentId = uuidOrFail(body && body.parent_id);
  const label = coerce({ t: "text", label: "Nombre de la región", req: true, max: 40 }, body && body.label);
  const code = gameCode(body && body.game);
  const margin = marginOf(body && body.margin_pct);
  const publish = !!(body && body.publish);
  const par = (await sb(env, `games?id=eq.${parentId}&select=*`, { service: true }))[0];
  if (!par) throw bad("Juego no encontrado.", 404);
  if (par.region_of) throw bad("Elige el juego principal, no una región.");
  const cat = await g2CatalogueAdmin(env, code);
  if (!cat.length) throw bad("el proveedor no devolvió paquetes para ese código.", 404);
  let slug = `${par.slug}-${slugify(label)}`.slice(0, 40).replace(/-+$/, "");
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) throw bad("Nombre de región no válido.");
  const exists = (await sb(env, `games?slug=eq.${encodeURIComponent(slug)}&select=id,region_of&limit=1`, { service: true }))[0];
  if (exists) throw bad("Ya existe esa región (mismo nombre). Usa “Importar del proveedor” en ella.", 409);
  const row = { slug, name: `${par.name} ${label}`.slice(0, 80), category: par.category, description: par.description, icon_url: par.icon_url, required_fields: par.required_fields, status: publish ? "active" : "draft", provider_game: code, region_of: parentId, region_label: label, sort_order: 100, kind: "game" };
  const g = (await sb(env, "games", { method: "POST", service: true, headers: { prefer: "return=representation" }, body: row }))[0];
  if (!par.region_label) await sb(env, `games?id=eq.${parentId}`, { method: "PATCH", service: true, body: { region_label: body && body.parent_label ? String(body.parent_label).trim().slice(0, 40) || "LATAM" : "LATAM" } });
  const ins = cat.map((c) => ({ sku: `${slug}-${c.name}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 48).replace(/-+$/, "") + "-" + rnd(3), game_id: g.id, name: c.name.slice(0, 80), price_usd: priceFromCost(c.amount, margin), status: publish ? "active" : "draft", delivery_type: "api", cost: c.amount, cost_currency: "USD", external_sku: c.name }));
  await sb(env, "products", { method: "POST", service: true, headers: { prefer: "return=minimal" }, body: ins });
  await audit(env, ctx.user.id, "region.add", "games", g.id, null, { parent: parentId, label, code, margin, count: ins.length, publish });
  return json({ game_id: g.id, slug, created: ins.length });
}

// Verificación opcional del ID de jugador (solo informativa: el proveedor puede fallar sin que el ID sea malo).
async function checkPlayer(env, request) {
  const user = await needUser(env, request);
  limit(`chk:${user.id}`, 12, 60000);
  if (!(await dbHit(env, `chk:${user.id}`, 15, 60))) throw bad("Demasiados intentos. Espera un momento e inténtalo de nuevo.", 429);
  if (!gdConfigured(env)) return json({ status: "unavailable" });
  const b = await readBody(request);
  const pid = String(b.player_id || "").trim().slice(0, 64);
  if (!pid) throw bad("Escribe el ID del jugador.");
  const rows = await sb(env, `products?id=eq.${uuidOrFail(b.product_id)}&status=eq.active&select=delivery_type,external_sku,games(provider_game)`, { service: true });
  const game = rows.length && rows[0].delivery_type === "api" && rows[0].games ? rows[0].games.provider_game : null;
  if (!game) return json({ status: "unavailable" });
  const req = { game, user_id: pid };
  const srv = String(b.server || "").trim().slice(0, 64);
  if (srv) req.server_id = srv;
  try {
    const r = await gd(env, "/v1/games/checkPlayerId", req, "POST", { auth: false });
    if (r.valid === "valid") return json({ status: "valid", nickname: r.name ? String(r.name).slice(0, 60) : null });
    return json({ status: "invalid", message: null });
  } catch (e) { return json({ status: "unavailable" }); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Tras enviar la compra, se consulta al proveedor cada ~1 s durante unos segundos en vez de esperar al siguiente ciclo: el cliente la recibe casi al instante.
const fastPollMs = (env) => { const n = Number(env.FAST_POLL_MS); return Number.isFinite(n) && n >= 0 ? Math.min(n, 25000) : 20000; };
const GD_OK = ["COMPLETED"];
const GD_FAIL = ["FAILED", "CANCELLED", "CANCELED", "REFUNDED"];
const RETRY_SECS = [60, 120, 300, 900, 1800];

async function fset(env, id, status, o = {}) {
  await rpc(env, "fulfillment_set", {
    p_id: id, p_status: status, p_provider_order: o.order || null, p_provider_status: o.pstatus || null,
    p_cost: o.cost == null ? null : o.cost, p_currency: o.cur || null, p_error: o.error || null, p_retry_in: o.retry || 0,
    ...(o.items ? { p_items: o.items } : {}),
  });
}

// Un paso de la entrega: consulta el estado si ya se envió; si no, cotiza y compra con llave de idempotencia.
async function stepFulfillment(env, f) {
  const orders = await sb(env, `orders?id=eq.${f.order_id}&select=id,amount_usd,quantity,status,player_details,products(delivery_type,external_sku,games(provider_game,kind,slug))`, { service: true });
  const o = orders[0];
  if (!o || !["delivering", "paid"].includes(o.status)) return; // el pedido ya fue resuelto por otra vía
  const prod = o.products || {};
  if (prod.games && prod.games.slug === STEAM_SLUG) return steam().step(env, f, o, prod);
  if (prod.games && prod.games.kind === "giftcard") return stepGiftcard(env, f, o, prod);
  const game = prod.games && prod.games.provider_game;
  const sku = String(prod.external_sku || "").trim();
  if (!(prod.delivery_type === "api" && game && sku)) return fset(env, f.id, "manual", { error: "sin_oferta_del_proveedor" });
  if (!gdLive(env) && !f.provider_order_id) return fset(env, f.id, "manual", { error: gdConfigured(env) ? "modo_prueba" : "proveedor_sin_configurar" });

  // Varias unidades (ej. 3 pases semanales): una compra al proveedor por unidad, una tras otra; el pedido se completa con la última.
  const total = Math.max(1, Math.min(10, Number(o.quantity) || 1));
  const done = Number(f.units_done) || 0;
  const unitNo = done + 1;
  try {
    let st = null;
    if (f.provider_order_id) {
      const r = await gd(env, `/v1/games/orders/${encodeURIComponent(f.provider_order_id)}`, null, "GET");
      st = r.order || {};
    } else {
      let cat = await g2Catalogue(env, game);
      let q = cat.find((c) => c.name.toLowerCase() === sku.toLowerCase());
      if (!q) { cat = await g2Catalogue(env, game, true); q = cat.find((c) => c.name.toLowerCase() === sku.toLowerCase()); } // por si el caché quedó viejo
      if (!q) return fset(env, f.id, "manual", { error: "paquete_no_existe_en_proveedor" });
      if (q.amount * total > Number(o.amount_usd)) return fset(env, f.id, "manual", { error: "costo_mayor_al_precio", cost: q.amount * total, cur: "USD" });
      const pd = o.player_details || {};
      const req = { catalogue_name: q.name, player_id: String(pd.player_id || ""), remark: `nexora ${String(o.id).slice(0, 8)}${total > 1 ? ` ${unitNo}/${total}` : ""}` };
      if (pd.server) req.server_id = String(pd.server);
      // Llave de idempotencia por unidad: la 1.ª es el id de la entrega; las siguientes cambian los 2 últimos caracteres (sigue de 36).
      const idem = unitNo === 1 ? f.id : f.id.slice(0, 34) + String(unitNo).padStart(2, "0");
      const r = await gd(env, `/v1/games/${encodeURIComponent(game)}/order`, req, "POST", { idem }); // un reintento nunca compra dos veces
      st = r.order || {};
      const saved = fset(env, f.id, "submitted", { order: st.order_id != null ? String(st.order_id) : null, pstatus: st.status || "PENDING", cost: Number.isFinite(Number(st.price)) && Number(st.price) > 0 ? Number(st.price) : null, cur: "USD" });
      // Si el proveedor ya respondió COMPLETED no se espera nada; si no, el guardado corre mientras se hace la primera espera.
      if (!GD_OK.includes(String(st.status || "").toUpperCase())) { await Promise.all([saved, sleep(Math.min(700, fastPollMs(env)))]); } else await saved;
    }
    let pid = st.order_id != null ? String(st.order_id) : f.provider_order_id || null;
    let s = String(st.status || "").toUpperCase();
    // Espera corta y rápida a que el proveedor termine (casi siempre tarda 1-5 s).
    if (pid && !GD_OK.includes(s) && !GD_FAIL.includes(s) && fastPollMs(env) > 0) {
      const until = Date.now() + fastPollMs(env);
      for (let n = 0; Date.now() < until; n++) {
        try {
          const r2 = await gd(env, `/v1/games/orders/${encodeURIComponent(pid)}`, null, "GET");
          st = r2.order || st; s = String(st.status || "").toUpperCase();
          if (GD_OK.includes(s) || GD_FAIL.includes(s)) break;
        } catch (e) { break; }
        await sleep(n < 4 ? 800 : 1500);
      }
    }
    if (GD_OK.includes(s)) {
      if (unitNo >= total) {
        const sum = total > 1 ? Number(f.units_cost || 0) + Number(f.cost || (Number(st.price) > 0 ? Number(st.price) : 0)) : null;
        return fset(env, f.id, "completed", { order: pid, pstatus: s, ...(sum ? { cost: sum, cur: "USD" } : {}) });
      }
      await rpc(env, "fulfillment_unit_done", { p_id: f.id, p_ref: pid, p_cost: Number(st.price) > 0 ? Number(st.price) : null, p_unit: unitNo });
      return;
    }
    if (GD_FAIL.includes(s)) return fset(env, f.id, "failed", { order: pid, pstatus: s, error: `${total > 1 ? `unidad ${unitNo}/${total}: ` : ""}${String(st.message || st.remark || s)}`.slice(0, 200) });
    return fset(env, f.id, "submitted", { order: pid, pstatus: s || "PENDING", retry: 3 });
  } catch (e) {
    const code = e instanceof GdError ? e.code : "ERROR";
    const retryable = e instanceof GdError ? e.retry : true;
    if (f.provider_order_id) return fset(env, f.id, "submitted", { error: code, retry: 10 }); // ya comprado: solo se sigue consultando
    if (!retryable || f.attempts + 1 >= RETRY_SECS.length) return fset(env, f.id, "failed", { error: code });
    return fset(env, f.id, "queued", { error: code, retry: RETRY_SECS[Math.min(f.attempts, RETRY_SECS.length - 1)] });
  }
}

// Gift cards: se compra el producto en el proveedor y se guardan los códigos en la entrega (solo el dueño del pedido los ve).
const giftItems = (r) => {
  const a = Array.isArray(r.delivery_items) ? r.delivery_items : Array.isArray(r.items) ? r.items : [];
  return a.map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? String(x.code || x.pin || x.key || x.serial || x.value || JSON.stringify(x)) : String(x))).map((x) => x.trim().slice(0, 500)).filter(Boolean).slice(0, 20);
};
async function stepGiftcard(env, f, o, prod) {
  const sku = String(prod.external_sku || "").trim();
  if (!(prod.delivery_type === "api" && /^\d{1,12}$/.test(sku))) return fset(env, f.id, "manual", { error: "sin_oferta_del_proveedor" });
  if (!gdLive(env) && !f.provider_order_id) return fset(env, f.id, "manual", { error: gdConfigured(env) ? "modo_prueba" : "proveedor_sin_configurar" });
  try {
    let pid = f.provider_order_id || null, cost = null;
    if (!pid) {
      const pr = await gd(env, `/v1/products/${sku}`, null, "GET", { auth: false });
      const p = pr.product || pr;
      cost = Number(p.unit_price);
      if (Number.isFinite(cost) && cost > Number(o.amount_usd)) return fset(env, f.id, "manual", { error: "costo_mayor_al_precio", cost, cur: "USD" });
      const r = await gd(env, `/v1/products/${sku}/purchase`, { quantity: 1, description: `nexora ${String(o.id).slice(0, 8)}` }, "POST", { idem: f.id });
      const od = r.order || r;
      pid = od.order_id != null ? String(od.order_id) : null;
      if (!pid) throw new GdError("BAD_REQUEST", "sin_order_id", false);
      const items = giftItems(od);
      const st = String(od.status || "").toUpperCase();
      if (items.length && (!st || GD_OK.includes(st))) return fset(env, f.id, "completed", { order: pid, pstatus: st || "COMPLETED", cost: Number.isFinite(cost) ? cost : null, cur: "USD", items });
      await fset(env, f.id, "submitted", { order: pid, pstatus: st || "PENDING", cost: Number.isFinite(cost) ? cost : null, cur: "USD", retry: 3 });
    }
    const until = Date.now() + fastPollMs(env);
    for (let n = 0; ; n++) {
      const d = await gd(env, `/v1/orders/${encodeURIComponent(pid)}/delivery`, null, "GET", { expect: [202, 410] });
      if (d.__status === 410) return fset(env, f.id, "failed", { order: pid, pstatus: "FAILED", error: "entrega_fallida_en_proveedor" });
      const items = giftItems(d);
      if (d.__status === 200 && items.length) return fset(env, f.id, "completed", { order: pid, pstatus: "COMPLETED", items });
      if (Date.now() >= until) break;
      await sleep(n < 4 ? 800 : 1500);
    }
    return fset(env, f.id, "submitted", { order: pid, pstatus: "PENDING", retry: 3 });
  } catch (e) {
    const code = e instanceof GdError ? e.code : "ERROR";
    const retryable = e instanceof GdError ? e.retry : true;
    if (f.provider_order_id) return fset(env, f.id, "submitted", { error: code, retry: 10 });
    if (!retryable || f.attempts + 1 >= RETRY_SECS.length) return fset(env, f.id, "failed", { error: code });
    return fset(env, f.id, "queued", { error: code, retry: RETRY_SECS[Math.min(f.attempts, RETRY_SECS.length - 1)] });
  }
}

// Cada entrega se procesa por separado y a la vez (antes una lenta frenaba a las demás y un "candado" global dejaba pedidos esperando al siguiente minuto).
const inflight = new Set();
async function processFulfillments(env) {
  await rpc(env, "claim_deliveries", { p_limit: 20 });
  // Solo entregas de pedidos todavía abiertos: las viejas de pedidos ya resueltos no ocupan sitio en la cola.
  const rows = await sb(env, `fulfillments?status=in.(queued,submitted)&next_try_at=lte.${encodeURIComponent(new Date().toISOString())}&order=created_at.asc&limit=20&select=*,orders!inner(status)&orders.status=in.(paid,delivering)`, { service: true });
  const todo = rows.filter((f) => !inflight.has(f.id));
  await Promise.all(todo.map(async (f) => {
    inflight.add(f.id);
    let mine = false;
    try {
      // Candado en la base de datos: aunque haya varios servidores a la vez, cada entrega la trabaja uno solo.
      mine = (await rpc(env, "fulfillment_claim", { p_id: f.id, p_secs: 90 })) === true;
      if (!mine) return;
      let cur = (await sb(env, `fulfillments?id=eq.${f.id}&select=*`, { service: true }))[0]; // datos frescos ya con el candado
      // Pedidos de varias unidades: al terminar una se compra la siguiente enseguida (sin esperar al siguiente minuto).
      for (let i = 0; cur && i < 10; i++) {
        await stepFulfillment(env, cur);
        const nx = await sb(env, `fulfillments?id=eq.${cur.id}&select=*`, { service: true });
        if (!nx[0] || nx[0].status !== "queued" || nx[0].units_done === cur.units_done) break;
        cur = nx[0];
        await sb(env, `fulfillments?id=eq.${cur.id}`, { method: "PATCH", service: true, body: { locked_until: new Date(Date.now() + 90000).toISOString() } });
      }
    } catch (e) { /* se reintenta en el próximo ciclo */ } finally {
      inflight.delete(f.id);
      if (mine) await sb(env, `fulfillments?id=eq.${f.id}`, { method: "PATCH", service: true, body: { locked_until: null } }).catch(() => {});
    }
  }));
  return { processed: todo.length };
}

async function deliveriesList(env, ctx, url) {
  need(ctx, "orders.read");
  const st = url.searchParams.get("status");
  let f = "";
  if (st === "attention") f = "&status=in.(failed,manual,queued)";
  else if (st) { if (!["queued", "submitted", "completed", "failed", "manual"].includes(st)) throw bad("Estado no válido."); f = `&status=eq.${st}`; }
  const rows = await sb(env,
    `fulfillments?select=${encodeURIComponent("id,order_id,status,provider_status,provider_order_id,cost,cost_currency,attempts,last_error,created_at,updated_at,orders(amount_usd,player_details,country,products(name,games(name)))")}&order=created_at.desc&limit=100${f}`,
    { service: true });
  return json(rows);
}

async function deliveryAction(env, ctx, id, action) {
  need(ctx, "orders.write");
  id = uuidOrFail(id);
  if (action === "retry") await rpc(env, "fulfillment_retry", { p_id: id });
  else if (action === "done") await rpc(env, "fulfillment_manual_done", { p_id: id });
  else throw bad("Acción no válida.");
  await audit(env, ctx.user.id, `delivery.${action}`, "fulfillments", id, null, null);
  return json({ ok: true });
}

// Límite de intentos por proceso (suficiente contra abuso básico; Supabase Auth limita además por su cuenta).
const hits = new Map();
function limit(key, max, windowMs) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.t < now) hits.delete(k);
  const h = hits.get(key);
  if (!h || h.t < now) { hits.set(key, { n: 1, t: now + windowMs }); return; }
  if (++h.n > max) throw bad("Demasiados intentos. Espera un momento e inténtalo de nuevo.", 429);
}
// Límite compartido entre todos los servidores (guardado en la base). Si falla, cae al límite en memoria (nunca queda abierto).
async function dbHit(env, key, max, secs, inc = true) {
  try { return (await rpc(env, "rate_hit", { p_key: key, p_max: max, p_secs: secs, p_inc: inc })) !== false; } catch (e) {
    // Si el limitador compartido falla, no se abre la puerta: se usa el límite en memoria de este servidor.
    try { limit(`fb:${key}`, max, secs * 1000); return true; } catch (_) { return false; }
  }
}
// Logos automáticos: a los juegos conectados que aún no tienen logo se les copia el del proveedor a nuestro propio almacenamiento
// (la web nunca muestra ni enlaza el sitio del proveedor). Corre en el cron, 3 juegos por pasada.
const ICON_TRIES = new Map();
async function syncGameIcons(env) {
  if (!gdConfigured(env) && !env.G2BULK_URL) return;
  const rows = await sb(env, "games?kind=eq.game&icon_url=is.null&provider_game=not.is.null&select=id,provider_game&limit=12", { service: true });
  const todo = rows.filter((r) => (ICON_TRIES.get(r.id) || 0) < 3).slice(0, 3);
  if (!todo.length) return;
  let list = [];
  try { const r = await gd(env, "/v1/games", null, "GET", { auth: false }); list = Array.isArray(r.games) ? r.games : []; } catch (e) { return; }
  const byCode = new Map(list.map((g) => [String(g.code), g.image_url]));
  for (const g of todo) {
    ICON_TRIES.set(g.id, (ICON_TRIES.get(g.id) || 0) + 1);
    try {
      const src = byCode.get(g.provider_game);
      if (!src || !/^https:\/\//.test(src)) continue;
      const res = await fetch(src, { headers: { accept: "image/*" } });
      if (!res.ok) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length < 200 || bytes.length > 1.5 * 1024 * 1024) continue;
      const t = imageType(bytes);
      if (!t) continue;
      const name = `${g.id}-${Date.now().toString(36)}.${t[1]}`;
      await storageUpload(env, name, bytes, t[0], GAME_ART);
      await sb(env, `games?id=eq.${g.id}&icon_url=is.null`, { method: "PATCH", service: true, body: { icon_url: `${env.SUPABASE_URL}/storage/v1/object/public/${GAME_ART}/${name}` } });
    } catch (e) { /* se reintenta en la siguiente pasada */ }
  }
}

const kick = (ectx, env) => { const p = processFulfillments(env).catch(() => {}); if (ectx && ectx.waitUntil) ectx.waitUntil(p); };
const clientIp = (request) => request.headers.get("cf-connecting-ip") || "x";

// Juegos nuevos en espera (borrador, orden 200-899): se confirma con el proveedor qué datos pide y qué paquetes tiene
// antes de publicarlos. Uno por pasada del cron. Los que piden datos que la tienda no maneja quedan en borrador (orden 900).
const NEW_GAME_MARGIN = 15;
async function activatePendingGames(env) {
  const rows = await sb(env, "games?kind=eq.game&status=eq.draft&sort_order=gte.200&sort_order=lt.900&provider_game=not.is.null&icon_url=not.is.null&select=id,slug,provider_game&order=sort_order.asc&limit=1", { service: true });
  const g = rows[0];
  if (!g) return;
  const park = () => sb(env, `games?id=eq.${g.id}`, { method: "PATCH", service: true, body: { sort_order: 900 } });
  let fields, cat;
  try {
    const r = await gd(env, "/v1/games/fields", { game: g.provider_game }, "POST", { auth: false });
    fields = (r.info && Array.isArray(r.info.fields)) ? r.info.fields : [];
    cat = await g2Catalogue(env, g.provider_game, true);
  } catch (e) { if (!e.retry && e.code === "NOT_FOUND") await park(); return; }
  if (!fields.includes("userid") || fields.some((f) => f !== "userid" && f !== "serverid") || !cat.length) return park();
  const have = await sb(env, `products?game_id=eq.${g.id}&select=id&limit=1`, { service: true });
  if (!have.length) {
    const seen = new Set();
    const ins = cat.filter((c) => !seen.has(gdName(c.name)) && seen.add(gdName(c.name))).map((c) => ({
      sku: `${g.slug}-${c.name}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 48).replace(/-+$/, "") + "-" + rnd(3),
      game_id: g.id, name: c.name, price_usd: priceFromCost(c.amount, NEW_GAME_MARGIN), status: "active", delivery_type: "api", cost: c.amount, cost_currency: "USD", external_sku: c.name,
    }));
    await sb(env, "products", { method: "POST", service: true, headers: { prefer: "return=minimal" }, body: ins });
  }
  await sb(env, `games?id=eq.${g.id}&status=eq.draft`, { method: "PATCH", service: true, body: { status: "active", required_fields: fields.includes("serverid") ? ["player_id", "server"] : ["player_id"] } });
}

export default {
  async scheduled(event, env, ectx) { kick(ectx, env); if (ectx && ectx.waitUntil) ectx.waitUntil(syncGameIcons(env).then(() => activatePendingGames(env)).catch(() => {})); },
  async fetch(request, env, ectx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      const pp = url.pathname.replace(/\/+$/, "") || "/";
      if ((request.method === "GET" || request.method === "HEAD") && !IS_ASSET.test(pp) && !MAINT_PAGE_OK.test(pp)) {
        const st = await maintState(env).catch(() => ({ on: false }));
        if (st.on) return maintenancePage(env, request, url, st);
      }
      return env.ASSETS.fetch(request);
    }
    try {
      const m = request.method, p = url.pathname;
      if (maintGated(m, p)) { const st = await maintState(env); if (st.on) return json({ error: st.m.message, maintenance: true }, 503); }
      if (p === "/api/health" && m === "GET") return await health(env);
      if (p === "/api/config" && m === "GET")
        return json({ url: env.SUPABASE_URL, anonKey: env.SUPABASE_ANON_KEY, turnstile: env.TURNSTILE_SITE_KEY || null }); // la clave pública es pública por diseño
      const ic = m === "GET" && /^\/api\/icon\/([A-Za-z0-9-]+\.(?:webp|png|jpe?g))$/.exec(p);
      if (ic) return await artFile(env, ic[1]);
      if (p === "/api/games" && m === "GET") return json(await listGames(env, url.searchParams.get("kind")));
      const g = p.match(/^\/api\/games\/([a-z0-9-]+)\/products$/);
      if (g && m === "GET") return json(await listProducts(env, g[1]));
      const gp = p.match(/^\/api\/games\/([a-z0-9-]+)$/);
      if (gp && m === "GET") return await gamePage(env, request, url, gp[1]);
      if (p === "/api/theme" && m === "GET") return await publicTheme(env);
      if (p === "/api/maintenance" && m === "GET") return await publicMaintenance(env);
      if (p === "/api/orders" && m === "POST") return await createOrder(env, request);
      if (p === "/api/steam/games" && m === "GET") return await steam().list(env, request, url);
      const sg = p.match(/^\/api\/steam\/games\/(\d{1,10})$/);
      if (sg && m === "GET") return await steam().page(env, request, Number(sg[1]));
      if (p === "/api/steam/orders" && m === "POST") return await steam().order(env, request);
      if (p === "/api/payment-methods" && m === "GET") return await paymentMethods(env, request);
      if (p === "/api/verify-player/status" && m === "GET") return json({ available: gdLive(env) });
      if (p === "/api/check-id" && m === "POST") return await checkPlayer(env, request);
      if (p === "/api/bot/payments" && m === "POST") { const r = await botPayment(env, request); if (r.ok) kick(ectx, env); return r; }
      const op = p.match(/^\/api\/orders\/([0-9a-f-]{36})(\/proof)?$/i);
      if (op && !op[2] && m === "GET") return await myOrder(env, request, op[1], ectx);
      if (op && op[2] && m === "POST") { const r = await submitProof(env, request, op[1]); if (r.ok) tell(ectx, env, "💸 NEXORA: nuevo comprobante de pago por revisar.\n" + url.origin + "/admin#comprobantes"); return r; }
      const pb = p.match(/^\/api\/orders\/([0-9a-f-]{36})\/pay-balance$/i);
      if (pb && m === "POST") { const r = await payBalance(env, request, pb[1]); if (r.ok) kick(ectx, env); return r; }
      if (p === "/api/topups" && m === "POST") { const r = await topupCreate(env, request); if (r.ok) tell(ectx, env, "💰 NEXORA: nueva recarga de saldo por aprobar.\n" + url.origin + "/admin#recargas"); return r; }
      if (p === "/api/topups" && m === "GET") return await topupsMine(env, request);
      if (p === "/api/topups/amount" && m === "GET") return await topupAmount(env, request, url);
      if (p === "/api/login" && m === "POST") return await login(env, request);
      if (p.startsWith("/api/auth/krypton/")) {
        const k = kryptonAuth({ json, authHeaders, sb, dbHit, clientIp });
        if (p === "/api/auth/krypton/start" && m === "GET") return await k.start(env, request);
        if (p === "/api/auth/krypton/callback" && m === "GET") return await k.callback(env, request);
        if (p === "/api/auth/krypton/session" && m === "POST") return k.session(env, request);
        if (p === "/api/auth/krypton/link" && m === "POST") return await k.link(env, request);
      }
      if (p === "/api/ceo/status" && m === "GET") return await ceoStatus(env);
      if (p === "/api/ceo/register" && m === "POST") return await ceoRegister(env, request);
      if (p === "/api/ceo/login" && m === "POST") return await ceoLogin(env, request);
      if (p === "/api/maintenance/login" && m === "POST") return await maintLogin(env, request);
      if (p === "/api/username" && m === "GET") return await usernameAvailable(env, url, request);
      if (p === "/api/me" && m === "GET") return await me(env, request);
      if (p === "/api/rank" && m === "GET") return await rank().info(env, request);
      if (p === "/api/rank/claim" && m === "POST") return await rank().claim(env, request);
      if (p === "/api/review" && m === "GET") return await rank().review(env, request, url);
      if (p === "/api/review" && m === "POST") return await rank().rate(env, request);
      if (p === "/api/avatar" && m === "POST") return await avatarSave(env, request);
      if (p === "/api/avatar" && m === "DELETE") return await avatarRemove(env, request);
      if (p === "/api/avatar/frame" && m === "POST") return await avatarFrame(env, request);
      if (p === "/api/country" && m === "POST") return await setCountry(env, request);
      if (p === "/api/redeem" && m === "POST") return await redeem(env, request);
      if (p === "/api/wheel" && m === "GET") return await wheelInfo(env, request);
      if (p === "/api/spin" && m === "POST") return await spin(env, request);
      if (p.startsWith("/api/admin")) {
        const r = await admin(env, request, url);
        if (m === "POST" && /^\/api\/admin\/(orders\/[^/]+\/payment|proofs\/[^/]+\/review)$/.test(p) && r.ok) kick(ectx, env);
        return r;
      }
      return json({ error: "No encontrado" }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      if (e && e.pg) {
        const known = PG_MSG[e.pg.message];
        if (known) return json({ error: known[1] }, known[0]);
        if (e.pg.code === "23505") {
          if (/payments_unique_reference/.test(e.pg.message)) return json({ error: "Esa referencia ya fue usada en otro pago." }, 409);
          return json({ error: "Ya existe un registro con ese código, SKU o slug." }, 409);
        }
        if (e.pg.code === "23503") return json({ error: "Referencia no válida (juego o producto inexistente)." }, 400);
        if (e.pg.code === "23514") return json({ error: "El valor no es válido o el saldo quedaría en negativo." }, 400);
      }
      const c = String((e && e.message) || "error"); // solo códigos cortos; nunca texto interno
      return json({ error: "Servicio no disponible", code: /^[A-Za-z0-9_]{2,40}$/.test(c) ? c : "error" }, 503);
    }
  },
};
