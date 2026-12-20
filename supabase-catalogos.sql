-- Ejecuta después de supabase.sql. Actualización no destructiva.
begin;
create table if not exists public.abis_catalogs (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(btrim(name)) between 1 and 100),
 published boolean not null default true,
 created_at timestamptz not null default now()
);
alter table public.abis_catalogs enable row level security;
revoke all on public.abis_catalogs from public, anon, authenticated;
grant select on public.abis_catalogs to anon, authenticated;
grant insert, update, delete on public.abis_catalogs to authenticated;
drop policy if exists abis_catalog_public_read on public.abis_catalogs;
create policy abis_catalog_public_read on public.abis_catalogs for select to anon, authenticated using (published);
drop policy if exists abis_catalog_admin_read on public.abis_catalogs;
create policy abis_catalog_admin_read on public.abis_catalogs for select to authenticated
 using (exists (select 1 from public.abis_admins where user_id = (select auth.uid())));
drop policy if exists abis_catalog_admin_insert on public.abis_catalogs;
create policy abis_catalog_admin_insert on public.abis_catalogs for insert to authenticated
 with check (exists (select 1 from public.abis_admins where user_id = (select auth.uid())));
drop policy if exists abis_catalog_admin_update on public.abis_catalogs;
create policy abis_catalog_admin_update on public.abis_catalogs for update to authenticated
 using (exists (select 1 from public.abis_admins where user_id = (select auth.uid())))
 with check (exists (select 1 from public.abis_admins where user_id = (select auth.uid())));
drop policy if exists abis_catalog_admin_delete on public.abis_catalogs;
create policy abis_catalog_admin_delete on public.abis_catalogs for delete to authenticated
 using (exists (select 1 from public.abis_admins where user_id = (select auth.uid())));
-- Eliminar un catálogo nunca elimina sus productos.
alter table public.abis_products add column if not exists catalog_id uuid
 references public.abis_catalogs(id) on delete set null;
create index if not exists abis_products_catalog_id_idx on public.abis_products(catalog_id);
create index if not exists abis_catalogs_published_idx on public.abis_catalogs(published, created_at desc);
do $$
begin
 if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'abis_catalogs') then
   alter publication supabase_realtime add table public.abis_catalogs;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'abis_products') then
   alter publication supabase_realtime add table public.abis_products;
  end if;
 end if;
end $$;
commit;
select count(*) as catalogos from public.abis_catalogs;
