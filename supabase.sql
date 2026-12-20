-- ABI' S DENIM — configuración inicial de Supabase (SQL Editor).
-- No elimina productos ni tablas. El administrador se autoriza por separado.
begin;

create table if not exists public.abis_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.abis_products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 150),
  category text not null check (category in ('Blusas', 'Jeans')),
  price numeric(10,2) not null check (price > 0),
  sizes text[] not null default '{}'::text[],
  numeric_sizes integer[] not null default '{}'::integer[],
  colors text[] not null default '{}'::text[],
  on_offer boolean not null default false,
  offer_price numeric(10,2),
  image_path text not null check (image_path ~ '^products/[0-9a-f-]+/[0-9a-f-]+[.]webp$'),
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint abis_valid_offer check (
    (on_offer and offer_price is not null and offer_price > 0 and offer_price < price)
    or (not on_offer and offer_price is null)
  ),
  constraint abis_valid_variants check (
    cardinality(sizes) + cardinality(numeric_sizes) > 0 and cardinality(colors) > 0
  )
);

alter table public.abis_admins enable row level security;
alter table public.abis_products enable row level security;

revoke all on public.abis_admins from public, anon, authenticated;
grant select on public.abis_admins to authenticated;
revoke all on public.abis_products from public, anon, authenticated;
grant select on public.abis_products to anon, authenticated;
grant insert, update, delete on public.abis_products to authenticated;

drop policy if exists abis_admin_self on public.abis_admins;
create policy abis_admin_self on public.abis_admins
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists abis_public_catalog on public.abis_products;
create policy abis_public_catalog on public.abis_products
  for select to anon, authenticated using (published = true);

drop policy if exists abis_admin_read on public.abis_products;
create policy abis_admin_read on public.abis_products for select to authenticated
  using (exists (select 1 from public.abis_admins a where a.user_id = (select auth.uid())));

drop policy if exists abis_admin_insert on public.abis_products;
create policy abis_admin_insert on public.abis_products for insert to authenticated
  with check (exists (select 1 from public.abis_admins a where a.user_id = (select auth.uid())));

drop policy if exists abis_admin_update on public.abis_products;
create policy abis_admin_update on public.abis_products for update to authenticated
  using (exists (select 1 from public.abis_admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.abis_admins a where a.user_id = (select auth.uid())));

drop policy if exists abis_admin_delete on public.abis_products;
create policy abis_admin_delete on public.abis_products for delete to authenticated
  using (exists (select 1 from public.abis_admins a where a.user_id = (select auth.uid())));

-- Las fotos son públicas para el catálogo; solo el administrador puede escribir.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('abis-product-images', 'abis-product-images', true, 2097152, array['image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152,
  allowed_mime_types = array['image/webp'];

drop policy if exists abis_image_admin_read on storage.objects;
create policy abis_image_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'abis-product-images' and
    exists (select 1 from public.abis_admins a where a.user_id = (select auth.uid())));

drop policy if exists abis_image_admin_insert on storage.objects;
create policy abis_image_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'abis-product-images'
    and name ~ '^products/[0-9a-f-]+/[0-9a-f-]+[.]webp$'
    and exists (select 1 from public.abis_admins a where a.user_id = (select auth.uid())));

drop policy if exists abis_image_admin_delete on storage.objects;
create policy abis_image_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'abis-product-images' and
    exists (select 1 from public.abis_admins a where a.user_id = (select auth.uid())));

-- No se permite sobrescribir archivos: cada foto nueva tiene ruta única.
create index if not exists abis_products_catalog_idx
  on public.abis_products (published, created_at desc);

-- Activar cambios en tiempo real si la publicación está disponible.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'abis_products'
    )
  then
    alter publication supabase_realtime add table public.abis_products;
  end if;
end $$;
commit;

-- PASO 2: Authentication > Users > Add user. Crea el usuario con correo y contraseña.
-- Después sustituye el correo y ejecuta esta consulta por separado:
-- insert into public.abis_admins (user_id)
-- select id from auth.users where lower(email) = lower('TU_CORREO@EJEMPLO.COM')
-- on conflict (user_id) do nothing;

-- Verificación:
select count(*) as productos from public.abis_products;
