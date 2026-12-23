-- Apply after consent and the pipeline migrations. No historical opt-ins are inferred.
begin;
alter table public.nurture_email_sends add column if not exists message_id text;
alter table public.nurture_email_sends drop constraint if exists nurture_email_sends_status_check;
alter table public.nurture_email_sends add constraint nurture_email_sends_status_check
  check (status in ('sent','skipped_insufficient_matches','skipped_unsubscribed','failed','reserved','unknown'));
create unique index if not exists weekly_message_id on public.nurture_email_sends(message_id);
create index if not exists weekly_history on public.nurture_email_sends(docket_id,sent_at);
create table if not exists public.outreach_slots (
  id uuid primary key default gen_random_uuid(),
  docket_id uuid not null references public.dockets(id) on delete cascade,
  recipient text not null, kind text not null check (kind in ('weekly','follow-up')),
  claimed_at timestamptz not null default now()
);
create index if not exists outreach_recent on public.outreach_slots(recipient,claimed_at);
alter table public.outreach_slots enable row level security;
revoke all on public.outreach_slots from public, anon, authenticated, service_role;
grant select,insert on public.outreach_slots to service_role;

-- Competing cron jobs for the same address serialize even across separate orders.
create or replace function public.claim_outreach(p_docket uuid,p_email text,p_kind text,
  p_search uuid default null,p_revision integer default null,p_snapshots jsonb default null,
  p_config jsonb default null,p_subject text default null,p_message text default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  addr text := lower(trim(p_email));
  slot uuid;
begin
  if coalesce(addr,'')='' then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(addr,5));
  if exists(select 1 from public.outreach_slots where recipient=addr and
    (claimed_at > now()-interval '24 hours' or
    (kind='weekly' and p_kind='weekly' and claimed_at > now()-interval '6 days 23 hours'))) then return null; end if;
  if p_kind='weekly' then
    perform 1 from public.dockets d join public.lead_saved_searches s on d.id=s.docket_id
      where d.id=p_docket and s.id=p_search and s.active and lower(trim(s.email))=addr
        and lower(trim(d.customer_email))=addr and d.marketing_consent and d.marketing_unsubscribed_at is null
        and d.marketing_consent_granted_at is not null for update of d,s;
    if not found or p_revision is distinct from (select coalesce(max(revision),0) from public.pipeline_events where docket_id=p_docket)
      or exists(select 1 from public.nurture_email_sends where lower(trim(recipient_email))=addr
        and (status in ('reserved','unknown') or (status='sent' and sent_at>now()-interval '6 days 23 hours')))
      or coalesce(jsonb_array_length(p_snapshots),0) not between 1 and 3 then return null; end if;
  end if;
  insert into public.outreach_slots(docket_id,recipient,kind) values(p_docket,addr,p_kind) returning id into slot;
  if p_kind='weekly' then
    insert into public.nurture_email_sends(id,saved_search_id,docket_id,recipient_email,status,subject,
      inventory_refs,match_config,message_id) values(slot,p_search,p_docket,addr,'reserved',p_subject,p_snapshots,p_config,p_message);
  end if;
  return slot;
end $$;
revoke all on function public.claim_outreach(uuid,text,text,uuid,integer,jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.claim_outreach(uuid,text,text,uuid,integer,jsonb,jsonb,text,text) to service_role;

-- A staff invitation only prepares an inactive search. The customer must confirm.
create or replace function public.weekly_invite() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  addr text := new.action->>'contact';
  criteria jsonb := new.action->'weekly';
  city text;
begin
  update public.dockets set customer_email=addr where id=new.docket_id and marketing_consent is false
    and (nullif(trim(customer_email),'') is null or lower(trim(customer_email))=addr)
    returning destination_city into city;
  if not found then raise exception 'Subscription changed'; end if;
  update public.lead_saved_searches set anchor_make=criteria->>'make',anchor_model=criteria->>'model',
    anchor_year=(criteria->>'preferredYear')::integer,active=false
    where docket_id=new.docket_id and lower(trim(email))=addr;
  if not found then
    insert into public.lead_saved_searches(docket_id,email,anchor_make,anchor_model,anchor_year,destination_city,active)
      values(new.docket_id,addr,criteria->>'make',criteria->>'model',(criteria->>'preferredYear')::integer,city,false);
  end if;
  return new;
end $$;
revoke all on function public.weekly_invite() from public,anon,authenticated;
create or replace trigger weekly_invite after insert on public.pipeline_events for each row
  when (new.action->>'type'='dispatch' and new.action ? 'weekly') execute function public.weekly_invite();

-- Token confirmation and withdrawal update the subscription and audit row together.
create or replace function public.weekly_permission(p_token uuid,p_enabled boolean,p_ip text,p_agent text,p_source text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  lead public.dockets%rowtype;
  sid uuid;
begin
  select * into lead from public.dockets where marketing_unsubscribe_token=p_token for update;
  if not found or lead.customer_email is null or p_enabled is null then return false; end if;
  select id into sid from public.lead_saved_searches where docket_id=lead.id
    and lower(trim(email))=lower(trim(lead.customer_email)) order by created_at desc limit 1 for update;
  if not found then return false; end if;
  if p_enabled and lead.marketing_consent and lead.marketing_unsubscribed_at is null and
    exists(select from public.lead_saved_searches where id=sid and active) then return true; end if;
  if not p_enabled and not lead.marketing_consent and lead.marketing_unsubscribed_at is not null then return true; end if;
  insert into public.lead_consent_events(docket_id,event_type,event_source,email,ip_hash,user_agent,token,metadata)
  values(lead.id,case when not p_enabled then 'unsubscribe' when lead.marketing_unsubscribed_at is not null
    then 'resubscribe' else 'opt_in' end,p_source,lead.customer_email,p_ip,p_agent,p_token,
    jsonb_build_object('saved_search_id',sid,'channel','email','scope','weekly_matches'));
  update public.dockets set marketing_consent=p_enabled,
    marketing_consent_granted_at=case when p_enabled then now() else marketing_consent_granted_at end,
    marketing_consent_source=case when p_enabled then p_source else marketing_consent_source end,
    marketing_unsubscribed_at=case when p_enabled then null else now() end where id=lead.id;
  update public.lead_saved_searches set active=(p_enabled and id=sid) where docket_id=lead.id;
  return true;
end $$;
revoke all on function public.weekly_permission(uuid,boolean,text,text,text) from public,anon,authenticated;
grant execute on function public.weekly_permission(uuid,boolean,text,text,text) to service_role;
commit;
