// Rangos por EXP y valoración de pedidos. Todo se calcula en la base de datos con la sesión verificada.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function rankApi({ json, bad, sb, rpc, needUser, readBody, limit }) {
  const order = async (env, user, id) => {
    if (!UUID.test(id || "")) throw bad("Pedido no válido.");
    const rows = await sb(env, `orders?id=eq.${id}&user_id=eq.${user.id}&select=id,status`, { service: true });
    if (!rows[0]) throw bad("Pedido no encontrado.", 404);
    return rows[0];
  };
  const given = async (env, id) => (await sb(env, `reviews?order_id=eq.${id}&select=stars`, { service: true }))[0];
  return {
    async info(env, request) {
      const user = await needUser(env, request);
      return json(await rpc(env, "rank_info", { p_user: user.id }));
    },
    async claim(env, request) {
      const user = await needUser(env, request);
      limit(`rank:${user.id}`, 5, 60000);
      return json(await rpc(env, "rank_claim", { p_user: user.id }));
    },
    async review(env, request, url) {
      const user = await needUser(env, request);
      const o = await order(env, user, url.searchParams.get("order"));
      const r = await given(env, o.id);
      return json({ completed: o.status === "completed", stars: r ? r.stars : null });
    },
    async rate(env, request) {
      const user = await needUser(env, request);
      limit(`review:${user.id}`, 10, 60000);
      const b = await readBody(request);
      const stars = Number(b && b.stars);
      if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw bad("Elige de 1 a 5 estrellas.");
      const comment = String((b && b.comment) || "").trim().slice(0, 300) || null;
      const o = await order(env, user, b.order);
      if (o.status !== "completed") throw bad("Podrás valorar cuando el pedido esté completado.", 409);
      if (await given(env, o.id)) throw bad("Ya valoraste este pedido.", 409);
      await sb(env, "reviews", { method: "POST", service: true, body: { order_id: o.id, user_id: user.id, stars, comment } });
      return json({ ok: true });
    },
  };
}
