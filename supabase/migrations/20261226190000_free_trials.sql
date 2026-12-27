-- Apply before exposing the three-search offer. Existing consents never start trials.
begin;
alter table public.lead_saved_searches add column if not exists offer_version text;
alter table public.lead_saved_searches add column if not exists offer_token uuid;
alter table public.lead_saved_searches add column if not exists offer_request text;
alter table public.lead_saved_searches add column if not exists offer_at timestamptz;
create unique index if not exists weekly_offer on public.lead_saved_searches(offer_token);
create table if not exists public.weekly_trials (
  email text primary key check (email=lower(trim(email)) and email<>''),
  customer_id uuid unique references public.customers(id) on delete set null,
  search_id uuid unique references public.lead_saved_searches(id) on delete set null,
  docket_id uuid unique references public.dockets(id) on delete set null,
  delivered integer not null default 0 check (delivered between 0 and 3),
  due_at timestamptz default now(), retry_at timestamptz, lease uuid,
  state text not null default 'active' check (state in ('active','cancelled','complete','review')),
  attempts integer not null default 0,
  started_at timestamptz not null default now()
);
create index if not exists trials_due on public.weekly_trials(due_at) where state='active';
create table if not exists public.weekly_suppressions (
  email text primary key, reason text not null, suppressed_at timestamptz not null default now()
);
alter table public.weekly_trials enable row level security;
alter table public.weekly_suppressions enable row level security;
revoke all on public.weekly_trials,public.weekly_suppressions from public,anon,authenticated;
grant select,insert,update on public.weekly_trials,public.weekly_suppressions to service_role;

-- Suppress every duplicate of a withdrawn address, including future enrolment.
create or replace function public.stop_free_trial() returns trigger
language plpgsql security invoker set search_path='' as $$
declare addr text;
begin
  if tg_table_name='dockets' then
    addr:=lower(trim(new.customer_email));
    if coalesce(addr,'')<>'' then
      insert into public.weekly_suppressions(email,reason) values(addr,'withdrawn') on conflict do nothing;
    end if;
    return new;
  end if;
  addr:=new.email;
  update public.weekly_trials set state='cancelled',due_at=null,lease=null
    where email=addr and state in ('active','review');
  update public.lead_saved_searches set active=false where lower(trim(email))=addr and active;
  return new;
end $$;
create or replace trigger weekly_withdraw after update of marketing_unsubscribed_at on public.dockets
  for each row when (new.marketing_unsubscribed_at is not null and old.marketing_unsubscribed_at is distinct from new.marketing_unsubscribed_at)
  execute function public.stop_free_trial();
create or replace trigger weekly_stop after insert or update on public.weekly_suppressions
  for each row execute function public.stop_free_trial();

-- STOP by email or WhatsApp suppresses weekly mail on every matching address.
create or replace function public.weekly_event_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.action->>'type'='inbound' then
    insert into public.weekly_suppressions(email,reason)
      select lower(trim(customer_email)),'withdrawn' from public.dockets
      where id=new.docket_id and nullif(trim(customer_email),'') is not null on conflict do nothing;
  else
    update public.lead_saved_searches set offer_request=new.action->>'requestId',offer_version='weekly-free-v1',offer_token=gen_random_uuid(),offer_at=now()
      where docket_id=new.docket_id and not active and lower(trim(email))=lower(trim(new.action->>'contact'));
  end if;
  return new;
end $$;
-- Alphabetic trigger order places this after weekly_invite.
create or replace trigger weekly_request after insert on public.pipeline_events for each row
 when ((new.action->>'type'='dispatch' and new.action ? 'weekly') or
 (new.action->>'type'='inbound' and new.action->>'optOut' in ('true','email')))
 execute function public.weekly_event_guard();

create or replace function public.can_offer_free_trial(p_docket uuid,p_email text)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists (
    select from public.dockets d where d.id=p_docket and lower(trim(d.customer_email))=lower(trim(p_email))
      and not d.marketing_consent and d.marketing_unsubscribed_at is null
      and not exists(select from public.weekly_trials where email=lower(trim(p_email)) or customer_id=d.customer_id or docket_id=d.id)
      and not exists(select from public.weekly_suppressions where email=lower(trim(p_email)))
      and not exists(select from public.lead_consent_events where lower(trim(email))=lower(trim(p_email)) and event_type='admin_suppress')
      and not exists(select from public.dockets old where lower(trim(old.customer_email))=lower(trim(p_email)) and
        (old.marketing_unsubscribed_at is not null or exists(select from public.pipeline_events e
         where e.docket_id=old.id and e.action->>'optOut' in ('true','email'))))
  )
$$;
revoke all on function public.can_offer_free_trial(uuid,text) from public,anon,authenticated;
grant execute on function public.can_offer_free_trial(uuid,text) to service_role;

create or replace function public.start_free_trial(p_token uuid,p_ip text,p_agent text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare lead public.dockets%rowtype; sid uuid; addr text;
begin
  select * into lead from public.dockets where id=(select docket_id from public.lead_saved_searches
    where offer_token=p_token and offer_version='weekly-free-v1' and offer_at>now()-interval '30 days') for update;
  addr:=lower(trim(lead.customer_email));
  if coalesce(addr,'')='' then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(addr,5));
  if exists(select from public.weekly_suppressions where email=addr)
    or exists(select from public.dockets where lower(trim(customer_email))=addr and marketing_unsubscribed_at is not null)
    or exists(select from public.lead_consent_events where lower(trim(email))=addr and event_type='admin_suppress')
    then return false; end if;
  select id into sid from public.lead_saved_searches where docket_id=lead.id and lower(trim(email))=addr
    order by created_at desc limit 1 for update;
  if sid is null or not exists(select from public.lead_saved_searches where id=sid and offer_token=p_token) then return false; end if;
  if exists(select from public.weekly_trials where email=addr or docket_id=lead.id or customer_id=lead.customer_id) then
    return exists(select from public.weekly_trials where email=addr and search_id=sid and state='active');
  end if;
  if lead.marketing_consent or exists(select from public.dockets d join public.pipeline_events e on e.docket_id=d.id
    where lower(trim(d.customer_email))=addr and e.action->>'optOut' in ('true','email')) then return false; end if;
  insert into public.weekly_trials(email,docket_id,search_id,customer_id) values(addr,lead.id,sid,lead.customer_id) on conflict do nothing;
  if not found then return false; end if;
  if not public.weekly_permission(lead.marketing_unsubscribe_token,true,p_ip,p_agent,'weekly-free-v1:confirmation') then
    raise exception 'Consent unavailable';
  end if;
  return true;
end $$;

-- Lease limits duplicate supplier work. A reserved send always requires reconciliation.
create or replace function public.lease_free_trial(p_search uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare job uuid;
begin
  -- Limit supplier retries and put uncertain sends on hold, never re-send blindly.
  update public.weekly_trials t set state='review',lease=null
    where t.search_id=p_search and t.state='active' and (retry_at is null or retry_at<=now())
      and (attempts>=3 or exists(select from public.nurture_email_sends
        where lower(trim(recipient_email))=t.email and status in ('unknown','reserved')));
  update public.weekly_trials t set retry_at=now()+interval '30 minutes',lease=gen_random_uuid(),attempts=attempts+1
  where t.search_id=p_search and t.state='active' and t.delivered<3 and t.due_at<=now()
    and (t.retry_at is null or t.retry_at<=now())
    and not exists(select from public.weekly_suppressions where email=t.email)
    and not exists(select from public.nurture_email_sends where lower(trim(recipient_email))=t.email and status in ('unknown','reserved'))
    and exists(select from public.lead_saved_searches s join public.dockets d on s.docket_id=d.id
      where s.id=t.search_id and d.id=t.docket_id and s.active and lower(trim(s.email))=t.email
        and lower(trim(d.customer_email))=t.email and d.marketing_consent and d.marketing_unsubscribed_at is null)
  returning lease into job;
  if job is null then
    update public.weekly_trials set state='review'
    where search_id=p_search and state='active' and due_at<=now() and (retry_at is null or retry_at<=now());
  end if;
  return job;
end $$;

create or replace function public.claim_free_trial(p_search uuid,p_lease uuid,p_email text,p_docket uuid,
 p_revision integer,p_snapshots jsonb,p_config jsonb,p_subject text,p_message text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare slot uuid; addr text:=lower(trim(p_email));
begin
  perform pg_advisory_xact_lock(hashtextextended(addr,5));
  -- A recent unrelated outreach postpones a run without consuming its retry budget.
  if exists(select from public.outreach_slots where recipient=addr and claimed_at>now()-interval '24 hours') then
    update public.weekly_trials set retry_at=(select max(claimed_at)+interval '24 hours' from public.outreach_slots where recipient=addr),
      attempts=greatest(0,attempts-1),lease=null where search_id=p_search and lease=p_lease;
    return null;
  end if;
  perform 1 from public.dockets d join public.lead_saved_searches s on d.id=s.docket_id
    join public.weekly_trials t on t.search_id=s.id and t.docket_id=d.id
    where d.id=p_docket and s.id=p_search and s.active and lower(trim(s.email))=addr and t.email=addr
      and lower(trim(d.customer_email))=addr and d.marketing_consent and d.marketing_unsubscribed_at is null
      and d.marketing_consent_granted_at is not null and t.state='active' and t.lease=p_lease
      and t.retry_at>now() and t.due_at<=now() and t.delivered<3 and t.delivered+1=(p_config->>'edition')::int
    for update of d,s,t;
  if not found or p_revision is distinct from (select coalesce(max(revision),0) from public.pipeline_events where docket_id=p_docket)
    or exists(select from public.weekly_suppressions where email=addr)
    or exists(select from public.lead_consent_events where lower(trim(email))=addr and event_type='admin_suppress')
    or exists(select from public.nurture_email_sends where lower(trim(recipient_email))=addr
      and (status in ('reserved','unknown') or (status='sent' and sent_at>now()-interval '72 hours')))
    or coalesce(jsonb_array_length(p_snapshots),4)>3 then return null; end if;
  insert into public.outreach_slots(docket_id,recipient,kind) values(p_docket,addr,'weekly') returning id into slot;
  insert into public.nurture_email_sends(id,saved_search_id,docket_id,recipient_email,status,subject,
    inventory_refs,match_config,message_id) values(slot,p_search,p_docket,addr,'reserved',p_subject,p_snapshots,p_config,p_message);
  return slot;
end $$;

create or replace function public.finish_free_trial(p_id uuid,p_sent boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare job public.nurture_email_sends%rowtype; n integer; next_run timestamptz;
begin
  update public.nurture_email_sends set status=case when p_sent then 'sent' else 'unknown' end,
    sent_at=case when p_sent then now() end
    where id=p_id and status='reserved' and match_config ? 'edition' returning * into job;
  if not found then return false; end if;
  if not p_sent then
    update public.weekly_trials set state='review',lease=null where search_id=job.saved_search_id and state='active';
    return true;
  end if;
  n:=(job.match_config->>'edition')::int;
  if n<3 then
    select min((day::date+time '09:00') at time zone 'America/Winnipeg') into next_run
    from generate_series((now() at time zone 'America/Winnipeg')::date::timestamp,
      (now() at time zone 'America/Winnipeg')::date::timestamp+interval '11 days',interval '1 day') day
    where extract(isodow from day)=5 and (day::date+time '09:00') at time zone 'America/Winnipeg'>=now()+interval '72 hours';
  end if;
  update public.weekly_trials set delivered=n,attempts=0,lease=null,retry_at=null,
    state=case when state='active' and n=3 then 'complete' else state end,
    due_at=case when state='active' then next_run end
    where search_id=job.saved_search_id and delivered=n-1;
  if not found then raise exception 'Trial changed during delivery'; end if;
  update public.lead_saved_searches set last_sent_at=now(),active=active and n<3 where id=job.saved_search_id;
  update public.dockets set marketing_last_email_at=now() where id=job.docket_id;
  return true;
end $$;

revoke all on function public.weekly_event_guard(),public.stop_free_trial(),public.start_free_trial(uuid,text,text),public.lease_free_trial(uuid),
 public.claim_free_trial(uuid,uuid,text,uuid,integer,jsonb,jsonb,text,text),public.finish_free_trial(uuid,boolean) from public,anon,authenticated;
grant execute on function public.start_free_trial(uuid,text,text),public.lease_free_trial(uuid),
 public.claim_free_trial(uuid,uuid,text,uuid,integer,jsonb,jsonb,text,text),public.finish_free_trial(uuid,boolean) to service_role;
commit;
