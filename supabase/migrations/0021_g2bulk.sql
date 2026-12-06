-- NEXORA · 0021 · Proveedor Proveedor: código del juego en el proveedor. El nombre del paquete va en products.external_sku.
alter table games add column if not exists provider_game text;
alter table games drop constraint if exists games_provider_game_check;
alter table games add constraint games_provider_game_check check (provider_game is null or provider_game ~ '^[A-Za-z0-9_-]{1,40}$');
notify pgrst, 'reload schema';
