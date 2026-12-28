begin;
create table if not exists public.premium_billing_accounts(
 customer_id uuid primary key references public.customers(id),
 stripe_customer text not null unique, method text,
 balance integer not null default 0 check(balance between 0 and 10000),
 generation integer not null default 0, review boolean not null default false
);
create table if not exists public.premium_setups(
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.premium_billing_accounts,
 search_id uuid not null references public.premium_searches, consent_version text not null,
 created_at timestamptz not null default clock_timestamp(), completed_at timestamptz
);
create table if not exists public.premium_settlements(
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.premium_billing_accounts,
 search_id uuid not null references public.premium_searches,
 period_start timestamptz not null, period_end timestamptz not null, unique(search_id,period_start),
 generation integer not null, tax_mode text not null default 'none' check(tax_mode in ('none','stripe_tax')),
 amount integer not null check(amount in (0,799)), status text not null
 check(status in ('empty','outage','unverified','pending','paid','review','waived')),
 payment text unique, created_at timestamptz not null default now()
);
create table if not exists public.premium_credits(
 source text primary key, customer_id uuid not null references public.premium_billing_accounts,
 kind text not null check(kind in ('earned','cap','forfeit','secured','applied','review','reversal')),
 cents integer not null, order_id uuid references public.dockets(id),
 created_at timestamptz not null default now()
);
create table if not exists public.premium_payment_events(
 event_id text primary key, created_at timestamptz not null default now()
);

do $$ declare t text; begin
 foreach t in array array['premium_billing_accounts','premium_setups','premium_settlements','premium_credits','premium_payment_events'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
grant update on public.premium_billing_accounts,public.premium_setups,public.premium_settlements to service_role;

create or replace function public.premium_next_period(p_start timestamptz,p_day integer)
returns timestamptz language sql stable as $$
 with local_time as (select p_start at time zone 'America/Winnipeg' as t),
 target as (select date_trunc('month',t)+interval '1 month' as m,t::time as tod from local_time)
 select (m::date + (least(p_day,extract(day from m+interval '1 month - 1 day')::int)-1) + tod)
 at time zone 'America/Winnipeg' from target
$$;

create or replace function public.premium_finish_setup(p_event text,p_attempt uuid,p_stripe text,p_method text)
returns void language plpgsql set search_path=public,pg_temp as $$
declare a premium_billing_accounts; s premium_setups; d integer;
begin
 select * into strict a from premium_billing_accounts where stripe_customer=p_stripe for update;
 select * into strict s from premium_setups where id=p_attempt and customer_id=a.customer_id for update;
 insert into premium_payment_events values(p_event) on conflict do nothing;
 if not found or s.completed_at is not null or exists(select 1 from premium_setups where
  customer_id=a.customer_id and created_at>s.created_at and completed_at is not null) then return; end if;
 if a.review or not exists(select 1 from premium_searches where id=s.search_id and customer_id=s.customer_id
   and owner_auth=premium_verified(customer_id,recipient_email)
   and nullif(trim(criteria->>'notes'),'') is null
   and not exists(select from weekly_suppressions where email=recipient_email)
   and status in ('pending','active','attention','paused')) then return; end if;
 update premium_setups set completed_at=now() where id=s.id;
 update premium_billing_accounts set method=p_method where customer_id=s.customer_id;
 d:=extract(day from now() at time zone 'America/Winnipeg');
 update premium_searches set status='active', period_start=now(), original_day=d,
 period_end=premium_next_period(now(),d), next_run_at=now() where id=s.search_id
 and customer_id=s.customer_id and status='pending';
end $$;

-- Lock the same account as close, settlement and credit application before
-- checking the period. A second proven delivery can still support the fee.
-- Never unwind a settled payment or secured order automatically.
create or replace function public.premium_receipt_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare cust uuid; bill public.premium_settlements;
begin
 select a.customer_id into cust from public.premium_billing_accounts a
 join public.premium_dispatches d on d.customer_id=a.customer_id
 where d.message_id=new.message_id and d.recipient_email=new.recipient_email
 for update of a;
 if not found then return new; end if;
 for bill in
   select b.* from public.premium_settlements b
   where b.customer_id=cust and b.status in ('pending','paid')
     and exists(select from public.premium_presentations p
       where p.search_id=b.search_id and p.message_id=new.message_id
       and p.occurred_at>=b.period_start and p.occurred_at<b.period_end)
     and not exists(select from public.premium_presentations p
       join public.premium_dispatches d on d.message_id=p.message_id and d.customer_id=cust
       where p.search_id=b.search_id and p.accepted and p.qualified and p.vehicle_id<>''
       and p.recipient_email=new.recipient_email
       and p.occurred_at>=b.period_start and p.occurred_at<b.period_end
       and public.weekly_delivery_proven(p.message_id,p.recipient_email))
   for update
 loop
   update public.premium_settlements set status='review' where id=bill.id;
   update public.premium_billing_accounts set review=true where customer_id=cust;
   insert into public.premium_credits(source,customer_id,kind,cents)
     values('delivery-review:'||bill.id,cust,'review',0);
   update public.premium_searches set status=case when cancel_at_end then 'ended' else 'attention' end,
     next_run_at=null where id=bill.search_id and status='active';
 end loop;
 return new;
end $$;
revoke all on function public.premium_receipt_review() from public,anon,authenticated,service_role;
create or replace trigger premium_receipt_review after insert on public.weekly_receipts
 for each row when (new.kind<>'delivered' and new.message_id like '<premium-%')
 execute function public.premium_receipt_review();

-- A worker receives charge permission only on the initial successful insert.
-- A timeout never releases a second charge, even beyond Stripe key retention.
create or replace function public.premium_close_period(p_search uuid)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare a premium_billing_accounts; s premium_searches; bill premium_settlements;
 proof boolean; attempted boolean; state text; streak integer; stop boolean;
begin
 select * into a from premium_billing_accounts where customer_id=(select customer_id from premium_searches where id=p_search) for update;
 if not found then return null; end if;
 select * into s from premium_searches where id=p_search and customer_id=a.customer_id
  and status='active' and period_end<=now() and period_start<period_end for update;
 if not found then return null; end if;
 select coalesce(bool_or(p.accepted and p.qualified and p.vehicle_id<>'' and p.recipient_email=s.recipient_email
   and exists(select 1 from premium_dispatches d where d.message_id=p.message_id and d.customer_id=s.customer_id
    and d.status='accepted' and d.recipient_email=p.recipient_email)
   and weekly_delivery_proven(p.message_id,p.recipient_email)),false),count(*)>0 into proof,attempted
 from premium_presentations p where p.search_id=s.id and p.occurred_at>=s.period_start and p.occurred_at<s.period_end;
 state:=case when proof then case when a.review or a.method is null or s.owner_auth is distinct from premium_verified(s.customer_id,s.recipient_email) then 'review' else 'pending' end
  when attempted then 'unverified'
  when s.last_error is not null or s.last_completed_at is null or s.last_completed_at<s.period_start or s.last_completed_at>=s.period_end then 'outage'
  else 'empty' end;
 insert into premium_settlements(customer_id,search_id,period_start,period_end,generation,amount,status)
 values(a.customer_id,s.id,s.period_start,s.period_end,a.generation,case when proof then 799 else 0 end,state)
 on conflict do nothing returning * into bill;
 if not found then return null; end if;
 streak:=case when proof then 0 when state='empty' then s.zero_months+1 else s.zero_months end;
 stop:=s.cancel_at_end or streak>=2 or state in ('review','pending')
    or exists(select from weekly_suppressions where email=s.recipient_email);
 update premium_searches set status=case when s.cancel_at_end then 'ended' when streak>=2 then 'paused'
   when state in ('review','pending') then 'attention' when stop then 'paused' else 'active' end,
   zero_months=streak, period_start=case when stop then period_start else period_end end,
   period_end=case when stop then period_end else premium_next_period(period_end,original_day) end
 where id=s.id;
 if s.cancel_at_end and not a.review and state<>'review' and not exists(select 1 from premium_searches where customer_id=s.customer_id
    and status in ('active','attention','paused')) then
   insert into premium_credits(source,customer_id,kind,cents) values('expire:'||bill.id,a.customer_id,'forfeit',-a.balance);
   update premium_billing_accounts set balance=0,generation=generation+1 where customer_id=a.customer_id;
 end if;
 if state='pending' then return jsonb_build_object('id',bill.id,'customer',a.stripe_customer,'method',a.method); end if;
 return null;
end $$;

create or replace function public.premium_payment(p_event text,p_bill uuid,p_stripe text,p_payment text,p_success boolean)
returns void language plpgsql set search_path=public,pg_temp as $$
declare a premium_billing_accounts; b premium_settlements; earned integer;
begin
 select * into strict a from premium_billing_accounts where stripe_customer=p_stripe for update;
 select * into strict b from premium_settlements where id=p_bill and customer_id=a.customer_id and amount=799 for update;
 insert into premium_payment_events values(p_event) on conflict do nothing;
 if not found then return; end if;
 if not exists(select from premium_searches where id=b.search_id and owner_auth=premium_verified(customer_id,recipient_email)) or p_success is not true or (b.payment is not null and b.payment<>p_payment) or b.status='review' then
   update premium_settlements set status='review',payment=coalesce(payment,p_payment) where id=b.id;
   update premium_billing_accounts set review=true where customer_id=a.customer_id;
   insert into premium_credits(source,customer_id,kind,cents) values('review:'||p_event,a.customer_id,'review',0);
   update premium_searches set status=case when cancel_at_end then 'ended' else 'attention' end, next_run_at=null where id=b.search_id and status='active';
   return;
 end if;
 if b.status<>'pending' then return; end if;
 update premium_settlements set status='paid',payment=p_payment where id=b.id;
 update premium_searches set
 status=case when exists(select from weekly_suppressions where email=recipient_email) then 'paused' else 'active' end,
 period_start=period_end, period_end=premium_next_period(period_end,original_day)
 where id=b.search_id and status='attention' and period_start=b.period_start;
 if a.generation<>b.generation then return; end if;
 earned:=least(b.amount,10000-a.balance);
 insert into premium_credits(source,customer_id,kind,cents) values('paid:'||b.id,a.customer_id,'earned',b.amount);
 if earned<b.amount then
   insert into premium_credits(source,customer_id,kind,cents) values('cap:'||b.id,a.customer_id,'cap',earned-b.amount);
 end if;
 update premium_billing_accounts set balance=balance+earned where customer_id=a.customer_id;
end $$;

create or replace function public.premium_secure_credit(p_customer uuid,p_search uuid,p_order uuid)
returns integer language plpgsql set search_path=public,pg_temp as $$
declare a premium_billing_accounts; s premium_searches;
begin
 select * into a from premium_billing_accounts where customer_id=p_customer for update;
 if not found then return 0; end if;
 select * into s from premium_searches where customer_id=p_customer and id=p_search and docket_id=p_order
 and status in ('active','paused','attention') for update;
 if not found or not exists(
  select 1 from dockets d join agreement_signatures g on g.docket_id=d.id
  join pipeline_events m on m.docket_id=d.id and m.action->>'type'='move' and m.action->>'stage'='3' and m.actor_role='Adam'
  join profiles admin on admin.id=m.actor_id and admin.role='admin'
  join pipeline_events dep on dep.docket_id=d.id and dep.actor_role='Adam' and dep.action->>'type'='deposit' and dep.revision<m.revision
  join profiles confirmer on confirmer.id=dep.actor_id and confirmer.role='admin'
  left join pipeline_events invite on invite.docket_id=d.id and invite.action->>'type'='dispatch' and invite.action ? 'invitation'
  where d.id=p_order and d.customer_id=p_customer and d.agreement_signed and lower(trim(d.customer_email))=s.recipient_email
    and g.signed_at is not null and g.pdf_hash~'^[A-Fa-f0-9]{64}$' and lower(trim(g.signed_by_email))=s.recipient_email
    and (invite.docket_id is null or (g.agreement_type='universal'
      and g.metadata->>'invitation_id'=invite.action->'invitation'->>'id'
      and g.metadata->>'version'=invite.action->'invitation'->>'version'))
    and case when dep.action->>'amount' ~ '^[0-9]+([.][0-9]+)?([eE][+-]?[0-9]+)?$' then (dep.action->>'amount')::numeric>=1 else false end
    and dep.action->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 )
 or exists(select 1 from premium_credits where source='order:'||p_order) then return 0; end if;
 update premium_searches set status='ended' where id=s.id;
 if s.period_start is not null and s.period_end>now() then
   insert into premium_settlements(customer_id,search_id,period_start,period_end,generation,amount,status)
   values(a.customer_id,s.id,s.period_start,s.period_end,a.generation,0,'waived') on conflict do nothing;
 end if;
 if a.review then return 0; end if;
 insert into premium_credits(source,customer_id,kind,cents,order_id) values('order:'||p_order,p_customer,'secured',-a.balance,p_order);
 update premium_billing_accounts set balance=0 where customer_id=p_customer;
 return a.balance;
end $$;

create or replace function public.premium_apply_credit(p_order uuid,p_export_fee integer)
returns integer language plpgsql set search_path=public,pg_temp as $$
declare c premium_credits;
begin
 select * into c from premium_credits where source='order:'||p_order;
 if not found or p_export_fee is null or -c.cents>p_export_fee or not exists(
 select 1 from premium_billing_accounts where customer_id=c.customer_id and not review for update) then return 0; end if;
 insert into premium_credits(source,customer_id,kind,cents,order_id) values('applied:'||p_order,c.customer_id,'applied',-c.cents,p_order)
 on conflict do nothing;
 if not found then return 0; end if;
 return -c.cents;
end $$;

create or replace function public.premium_resume(p_customer uuid,p_search uuid)
returns boolean language plpgsql set search_path=public,pg_temp as $$
declare s premium_searches; d integer;
begin
 perform 1 from premium_billing_accounts where customer_id=p_customer and not review and method is not null for update;
 if not found then return false; end if;
 select * into s from premium_searches where id=p_search and customer_id=p_customer and status='paused'
 and not cancel_at_end and not exists(select 1 from weekly_suppressions where email=recipient_email) for update;
 if not found then return false; end if;
 d:=extract(day from now() at time zone 'America/Winnipeg');
 update premium_searches set status='active',zero_months=0,next_run_at=now(),last_error=null,
 original_day=case when period_end>now() then original_day else d end,
 period_start=case when period_end>now() then period_start else now() end,
 period_end=case when period_end>now() then period_end else premium_next_period(now(),d) end where id=s.id;
 return true;
end $$;

do $$ declare fn regprocedure; begin
 for fn in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in (
 'premium_resume','premium_next_period','premium_finish_setup','premium_close_period','premium_payment','premium_secure_credit','premium_apply_credit') loop
 execute format('revoke all on function %s from public,anon,authenticated',fn);
 execute format('grant execute on function %s to service_role',fn);
 end loop;
end $$;
commit;
