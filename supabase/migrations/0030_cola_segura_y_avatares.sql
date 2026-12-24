-- Aplicada en producción el 24-12-2026 (registro).
alter table public.fulfillments add column if not exists locked_until timestamptz;
create or replace function public.fulfillment_claim(p_id uuid, p_secs int default 90)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update fulfillments set locked_until = now() + make_interval(secs => p_secs)
  where id = p_id and status in ('queued','submitted') and (locked_until is null or locked_until < now());
  return found;
end $$;
drop function if exists public.fulfillment_unit_done(uuid, text, numeric);
create function public.fulfillment_unit_done(p_id uuid, p_ref text, p_cost numeric default null, p_unit int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update fulfillments set units_done = units_done + 1, units_refs = units_refs || to_jsonb(coalesce(p_ref, '')),
    units_cost = units_cost + coalesce(p_cost, cost, 0), provider_order_id = null, provider_status = null, cost = null,
    last_error = null, attempts = 0, status = 'queued', next_try_at = now(), updated_at = now()
  where id = p_id and status in ('queued','submitted') and (p_unit is null or units_done = p_unit - 1);
  if not found then raise exception 'accion_invalida'; end if;
end $$;
create or replace function public.fulfillment_keep_completed() returns trigger language plpgsql set search_path = public as $$
begin
  if old.status = 'completed' and new.status <> 'completed' then return old; end if;
  return new;
end $$;
drop trigger if exists trg_fulfillment_keep_completed on public.fulfillments;
create trigger trg_fulfillment_keep_completed before update on public.fulfillments for each row execute function public.fulfillment_keep_completed();
revoke all on function public.fulfillment_claim(uuid, int) from public, anon, authenticated;
revoke all on function public.fulfillment_unit_done(uuid, text, numeric, int) from public, anon, authenticated;
revoke all on function public.fulfillment_keep_completed() from public, anon, authenticated;
grant execute on function public.fulfillment_claim(uuid, int) to service_role;
grant execute on function public.fulfillment_unit_done(uuid, text, numeric, int) to service_role;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists avatar_frame text not null default 'azul'
  check (avatar_frame in ('azul','naranja','verde','turquesa','coral','plata'));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars','avatars', true, 307200, array['image/webp','image/jpeg']) on conflict (id) do nothing;
