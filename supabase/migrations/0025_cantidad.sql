-- NEXORA · 0025 · Cantidad por pedido (ej. varios pases semanales de Mobile Legends de una vez).
-- products.max_qty: cuántas unidades se pueden pedir juntas (1 = no se puede). orders.quantity: cuántas pidió el cliente.
-- fulfillments lleva el avance: una compra al proveedor por unidad, en orden, y el pedido se completa al terminar todas.
alter table products add column if not exists max_qty int not null default 1 check (max_qty between 1 and 10);
alter table orders add column if not exists quantity int not null default 1 check (quantity between 1 and 10);
alter table fulfillments add column if not exists units_done int not null default 0;
alter table fulfillments add column if not exists units_cost numeric(12,4) not null default 0;
alter table fulfillments add column if not exists units_refs jsonb not null default '[]'::jsonb;

-- Solo el Pase Semanal de Mobile Legends permite varios (hasta 3 juntos). El resto de paquetes queda en 1; se cambia por paquete desde el admin.
update products p set max_qty = 3 from games g where g.id = p.game_id and g.name ilike 'Mobile Legends%' and (p.name ilike 'Pase Semanal%' or p.name ilike 'Weekly Diamond Pass%');

drop function if exists create_order(uuid, uuid, jsonb, text, boolean);
create or replace function create_order(p_user uuid, p_product uuid, p_player jsonb, p_coupon text default null, p_use_coins boolean default false, p_qty int default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_prod record; v_rate record; v_cpn coupons%rowtype; v_country text; v_zone text; v_cur text; v_price numeric; v_unit numeric;
  v_disc numeric := 0; v_final numeric; v_cid uuid; v_order orders%rowtype; v_have int; v_max int; v_use int := 0; v_qty int := coalesce(p_qty, 1);
begin
  select country, coins into v_country, v_have from profiles where id = p_user and not banned;
  if not found then raise exception 'cuenta_suspendida'; end if;
  if v_country is null then raise exception 'pais_requerido'; end if;
  v_zone := case when v_country in ('VE','DO') then v_country else 'GL' end;
  select p.id, p.game_id, p.max_qty into v_prod from products p join games g on g.id = p.game_id where p.id = p_product and p.status = 'active' and g.status = 'active';
  if not found then raise exception 'producto_no_disponible'; end if;
  if v_qty < 1 or v_qty > v_prod.max_qty then raise exception 'cantidad_invalida'; end if;
  select price_usd into v_unit from product_prices where product_id = p_product and country = v_zone;
  if v_unit is null then raise exception 'producto_no_disponible'; end if;
  v_price := round(v_unit * v_qty, 2);
  v_cur := country_currency(v_zone);
  if v_cur <> 'USD' then select id, rate into v_rate from exchange_rates where quote = v_cur order by fetched_at desc limit 1; end if;
  if p_coupon is not null and length(trim(p_coupon)) > 0 then
    select * into v_cpn from coupons where lower(code) = lower(trim(p_coupon)) for update;
    if not found or not v_cpn.active or (v_cpn.expires_at is not null and v_cpn.expires_at < now()) or (v_cpn.max_uses is not null and v_cpn.used_count >= v_cpn.max_uses) or (v_cpn.game_id is not null and v_cpn.game_id <> v_prod.game_id) or v_price < v_cpn.min_amount_usd then
      raise exception 'cupon_invalido';
    end if;
    if exists (select 1 from orders where user_id = p_user and coupon_id = v_cpn.id and status not in ('rejected','refunded')) then raise exception 'cupon_usado'; end if;
    if v_cpn.kind = 'percent' then v_disc := round(v_price * v_cpn.value / 100, 2); else v_disc := least(v_cpn.value, v_price); end if;
    v_cid := v_cpn.id;
    update coupons set used_count = used_count + 1 where id = v_cid;
  end if;
  if p_use_coins and v_have > 0 then
    v_max := floor((v_price - v_disc) * 0.25 * 100)::int;
    v_use := least(v_have, greatest(v_max, 0));
    if v_use > 0 then
      update profiles set coins = coins - v_use where id = p_user and coins >= v_use;
      if not found then raise exception 'coins_insuficientes'; end if;
      v_disc := v_disc + v_use * 0.01;
    end if;
  end if;
  v_final := greatest(v_price - v_disc, 0);
  insert into orders (user_id, product_id, amount_usd, discount_usd, coupon_id, rate_id, rate_applied, player_details, status, country, coins_used, quantity)
  values (p_user, v_prod.id, v_final, v_disc, v_cid, v_rate.id, v_rate.rate, coalesce(p_player, '{}'::jsonb), 'pending', v_zone, v_use, v_qty) returning * into v_order;
  return jsonb_build_object('order_id', v_order.id, 'status', v_order.status, 'amount_usd', v_order.amount_usd, 'discount_usd', v_disc, 'country', v_zone, 'coins_used', v_use, 'quantity', v_qty);
end $$;
revoke all on function create_order(uuid, uuid, jsonb, text, boolean, int) from public, anon, authenticated;
grant execute on function create_order(uuid, uuid, jsonb, text, boolean, int) to service_role;

-- Una unidad entregada: suma al avance y deja la entrega lista para comprar la siguiente.
create or replace function fulfillment_unit_done(p_id uuid, p_ref text, p_cost numeric default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update fulfillments set
    units_done = units_done + 1,
    units_refs = units_refs || to_jsonb(coalesce(p_ref, '')),
    units_cost = units_cost + coalesce(p_cost, cost, 0),
    provider_order_id = null, provider_status = null, cost = null, last_error = null, attempts = 0,
    status = 'queued', next_try_at = now(), updated_at = now()
  where id = p_id and status in ('queued','submitted');
  if not found then raise exception 'accion_invalida'; end if;
end $$;
revoke all on function fulfillment_unit_done(uuid, text, numeric) from public, anon, authenticated;
grant execute on function fulfillment_unit_done(uuid, text, numeric) to service_role;
notify pgrst, 'reload schema';
