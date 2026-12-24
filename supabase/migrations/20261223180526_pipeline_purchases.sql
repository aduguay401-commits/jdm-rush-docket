-- Apply after 022. Existing signatures and legacy purchases remain untouched.
begin;
alter table public.pipeline_events drop constraint if exists pipeline_events_actor_role_check;
alter table public.pipeline_events add constraint pipeline_events_actor_role_check check ((
  (actor_role in ('Adam','Marcus') and actor_id is not null
   and action->>'type' not in ('inbound','rush','delivery','attachment','handoff','decision','qualification','checkin')) or
  (actor_role = 'Relay' and actor_id is null and action->>'type' in ('inbound','rush','delivery','attachment','handoff','qualification','checkin')) or
  (actor_role = 'CustomerLink' and actor_id is null and action->>'type' = 'decision'
   and action->>'decision' in ('authorized','declined') and action->>'approvalId' is not null)
  ) is true
);
create unique index if not exists pipeline_approval_key on public.pipeline_events
  ((action->>'approvalKey')) where action->>'type' = 'dispatch';
create unique index if not exists pipeline_decision_once on public.pipeline_events
  (docket_id,(action->>'approvalId')) where action->>'type' = 'decision';
create unique index if not exists pipeline_invitation_once on public.pipeline_events
  (docket_id) where action->>'type' = 'dispatch' and action ? 'invitation';
create unique index if not exists pipeline_universal_once on public.agreement_signatures
  (docket_id) where agreement_type = 'universal';

create or replace function public.pipeline_purchase_event() returns trigger
language plpgsql set search_path = '' as $$
declare
  request jsonb;
begin
  if new.action->>'type' = 'dispatch' and new.action ? 'invitation' then
    update public.dockets set agreement_sent_at = new.created_at
    where id = new.docket_id and agreement_signed is not true and agreement_sent_at is null
      and lower(trim(customer_email)) = new.action->'invitation'->>'email';
    if not found then raise exception 'Invitation is stale'; end if;
  elsif new.action->>'type' = 'decision' then
    select action into request from public.pipeline_events
      where docket_id = new.docket_id and action->>'type' = 'dispatch' and action ? 'offer'
      order by revision desc limit 1;
    if request is null or request->>'requestId' is distinct from new.action->>'approvalId'
       or request->'offer' is distinct from new.action->'offer'
       or (request->'offer'->>'expiresAt')::timestamptz <= clock_timestamp()
    then raise exception 'Invalid or expired approval'; end if;
  end if;
  return new;
end $$;
revoke all on function public.pipeline_purchase_event() from public, anon, authenticated;
create or replace trigger pipeline_purchase_event after insert on public.pipeline_events
  for each row execute function public.pipeline_purchase_event();

-- Ensure the signed flag and the matching signature are committed together.
create or replace function public.pipeline_signed() returns trigger
language plpgsql set search_path = '' as $$
declare
  invite jsonb;
begin
  select action->'invitation' into invite from public.pipeline_events
    where docket_id = new.docket_id and action->>'type' = 'dispatch' and action ? 'invitation';
  if invite is null and new.agreement_type <> 'universal' then return new; end if;
  if invite is null or new.agreement_type is distinct from 'universal'
     or invite->>'id' is distinct from new.metadata->>'invitation_id'
     or invite->>'version' is distinct from new.metadata->>'version'
     or invite->>'email' is distinct from lower(trim(new.signed_by_email))
     or new.signed_at is null or coalesce(new.pdf_hash,'') !~ '^[a-fA-F0-9]{64}$'
  then raise exception 'Invalid agreement evidence'; end if;
  update public.dockets set agreement_signed = true where id = new.docket_id
    and agreement_signed is not true and lower(trim(customer_email)) = invite->>'email';
  if not found then raise exception 'Stale agreement'; end if;
  return new;
end $$;
revoke all on function public.pipeline_signed() from public, anon, authenticated;
create or replace trigger pipeline_signed after insert on public.agreement_signatures
  for each row execute function public.pipeline_signed();
commit;
