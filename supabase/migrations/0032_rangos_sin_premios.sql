-- Aplicada el 2027-01-01. Nueva escalera de rangos, sin premios.
create or replace function rank_steps() returns table(step int, name text, need int, max_coins int) language sql stable set search_path = public as $$
  with base(step,name,need) as (values (0,'Aluminio',0),(1,'Hierro',50),(2,'Cobre',150),(3,'Bronce',300),(4,'Plata',600),(5,'Oro',1000),(6,'Platino',1700),(7,'Titanio',2700),(8,'Cuarzo',4000),(9,'Topacio',6000),(10,'Zafiro',9000),(11,'Esmeralda',13000),(12,'Rubí',19000),(13,'Diamante',28000)),
  allr as (select * from base union all select 12+n, 'Diamante '||(array['II','III','IV','V','VI','VII','VIII','IX','X'])[n-1], 28000+(n-1)*10000 from generate_series(2,10) n)
  select step, name, need, 0 from allr
$$;
create or replace function rank_claim(p_user uuid) returns jsonb language sql stable security definer set search_path = public as $$ select jsonb_build_object('coins', 0) $$;
