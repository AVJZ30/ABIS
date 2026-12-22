-- ABI´ S DENIM: horario para entrega presencial en la UG.
-- Ejecutar UNA VEZ después de supabase-pedidos.sql.
-- No borra ni modifica pedidos anteriores.
begin;
alter table public.abis_orders
 add column if not exists ug_date date,
 add column if not exists ug_time time without time zone;
grant insert (ug_date,ug_time) on public.abis_orders to anon,authenticated;

-- Validar nuevos pedidos; los pedidos antiguos pueden no tener horario.
create or replace function public.abis_validate_ug_schedule()
returns trigger
language plpgsql
security invoker
set search_path=''
as $ug$
declare
 local_now timestamp without time zone := now() at time zone 'America/Guayaquil';
begin
 if new.delivery='ug' then
  if new.ug_date is null or new.ug_time is null then
   raise exception 'Selecciona el día y horario de entrega en la UG.';
  end if;
  if extract(isodow from new.ug_date) not between 1 and 5
     or new.ug_time < time '08:00' or new.ug_time > time '13:00'
     or extract(minute from new.ug_time) not in (0,30)
     or extract(second from new.ug_time) <> 0 then
   raise exception 'El horario de la UG es de lunes a viernes, de 08:00 a 13:00.';
  end if;
  if new.ug_date > local_now::date + 14 or new.ug_date + new.ug_time <= local_now then
   raise exception 'Selecciona un horario futuro disponible.';
  end if;
 elsif new.ug_date is not null or new.ug_time is not null then
  raise exception 'El horario corresponde exclusivamente a la entrega en la UG.';
 end if;
 return new;
end;
$ug$;
revoke all on function public.abis_validate_ug_schedule() from public,anon,authenticated;
drop trigger if exists abis_orders_ug_schedule on public.abis_orders;
create trigger abis_orders_ug_schedule before insert on public.abis_orders
 for each row execute function public.abis_validate_ug_schedule();
commit;
select column_name,data_type from information_schema.columns
 where table_schema='public' and table_name='abis_orders' and column_name in ('ug_date','ug_time')
 order by column_name;
