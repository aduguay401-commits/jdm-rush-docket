-- The new lead, its delivery address and its vehicle are authoritative.
-- A retry must never reverse a withdrawal.
begin;
create or replace function public.enroll_weekly_intake(p_id uuid,p_ip text,p_agent text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  lead public.dockets%rowtype;
begin
  select * into lead from public.dockets where id=p_id and lead_source='find_my_jdm'
    and nullif(trim(customer_email),'') is not null for update;
  if not found or lead.marketing_unsubscribed_at is not null then return false; end if;
  if lead.marketing_consent then return true; end if;
  insert into public.lead_saved_searches(docket_id,email,anchor_make,anchor_model,destination_city,active)
    values(lead.id,lead.customer_email,lead.vehicle_make,coalesce(lead.vehicle_model,lead.vehicle_description),
      lead.destination_city,false);
  if not public.weekly_permission(lead.marketing_unsubscribe_token,true,p_ip,p_agent,'find_my_jdm_intake')
    then raise exception 'Weekly enrollment failed'; end if;
  return true;
end $$;
revoke all on function public.enroll_weekly_intake(uuid,text,text) from public,anon,authenticated;
grant execute on function public.enroll_weekly_intake(uuid,text,text) to service_role;
commit;
