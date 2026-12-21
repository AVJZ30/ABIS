-- Descripción opcional para cada prenda. Conserva los productos existentes.
begin;
alter table public.abis_products
  add column if not exists description text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname='abis_description_length' and conrelid='public.abis_products'::regclass) then
    alter table public.abis_products add constraint abis_description_length check (char_length(description)<=1200);
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
