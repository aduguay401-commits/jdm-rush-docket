-- Shared service-only screening. Only the aggregate report goes to the cron response.
begin;
create or replace function public.housekeeping_candidates(p_live_from timestamptz)
returns table(id uuid) language sql stable security invoker
set search_path = '' set timezone = 'UTC'
as $scope$
with limits as (
  select now() - interval '12 months' as cutoff
), aged as (
  select d.id, d.created_at, d.customer_id, d.customer_phone, lower(trim(d.customer_email)) as addr,
    (d.created_at >= p_live_from and d.status='new' and d.lead_source='exact_quote'
      and d.is_archived is false and d.is_paused is false and d.is_flagged is false
      and d.agreement_signed is false and d.agreement_sent_at is null
      and d.deposit_paid is false and trim(d.customer_email) like '%_@_%._%'
      and d.lost_reason is null) as basic
  from public.dockets d, limits where d.created_at <= cutoff
), candidates as (
  -- Restrict review to untouched exact quotes. Hold every ambiguous, engaged or
  -- previously managed docket, including any historical inbound or staff action.
  select a.id from aged a where a.basic
    and not exists (select from public.dockets d where d.id<>a.id
      and (d.customer_id=a.customer_id or lower(trim(d.customer_email))=a.addr
        or (nullif(regexp_replace(a.customer_phone,'[^0-9]','','g'),'') is not null
          and right(regexp_replace(d.customer_phone,'[^0-9]','','g'),10)=right(regexp_replace(a.customer_phone,'[^0-9]','','g'),10))))
    and not exists (select from public.pipeline_events e where e.docket_id=a.id)
    and not exists (select from public.pipeline_history h where h.docket_id=a.id and h.direction='in')
    and not exists (select from public.docket_invoices x where x.docket_id=a.id)
    and not exists (select from public.shipments x where x.docket_id=a.id)
    and not exists (select from public.docket_work_log x where x.docket_id=a.id)
    and not exists (select from public.docket_deal_totals x where x.docket_id=a.id)
    and not exists (select from public.customer_questions x where x.docket_id=a.id)
    and not exists (select from public.marcus_questions x where x.docket_id=a.id)
    and not exists (select from public.auction_research x where x.docket_id=a.id)
    and not exists (select from public.private_dealer_options x where x.docket_id=a.id)
    and not exists (select from public.auction_estimate x where x.docket_id=a.id)
    and not exists (select from public.follow_up_sequences x where x.docket_id=a.id)
    and not exists (select from public.agreement_signatures g where g.docket_id=a.id)
    and not exists (select from public.lead_saved_searches s where s.active is not false
      and (s.docket_id=a.id or s.customer_id=a.customer_id or lower(trim(s.email))=a.addr))
    and not exists (select from public.weekly_trials t
      where (t.docket_id=a.id or t.customer_id=a.customer_id or t.email=a.addr)
      and (t.state not in ('complete','cancelled') or t.lease is not null or t.due_at is not null))
    and not exists (select from public.nurture_email_sends n
      where (n.docket_id=a.id or lower(trim(n.recipient_email))=a.addr)
      and (n.status in ('reserved','unknown')
        or (n.status='sent' and (n.sent_at is null or n.sent_at > now()-interval '12 months'
          or n.message_id is null or jsonb_typeof(n.match_config->'search') is distinct from 'object'
          or jsonb_array_length(n.inventory_refs)>5 or exists (
            select from jsonb_array_elements(n.inventory_refs) item
            where coalesce(item->>'reference','') !~ '^JRM-[A-Z0-9]+$'
              or coalesce(item->>'ref','')='' or coalesce(item->>'source','')=''
              or coalesce(item->>'make','')='' or coalesce(item->>'model','')=''
              or jsonb_typeof(item->'year') is distinct from 'number'
          ))) or n.docket_id<>a.id or lower(trim(n.recipient_email))<>a.addr))
)
select * from candidates;
$scope$;
revoke all on function public.housekeeping_candidates(timestamptz) from public, anon, authenticated;
grant execute on function public.housekeeping_candidates(timestamptz) to service_role;

create or replace function public.weekly_housekeeping_report(p_live_from timestamptz)
returns jsonb language sql stable security invoker
set search_path = '' set timezone = 'UTC' set statement_timeout = '30s'
as $report$
with limits as (select now()-interval '12 months' as cutoff),
aged as (select id,created_at from public.dockets,limits where created_at<=cutoff),
candidates as (select id from public.housekeeping_candidates(p_live_from)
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
