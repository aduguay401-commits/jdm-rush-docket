-- Review in staging after 021. No backfill or outbound delivery on installation.
begin;
alter table public.pipeline_events alter column actor_id drop not null;
alter table public.pipeline_events drop constraint if exists pipeline_events_actor_role_check;
alter table public.pipeline_events add constraint pipeline_events_actor_role_check check (
  (actor_role in ('Adam','Marcus') and actor_id is not null
   and action->>'type' not in ('inbound','rush','delivery','attachment','handoff')) or
  (actor_role = 'Relay' and actor_id is null and action->>'type' in ('inbound','rush','delivery','attachment','handoff'))
);
create unique index if not exists pipeline_dispatch_once on public.pipeline_events
  ((action->>'requestId')) where action->>'type' = 'dispatch';
create unique index if not exists pipeline_traffic_once on public.pipeline_events
  ((action->>'channel'), (action->>'providerId')) where action->>'type' in ('inbound','rush');

create unique index if not exists pipeline_received_file_once on public.pipeline_events
  ((action->>'channel'), (action->>'providerId'), (action->>'index')) where action->>'type' = 'attachment';

create table if not exists public.pipeline_files (
  id uuid primary key, docket_id uuid not null references public.dockets(id) on delete cascade,
  name text not null, size integer not null check (size between 1 and 3145728),
  mime text not null check (mime in ('image/jpeg','image/png','application/pdf')),
  created_at timestamptz not null default now()
);
create table if not exists public.pipeline_holds (
  id uuid not null unique default gen_random_uuid(),
  channel text not null, provider_id text not null, payload jsonb not null,
  created_at timestamptz not null default now(), primary key(channel,provider_id)
);
alter table public.pipeline_files enable row level security;
alter table public.pipeline_holds enable row level security;
revoke all on public.pipeline_files, public.pipeline_holds from public, anon, authenticated, service_role;
grant select, insert on public.pipeline_files, public.pipeline_holds to service_role;
create or replace view public.pipeline_unmatched with (security_invoker=true) as
select h.id,h.created_at,h.payload from public.pipeline_holds h
where not exists (
  select 1 from public.pipeline_events e where e.action->>'type' in ('inbound','rush')
  and e.action->>'channel'=h.channel and e.action->>'providerId'=h.provider_id
);
revoke all on public.pipeline_unmatched from public, anon, authenticated;
grant select on public.pipeline_unmatched to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pipeline-files','pipeline-files',false,3145728,array['application/pdf','image/jpeg','image/png'])
on conflict (id) do nothing;
do $$ begin
  if exists(select 1 from storage.buckets where id='pipeline-files' and public) then
    raise exception 'Pipeline file bucket must be private';
  end if;
end $$;

-- An in-flight send never becomes eligible again on timeout. Reconcile unknown outcomes manually.
create or replace view public.pipeline_pending with (security_invoker=true) as
select docket_id, message_id, created_at from (
  select distinct on (docket_id, coalesce(action->>'requestId', action->>'messageId'))
    docket_id, coalesce(action->>'requestId', action->>'messageId') as message_id,
    action->>'type' as kind, created_at
  from public.pipeline_events where action->>'type' in ('dispatch','retry','delivery')
  order by docket_id, coalesce(action->>'requestId', action->>'messageId'), revision desc
) latest where kind in ('dispatch','retry');
revoke all on public.pipeline_pending from public, anon, authenticated;
grant select on public.pipeline_pending to service_role;

-- Only called for a previously unseen sender after checking staff-edited endpoints and threads.
create or replace function public.pipeline_whatsapp_lead(phone_digits text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare result uuid;
begin
  if phone_digits !~ '^[1-9][0-9]{6,14}$' then raise exception 'Invalid phone'; end if;
  perform pg_advisory_xact_lock(hashtextextended(phone_digits, 0));
  select id into result from public.dockets where customer_phone = '+' || phone_digits limit 1;
  if found then return null; end if;
  insert into public.dockets(status, customer_first_name, customer_phone, lead_source, lead_source_set_at, lead_source_detail)
    values ('new','WhatsApp','+' || phone_digits,'rush_whatsapp',now(),'{"channel":"whatsapp","agent":"rush"}')
    returning id into result;
  return result;
end $$;
revoke all on function public.pipeline_whatsapp_lead(text) from public, anon, authenticated;
grant execute on function public.pipeline_whatsapp_lead(text) to service_role;
notify pgrst, 'reload schema';
commit;
