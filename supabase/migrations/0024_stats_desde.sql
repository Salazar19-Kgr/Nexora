-- NEXORA · 0024 · "Limpiar estadísticas": las cifras y gráficas del Resumen cuentan solo desde una fecha base.
-- No borra pedidos ni pagos: solo cambia desde cuándo se cuentan. Se puede ejecutar más de una vez.
create or replace function stats_base() returns timestamptz language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(value->>'at','')::timestamptz from site_settings where key = 'stats_from'), '-infinity'::timestamptz);
$$;
revoke all on function stats_base() from public, anon, authenticated;
grant execute on function stats_base() to service_role;

create or replace function admin_stats()
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'users', (select count(*) from profiles),
    'orders_total', (select count(*) from orders where created_at >= stats_base()),
    'orders_pending', (select count(*) from orders where status in ('pending','awaiting_review')),
    'orders_paid', (select count(*) from orders where status in ('paid','delivering')),
    'orders_completed', (select count(*) from orders where status = 'completed' and created_at >= stats_base()),
    'revenue_usd', (select coalesce(sum(amount_usd), 0) from orders where status in ('paid','delivering','completed') and created_at >= stats_base()),
    'revenue_30d_usd', (select coalesce(sum(amount_usd), 0) from orders where status in ('paid','delivering','completed') and created_at > now() - interval '30 days' and created_at >= stats_base()),
    'games_active', (select count(*) from games where status = 'active'),
    'products_active', (select count(*) from products where status = 'active')
  );
$$;

create or replace function admin_overview()
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object('d', to_char(g.d, 'YYYY-MM-DD'), 'usd', coalesce(x.usd, 0), 'n', coalesce(x.n, 0)) order by g.d), '[]'::jsonb)
      from generate_series((now() - interval '13 days')::date, now()::date, interval '1 day') as g(d)
      left join (
        select created_at::date as d, sum(amount_usd) as usd, count(*) as n
        from orders where status in ('paid','delivering','completed') and created_at >= (now() - interval '13 days')::date and created_at >= stats_base()
        group by 1
      ) x on x.d = g.d::date
    ),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from orders where created_at >= stats_base() group by status) s),
    'pending', jsonb_build_object(
      'proofs', (select count(*) from payment_proofs where status = 'pending'),
      'topups', (select count(*) from topups where status = 'pending'),
      'refunds', (select count(*) from refund_requests where status = 'pending'),
      'deliveries', (select count(*) from fulfillments where status in ('failed','manual'))
    ),
    'recent', (
      select coalesce(jsonb_agg(r order by r.created_at desc), '[]'::jsonb) from (
        select o.id, o.amount_usd, o.status, o.created_at, o.country, pr.name as product, g.name as game
        from orders o left join products pr on pr.id = o.product_id left join games g on g.id = pr.game_id
        where o.created_at >= stats_base()
        order by o.created_at desc limit 6
      ) r
    )
  );
$$;
revoke all on function admin_stats() from public, anon, authenticated;
revoke all on function admin_overview() from public, anon, authenticated;
grant execute on function admin_stats(), admin_overview() to service_role;
notify pgrst, 'reload schema';
