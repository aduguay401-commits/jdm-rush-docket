-- Only a worker that has not handed this digest to the provider can release it.
-- An interrupted or repeated authorization must never clear an in-flight send.
begin;
alter table public.premium_dispatches add column if not exists authorized_at timestamptz;

create or replace function public.check_digest_dispatch(p_message text, p_lease uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  job public.premium_dispatches;
  section jsonb;
  allowed boolean;
begin
  select * into job from public.premium_dispatches
    where message_id=p_message and status='sending' and authorized_at is null
    for update;
  if not found then return false; end if;

  allowed := jsonb_array_length(job.sections)>0;
  if job.trial_slot is not null then
    allowed := allowed and public.check_trial_dispatch(job.trial_slot,p_lease)
      and exists (
        select from public.nurture_email_sends n
          join public.weekly_trials t on t.search_id=n.saved_search_id
          join public.dockets d on d.id=n.docket_id
        where n.id=job.trial_slot and n.message_id=p_message
          and n.recipient_email=job.recipient_email and t.customer_id=job.customer_id
          and d.customer_id=job.customer_id
      );
  end if;
  -- A paid search remains eligible through a scheduled end-of-term cancellation.
  -- Recheck the exact owner, search version, destination and due time we rendered.
  for section in select value from jsonb_array_elements(job.sections) loop
    exit when not allowed;
    perform 1 from public.premium_searches s join public.dockets d on d.id=s.docket_id
      where s.id=(section->>'id')::uuid and s.customer_id=job.customer_id
        and s.owner_auth=public.premium_verified(job.customer_id,job.recipient_email)
        and s.recipient_email=job.recipient_email and d.customer_id=job.customer_id
        and lower(trim(d.customer_email))=job.recipient_email
        and s.status='active' and s.period_end>now() and s.next_run_at<=now()
        and s.next_run_at=(section->>'due')::timestamptz
        and s.revision=(section->>'revision')::int and s.criteria=section->'search'
      for no key update of s,d;
    allowed := found;
  end loop;
  if allowed and not exists(select from public.weekly_suppressions where email=job.recipient_email)
    and not exists(select from public.lead_consent_events
      where lower(trim(email))=job.recipient_email and event_type='admin_suppress')
    and not exists(select from public.dockets where lower(trim(customer_email))=job.recipient_email
      and marketing_unsubscribed_at is not null)
  then
    update public.premium_dispatches set authorized_at=clock_timestamp() where message_id=p_message;
    return true;
  end if;

  -- The body is indivisible. Reject both sections, leaving paid entitlements
  -- and trial delivery counts unchanged. The next run builds a fresh body.
  update public.premium_dispatches set status='failed',finished_at=now() where message_id=p_message;
  update public.nurture_email_sends set status='failed'
    where id=job.trial_slot and message_id=p_message and status='reserved';
  return false;
end $$;
revoke all on function public.check_digest_dispatch(text,uuid) from public,anon,authenticated;
grant execute on function public.check_digest_dispatch(text,uuid) to service_role;
notify pgrst, 'reload schema';
commit;
