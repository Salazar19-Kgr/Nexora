// Regalos de Steam (proveedor G2Bulk, /v1/steam/*).
// El proveedor envía una solicitud de amistad con el enlace del cliente y manda el juego como regalo: no hay código ni archivo.
// Cada combinación juego+edición+región se guarda como un paquete del juego oculto "steam", así pedidos, pagos,
// saldo, comprobantes y reembolsos son los mismos de las recargas.
export const STEAM_SLUG = "steam";
const MARGIN = 20; // % sobre el precio del proveedor
const INVITE = /^https:\/\/s\.team\/p\/[A-Za-z0-9-]{3,20}\/[A-Za-z0-9]{4,20}\/?$/;
const sell = (cost) => Math.ceil(Math.round(Number(cost) * (100 + MARGIN) * 1000) / 1000) / 100;
const cache = new Map();
let regionNames = null;

export function steamApi(d) {
  const { json, bad, sb, rpc, gd, gdConfigured, gdLive, needUser, readBody, limit, dbHit, assertOpen, clientIp, upsertPriceRows, ZONES, fset } = d;

  async function cached(env, path, ttl) {
    const hit = cache.get(path);
    if (hit && hit.until > Date.now()) return hit.v;
    let v;
    try { v = await gd(env, path, null, "GET", { auth: gdConfigured(env) }); }
    catch (e) {
      if (e.code === "NOT_FOUND") throw bad("Juego no encontrado.", 404);
      if (hit) return hit.v;
      throw bad("Steam no responde en este momento. Intenta de nuevo en un minuto.", 503);
    }
    if (cache.size > 300) cache.clear();
    cache.set(path, { v, until: Date.now() + ttl });
    return v;
  }
  const img = (u) => (typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.steamstatic\.com\//i.test(u) ? u : null);
  const card = (g) => ({ appid: g.appid, name: String(g.name || ""), image: img(g.image), cover: img(g.capsule_image), available: g.available !== false, from_usd: Number(g.from_price) > 0 ? sell(g.from_price) : null });
  async function regions(env) {
    if (!regionNames) {
      try { const r = await cached(env, "/v1/steam/regions", 3600000); regionNames = new Map((r.regions || []).map((x) => [x.code, x.name])); } catch (e) { return new Map(); }
    }
    return regionNames;
  }
  function regionLabel(code, names) {
    if (code === "CIS") return "Países CEI";
    if (code === "GLOBAL") return "Global";
    if (/^[A-Z]{2}$/.test(code)) { try { const n = new Intl.DisplayNames(["es"], { type: "region" }).of(code); if (n && n !== code) return n; } catch (e) { /* sin Intl */ } }
    return names.get(code) || code;
  }
  const throttle = (request) => limit(`steam:${clientIp(request)}`, 90, 60000);

  async function list(env, request, url) {
    throttle(request);
    const search = String(url.searchParams.get("search") || "").trim().slice(0, 200);
    const page = Math.max(1, Math.min(500, parseInt(url.searchParams.get("page"), 10) || 1));
    const q = new URLSearchParams({ page: String(page), limit: "24" });
    if (search) q.set("search", search);
    const r = await cached(env, `/v1/steam/games?${q}`, 300000);
    return json({ games: (r.games || []).map(card), more: !!r.has_more, page });
  }

  async function detail(env, appid) {
    const [r, names] = await Promise.all([cached(env, `/v1/steam/games/${appid}`, 60000), regions(env)]);
    const editions = (r.editions || []).map((e) => ({
      sub_id: e.sub_id, name: String(e.name || ""),
      regions: (e.regions || []).filter((x) => Number(x.price) > 0).map((x) => ({ code: x.region, label: regionLabel(x.region, names), usd: sell(x.price), cost: Number(x.price) }))
        .sort((a, b) => a.label.localeCompare(b.label, "es")),
    })).filter((e) => e.regions.length);
    return { game: card(r.game || { appid }), editions };
  }
  async function page(env, request, appid) {
    throttle(request);
    const r = await detail(env, appid);
    r.editions = r.editions.map((e) => ({ ...e, regions: e.regions.map(({ cost, ...x }) => x) })); // el costo nunca sale al navegador
    return json(r);
  }

  async function steamGameId(env) {
    const q = `games?slug=eq.${STEAM_SLUG}&select=id,status`;
    let g = (await sb(env, q, { service: true }))[0];
    if (!g) {
      try {
        await sb(env, "games", { method: "POST", service: true, headers: { prefer: "return=minimal" }, body: { slug: STEAM_SLUG, name: "Steam", category: "Steam", required_fields: ["player_id"], status: "active", kind: "game", sort_order: 9000 } });
      } catch (e) { /* otro pedido lo creó a la vez */ }
      g = (await sb(env, q, { service: true }))[0];
    }
    if (!g || g.status !== "active") throw bad("Los regalos de Steam no están disponibles por ahora.", 409);
    return g.id;
  }

  async function order(env, request) {
    const user = await needUser(env, request);
    limit(`order:${user.id}`, 15, 60000);
    if (!(await dbHit(env, `order:${user.id}`, 20, 60))) throw bad("Demasiados intentos. Espera un momento e inténtalo de nuevo.", 429);
    await assertOpen(env);
    const b = await readBody(request);
    const appid = Number(b.appid), sub = Number(b.sub_id), region = String(b.region || ""), invite = String(b.invite_url || "").trim();
    if (!Number.isInteger(appid) || appid < 1 || !Number.isInteger(sub) || sub < 1 || !/^[A-Z]{2,8}$/.test(region)) throw bad("Datos incompletos.");
    if (!INVITE.test(invite) || invite.length > 64) throw bad("Pega tu enlace de invitación de amigo de Steam (empieza por https://s.team/p/).");
    cache.delete(`/v1/steam/games/${appid}`); // al comprar siempre se consulta el precio vigente
    const info = await detail(env, appid);
    const ed = info.editions.find((e) => e.sub_id === sub);
    const rg = ed && ed.regions.find((x) => x.code === region);
    if (!rg) throw bad("Esa edición ya no está disponible en la región elegida.", 409);
    if (!(Number(b.price) >= rg.usd)) throw bad(`El precio cambió a $${rg.usd.toFixed(2)}. Revísalo y vuelve a confirmar.`, 409);

    const gameId = await steamGameId(env);
    const sku = `STEAM-${appid}-${sub}-${region}`;
    const name = `${ed.name === info.game.name ? info.game.name : `${info.game.name} · ${ed.name}`}`.slice(0, 60) + ` · ${rg.label}`;
    const fields = { name, price_usd: rg.usd, cost: rg.cost, cost_currency: "USD", status: "active", delivery_type: "api", external_sku: `steam:${appid}:${sub}:${region}` };
    const find = () => sb(env, `products?sku=eq.${sku}&game_id=eq.${gameId}&select=id`, { service: true });
    let p = (await find())[0];
    if (!p) {
      try { await sb(env, "products", { method: "POST", service: true, headers: { prefer: "return=minimal" }, body: { sku, game_id: gameId, ...fields } }); }
      catch (e) { /* creado a la vez por otro pedido */ }
      p = (await find())[0];
      if (!p) throw bad("No se pudo preparar el pedido. Intenta de nuevo.", 502);
    }
    await sb(env, `products?id=eq.${p.id}`, { method: "PATCH", service: true, body: fields });
    await upsertPriceRows(env, ZONES.map((z) => ({ product_id: p.id, country: z, price_usd: rg.usd, updated_at: new Date().toISOString() })));
    // Sin cupones ni NexoCoins: con 20 % de margen un descuento dejaría la venta por debajo del costo.
    return json(await rpc(env, "create_order", { p_user: user.id, p_product: p.id, p_player: { player_id: invite, server: rg.label }, p_coupon: null, p_use_coins: false, p_qty: 1 }));
  }

  // Un paso de la entrega. `max_price` = lo que pagó el cliente: si el proveedor sube por encima, no compra.
  async function step(env, f, o, prod) {
    const m = /^steam:(\d+):(\d+):([A-Z]{2,8})$/.exec(String(prod.external_sku || ""));
    if (!m) return fset(env, f.id, "manual", { error: "sin_oferta_del_proveedor" });
    if (!gdLive(env) && !f.provider_order_id) return fset(env, f.id, "manual", { error: gdConfigured(env) ? "modo_prueba" : "proveedor_sin_configurar" });
    const remark = `nexora ${String(o.id).slice(0, 8)}`;
    const wait = () => (Date.now() - new Date(f.created_at || Date.now()).getTime() < 3600000 ? 60 : 900); // el cliente puede tardar días en aceptar
    try {
      let st = null;
      if (f.provider_order_id) st = (await gd(env, `/v1/steam/orders/${encodeURIComponent(f.provider_order_id)}`, null, "GET")).order;
      else {
        // Reintento: la llave de idempotencia solo dura 30 min, así que primero se mira si ya se había comprado.
        if (f.attempts > 0) st = ((await gd(env, "/v1/steam/orders?limit=100", null, "GET")).orders || []).find((x) => x.remark === remark && String(x.status).toUpperCase() !== "FAILED") || null;
        if (!st) st = (await gd(env, "/v1/steam/orders", { appid: Number(m[1]), sub_id: Number(m[2]), region: m[3], invite_url: String((o.player_details || {}).player_id || ""), max_price: Number(o.amount_usd), remark }, "POST", { idem: f.id })).order;
      }
      st = st || {};
      const s = String(st.status || "").toUpperCase();
      const uid = st.uid ? String(st.uid) : f.provider_order_id || null;
      const cost = Number(st.price) > 0 ? Number(st.price) : null;
      if (s === "COMPLETED") return fset(env, f.id, "completed", { order: uid, pstatus: s, cost, cur: "USD" });
      if (s === "FAILED") return fset(env, f.id, "failed", { order: uid, pstatus: s, error: String(st.failure_reason || "regalo_no_entregado").slice(0, 200) });
      if (!uid) return fset(env, f.id, "manual", { error: "proveedor_sin_numero_de_pedido" });
      return fset(env, f.id, "submitted", { order: uid, pstatus: s || "PENDING", cost, cur: "USD", retry: wait() });
    } catch (e) {
      const code = e.code || "ERROR";
      if (f.provider_order_id) return fset(env, f.id, "submitted", { error: code, retry: wait() });
      if (/price changed/i.test(String(e.message))) return fset(env, f.id, "manual", { error: "costo_mayor_al_precio" });
      const retryable = code === "ERROR" || !!e.retry;
      if (!retryable || f.attempts + 1 >= 5) return fset(env, f.id, "failed", { error: code });
      return fset(env, f.id, "queued", { error: code, retry: [60, 120, 300, 900, 1800][Math.min(f.attempts, 4)] });
    }
  }

  return { list, page, order, step };
}
