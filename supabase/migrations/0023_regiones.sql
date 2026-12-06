-- NEXORA · 0023 · Regiones de un juego (ej. Free Fire LATAM, Brazil, Global)
-- Una región es otro juego (con su código del proveedor y sus paquetes) que apunta al juego principal con region_of.
-- Solo el juego principal sale en las listas; al abrirlo el cliente elige su región. Se puede ejecutar más de una vez.
alter table games add column if not exists region_of uuid references games(id) on delete set null;
alter table games add column if not exists region_label text;
alter table games drop constraint if exists games_region_label_len;
alter table games add constraint games_region_label_len check (region_label is null or char_length(region_label) between 1 and 40);
alter table games drop constraint if exists games_region_self;
alter table games add constraint games_region_self check (region_of is null or region_of <> id);
create index if not exists games_region_idx on games(region_of);
notify pgrst, 'reload schema';
