-- El código interno del proveedor tampoco se puede leer con la clave pública.
revoke select on public.games from anon, authenticated;
grant select (id,slug,name,category,description,icon_url,cover_url,required_fields,status,sort_order,created_at,kind,region_of,region_label) on public.games to anon, authenticated;
