-- Aplicada el 2027-01-01 (rangos_y_valoraciones). Tablas rank_chests y reviews; funciones rank_steps, rank_info, rank_claim.
create table if not exists rank_chests(user_id uuid not null references profiles(id) on delete cascade, step int not null, coins int not null, created_at timestamptz not null default now(), primary key(user_id,step));
create table if not exists reviews(order_id uuid primary key references orders(id) on delete cascade, user_id uuid not null references profiles(id) on delete cascade, stars int not null check (stars between 1 and 5), comment text check (char_length(comment) <= 300), status text not null default 'pending' check (status in ('pending','approved','hidden')), created_at timestamptz not null default now());
alter table rank_chests enable row level security;
alter table reviews enable row level security;
revoke all on rank_chests, reviews from anon, authenticated;
create or replace function rank_steps() returns table(step int, name text, need int, max_coins int) language sql stable set search_path = public as $$
  with base(step,name,need) as (values (0,'Piedra',0),(1,'Cobre',100),(2,'Hierro',300),(3,'Plata',700),(4,'Oro',1500),(5,'Platino',3000),(6,'Cuarzo',5000),(7,'Topacio',8000),(8,'Zafiro',12000),(9,'Esmeralda',18000),(10,'Rubí',26000),(11,'Diamante',40000)),
  allr as (select * from base union all select 10+n, 'Diamante '||(array['II','III','IV','V','VI','VII','VIII','IX','X'])[n-1], 40000+(n-1)*20000 from generate_series(2,10) n)
  select step, name, need, ((need - lag(need,1,0) over (order by step))/10)::int from allr
$$;
create or replace function rank_info(p_user uuid) returns jsonb language sql stable security definer set search_path = public as $$
  with x as (select coalesce(floor(sum(amount_usd)*10),0)::int exp from orders where user_id = p_user and status = 'completed'),
  cur as (select s.* from rank_steps() s, x where s.need <= x.exp order by s.step desc limit 1),
  nx as (select s.* from rank_steps() s, cur where s.step = cur.step + 1)
  select jsonb_build_object('exp', x.exp, 'step', cur.step, 'name', cur.name, 'need', cur.need, 'next_name', nx.name, 'next_need', nx.need,
    'chests', (select count(*) from rank_steps() s where s.step between 1 and cur.step and not exists (select 1 from rank_chests c where c.user_id = p_user and c.step = s.step)))
  from x cross join cur left join nx on true
$$;
create or replace function rank_claim(p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; v_step int; v_coins int; v_total int := 0;
begin
  perform 1 from profiles where id = p_user and not banned for update;
  if not found then raise exception 'cuenta_no_disponible'; end if;
  v_step := (rank_info(p_user)->>'step')::int;
  for r in select * from rank_steps() s where s.step between 1 and v_step order by s.step loop
    v_coins := greatest(1, floor(r.max_coins * (0.6 + random()*0.4))::int);
    insert into rank_chests(user_id, step, coins) values (p_user, r.step, v_coins) on conflict do nothing;
    if found then v_total := v_total + v_coins; end if;
  end loop;
  if v_total > 0 then update profiles set coins = coins + v_total where id = p_user; end if;
  return jsonb_build_object('coins', v_total);
end $$;
revoke all on function rank_steps(), rank_info(uuid), rank_claim(uuid) from public, anon, authenticated;
grant execute on function rank_steps(), rank_info(uuid), rank_claim(uuid) to service_role;
