-- Service-only. All changes to a batch commit together. No docket or email deletions.
begin;
create table if not exists public.housekeeping_runs (
  day date primary key default (now() at time zone 'UTC')::date,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  archived integer not null default 0,
  compacted integer not null default 0,
  issues text[] not null default '{}',
  notified text[] not null default '{}'
);
alter table public.housekeeping_runs enable row level security;
revoke all on public.housekeeping_runs from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.housekeeping_runs to service_role;

create or replace function public.housekeeping_cleanup(p_live_from timestamptz)
returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC'
set lock_timeout='1s' as $job$
declare ids uuid[]; scoped uuid[]; n int; m int;
begin
  if p_live_from is null or not isfinite(p_live_from) then raise exception 'Missing activation date'; end if;
  if not pg_try_advisory_xact_lock(8217159) then raise exception 'Housekeeping busy'; end if;
  perform 1 from public.housekeeping_runs where day=current_date and finished_at is null
    and started_at>now()-interval '10 minutes' and archived=0 for update;
  if not found then raise exception 'No active housekeeping run'; end if;

  select array_agg(id) into scoped from (select id from public.housekeeping_candidates(p_live_from)
    order by id limit 101) q;
  if cardinality(scoped)>100 then return jsonb_build_object('paused',true); end if;
  scoped:=scoped[1:20];
  -- Lock parent rows before the second eligibility read. In-flight FK inserts
  -- finish first or force rollback. Never apply results of the earlier report.
  perform 1 from public.dockets where id=any(scoped) order by id for update;
  perform 1 from public.lead_saved_searches where docket_id=any(scoped) order by id for update;
  perform 1 from public.weekly_trials where docket_id=any(scoped) order by docket_id for update;
  perform 1 from public.nurture_email_sends where docket_id=any(scoped) order by id for update;
  select array_agg(id) into ids from public.housekeeping_candidates(p_live_from) where id=any(scoped);
  if (select count(*) from public.nurture_email_sends where docket_id=any(ids))>100 then
    return jsonb_build_object('paused',true);
  end if;
  update public.nurture_email_sends s set
    inventory_refs=(select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'reference',v->'reference','source',v->'source','ref',v->'ref','sources',v->'sources',
      'chassis',v->'chassis','year',v->'year','make',v->'make','model',v->'model')) order by i)
      from jsonb_array_elements(s.inventory_refs) with ordinality as f(v,i)),
    match_config=jsonb_set(s.match_config,'{expired}','true')
  where docket_id=any(ids) and status='sent' and sent_at<=now()-interval '12 months'
    and jsonb_array_length(inventory_refs)>0;
  get diagnostics m=row_count;
  update public.dockets set is_archived=true,lost_reason='Inactive Exact Quote · 12 months'
    where id=any(ids) and is_archived=false;
  get diagnostics n=row_count;
  if n<>coalesce(cardinality(ids),0) then raise exception 'Eligibility changed'; end if;
  update public.housekeeping_runs set archived=n,compacted=m where day=current_date;
  return jsonb_build_object('archived',n,'compacted',m,'paused',false);
end;
$job$;
revoke all on function public.housekeeping_cleanup(timestamptz) from public,anon,authenticated;
grant execute on function public.housekeeping_cleanup(timestamptz) to service_role;
commit;
