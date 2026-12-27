-- Aggregate only. No record identifiers, customer content or mutation capability.
begin;
create or replace function public.weekly_housekeeping_report(p_live_from timestamptz)
returns jsonb language sql stable security invoker
set search_path = '' set timezone = 'UTC' set statement_timeout = '30s'
as $report$
with limits as (
  select now() - interval '12 months' as cutoff
), aged as (
  select d.id, d.created_at, d.customer_id, lower(trim(d.customer_email)) as addr,
    (d.created_at >= p_live_from and d.status='new' and d.lead_source='exact_quote'
      and d.is_archived is false and d.is_paused is false and d.is_flagged is false
      and d.agreement_signed is false and d.agreement_sent_at is null
      and d.deposit_paid is false and trim(d.customer_email) <> '') as basic
  from public.dockets d, limits where d.created_at <= cutoff
), candidates as (
  -- Restrict review to untouched exact quotes. Hold every ambiguous, engaged or
  -- previously managed docket, including any historical inbound or staff action.
  select a.id from aged a where a.basic
    and not exists (select from public.dockets d where d.id<>a.id
      and (d.customer_id=a.customer_id or lower(trim(d.customer_email))=a.addr))
    and not exists (select from public.pipeline_events e where e.docket_id=a.id
      and (e.action->>'type' is distinct from 'read' or e.baseline->>'archived' is not null
        or coalesce(e.baseline->>'stage','0') <> '0'))
    and not exists (select from public.pipeline_history h where h.docket_id=a.id and h.direction='in')
    and not exists (select from public.agreement_signatures g where g.docket_id=a.id)
    and not exists (select from public.lead_saved_searches s where s.active is not false
      and (s.docket_id=a.id or s.customer_id=a.customer_id or lower(trim(s.email))=a.addr))
    and not exists (select from public.weekly_trials t
      where (t.docket_id=a.id or t.customer_id=a.customer_id or t.email=a.addr)
      and (t.state not in ('complete','cancelled') or t.lease is not null or t.due_at is not null))
    and not exists (select from public.nurture_email_sends n
      where (n.docket_id=a.id or lower(trim(n.recipient_email))=a.addr)
      and (n.status in ('reserved','unknown') or n.docket_id<>a.id or lower(trim(n.recipient_email))<>a.addr))
), snapshots as (
  select n.docket_id, n.sent_at, pg_column_size(n.inventory_refs) as bytes
  from public.nurture_email_sends n, limits
  where n.status='sent' and n.sent_at<=cutoff and jsonb_array_length(n.inventory_refs)>0
)
select jsonb_build_object(
  'mode','report_only','cutoff',(select cutoff from limits),
  'databaseBytes',pg_database_size(current_database()),
  'objectBytes',(select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects),
  'agedDockets',(select count(*) from aged),
  'protectedDockets',(select count(*) from aged)-(select count(*) from candidates),
  'archiveReview',(select count(*) from candidates),
  'oldestReview',(select min(created_at) from aged join candidates using (id)),
  'agedSnapshots',(select count(*) from snapshots),
  'snapshotReview',(select count(*) from snapshots s join candidates c on s.docket_id=c.id),
  'snapshotBytesUpperBound',(select coalesce(sum(bytes),0) from snapshots s join candidates c on s.docket_id=c.id)
);
$report$;
revoke all on function public.weekly_housekeeping_report(timestamptz) from public, anon, authenticated;
grant execute on function public.weekly_housekeeping_report(timestamptz) to service_role;
commit;
