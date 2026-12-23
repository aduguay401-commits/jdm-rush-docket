-- Migration 021: pipeline_events, the append-only staff pipeline history.
-- Adam-run in the Supabase SQL editor. Safe to re-run.
-- Staff only: never readable through customer or public APIs.
begin;
create table if not exists public.pipeline_events (
  docket_id uuid not null references public.dockets(id) on delete cascade,
  revision integer not null check (revision > 0),
  actor_id uuid not null,
  actor_role text not null check (actor_role in ('Adam', 'Marcus')),
  action jsonb not null check (jsonb_typeof(action) = 'object'),
  created_at timestamptz not null default now(),
  baseline jsonb,
  unique (docket_id, revision),
  -- Only the first event records the state the history starts from.
  check ((revision = 1) = (baseline is not null))
);
alter table public.pipeline_events enable row level security;
-- Supabase grants new tables to service_role by default, so revoke it too.
revoke all on public.pipeline_events from public, anon, authenticated, service_role;
grant select, insert on public.pipeline_events to service_role;
notify pgrst, 'reload schema';
commit;
