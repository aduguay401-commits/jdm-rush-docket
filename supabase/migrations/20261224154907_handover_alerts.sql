-- Apply after 021 and 022, and after pipeline_purchases if installing both.
-- Future purchase migrations must retain Relay-only qualification events.
begin;
alter table public.pipeline_events drop constraint if exists pipeline_events_actor_role_check;
do $$
declare
  approvals text := '';
begin
  if to_regprocedure('public.pipeline_purchase_event()') is not null then
    approvals := $check$
      or (actor_role = 'CustomerLink' and actor_id is null and action->>'type' = 'decision'
        and action->>'decision' in ('authorized','declined') and action->>'approvalId' is not null)
    $check$;
  end if;
  execute $base$
    alter table public.pipeline_events add constraint pipeline_events_actor_role_check check ((
      (actor_role in ('Adam','Marcus') and actor_id is not null
        and action->>'type' not in ('inbound','rush','delivery','attachment','handoff','decision','qualification','checkin')) or
      (actor_role = 'Relay' and actor_id is null
        and action->>'type' in ('inbound','rush','delivery','attachment','handoff','qualification','checkin'))
  $base$ || approvals || ') is true)';
end $$;

create table if not exists public.pipeline_handover_alerts (
  id uuid primary key default gen_random_uuid(),
  docket_id uuid not null,
  revision integer not null,
  unique (docket_id, revision),
  foreign key (docket_id, revision) references public.pipeline_events(docket_id, revision) on delete cascade,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','unknown','cancelled')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.pipeline_handover_alerts add column if not exists recipient text
  not null default 'Adam' check (recipient in ('Adam','Marcus'));
alter table public.pipeline_handover_alerts add column if not exists returning_customer boolean not null default false;
alter table public.pipeline_handover_alerts enable row level security;
revoke all on public.pipeline_handover_alerts from public, anon, authenticated, service_role;
grant select, insert, update on public.pipeline_handover_alerts to service_role;
create index if not exists handover_alerts_due on public.pipeline_handover_alerts (status, available_at);

create or replace function public.pipeline_enqueue_handover()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  previous_owner text;
begin
  if new.actor_role = 'Relay' and new.action->>'type' = 'inbound' then
    previous_owner := new.action#>>'{reopen,owner}';
  end if;
  if previous_owner in ('Adam','Marcus') or coalesce(new.action->>'signal', new.action#>>'{assessment,signal}') = 'ready' and (
    new.action->>'type' in ('handover', 'route', 'inbound')
    or (new.action->>'type' = 'qualification' and new.action->'live' = 'true'::jsonb)
  ) then
    -- A fresh handover supersedes any older unsent reminder for this docket.
    update public.pipeline_handover_alerts set status = 'cancelled', updated_at = now()
      where docket_id = new.docket_id and revision < new.revision and status in ('pending','failed');
    insert into public.pipeline_handover_alerts (docket_id, revision, recipient, returning_customer)
      values (new.docket_id, new.revision, case when previous_owner='Marcus' then 'Marcus' else 'Adam' end,
              coalesce(previous_owner in ('Adam','Marcus'),false))
      on conflict (docket_id, revision) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.pipeline_enqueue_handover() from public, anon, authenticated;
grant execute on function public.pipeline_enqueue_handover() to service_role;
create or replace trigger pipeline_enqueue_handover after insert on public.pipeline_events
  for each row execute function public.pipeline_enqueue_handover();

drop function if exists public.pipeline_claim_handover();
create function public.pipeline_claim_handover()
returns table (alert_id uuid, lead_id uuid, attempt integer, reason text, recipient text, returning_customer boolean)
language plpgsql security invoker set search_path = '' as $$
begin
  -- A crashed SMTP worker may already have sent. Require manual reconciliation.
  update public.pipeline_handover_alerts set status = 'unknown', updated_at = now()
    where status = 'sending' and updated_at < now() - interval '10 minutes';
  return query
  with candidate as (
    select a.id from public.pipeline_handover_alerts a
      where a.status in ('pending','failed') and a.attempts < 3 and a.available_at <= now()
      order by a.available_at, a.id limit 1 for update skip locked
  ), claimed as (
    update public.pipeline_handover_alerts a set status = 'sending', updated_at = now(), attempts = a.attempts + 1
      from candidate c where a.id = c.id returning a.*
  )
  select c.id, c.docket_id, c.attempts, coalesce(e.action->>'reason', e.action#>>'{assessment,reason}'), c.recipient, c.returning_customer from claimed c
    join public.pipeline_events e using (docket_id, revision);
end $$;
revoke all on function public.pipeline_claim_handover() from public, anon, authenticated;
grant execute on function public.pipeline_claim_handover() to service_role;
notify pgrst, 'reload schema';
commit;
