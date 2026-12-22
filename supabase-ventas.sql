-- ABI´ S DENIM: registro de ventas. Ejecutar después de supabase.sql.
-- No modifica ni elimina los productos, catálogos o usuarios existentes.
begin;
create table if not exists public.abis_sales (
 id uuid primary key,
 sold_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 100),
 units integer not null check (units between 1 and 99900),
 total numeric(18,2) not null check (total > 0)
);
alter table public.abis_sales enable row level security;
revoke all on public.abis_sales from public, anon, authenticated;
grant select, insert on public.abis_sales to authenticated;
drop policy if exists abis_sales_admin_read on public.abis_sales;
create policy abis_sales_admin_read on public.abis_sales for select to authenticated
 using (exists (select 1 from public.abis_admins where user_id = (select auth.uid())));
drop policy if exists abis_sales_admin_insert on public.abis_sales;
create policy abis_sales_admin_insert on public.abis_sales for insert to authenticated
 with check (created_by = (select auth.uid()) and exists (
  select 1 from public.abis_admins where user_id = (select auth.uid())
 ));
create index if not exists abis_sales_sold_at_idx on public.abis_sales(sold_at desc);

-- Una venta es una transacción; copia nombre, talla, color y precio efectivo
-- en un registro histórico inmutable, aunque el producto cambie o se elimine.
create or replace function public.abis_register_sale(p_sale_id uuid, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $ventas$
declare
 actor uuid := auth.uid();
 line record;
 product public.abis_products%rowtype;
 snapshot jsonb := '[]'::jsonb;
 amount numeric(18,2) := 0;
 item_price numeric(10,2);
 qty integer := 0;
 existing_id uuid;
begin
 if actor is null or not exists (select 1 from public.abis_admins where user_id = actor) then
  raise exception 'No autorizado';
 end if;
 if p_sale_id is null then raise exception 'Identificador de venta requerido'; end if;
 -- Reintentar la misma solicitud no registra una venta doble.
 select id into existing_id from public.abis_sales where id = p_sale_id and created_by = actor;
 if existing_id is not null then return existing_id; end if;
 if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'Selecciona prendas'; end if;
 if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'Selecciona entre 1 y 100 líneas'; end if;
 for line in select * from jsonb_to_recordset(p_items)
   as x(product_id uuid, size text, color text, quantity integer, expected_price numeric)
 loop
  if line.product_id is null or line.quantity is null or line.quantity not between 1 and 999
     or line.size is null or line.color is null then raise exception 'Variante o cantidad inválida'; end if;
  select * into product from public.abis_products where id = line.product_id;
  if not found then raise exception 'Un producto ya no existe. Actualiza la lista.'; end if;
  if not coalesce((line.size = any(product.sizes) or line.size = any(array(select n::text from unnest(product.numeric_sizes) n))),false)
     or not coalesce((line.color = any(product.colors)),false) then
   raise exception 'Una talla o color ya no está disponible. Actualiza la lista.';
  end if;
  item_price := case when product.on_offer and product.offer_price is not null then product.offer_price else product.price end;
  if line.expected_price is null or line.expected_price <> item_price then
   raise exception 'El precio de una prenda cambió. Actualiza la selección.';
  end if;
  qty := qty + line.quantity;
  amount := amount + item_price * line.quantity;
  snapshot := snapshot || jsonb_build_array(jsonb_build_object(
   'product_id',product.id,'name',product.name,'category',product.category,
   'image_path',product.image_path,'size',line.size,'color',line.color,
   'quantity',line.quantity,'unit_price',item_price,'subtotal',item_price * line.quantity
  ));
 end loop;
 insert into public.abis_sales(id,created_by,items,units,total)
 values (p_sale_id,actor,snapshot,qty,amount)
 on conflict (id) do nothing;
 select id into existing_id from public.abis_sales where id = p_sale_id and created_by = actor;
 if existing_id is null then raise exception 'No se pudo registrar la venta'; end if;
 return existing_id;
end;
$ventas$;
revoke all on function public.abis_register_sale(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.abis_register_sale(uuid,jsonb) to authenticated;
commit;
notify pgrst, 'reload schema';
select count(*) as ventas_registradas from public.abis_sales;
