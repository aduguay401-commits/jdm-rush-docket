-- Run after weekly_receipts. Store opaque linkage only, never the webhook body.
begin;
create table if not exists public.weekly_provider_messages (
  token uuid primary key default gen_random_uuid(),
  message_id text unique not null,
  recipient_email text not null,
  provider_id uuid unique,
  wire_message_id text unique,
  reserved_at timestamptz not null default now()
);
alter table public.weekly_provider_messages enable row level security;
revoke all on public.weekly_provider_messages from public,anon,authenticated,service_role;
grant select,insert on public.weekly_provider_messages to service_role;

-- A signed callback can arrive before the API response or after a timeout.
-- Both paths must bind the same provider id to the original one-use token.
create or replace function public.bind_weekly_provider(
 p_token uuid,p_provider uuid,p_recipient text,p_wire text default null
) returns text language plpgsql security definer set search_path='' as $$
declare original text;
begin
 if p_provider is null or (p_wire is not null and
    (length(p_wire)>512 or p_wire !~ '^<[^<>[:space:]]+@[^<>[:space:]]+>$')) then
    return null;
 end if;
 update public.weekly_provider_messages
 set provider_id=p_provider, wire_message_id=coalesce(wire_message_id,p_wire)
 where token=p_token and recipient_email=lower(trim(p_recipient))
   and (provider_id is null or provider_id=p_provider)
   and (wire_message_id is null or p_wire is null or wire_message_id=p_wire)
 returning message_id into original;
 return original;
end $$;
revoke all on function public.bind_weekly_provider(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.bind_weekly_provider(uuid,uuid,text,text) to service_role;
commit;
