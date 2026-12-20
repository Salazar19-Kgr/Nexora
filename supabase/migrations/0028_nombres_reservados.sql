-- Nadie puede registrarse con nombres que suplantan al equipo o al sistema.
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare v_user text := nullif(new.raw_user_meta_data->>'username',''); v_country text := nullif(upper(new.raw_user_meta_data->>'country'),'');
begin
  if v_country is not null and v_country !~ '^[A-Z]{2}$' then v_country := null; end if;
  if v_user is not null and lower(v_user) ~ '^(admin|administrador|administrator|owner|ceo|ssceo|root|system|sistema|staff|soporte|support|ayuda|help|moderador|moderator|nexora|nexora_?(admin|oficial|official|soporte|support|team|staff)|kryton|kryton_?team|oficial|official|null|undefined)$' then
    raise exception 'nombre_reservado';
  end if;
  insert into profiles (id, display_name, username, country) values (new.id, coalesce(v_user, split_part(new.email,'@',1)), v_user, v_country);
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
