-- ABI´ S DENIM: pedidos web y comprobantes privados.
-- Ejecutar en SQL Editor del proyecto de ABI´ S DENIM, después de supabase.sql.
-- No borra productos, ventas ni usuarios. Los comprobantes no son públicos.
begin;
create table if not exists public.abis_orders (
 id uuid primary key,
 created_at timestamptz not null default now(),
 status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 customer_names text not null check (char_length(btrim(customer_names)) between 1 and 100),
 customer_surnames text not null check (char_length(btrim(customer_surnames)) between 1 and 100),
 customer_id text not null check (customer_id ~ '^[0-9]{10}$'),
 customer_phone text not null check (char_length(customer_phone) between 9 and 20 and customer_phone ~ '^[+0-9 ()-]+$' and char_length(regexp_replace(customer_phone,'[^0-9]','','g')) between 9 and 15),
 bank text not null check (bank in ('pichincha','guayaquil')),
 delivery text not null check (delivery in ('servientrega','indrive','ug')),
 province text,
 items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 100),
 subtotal numeric(18,2) not null check (subtotal>0),
 shipping numeric(18,2) not null check (shipping>=0),
 total numeric(18,2) not null check (total=subtotal+shipping),
 receipt_jpeg text not null check (char_length(receipt_jpeg) between 16 and 1400000 and left(receipt_jpeg,4)='/9j/'),
 check ((delivery='servientrega' and province in ('Azuay','Bolívar','Cañar','Carchi','Chimborazo','Cotopaxi','El Oro','Esmeraldas','Galápagos','Guayas','Imbabura','Loja','Los Ríos','Manabí','Morona Santiago','Napo','Orellana','Pastaza','Pichincha','Santa Elena','Santo Domingo de los Tsáchilas','Sucumbíos','Tungurahua','Zamora Chinchipe') and province is not null)
 or (delivery in ('indrive','ug') and province is null)),
 check (shipping=case when delivery='servientrega' then 6.90 else 0 end)
);
alter table public.abis_orders enable row level security;
revoke all on public.abis_orders from public, anon, authenticated;
grant insert (id,customer_names,customer_surnames,customer_id,customer_phone,bank,delivery,province,items,receipt_jpeg) on public.abis_orders to anon,authenticated;
grant select on public.abis_orders to authenticated;
grant update (status) on public.abis_orders to authenticated;
drop policy if exists abis_orders_submit on public.abis_orders;
create policy abis_orders_submit on public.abis_orders for insert to anon,authenticated
 with check (status='pending' and reviewed_at is null and reviewed_by is null);
drop policy if exists abis_orders_read_admin on public.abis_orders;
create policy abis_orders_read_admin on public.abis_orders for select to authenticated
 using (exists (select 1 from public.abis_admins where user_id=(select auth.uid())));
drop policy if exists abis_orders_review_admin on public.abis_orders;
create policy abis_orders_review_admin on public.abis_orders for update to authenticated
 using (status='pending' and exists (select 1 from public.abis_admins where user_id=(select auth.uid())))
 with check (status in ('confirmed','rejected') and reviewed_by=(select auth.uid()) and exists (select 1 from public.abis_admins where user_id=(select auth.uid())));
create index if not exists abis_orders_status_created_idx on public.abis_orders(status,created_at desc);
-- Los precios y variantes se validan contra el catálogo; no se confía en totales del navegador.
create or replace function public.abis_order_prepare()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
 line record;
 p public.abis_products%rowtype;
 snapshot jsonb := '[]'::jsonb;
 amount numeric(18,2) := 0;
 unitprice numeric(10,2);
begin
 if new.items is null or jsonb_typeof(new.items)<>'array' then raise exception 'Pedido inválido'; end if;
 if jsonb_array_length(new.items) not between 1 and 100 then raise exception 'Pedido inválido'; end if;
 if new.receipt_jpeg is null or char_length(new.receipt_jpeg)>1400000 or left(new.receipt_jpeg,4)<>'/9j/' then raise exception 'Comprobante inválido'; end if;
 for line in select * from jsonb_to_recordset(new.items)
   as x(product_id uuid,size text,color text,quantity integer,expected_price numeric)
 loop
  if line.product_id is null or line.quantity is null or line.quantity not between 1 and 999
     or line.size is null or line.color is null then raise exception 'Variante o cantidad inválida'; end if;
  select * into p from public.abis_products where id=line.product_id and published=true;
  if not found then raise exception 'Un producto ya no está disponible. Revisa la bolsa.'; end if;
  if not coalesce(line.size=any(p.sizes) or line.size=any(array(select n::text from unnest(p.numeric_sizes) n)),false)
     or not coalesce(line.color=any(p.colors),false) then raise exception 'Una variante cambió. Revisa la bolsa.'; end if;
  unitprice:=case when p.on_offer and p.offer_price is not null then p.offer_price else p.price end;
  if line.expected_price is null or line.expected_price<>unitprice then raise exception 'Un precio cambió. Revisa la bolsa antes de enviar.'; end if;
  amount:=amount+unitprice*line.quantity;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('product_id',p.id,'name',p.name,'category',p.category,'image_path',p.image_path,'size',line.size,'color',line.color,'quantity',line.quantity,'unit_price',unitprice,'subtotal',unitprice*line.quantity));
 end loop;
 new.items:=snapshot;new.subtotal:=amount;
 new.shipping:=case when new.delivery='servientrega' then 6.90 else 0 end;
 new.total:=new.subtotal+new.shipping;
 new.created_at:=now();new.status:='pending';new.reviewed_at:=null;new.reviewed_by:=null;
 return new;
end; $$;
revoke all on function public.abis_order_prepare() from public,anon,authenticated;
drop trigger if exists abis_order_prepare_insert on public.abis_orders;
create trigger abis_order_prepare_insert before insert on public.abis_orders for each row execute function public.abis_order_prepare();

create or replace function public.abis_order_review()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status<>'pending' or new.status not in ('confirmed','rejected') or auth.uid() is null then raise exception 'El pedido ya fue revisado o la sesión no es válida'; end if;
 new.reviewed_at:=now();new.reviewed_by:=auth.uid();
 return new;
end; $$;
revoke all on function public.abis_order_review() from public,anon,authenticated;
drop trigger if exists abis_order_review_update on public.abis_orders;
create trigger abis_order_review_update before update on public.abis_orders for each row execute function public.abis_order_review();
commit;
-- Revisar que RLS esté habilitado y que la tabla exista:
select relname,relrowsecurity from pg_class where oid='public.abis_orders'::regclass;
