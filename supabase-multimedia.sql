-- ABI´ S DENIM — galería de fotos, videos y TikTok.
-- Ejecutar después de supabase.sql. Conserva productos, imágenes, ventas y catálogos existentes.
begin;
alter table public.abis_products add column if not exists extra_image_paths text[] not null default '{}'::text[];
alter table public.abis_products add column if not exists video_paths text[] not null default '{}'::text[];
alter table public.abis_products add column if not exists tiktok_id text;
drop constraint if exists abis_media_limits on public.abis_products;
alter table public.abis_products add constraint abis_media_limits check (
  cardinality(extra_image_paths) <= 7 and cardinality(video_paths) <= 2
  and array_position(extra_image_paths, null) is null and array_position(video_paths, null) is null
  and (cardinality(extra_image_paths)=0 or array_to_string(extra_image_paths, ',') ~ '^products/[0-9a-f-]+/[0-9a-f-]+[.]webp(,products/[0-9a-f-]+/[0-9a-f-]+[.]webp)*$')
  and (cardinality(video_paths)=0 or array_to_string(video_paths, ',') ~ '^videos/[0-9a-f-]+/[0-9a-f-]+[.](mp4|webm)(,videos/[0-9a-f-]+/[0-9a-f-]+[.](mp4|webm))*$')
  and (tiktok_id is null or tiktok_id ~ '^[0-9]{15,25}$')
);
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('abis-product-videos','abis-product-videos',true,20971520,array['video/mp4','video/webm'])
on conflict (id) do update set public=true, file_size_limit=20971520, allowed_mime_types=array['video/mp4','video/webm'];
drop policy if exists abis_video_admin_read on storage.objects;
create policy abis_video_admin_read on storage.objects for select to authenticated
 using (bucket_id='abis-product-videos' and exists(select 1 from public.abis_admins where user_id=(select auth.uid())));
drop policy if exists abis_video_admin_insert on storage.objects;
create policy abis_video_admin_insert on storage.objects for insert to authenticated
 with check (bucket_id='abis-product-videos' and name ~ '^videos/[0-9a-f-]+/[0-9a-f-]+[.](mp4|webm)$'
 and exists(select 1 from public.abis_admins where user_id=(select auth.uid())));
drop policy if exists abis_video_admin_delete on storage.objects;
create policy abis_video_admin_delete on storage.objects for delete to authenticated
 using (bucket_id='abis-product-videos' and exists(select 1 from public.abis_admins where user_id=(select auth.uid())));
commit;
