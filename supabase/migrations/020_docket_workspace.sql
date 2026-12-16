-- Run once in the project's Supabase SQL editor. Safe to re-run.
-- These staff records must never be readable through customer or public APIs.
begin;
create table if not exists public.docket_work_log (
  docket_id uuid not null references public.dockets(id) on delete cascade,
  revision integer not null check (revision > 0),
  actor_id uuid not null,
  owner_id uuid,
  action text not null default '' check (length(action) <= 160),
  state text not null check (state in ('Open', 'Snoozed', 'Done')),
  due_at timestamptz,
  channel text not null check (channel in ('Internal', 'Phone', 'WhatsApp', 'Email', 'Text')),
  outcome text not null check (outcome in ('', 'Connected', 'No answer', 'Left message', 'Not interested')),
  note text not null default '' check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  primary key (docket_id, revision),
  check (state = 'Done' or (owner_id is not null and due_at is not null and btrim(action) <> ''))
);
create table if not exists public.docket_deal_totals (
  docket_id uuid not null references public.dockets(id) on delete cascade,
  revision integer not null check (revision > 0),
  revenue_cad numeric(14,2) not null check (revenue_cad >= 0),
  cost_cad numeric(14,2) not null check (cost_cad >= 0),
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (docket_id, revision)
);
alter table public.docket_work_log enable row level security;
alter table public.docket_deal_totals enable row level security;
revoke all on public.docket_work_log, public.docket_deal_totals from public, anon, authenticated;
grant select, insert on public.docket_work_log, public.docket_deal_totals to service_role;
create or replace view public.docket_work_current with (security_invoker = true) as
  select distinct on (docket_id) docket_id, revision, actor_id, owner_id, action, state, due_at, created_at,
    min(created_at) filter (where channel <> 'Internal') over (partition by docket_id) as first_contact,
    max(created_at) filter (where channel <> 'Internal') over (partition by docket_id) as last_contact
  from public.docket_work_log order by docket_id, revision desc;
create or replace view public.docket_deal_current with (security_invoker = true) as
  select distinct on (docket_id) docket_id, revision, revenue_cad, cost_cad
  from public.docket_deal_totals order by docket_id, revision desc;
revoke all on public.docket_work_current, public.docket_deal_current from public, anon, authenticated;
grant select on public.docket_work_current, public.docket_deal_current to service_role;
notify pgrst, 'reload schema';
commit;
