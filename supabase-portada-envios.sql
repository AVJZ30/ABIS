-- Ejecutar una vez después de supabase.sql. No borra productos ni ventas.
begin;
create table if not exists public.abis_site_settings (
 id integer primary key check (id=1),
 hero_type text,
 hero_path text,
 shipping_details text not null default 'Consulta la cobertura, los costos y los tiempos de envío por WhatsApp.' check(char_length(shipping_details)<=1000),
 check ((hero_type is null and hero_path is null) or (hero_type is not null and hero_path is not null and ((hero_type='image' and hero_path ~ '^hero/[0-9a-f-]{36}[.]webp$') or (hero_type='video' and hero_path ~ '^hero/[0-9a-f-]{36}[.](mp4|webm)$'))))
);
insert into public.abis_site_settings(id) values(1) on conflict do nothing;
alter table public.abis_site_settings enable row level security;
revoke all on public.abis_site_settings from public, anon, authenticated;
grant select on public.abis_site_settings to anon, authenticated;
grant update on public.abis_site_settings to authenticated;
drop policy if exists abis_site_public_read on public.abis_site_settings;
create policy abis_site_public_read on public.abis_site_settings for select to anon,authenticated using (true);
drop policy if exists abis_site_admin_update on public.abis_site_settings;
create policy abis_site_admin_update on public.abis_site_settings for update to authenticated using (exists(select 1 from public.abis_admins where user_id=(select auth.uid()))) with check (exists(select 1 from public.abis_admins where user_id=(select auth.uid())));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('abis-site-media','abis-site-media',true,20971520,array['image/webp','video/mp4','video/webm'])
on conflict(id) do update set public=true,file_size_limit=20971520,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists abis_site_media_insert on storage.objects;
create policy abis_site_media_insert on storage.objects for insert to authenticated with check(bucket_id='abis-site-media' and name ~ '^hero/[0-9a-f-]{36}[.](webp|mp4|webm)$' and exists(select 1 from public.abis_admins where user_id=(select auth.uid())));
drop policy if exists abis_site_media_select on storage.objects;
create policy abis_site_media_select on storage.objects for select to authenticated using(bucket_id='abis-site-media' and exists(select 1 from public.abis_admins where user_id=(select auth.uid())));
drop policy if exists abis_site_media_delete on storage.objects;
create policy abis_site_media_delete on storage.objects for delete to authenticated using(bucket_id='abis-site-media' and exists(select 1 from public.abis_admins where user_id=(select auth.uid())));
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='abis_site_settings') then
 alter publication supabase_realtime add table public.abis_site_settings;
 end if;
end $$;
commit;
