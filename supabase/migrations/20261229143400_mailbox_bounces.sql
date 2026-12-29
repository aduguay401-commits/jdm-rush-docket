-- A failure is scoped to one address, never to a customer or domain.
-- Keep only one-way identifiers and a provider timestamp, never message content.
create table if not exists public.pipeline_mailbox_bounces (
  evidence_hash text primary key check(evidence_hash ~ '^[a-f0-9]{64}$'),
  address_hash text not null check(address_hash ~ '^[a-f0-9]{64}$'),
  failed_at timestamptz not null check(isfinite(failed_at))
);
alter table public.pipeline_mailbox_bounces enable row level security;
revoke all on public.pipeline_mailbox_bounces from public,anon,authenticated,service_role;
grant select,insert,delete on public.pipeline_mailbox_bounces to service_role;
create index if not exists pipeline_mailbox_address on public.pipeline_mailbox_bounces(address_hash,failed_at);
