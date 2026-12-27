begin;
-- Keep ownership pinned across profile reassignment without retaining photos.
alter table public.weekly_trials add column if not exists owner_auth uuid;
create table if not exists public.trial_favourites(
 send_id uuid not null references public.nurture_email_sends(id) on delete cascade,
 reference text not null, owner_auth uuid not null,
 primary key(send_id,reference,owner_auth)
);
alter table public.trial_favourites enable row level security;
revoke all on public.trial_favourites from public,anon,authenticated;
grant select,insert,delete on public.trial_favourites to service_role;

create or replace function public.trial_garage(p_customer uuid,p_email text,p_toggle text default null)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare
 owner_id uuid;
 t weekly_trials;
 item jsonb;
 h jsonb;
begin
 owner_id:=premium_verified(p_customer,p_email);
 if owner_id is null then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_email,5));
 select w.* into t from weekly_trials w
 join dockets d on d.id=w.docket_id and d.customer_id=p_customer
 join lead_saved_searches l on l.id=w.search_id and l.docket_id=d.id
 where w.email=p_email and lower(trim(d.customer_email))=p_email and lower(trim(l.email))=p_email
   and (w.customer_id=p_customer or w.customer_id is null)
   and (w.owner_auth=owner_id or w.owner_auth is null)
 for update of w,d;
 if not found or exists(select from weekly_trials where customer_id=p_customer and email<>p_email)
   then return null; end if;
 if t.owner_auth is null then
   update weekly_trials set customer_id=p_customer,owner_auth=owner_id where email=p_email;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id','trial-'||s.id||'-'||(v->>'reference'),'reference',v->>'reference',
  'occurred_at',s.sent_at,'snapshot',v,'favourite',f.send_id is not null)
  order by s.sent_at desc,i),'[]'::jsonb) into h
 from nurture_email_sends s
 cross join lateral jsonb_array_elements(s.inventory_refs) with ordinality as vehicle(v,i)
 left join trial_favourites f on f.send_id=s.id and f.reference=v->>'reference' and f.owner_auth=owner_id
 where s.docket_id=t.docket_id and s.saved_search_id=t.search_id and s.status='sent'
 and s.sent_at>=t.started_at and lower(trim(s.recipient_email))=p_email
 and s.match_config ? 'edition' and coalesce(s.match_config->>'expired','false')='false'
 and (v->>'reference') ~ '^JRM-[A-F0-9]{12}$';
 if p_toggle is not null then
   select value into item from jsonb_array_elements(h) where value->>'id'=p_toggle;
   if not found then return null; end if;
   if (item->>'favourite')::boolean then
     delete from trial_favourites where owner_auth=owner_id and send_id=substr(p_toggle,7,36)::uuid and reference=item->>'reference';
   else
     insert into trial_favourites values(substr(p_toggle,7,36)::uuid,item->>'reference',owner_id);
   end if;
 end if;
 return jsonb_build_object('id',t.search_id,'docket',t.docket_id,'status',t.state,'edition',t.delivered,'history',h);
end $$;
revoke all on function public.trial_garage(uuid,text,text) from public,anon,authenticated;
grant execute on function public.trial_garage(uuid,text,text) to service_role;
commit;
