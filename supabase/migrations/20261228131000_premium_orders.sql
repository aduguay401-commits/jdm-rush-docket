begin;
-- Legacy deposit flags can be set by other staff. Only an authorized pipeline
-- transition with the independently verified deposit and signature qualifies.
create or replace function public.premium_order_transition() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare s premium_searches;
begin
 select * into s from premium_searches where docket_id=new.docket_id;
 if found then perform premium_secure_credit(s.customer_id,s.id,new.docket_id); end if;
 return new;
end $$;

create or replace trigger premium_order_transition after insert on public.pipeline_events for each row
when(new.actor_role='Adam' and new.action->>'type'='move' and new.action->>'stage'='3')
execute function public.premium_order_transition();

-- Voluntary expiry of a paused search has no future period-close worker.
create or replace function public.premium_cancel(p_customer uuid,p_search uuid,p_email text)
returns boolean language plpgsql set search_path=public,pg_temp as $$
declare a premium_billing_accounts; s premium_searches;
begin
 select * into a from premium_billing_accounts where customer_id=p_customer for update;
 select * into s from premium_searches where id=p_search and customer_id=p_customer
   and recipient_email=p_email and status<>'ended' for update;
 if not found then return false; end if;
 -- Attention searches are already stopped and never visited by the close worker.
 if s.status='active' then
   update premium_searches set cancel_at_end=true where id=s.id;
   return true;
 end if;
 update premium_searches set status='ended',next_run_at=null,cancel_at_end=true where id=s.id;
 if not a.review and s.status<>'pending' and not exists(select 1 from premium_searches where customer_id=p_customer and status in ('active','paused','attention')) then
  insert into premium_credits(source,customer_id,kind,cents) values('cancel:'||s.id,p_customer,'forfeit',-a.balance);
  update premium_billing_accounts set balance=0,generation=generation+1 where customer_id=p_customer;
 end if;
 return true;
end $$;

-- The credit line belongs to this fee invoice only. Keep the gross and net
-- amounts in the account statement without creating an unpaid negative invoice.
create table if not exists public.premium_fee_statements(
 docket_id uuid primary key references public.dockets,
 invoice_id uuid not null unique references public.docket_invoices,
 actor_id uuid not null,
 fee_cents int not null, credit_cents int not null check(credit_cents>0 and credit_cents<=fee_cents),
 created_at timestamptz not null default now()
);
alter table public.premium_fee_statements enable row level security;
revoke all on public.premium_fee_statements from public,anon,authenticated,service_role;
grant select,insert on public.premium_fee_statements to service_role;

create or replace function public.premium_issue_fee(p_order uuid,p_export_fee integer,p_actor uuid)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare applied integer; invoice uuid;
begin
 if not exists(select 1 from profiles where id=p_actor and role='admin') then return false; end if;
 applied:=premium_apply_credit(p_order,p_export_fee);
 if applied<=0 then return false; end if;
 insert into docket_invoices(docket_id,invoice_type,label,amount_cad,status,issued_at,paid_at)
 values(p_order,'other',format('Export Agent Fee $%s CAD%sWeekly Matches credit −$%s CAD',
   (p_export_fee/100.0)::numeric(12,2),chr(10),(applied/100.0)::numeric(12,2)),
   (p_export_fee-applied)/100.0,case when applied=p_export_fee then 'paid' else 'unpaid' end,
   current_date,case when applied=p_export_fee then now() end)
 returning id into invoice;
 insert into premium_fee_statements(docket_id,invoice_id,actor_id,fee_cents,credit_cents)
 values(p_order,invoice,p_actor,p_export_fee,applied);
 return true;
end $$;

revoke all on function public.premium_order_transition(),public.premium_cancel(uuid,uuid,text),public.premium_issue_fee(uuid,integer,uuid)
from public,anon,authenticated;
grant execute on function public.premium_order_transition(),public.premium_cancel(uuid,uuid,text),public.premium_issue_fee(uuid,integer,uuid) to service_role;
revoke execute on function public.premium_apply_credit(uuid,integer) from service_role;
commit;
