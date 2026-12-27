begin;
-- SMS replies require an inbound request or an explicit request-only form. No phone import
-- silently grants permission. A later message cannot reverse a withdrawal.
create table if not exists public.pipeline_sms_inbound(
  sid text primary key,
  phone text not null check(phone ~ '^[1-9][0-9]{6,14}$'),
  kind text not null check(kind in ('question','stop','help','start')),
  received_at timestamptz not null default now()
);
create index if not exists sms_inbound_phone on public.pipeline_sms_inbound(phone,kind);
alter table public.pipeline_sms_inbound enable row level security;
revoke all on public.pipeline_sms_inbound from public, anon, authenticated;
grant select,insert on public.pipeline_sms_inbound to service_role;

create or replace function public.allow_sms_reply(p_docket uuid,p_phone text)
returns boolean language sql stable security invoker set search_path='' as $$
  select not exists (select 1 from public.pipeline_sms_inbound where phone=p_phone and kind='stop')
    and (exists(
      select from public.dockets d where d.id=p_docket and d.customer_phone='+'||p_phone
        and d.lead_source in ('find_my_jdm','exact_quote')
        and d.lead_source_set_at>now()-interval '24 hours'
        and d.lead_source_detail->'sms_consent'->>'scope'='request'
        and d.lead_source_detail->'sms_consent'->>'version'='sms-2026-12-28'
        and d.lead_source_detail->'sms_consent'->>'phone'='+'||p_phone
    ) or exists (
      select 1 from public.pipeline_sms_inbound i
      join public.pipeline_events e on e.action->>'providerId'=i.sid
      where i.kind='question' and i.phone=p_phone and e.docket_id=p_docket
      and e.action->>'channel'='SMS' and e.action->>'type'='inbound'
      and e.action->>'contact'=i.phone and e.actor_role='Relay'
      and i.received_at>now()-interval '24 hours'
    ))
$$;

alter table public.dockets drop constraint if exists dockets_lead_source_check;
alter table public.dockets add constraint dockets_lead_source_check check
  (lead_source in ('exact_quote','find_my_jdm','rush_whatsapp','sms'));
create or replace function public.pipeline_sms_lead(phone_digits text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
  if phone_digits !~ '^[1-9][0-9]{6,14}$' then raise exception 'Invalid phone'; end if;
  perform pg_advisory_xact_lock(hashtextextended(phone_digits,0));
  if exists(select from public.dockets where customer_phone='+'||phone_digits) then return null; end if;
  insert into public.dockets(status,customer_first_name,customer_phone,lead_source,lead_source_set_at,lead_source_detail)
  values ('new','SMS','+'||phone_digits,'sms',now(),'{"channel":"sms"}') returning id into result;
  return result;
end $$;
revoke all on function public.pipeline_sms_lead(text),public.allow_sms_reply(uuid,text)
  from public, anon, authenticated;
grant execute on function public.pipeline_sms_lead(text),public.allow_sms_reply(uuid,text) to service_role;
commit;
