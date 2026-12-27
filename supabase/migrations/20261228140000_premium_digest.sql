begin;
alter table public.premium_dispatches add column trial_slot uuid;
alter table public.premium_searches add column retry_at timestamptz;
create function public.claim_digest(p_customer uuid,p_email text,p_message text,p_sections jsonb,p_trial jsonb)
returns boolean language plpgsql set search_path=public,pg_temp as $$
declare slot uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_email,5));
 if p_trial is not null then
   if jsonb_typeof(p_trial->'items') is distinct from 'array' or not exists(select 1 from public.weekly_trials t join public.dockets d on d.id=t.docket_id
     where t.customer_id=p_customer and d.customer_id=p_customer and t.email=p_email
     and t.search_id=(p_trial->>'search')::uuid and d.id=(p_trial->>'docket')::uuid for update of d,t)
   or exists(select 1 from jsonb_array_elements(p_trial->'items') f
    join lateral jsonb_array_elements(p_sections) sec on true
    join lateral jsonb_array_elements(sec->'items') item on true
    where item->>'vehicleId'=f->>'vehicleId' or item->>'reference'=f->>'reference')
   then return false; end if;
 end if;
 if not public.premium_claim(p_customer,p_email,p_message,p_sections) then return false; end if;
 if p_trial is not null then
   slot:=public.claim_free_trial((p_trial->>'search')::uuid,(p_trial->>'lease')::uuid,p_email,
    (p_trial->>'docket')::uuid,(p_trial->>'revision')::int,p_trial->'items',p_trial->'config',p_trial->>'subject',p_message);
   if slot is null then raise exception 'Trial claim unavailable'; end if;
   update public.premium_dispatches set trial_slot=slot where message_id=p_message;
 end if;
 return true;
end $$;
create function public.finish_digest(p_message text,p_ok boolean,p_next timestamptz)
returns boolean language plpgsql set search_path=public,pg_temp as $$
declare slot uuid;
begin
 if not public.premium_finish(p_message,p_ok,p_next) then return false; end if;
 select trial_slot into slot from public.premium_dispatches where message_id=p_message;
 if slot is not null and not public.finish_free_trial(slot,p_ok) then raise exception 'Trial completion unavailable'; end if;
 return true;
end $$;
revoke all on function public.claim_digest(uuid,text,text,jsonb,jsonb),public.finish_digest(text,boolean,timestamptz) from public,anon,authenticated;
grant execute on function public.claim_digest(uuid,text,text,jsonb,jsonb),public.finish_digest(text,boolean,timestamptz) to service_role;
commit;
