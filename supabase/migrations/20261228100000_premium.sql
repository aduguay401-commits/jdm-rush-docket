begin;
create table public.premium_searches(
 id uuid primary key default gen_random_uuid(),
 customer_id uuid not null references public.customers(id),
 owner_auth uuid not null,
 docket_id uuid unique references public.dockets(id),
 recipient_email text not null,
 criteria jsonb not null, revision integer not null default 1,
 status text not null default 'pending' check (status in ('pending','active','paused','attention','ended')),
 period_start timestamptz, period_end timestamptz, original_day integer check(original_day between 1 and 31),
 zero_months integer not null default 0, cancel_at_end boolean not null default false,
 created_at timestamptz not null default now(), last_completed_at timestamptz, next_run_at timestamptz,
 last_error text, unsubscribe_token uuid not null default gen_random_uuid() unique,
 check (recipient_email=lower(trim(recipient_email)) and recipient_email<>'')
);
create index premium_due on public.premium_searches(next_run_at) where status='active';
create table public.premium_dispatches(
 message_id text primary key, customer_id uuid not null references public.customers,
 recipient_email text not null, created_at timestamptz not null default now(),
 status text not null default 'sending' check(status in ('sending','accepted','failed','uncertain')),
 sections jsonb not null, finished_at timestamptz
);
create unique index one_live_dispatch on public.premium_dispatches(customer_id) where status in ('sending','uncertain');
create table public.premium_presentations(
 id uuid primary key default gen_random_uuid(), search_id uuid not null references public.premium_searches,
 occurred_at timestamptz not null default now(), qualified boolean not null, accepted boolean not null default false,
 vehicle_id text not null, reference text unique not null, message_id text not null references public.premium_dispatches,
 recipient_email text not null, snapshot jsonb not null, gallery text, position integer not null check(position between 1 and 5),
 favourite boolean not null default false, unique(message_id,vehicle_id),unique(search_id,message_id,position)
);
create index premium_history on public.premium_presentations(search_id,occurred_at);
alter table public.premium_searches enable row level security;
alter table public.premium_dispatches enable row level security;
alter table public.premium_presentations enable row level security;
revoke all on public.premium_searches,public.premium_dispatches,public.premium_presentations from public,anon,authenticated;
grant select,insert,update on public.premium_searches,public.premium_dispatches,public.premium_presentations to service_role;

-- Keep auth data behind a narrow definer function. A new owner of the same
-- email cannot acquire an older account's paid searches by address.
create function public.premium_verified(p_customer uuid,p_email text) returns uuid
language sql security definer set search_path='' as $$
 select c.auth_user_id from public.customers c join auth.users u on u.id=c.auth_user_id
 join public.profiles p on p.id=c.auth_user_id
 where c.id=p_customer and p.role='customer' and c.deleted_at is null
 and lower(trim(c.email))=p_email and lower(trim(u.email))=p_email and u.email_confirmed_at is not null
$$;
revoke all on function public.premium_verified(uuid,text) from public,anon,authenticated;
grant execute on function public.premium_verified(uuid,text) to service_role;

-- Store a single immutable snapshot per vehicle. Rebuild the original email
-- order for authorised history reads without exposing private gallery handles.
create view public.premium_dispatch_history with (security_invoker=true) as
select d.customer_id,d.recipient_email,d.message_id,d.finished_at,d.status,
 (select jsonb_agg(sec || jsonb_build_object('items',coalesce((
    select jsonb_agg(p.snapshot order by p.position)
      from public.premium_presentations p
      where p.message_id=d.message_id and p.search_id=(sec->>'id')::uuid
        and p.recipient_email=d.recipient_email and p.accepted
 ),'[]'::jsonb)) order by idx)
 from jsonb_array_elements(d.sections) with ordinality parts(sec,idx)) as sections
from public.premium_dispatches d where d.status='accepted';
revoke all on public.premium_dispatch_history from public,anon,authenticated;
grant select on public.premium_dispatch_history to service_role;

-- Suppression and weekly reservations share the existing transaction lock.
create function public.premium_stop_mail() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(lower(trim(new.email)),5));
 if tg_op='INSERT' and tg_table_name='lead_consent_events' then
  insert into weekly_suppressions(email,reason) values(lower(trim(new.email)),'admin_suppress') on conflict do nothing;
 else
  -- Delivery suppression alone is never a voluntary forfeiture.
  update premium_searches set next_run_at=null where recipient_email=lower(trim(new.email))
   and status in ('active','attention');
 end if;
 return new;
end $$;
revoke all on function public.premium_stop_mail() from public,anon,authenticated;
create trigger premium_stop_mail before insert or update on public.weekly_suppressions
 for each row execute function public.premium_stop_mail();
create trigger premium_admin_stop after insert on public.lead_consent_events
 for each row when (new.event_type='admin_suppress') execute function public.premium_stop_mail();

-- No sales card on an abandoned checkout. Associate only an authenticated customer's own new search.
create function public.premium_attach() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_op='INSERT' and exists(select 1 from premium_searches before_search
    where before_search.customer_id=new.customer_id and before_search.owner_auth is distinct from premium_verified(new.customer_id,new.recipient_email))
 then raise exception 'Account ownership review required'; end if;
 if tg_op='INSERT' then new.owner_auth:=premium_verified(new.customer_id,new.recipient_email); end if;
 if tg_op='INSERT' or (new.status='active' and old.status in ('paused','pending')) then
  if new.owner_auth is null or new.owner_auth is distinct from premium_verified(new.customer_id,new.recipient_email)
    or exists(select from weekly_suppressions where email=new.recipient_email)
    or exists(select from lead_consent_events where lower(trim(email))=new.recipient_email and event_type='admin_suppress')
    or exists(select from dockets where lower(trim(customer_email))=new.recipient_email and marketing_unsubscribed_at is not null)
  then raise exception 'Verified permission required'; end if;
 end if;
 if new.status='active' and new.docket_id is null then
   insert into public.dockets(customer_id,customer_email,status,vehicle_make,vehicle_model,destination_city,lead_source_detail)
   values(new.customer_id,new.recipient_email,'new',new.criteria->>'make',new.criteria->>'model',
    new.criteria->>'destination',jsonb_build_object('route','weekly_matches','search_id',new.id))
   returning id into new.docket_id;
 end if;
 return new;
end $$;
create function public.premium_version() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.criteria is distinct from old.criteria then new.revision:=old.revision+1; end if;
 return new;
end $$;
create trigger premium_version before update of criteria on public.premium_searches for each row execute function public.premium_version();
create trigger premium_attach before insert or update of status on public.premium_searches
for each row execute function public.premium_attach();

-- One reservation per customer. A lost SMTP response requires review, never an automatic second send.
create function public.premium_claim(p_customer uuid,p_email text,p_message text,p_sections jsonb) returns boolean
language plpgsql set search_path=public,pg_temp as $$
declare section jsonb; item jsonb; s public.premium_searches; pos int;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_email,5));
 perform pg_advisory_xact_lock(hashtextextended(p_customer::text,0));
 if coalesce(jsonb_array_length(p_sections),0)=0
 or exists(select 1 from jsonb_array_elements(p_sections) t group by t->>'id' having count(*)>1)
 or exists(select 1 from premium_dispatches where message_id=p_message)
 or exists(select from public.weekly_suppressions where email=p_email)
 or exists(select from public.premium_dispatches where customer_id=p_customer and status in ('sending','uncertain'))
 or exists(select from public.lead_consent_events where lower(trim(email))=p_email and event_type='admin_suppress')
 or exists(select from public.dockets where lower(trim(customer_email))=p_email and marketing_unsubscribed_at is not null)
 then return false; end if;
 for section in select value from jsonb_array_elements(p_sections) loop
   select * into s from public.premium_searches where id=(section->>'id')::uuid and customer_id=p_customer
     and owner_auth=premium_verified(p_customer,p_email)
     and criteria=section->'search' and jsonb_typeof(section->'items')='array' and jsonb_array_length(section->'items')<=5
     and recipient_email=p_email and revision=(section->>'revision')::int and status='active'
     and next_run_at=(section->>'due')::timestamptz and next_run_at<=now() and period_end>now()
     and exists(select from public.dockets d where d.id=docket_id and d.customer_id=p_customer and lower(trim(d.customer_email))=p_email)
     for update;
   if not found then return false; end if;
   for item in select value from jsonb_array_elements(section->'items') loop
    if item->>'qualified' is distinct from 'true' or coalesce(item->>'vehicleId','')=''
      or coalesce(item->>'reference','') !~ '^JRM-[A-F0-9]{12}$'
      or exists(select 1 from premium_presentations h join premium_searches ps on ps.id=h.search_id
       where ps.customer_id=p_customer and h.accepted and h.vehicle_id=item->>'vehicleId') then return false; end if;
   end loop;
 end loop;
 insert into public.premium_dispatches(message_id,customer_id,recipient_email,sections) values(p_message,p_customer,p_email,
  (select jsonb_agg(sec-'items' order by i) from jsonb_array_elements(p_sections) with ordinality secs(sec,i)));
 for section in select value from jsonb_array_elements(p_sections) loop
   pos:=0;
   for item in select value from jsonb_array_elements(section->'items') loop
     pos:=pos+1;
     insert into public.premium_presentations(search_id,qualified,vehicle_id,reference,message_id,recipient_email,snapshot,gallery,position)
     values((section->>'id')::uuid,(item->>'qualified')::boolean,item->>'vehicleId',item->>'reference',p_message,p_email,item-'gallery',item->>'gallery',pos);
   end loop;
 end loop;
 return true;
end $$;
create function public.premium_finish(p_message text,p_ok boolean,p_next timestamptz) returns boolean
language plpgsql set search_path=public,pg_temp as $$
declare parts jsonb;
begin
 update public.premium_dispatches set status=case when p_ok then 'accepted' else 'uncertain' end, finished_at=now()
 where message_id=p_message and status='sending' returning sections into parts;
 if not found then return false; end if;
 if p_ok then
   if p_next is null or p_next<=now() then raise exception 'Missing future run'; end if;
   update public.premium_presentations set accepted=true,occurred_at=now() where message_id=p_message;
   update public.premium_searches set last_completed_at=now(),next_run_at=case when exists(select 1 from weekly_suppressions where email=recipient_email) then null else p_next end,last_error=null
    where id in (select (value->>'id')::uuid from jsonb_array_elements(parts)) and status='active';
 end if;
 return true;
end $$;
create function public.premium_unsubscribe(p_token uuid) returns boolean language plpgsql set search_path=public,pg_temp as $$
declare addr text; sub record;
begin
 select recipient_email into addr from premium_searches where unsubscribe_token=p_token;
 if not found then return false; end if;
 insert into weekly_suppressions(email,reason) values(addr,'withdrawn') on conflict do nothing;
 update weekly_trials set state='cancelled',due_at=null where email=addr and state='active';
 -- Only the explicit unsubscribe action opts out of renewal.
 for sub in select customer_id,id from premium_searches where recipient_email=addr
     and status in ('active','attention') order by customer_id,id loop
   perform premium_cancel(sub.customer_id,sub.id,addr);
 end loop;
 return true;
end $$;
revoke all on function public.premium_unsubscribe(uuid),public.premium_version() from public,anon,authenticated;
grant execute on function public.premium_unsubscribe(uuid) to service_role;
revoke all on function public.premium_claim(uuid,text,text,jsonb),public.premium_finish(text,boolean,timestamptz),public.premium_attach() from public,anon,authenticated;
grant execute on function public.premium_claim(uuid,text,text,jsonb),public.premium_finish(text,boolean,timestamptz) to service_role;
commit;
