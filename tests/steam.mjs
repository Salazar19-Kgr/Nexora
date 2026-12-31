// Simulación de compra y entrega de Steam (sin tocar producción ni gastar saldo). node tests/steam.mjs
import worker from '../src/worker.js';
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FALLA:', m); } };
const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', G2BULK_API_KEY: 'k', FAST_POLL_MS: '0', ASSETS: { fetch: () => new Response('asset') } };
const UID = '11111111-1111-4111-8111-111111111111', OID = '22222222-2222-4222-8222-222222222222', FID = '33333333-3333-4333-8333-333333333333';
const R = (x, s = 200) => new Response(JSON.stringify(x), { status: s });
let cost = 14.499, games = [], products = [], created = null, bought = [], supplier = 'PENDING', reject = null, ful = null, prices = [];
globalThis.fetch = async (u, o = {}) => {
  u = String(u); const m = o.method || 'GET', b = o.body ? JSON.parse(o.body) : null;
  if (u.includes('api.g2bulk.com')) {
    if (u.endsWith('/v1/steam/regions')) return R({ regions: [{ code: 'UA', name: 'Ukraine' }, { code: 'CIS', name: 'CIS' }] });
    if (u.endsWith('/v1/steam/games/730')) return R({ game: { appid: 730, name: 'Counter-Strike 2', from_price: cost }, editions: [{ sub_id: 54029, name: 'Prime', regions: [{ region: 'UA', price: cost }, { region: 'CIS', price: 15.114 }] }] });
    if (u.includes('/v1/steam/games?')) return R({ games: [{ appid: 730, name: 'CS2', from_price: cost, image: 'https://shared.akamai.steamstatic.com/a.jpg' }], has_more: false });
    if (u.endsWith('/v1/steam/orders') && m === 'POST') { if (reject) return R(reject, 409); bought.push({ ...b, idem: o.headers['x-idempotency-key'] }); return R({ order: { uid: 'STM1', status: 'PENDING', price: cost } }, 201); }
    if (u.endsWith('/v1/steam/orders/STM1')) return R({ order: { uid: 'STM1', status: supplier, price: cost, failure_reason: 'region' } });
    return R({}, 404);
  }
  if (u.includes('/auth/v1/user')) return R({ id: UID });
  const t = u.split('/rest/v1/')[1] || '';
  if (t.startsWith('rpc/create_order')) { created = b; return R({ order_id: OID, status: 'pending' }); }
  if (t.startsWith('rpc/fulfillment_set')) { ful = { ...ful, status: b.p_status, provider_order_id: b.p_provider_order || ful.provider_order_id, error: b.p_error }; return R(null); }
  if (t.startsWith('rpc/fulfillment_claim')) return R(true);
  if (t.startsWith('rpc/')) return R(true);
  if (t.startsWith('profiles')) return R([{ role: 'customer', banned: false, country: 'VE' }]);
  if (t.startsWith('games?slug=eq.steam')) return R(games);
  if (t === 'games' && m === 'POST') { games = [{ id: 'g1', status: b.status }]; return R(null, 201); }
  if (t.startsWith('products?sku=')) return R(products.map((p) => ({ id: p.id })));
  if (t === 'products' && m === 'POST') { products = [{ id: '44444444-4444-4444-8444-444444444444', ...b }]; return R(null, 201); }
  if (t.startsWith('products?id=eq.') && m === 'GET') return R([{ games: { kind: 'game', slug: 'steam' } }]);
  if (t.startsWith('products?id=eq.')) { Object.assign(products[0], b); return R(null); }
  if (t.startsWith('product_prices')) { prices = b; return R(null, 201); }
  if (t.startsWith('fulfillments')) return R(m === 'PATCH' || !ful ? null : [ful]);
  if (t.startsWith('orders?id=')) return R([{ id: OID, amount_usd: 17.4, quantity: 1, status: 'delivering', player_details: { player_id: 'https://s.team/p/abcd-efgh/QWERTYUI', server: 'Ucrania' }, products: { delivery_type: 'api', external_sku: 'steam:730:54029:UA', games: { kind: 'game', slug: 'steam' } } }]);
  return R([]);
};
const waits = [], ectx = { waitUntil: (p) => waits.push(p) };
const call = async (path, method = 'GET', body) => { const r = await worker.fetch(new Request('https://n.test' + path, { method, headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), env, ectx); return { s: r.status, j: await r.json() }; };
const run = async () => { waits.length = 0; await worker.scheduled({}, env, ectx); await Promise.all(waits); };
const buy = { appid: 730, sub_id: 54029, region: 'UA', invite_url: 'https://s.team/p/abcd-efgh/QWERTYUI', price: 17.4 };

let r = await call('/api/steam/games'); ok(r.s === 200 && r.j.games[0].from_usd === 17.4, 'lista con 20 % ' + JSON.stringify(r.j));
r = await call('/api/steam/games/730'); ok(r.s === 200 && r.j.editions[0].regions.find((x) => x.code === 'UA').usd === 17.4 && !JSON.stringify(r.j).includes('cost'), 'ficha sin costo ' + JSON.stringify(r.j));
r = await call('/api/orders', 'POST', { product_id: '44444444-4444-4444-8444-444444444444', player: { player_id: 'x' } }); ok(r.s === 409, 'ruta genérica bloqueada ' + r.s);
r = await call('/api/steam/orders', 'POST', { ...buy, invite_url: 'https://evil.com/p/a/b' }); ok(r.s === 400, 'enlace falso ' + r.s);
r = await call('/api/steam/orders', 'POST', { ...buy, price: 1 }); ok(r.s === 409 && !created, 'precio manipulado ' + r.s);
r = await call('/api/steam/orders', 'POST', buy); ok(r.s === 200 && r.j.order_id === OID, 'pedido ' + JSON.stringify(r));
ok(products[0].price_usd === 17.4 && products[0].external_sku === 'steam:730:54029:UA' && created.p_coupon === null && created.p_use_coins === false, 'paquete y pedido');
ok(prices.length === 3 && prices.every((p) => p.price_usd === 17.4), 'precio en VE, DO y GL');

const base = { id: FID, order_id: OID, attempts: 0, units_done: 0, created_at: new Date().toISOString(), status: 'queued', provider_order_id: null };
ful = { ...base }; await run(); ok(bought.length === 1 && bought[0].max_price === 17.4 && bought[0].idem === FID && ful.status === 'submitted' && ful.provider_order_id === 'STM1', 'compra al proveedor ' + JSON.stringify([bought, ful]));
supplier = 'COMPLETED'; await run(); ok(ful.status === 'completed' && bought.length === 1, 'completado sin recomprar ' + ful.status);
ful = { ...base, status: 'submitted', provider_order_id: 'STM1' }; supplier = 'FAILED'; await run(); ok(ful.status === 'failed' && ful.error === 'region', 'fallo del proveedor');
reject = { success: false, message: 'The price changed from $14.499 to $19.000. Send max_price to accept it.' }; ful = { ...base }; await run(); ok(ful.status === 'manual' && ful.error === 'costo_mayor_al_precio', 'no compra a pérdida ' + JSON.stringify(ful));
console.log(fails ? `Fallos: ${fails}` : 'Steam: todo bien'); process.exit(fails ? 1 : 0);
