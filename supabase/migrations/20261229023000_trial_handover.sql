-- Free matches belong to one nurturing docket. Sales handover ends that trial
-- without withdrawing address-level consent or changing paid searches.
begin;
create or replace function public.ends_free_trial(a jsonb)
returns boolean language sql immutable security invoker set search_path='' as $$
  select coalesce(case a->>'type'
    when 'route' then a->>'workspace'='sales'
    when 'readiness' then a->>'ready'='true'
    when 'qualification' then a->>'promote'='true' or a->>'signal' in ('ready','human')
    when 'inbound' then a#>>'{assessment,promote}'='true'
      or a#>>'{assessment,signal}' in ('ready','human')
      or a#>>'{reopen,owner}' in ('Adam','Marcus')
    when 'checkin' then a->>'status'='archive'
    when 'send' then a->>'channel'<>'Note'
    else a->>'type' in ('move','take','archive','dispatch','retry')
  end,false)
$$;

create or replace function public.guard_trial_handover()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  -- Serialize a pending opt-in (start_free_trial locks this same row) with
  -- the event. A previously issued link must not re-enrol a handed-off lead.
  if tg_table_name='weekly_trials' then
    if exists(select from public.pipeline_events e where e.docket_id=new.docket_id
              and public.ends_free_trial(e.action)) then return null; end if;
    return new;
  end if;
  if not public.ends_free_trial(new.action) then return new; end if;
  perform 1 from public.dockets where id=new.docket_id for no key update;
  with stopped as (
    update public.weekly_trials set state='cancelled',due_at=null,retry_at=null,lease=null
    where docket_id=new.docket_id and state in ('active','review') returning search_id
  )
  update public.lead_saved_searches set active=false
    where docket_id=new.docket_id and id in (select search_id from stopped);
  return new;
end $$;
create or replace trigger trial_handover after insert on public.pipeline_events
  for each row execute function public.guard_trial_handover();
create or replace trigger trial_activation before insert on public.weekly_trials
  for each row execute function public.guard_trial_handover();

-- Repair only ongoing trials with a recorded transition since their start.
with stopped as (
  update public.weekly_trials t set state='cancelled',due_at=null,retry_at=null,lease=null
  where t.state in ('active','review') and exists (
    select from public.pipeline_events e where e.docket_id=t.docket_id
      and e.created_at>=t.started_at and public.ends_free_trial(e.action)
  ) returning docket_id,search_id
)
update public.lead_saved_searches s set active=false from stopped
 where s.id=stopped.search_id and s.docket_id=stopped.docket_id;

-- Last pre-transport check. An event can land after claim_free_trial returns.
-- Only release a reservation known never to have reached the mail provider.
create or replace function public.check_trial_dispatch(p_id uuid, p_lease uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if exists (
    select from public.nurture_email_sends n
      join public.weekly_trials t on t.search_id=n.saved_search_id and t.docket_id=n.docket_id
      join public.lead_saved_searches s on s.id=t.search_id and s.docket_id=t.docket_id
      join public.dockets d on d.id=t.docket_id
    where n.id=p_id and n.status='reserved' and n.match_config ? 'edition'
      and t.lease=p_lease and t.state='active' and s.active
      and d.marketing_consent and d.marketing_unsubscribed_at is null
      and t.email=n.recipient_email and lower(trim(d.customer_email))=t.email
    for no key update of d,t
  ) then return true; end if;
  update public.nurture_email_sends n set status='failed'
    where n.id=p_id and n.status='reserved' and n.match_config ? 'edition'
      and exists(select from public.weekly_trials t where t.search_id=n.saved_search_id
                 and t.docket_id=n.docket_id and t.state='cancelled');
  return false;
end $$;
revoke all on function public.ends_free_trial(jsonb),public.guard_trial_handover(),
  public.check_trial_dispatch(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ends_free_trial(jsonb),public.check_trial_dispatch(uuid,uuid) to service_role;
notify pgrst, 'reload schema';
commit;
