-- ABI´ S DENIM · Push exclusivo para el panel administrador.
-- Ejecutar una vez después de supabase-pedidos.sql. No elimina pedidos ni usuarios.
-- Las claves y suscripciones nunca tienen permisos para clientes públicos.
begin;
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.abis_push_config (
 singleton boolean primary key default true check(singleton),
 dispatch_secret text not null default (gen_random_uuid()::text||gen_random_uuid()::text),
 vapid_public text,
 vapid_private text
);
create table if not exists public.abis_push_subscriptions (
 id uuid primary key default gen_random_uuid(),
 admin_id uuid not null references public.abis_admins(user_id) on delete cascade,
 endpoint text unique not null check(char_length(endpoint) between 20 and 1800),
 p256dh text not null check(char_length(p256dh) between 80 and 100),
 auth_key text not null check(char_length(auth_key) between 20 and 32),
 updated_at timestamptz not null default now()
);
create table if not exists public.abis_push_jobs (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.abis_orders(id) on delete cascade,
 subscription_id uuid not null references public.abis_push_subscriptions(id) on delete cascade,
 attempts integer not null default 0,
 next_attempt_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 unique(order_id,subscription_id)
);
create index if not exists abis_push_jobs_due_idx on public.abis_push_jobs(next_attempt_at) where attempts<5;
create index if not exists abis_push_subscriptions_admin_idx on public.abis_push_subscriptions(admin_id);
alter table public.abis_push_config enable row level security;
alter table public.abis_push_subscriptions enable row level security;
alter table public.abis_push_jobs enable row level security;
revoke all on public.abis_push_config,public.abis_push_subscriptions,public.abis_push_jobs from public,anon,authenticated;
grant select,insert,update,delete on public.abis_push_config,public.abis_push_subscriptions,public.abis_push_jobs to service_role;
insert into public.abis_push_config(singleton) values(true) on conflict(singleton) do nothing;

create schema if not exists abis_private;
revoke all on schema abis_private from public,anon,authenticated;
-- Invocación del worker con una clave generada automáticamente que nunca sale al frontend.
create or replace function abis_private.kick_order_push()
returns void language plpgsql security definer set search_path='' as $kick$
declare token text;
begin
 -- No llamar a la Edge Function cuando no hay nada en cola.
 if not exists(select 1 from public.abis_push_jobs where attempts<5 and next_attempt_at<=now()) then return; end if;
 select dispatch_secret into token from public.abis_push_config where singleton=true;
 if token is null then return; end if;
 perform net.http_post(
  url:='https://techembzzndshugrkrzw.supabase.co/functions/v1/abis-order-push',
  headers:=jsonb_build_object('Content-Type','application/json','x-abis-dispatch',token),
  body:='{}'::jsonb,
  timeout_milliseconds:=20000
 );
exception when others then
 -- Un error de notificaciones no puede impedir una compra.
 raise warning 'ABI push: no se pudo iniciar el envío (%).',sqlstate;
end;
$kick$;
revoke all on function abis_private.kick_order_push() from public,anon,authenticated;

create or replace function abis_private.enqueue_order_push()
returns trigger language plpgsql security definer set search_path='' as $enqueue$
begin
 if new.status='pending' then
  begin
   insert into public.abis_push_jobs(order_id,subscription_id)
   select new.id,s.id from public.abis_push_subscriptions s
   join public.abis_admins a on a.user_id=s.admin_id
   on conflict(order_id,subscription_id) do nothing;
  exception when others then
   raise warning 'ABI push: no se pudo encolar el aviso (%).',sqlstate;
   return new;
  end;
  perform abis_private.kick_order_push();
 end if;
 return new;
end;
$enqueue$;
revoke all on function abis_private.enqueue_order_push() from public,anon,authenticated;
drop trigger if exists abis_new_order_push on public.abis_orders;
create trigger abis_new_order_push after insert on public.abis_orders
 for each row execute function abis_private.enqueue_order_push();

-- Worker único por trabajo: reserva filas momentáneamente y reintenta si hay fallos.
create or replace function public.abis_claim_push_jobs()
returns table(job_id uuid,order_id uuid,subscription_id uuid,attempt_no integer)
language sql security invoker set search_path='' as $claim$
 with due as (
  select j.id from public.abis_push_jobs j where j.attempts<5 and j.next_attempt_at<=now()
  order by j.next_attempt_at,j.id limit 12 for update skip locked
 ), claimed as (
  update public.abis_push_jobs j set attempts=j.attempts+1,next_attempt_at=now()+interval '2 minutes'
  from due where j.id=due.id returning j.id,j.order_id,j.subscription_id,j.attempts
 )
 select claimed.id,claimed.order_id,claimed.subscription_id,claimed.attempts from claimed;
$claim$;
revoke all on function public.abis_claim_push_jobs() from public,anon,authenticated;
grant execute on function public.abis_claim_push_jobs() to service_role;

-- Reintentos: la consulta es local y no consume invocaciones de Edge cuando no hay pedidos.
select cron.schedule('abis-order-push-retry','* * * * *',$cron$select abis_private.kick_order_push();$cron$);
select cron.schedule('abis-order-push-cleanup','17 3 * * *',$cron$delete from public.abis_push_jobs where created_at<now()-interval '7 days';$cron$);
commit;
select 'Push preparado' as resultado, relrowsecurity as rls
from pg_class where oid='public.abis_push_subscriptions'::regclass;
