-- NEXORA · 0022 · Gift Cards (G2Bulk) y modo mantenimiento
-- Las gift cards reutilizan juegos/paquetes/pedidos/pagos: una "marca" es un juego con kind = 'giftcard'
-- y cada denominación es un paquete cuyo external_sku es el id del producto en G2Bulk.
-- Los códigos comprados se guardan en fulfillments.delivery_items (solo accesible con la clave de servicio).
-- Se puede ejecutar más de una vez.

alter table games add column if not exists kind text not null default 'game';
alter table games drop constraint if exists games_kind_check;
alter table games add constraint games_kind_check check (kind in ('game', 'giftcard'));
create index if not exists games_kind_idx on games(kind, status);

alter table fulfillments add column if not exists delivery_items jsonb;

drop function if exists fulfillment_set(uuid, text, text, text, numeric, text, text, int);
create or replace function fulfillment_set(
  p_id uuid, p_status text, p_provider_order text default null, p_provider_status text default null,
  p_cost numeric default null, p_currency text default null, p_error text default null, p_retry_in int default 0,
  p_items jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare f fulfillments%rowtype;
begin
  if p_status not in ('queued','submitted','completed','failed','manual') then raise exception 'accion_invalida'; end if;
  update fulfillments set
    status = p_status,
    provider_order_id = coalesce(p_provider_order, provider_order_id),
    provider_status = coalesce(p_provider_status, provider_status),
    cost = coalesce(p_cost, cost),
    cost_currency = coalesce(p_currency, cost_currency),
    delivery_items = coalesce(p_items, delivery_items),
    last_error = p_error,
    attempts = attempts + case when p_error is not null then 1 else 0 end,
    next_try_at = now() + make_interval(secs => greatest(p_retry_in, 0)),
    updated_at = now()
  where id = p_id returning * into f;
  if not found then raise exception 'pedido_no_existe'; end if;
  if p_status = 'completed' then
    update orders set status = 'completed', updated_at = now() where id = f.order_id and status in ('paid','delivering','disputed');
  end if;
end $$;

revoke all on function fulfillment_set(uuid, text, text, text, numeric, text, text, int, jsonb) from public, anon, authenticated;
grant execute on function fulfillment_set(uuid, text, text, text, numeric, text, text, int, jsonb) to service_role;

notify pgrst, 'reload schema';
