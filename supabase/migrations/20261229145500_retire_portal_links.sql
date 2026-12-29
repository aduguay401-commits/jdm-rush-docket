-- Revoke both bearer links without deleting staff history or changing purchase authorizations.
alter table public.dockets
  alter column report_url_token drop default,
  alter column questions_url_token drop default;

update public.dockets
set report_url_token = null, questions_url_token = null
where report_url_token is not null or questions_url_token is not null;

-- Retire the matching Garage access paths, including direct API access.
drop policy if exists customer_insert_own_customer_questions on public.customer_questions;
drop policy if exists customer_select_own_customer_questions on public.customer_questions;
drop policy if exists customer_select_own_marcus_questions on public.marcus_questions;
drop policy if exists customer_select_own_auction_research on public.auction_research;
drop policy if exists customer_select_own_auction_estimate on public.auction_estimate;
