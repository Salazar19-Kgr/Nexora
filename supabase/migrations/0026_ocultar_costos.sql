-- Los costos del proveedor ya no se pueden leer con la clave pública: solo columnas seguras para anon/authenticated.
revoke select on public.products from anon, authenticated;
grant select (id,game_id,name,price_usd,delivery_type,status,created_at,old_price_usd,max_qty) on public.products to anon, authenticated;
-- Bucket de imágenes: solo imágenes y máximo 2 MB.
update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/png','image/jpeg','image/webp'] where id = 'game-art';
