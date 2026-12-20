-- ABI´ S DENIM: categorías administrables. Ejecutar después de supabase.sql.
-- Conserva los productos, ventas y catálogos existentes.
begin;
create table if not exists public.abis_categories (
  name text primary key check (name = btrim(name) and char_length(name) between 1 and 80 and lower(name) <> 'todo'),
  created_at timestamptz not null default now()
);
create unique index if not exists abis_categories_name_ci on public.abis_categories(lower(name));
insert into public.abis_categories(name) values ('Blusas'), ('Jeans') on conflict do nothing;
insert into public.abis_categories(name)
 select distinct category from public.abis_products where category is not null
 on conflict do nothing;
alter table public.abis_products drop constraint if exists abis_products_category_check;
do $$
begin
 if not exists (select 1 from pg_constraint where conname = 'abis_products_category_fk' and conrelid = 'public.abis_products'::regclass) then
  alter table public.abis_products add constraint abis_products_category_fk
  foreign key (category) references public.abis_categories(name) on update cascade on delete restrict;
 end if;
end $$;
create index if not exists abis_products_category_idx on public.abis_products(category);
alter table public.abis_categories enable row level security;
revoke all on public.abis_categories from public, anon, authenticated;
grant select on public.abis_categories to anon, authenticated;
grant insert, update, delete on public.abis_categories to authenticated;
drop policy if exists abis_categories_public_read on public.abis_categories;
create policy abis_categories_public_read on public.abis_categories for select to anon, authenticated using (true);
drop policy if exists abis_categories_admin_insert on public.abis_categories;
create policy abis_categories_admin_insert on public.abis_categories for insert to authenticated
 with check (exists (select 1 from public.abis_admins where user_id = (select auth.uid())));
drop policy if exists abis_categories_admin_update on public.abis_categories;
create policy abis_categories_admin_update on public.abis_categories for update to authenticated
 using (exists (select 1 from public.abis_admins where user_id = (select auth.uid())))
 with check (exists (select 1 from public.abis_admins where user_id = (select auth.uid())));
drop policy if exists abis_categories_admin_delete on public.abis_categories;
create policy abis_categories_admin_delete on public.abis_categories for delete to authenticated
 using (exists (select 1 from public.abis_admins where user_id = (select auth.uid())));
do $$
begin
 if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (
  select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'abis_categories'
 ) then
  alter publication supabase_realtime add table public.abis_categories;
 end if;
end $$;
commit;
select name from public.abis_categories order by created_at, name;
