-- Historical display records are deliberately separate from pipeline_events.
begin;
create table if not exists public.pipeline_history (
  docket_id uuid not null references public.dockets(id) on delete cascade,
  provider_id text not null check (length(provider_id) between 1 and 512),
  channel text not null check (channel in ('Email','WhatsApp')),
  direction text not null check (direction in ('in','out')),
  author text not null check (author in ('Customer','Support','Adam','Rush')),
  body text not null check (length(body) between 1 and 64000),
  subject text,
  sent_at timestamptz not null,
  primary key (channel,provider_id),
  check ((direction='in') = (author='Customer'))
);
create index if not exists pipeline_history_order on public.pipeline_history(docket_id,sent_at);
alter table public.pipeline_history enable row level security;
revoke all on public.pipeline_history from public,anon,authenticated,service_role;
grant select,insert on public.pipeline_history to service_role;
-- A replay cannot relink a provider message, even to a different docket.
-- Only the offline, identity-checked relay export is accepted by the operator.
create or replace function public.import_pipeline_history(records jsonb, apply_changes boolean default false)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  candidates jsonb;
  inserted integer;
begin
  if jsonb_typeof(records) is distinct from 'array' or jsonb_array_length(records) > 5000 then
    raise exception 'Invalid archive batch';
  end if;
  with incoming as (
    select r.*,count(*) over (partition by channel,provider_id) as copies
    from jsonb_populate_recordset(null::public.pipeline_history,records) r
  )
  select coalesce(jsonb_agg(to_jsonb(i) - 'copies'),'[]'::jsonb) into candidates
  from incoming i join public.dockets d on d.id=i.docket_id
  where i.copies=1 and i.sent_at <= now()
    and ((i.channel='Email' and i.provider_id ~ '^[A-Fa-f0-9]{8,48}$' and i.sent_at >= d.created_at)
      or (i.channel='WhatsApp' and d.lead_source='rush_whatsapp'
        and i.provider_id ~ '^owner-queue:[0-9]+$' and i.sent_at >= d.created_at - interval '48 hours'
        and i.sent_at < timestamptz '2026-12-23 00:00:00+00'))
    and not exists(select 1 from public.pipeline_events e
      where e.action->>'providerId'=i.provider_id and e.action->>'type' in ('rush','delivery','inbound'))
    and not exists(select 1 from public.pipeline_history h
      where h.provider_id=i.provider_id and h.channel=i.channel);
  if apply_changes is not true then return jsonb_array_length(candidates); end if;
  insert into public.pipeline_history select * from jsonb_populate_recordset(null::public.pipeline_history,candidates)
    on conflict (channel,provider_id) do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end $$;
revoke all on function public.import_pipeline_history(jsonb,boolean) from public,anon,authenticated;
grant execute on function public.import_pipeline_history(jsonb,boolean) to service_role;
notify pgrst, 'reload schema';
commit;
