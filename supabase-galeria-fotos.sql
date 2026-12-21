-- Galería de fotos de Abi´ S DENIM. Ejecutar en SQL Editor.
-- Es una actualización no destructiva: conserva todas las prendas, ventas, imágenes y datos.
begin;
alter table public.abis_products
  add column if not exists extra_image_paths text[] not null default '{}'::text[];
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname='abis_extra_photo_limit'
    and conrelid='public.abis_products'::regclass
  ) then
    alter table public.abis_products add constraint abis_extra_photo_limit check (
      cardinality(extra_image_paths) <= 7
      and array_position(extra_image_paths, null) is null
      and (cardinality(extra_image_paths)=0 or array_to_string(extra_image_paths, ',') ~ '^products/[0-9a-f-]+/[0-9a-f-]+[.]webp(,products/[0-9a-f-]+/[0-9a-f-]+[.]webp)*$')
    );
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
