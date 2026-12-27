-- Read-only baseline. Works before the trial migration. Age alone never permits cleanup.
select
  pg_database_size(current_database()) as database_bytes,
  (select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects) as object_bytes,
  (select count(*) from public.dockets) as dockets,
  (select min(created_at)::date from public.dockets) as oldest_docket,
  (select count(*) from public.dockets where created_at <= now()-interval '12 months') as aged_dockets,
  (select count(*) from public.nurture_email_sends) as campaign_rows,
  (select count(*) from public.nurture_email_sends
    where status='sent' and sent_at <= now()-interval '12 months') as aged_sends;
