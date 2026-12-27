-- Apply before switching staff to the protected pipeline. Existing attachments
-- require human review (including metadata and pixels) before sharing.
begin;
alter table public.pipeline_files add column if not exists agent_visible boolean not null default false;
grant update (agent_visible) on public.pipeline_files to service_role;

-- Browser sessions must use the server's projected responses. Additional
-- permissive policies cannot grant agents a parallel path to raw history.
do $$
declare target text;
begin
  foreach target in array array[
    'dockets','private_dealer_options','auction_research','customer_questions',
    'marcus_questions','email_log','sms_log','docket_activity_events','docket_work_log',
    'pipeline_events','pipeline_history','pipeline_files','pipeline_holds',
    'nurture_email_sends','lead_saved_searches','intake_events'
  ] loop
    if to_regclass(format('public.%I',target)) is null then continue; end if;
    execute format('alter table public.%I enable row level security',target);
    execute format('drop policy if exists agent_use_projected_pipeline on public.%I',target);
    execute format($policy$
      create policy agent_use_projected_pipeline on public.%I as restrictive
      for all to authenticated
      using (exists (select 1 from public.profiles where id = auth.uid() and role in ('customer','admin')))
      with check (exists (select 1 from public.profiles where id = auth.uid() and role in ('customer','admin')))
    $policy$,target);
  end loop;
end $$;
commit;
