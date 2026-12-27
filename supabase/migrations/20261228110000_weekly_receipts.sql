-- Apply after weekly trials and Premium dispatches. Keep compact evidence
-- independent of volatile digest data. No bodies, signatures or photos.
begin;
create table if not exists public.weekly_receipts (
  event_id text primary key check(length(event_id) between 1 and 200),
  message_id text not null,
  recipient_email text not null check(recipient_email=lower(trim(recipient_email)) and recipient_email<>''),
  kind text not null check(kind in ('delivered','failed','permanent_bounce','complaint')),
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now()
);
create index if not exists weekly_receipt_message on public.weekly_receipts(message_id, recipient_email);
alter table public.weekly_receipts enable row level security;
revoke all on public.weekly_receipts from public, anon, authenticated, service_role;
grant select on public.weekly_receipts to service_role;

-- A receipt can legitimately race the SMTP result update. Require an existing
-- reservation and exact recipient binding now, and check final status at close.
create or replace function public.record_weekly_receipt(
  p_event text,p_message text,p_recipient text,p_kind text,p_occurred timestamptz
) returns text language plpgsql security definer set search_path='' as $$
declare
  addr text := lower(trim(p_recipient));
  reserved timestamptz;
  previous public.weekly_receipts%rowtype;
begin
  if p_message like '<weekly-%' then
    select created_at into reserved from public.nurture_email_sends
      where message_id=p_message and lower(trim(recipient_email))=addr
        and status in ('sent','unknown','reserved','failed');
  elsif p_message like '<premium-%' then
    select created_at into reserved from public.premium_dispatches
      where message_id=p_message and lower(trim(recipient_email))=addr;
  end if;
  if reserved is null or p_occurred is null or not isfinite(p_occurred) or
      p_occurred<reserved-interval '5 minutes' or p_occurred>now()+interval '5 minutes' then
    return 'unmatched';
  end if;
  insert into public.weekly_receipts(event_id,message_id,recipient_email,kind,occurred_at)
    values(p_event,p_message,addr,p_kind,p_occurred) on conflict(event_id) do nothing;
  if not found then
    select * into previous from public.weekly_receipts where event_id=p_event;
    if previous.message_id=p_message and previous.recipient_email=addr
      and previous.kind=p_kind and previous.occurred_at=p_occurred then
      return 'duplicate';
    end if;
    return 'conflict';
  end if;
  if p_kind in ('permanent_bounce','complaint') then
    -- weekly_stop also cancels the free trial across duplicate contacts.
    insert into public.weekly_suppressions(email,reason) values(addr,p_kind)
      on conflict(email) do nothing;
  end if;
  return 'recorded';
end $$;

-- Billing must join the original message and recipient to each eligible
-- presentation. A late negative event always wins, independent of arrival order.
create or replace function public.weekly_delivery_proven(p_message text,p_recipient text)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists (
    select 1 from public.weekly_receipts r
    where r.message_id=p_message and r.recipient_email=lower(trim(p_recipient))
    group by r.message_id having bool_and(r.kind='delivered')
  ) and (
    exists (select 1 from public.premium_dispatches where message_id=p_message
      and p_message like '<premium-%' and lower(trim(recipient_email))=lower(trim(p_recipient))
      and status='accepted')
    or exists (select 1 from public.nurture_email_sends where message_id=p_message
      and p_message like '<weekly-%' and lower(trim(recipient_email))=lower(trim(p_recipient))
      and status='sent')
  )
$$;
revoke all on function public.record_weekly_receipt(text,text,text,text,timestamptz),
  public.weekly_delivery_proven(text,text) from public,anon,authenticated;
grant execute on function public.record_weekly_receipt(text,text,text,text,timestamptz),
  public.weekly_delivery_proven(text,text) to service_role;
commit;
