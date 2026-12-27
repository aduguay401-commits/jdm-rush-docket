-- Curated evidence only. No automatic backfill, audience enrolment or scheduler.
begin;
create table public.weekly_invitation_permission (
  docket_id uuid primary key references public.dockets on delete cascade,
  proof_id uuid unique not null default gen_random_uuid(),
  person_id uuid not null,
  email text not null check(email=lower(trim(email)) and email<>''),
  scope text not null check(scope='one_weekly_invitation'),
  basis text not null check(basis='express_permission'),
  granted_at timestamptz not null, valid_until timestamptz not null,
  verified_at timestamptz not null, verified_by uuid not null,
  evidence_sha256 text not null check(evidence_sha256 ~ '^[0-9a-f]{64}$'),
  revoked_at timestamptz,
  check(isfinite(granted_at) and isfinite(verified_at) and isfinite(valid_until) and
        granted_at<=verified_at and verified_at<valid_until)
);
-- Retain a minimal suppression key across docket deletions and address changes.
create table public.weekly_invitation_claims (
  person_id uuid primary key, address_digest text not null unique,
  proof_id uuid not null unique, message_id text not null unique,
  release_digest text not null, reserved_at timestamptz not null default now()
);
alter table public.weekly_invitation_permission enable row level security;
alter table public.weekly_invitation_claims enable row level security;
revoke all on public.weekly_invitation_permission,public.weekly_invitation_claims from public,anon,authenticated,service_role;

-- Never infer permission from marketing_consent, the address, an intake or a quote.
create function public.weekly_invitation_screen(p_docket uuid,p_email text,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare proof public.weekly_invitation_permission%rowtype; addr text:=lower(trim(p_email));
begin
 if not exists(select from public.dockets d where d.id=p_docket and d.status='new'
    and lower(trim(d.customer_email))=addr and d.customer_id is null
    and d.marketing_unsubscribe_token is not null and d.lead_source='exact_quote'
    and exists(select from public.email_log where docket_id=d.id and email_type='quote_exact_estimate' and lower(trim(recipient_email))=addr)
    and not coalesce(d.deposit_paid,false) and not coalesce(d.agreement_signed,false)
    and not coalesce(d.is_paused,false) and d.agreement_sent_at is null
    and p_revision=coalesce((select max(revision) from public.pipeline_events where docket_id=p_docket),0))
 then return '{"reason":"protected_or_changed"}'; end if;
 if exists(select from public.dockets d where lower(trim(d.customer_email))=addr and d.id<>p_docket)
 then return '{"reason":"ambiguous_identity"}'; end if;
 if not public.can_offer_free_trial(p_docket,addr)
 or exists(select from public.premium_searches where recipient_email=addr)
 or exists(select from public.weekly_receipts where recipient_email=addr and kind in ('permanent_bounce','complaint','failed'))
 then return '{"reason":"suppressed_or_existing"}'; end if;
 select * into proof from public.weekly_invitation_permission where docket_id=p_docket and email=addr
   and revoked_at is null and verified_at<=now() and valid_until>now();
 if not found then return '{"reason":"permission_unverified"}'; end if;
 if exists(select from public.weekly_invitation_permission other where other.person_id=proof.person_id and other.proof_id<>proof.proof_id)
 then return '{"reason":"ambiguous_identity"}'; end if;
 if exists(select from public.weekly_invitation_claims where person_id=proof.person_id or address_digest=encode(sha256(convert_to(addr,'UTF8')),'hex'))
 or exists(select from public.lead_saved_searches where lower(trim(email))=addr or docket_id=p_docket)
 or exists(select from public.outreach_slots where recipient=addr and claimed_at>now()-interval '24 hours')
 then return '{"reason":"already_contacted"}'; end if;
 return jsonb_build_object('reason','eligible','proof',proof.proof_id,'basis',proof.basis,'granted',proof.granted_at,
   'evidence',proof.evidence_sha256,'person',proof.person_id);
end $$;

create function public.claim_weekly_invitation(p_docket uuid,p_email text,p_revision integer,p_proof jsonb,
 p_message text,p_subject text,p_release text,p_search jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare addr text:=lower(trim(p_email)); decision jsonb; token uuid:=gen_random_uuid(); sid uuid; stop_token uuid;
begin
 if p_release is null or p_release !~ '^[0-9a-f]{64}$' or p_message !~ '^<weekly-[a-f0-9-]{36}@jdmrushimports.ca>$' then return null; end if;
 select marketing_unsubscribe_token into stop_token from public.dockets where id=p_docket for update;
 perform pg_advisory_xact_lock(hashtextextended(addr,5));
 perform 1 from public.weekly_invitation_permission where docket_id=p_docket for update;
 decision:=public.weekly_invitation_screen(p_docket,addr,p_revision);
 if decision->>'reason'<>'eligible' or decision is distinct from p_proof then return null; end if;
 insert into public.weekly_invitation_claims(person_id,address_digest,proof_id,message_id,release_digest)
 values((decision->>'person')::uuid,encode(sha256(convert_to(addr,'UTF8')),'hex'),(decision->>'proof')::uuid,p_message,p_release)
 on conflict do nothing;
 if not found then return null; end if;
 insert into public.lead_saved_searches(docket_id,email,anchor_make,anchor_model,destination_city,active,offer_token,offer_version,offer_at)
 values(p_docket,addr,p_search->>'make',p_search->>'model',p_search->>'destination',false,token,'weekly-free-v1',now()) returning id into sid;
 insert into public.outreach_slots(docket_id,recipient,kind) values(p_docket,addr,'follow-up');
 insert into public.nurture_email_sends(saved_search_id,docket_id,recipient_email,status,subject,match_config,message_id)
 values(sid,p_docket,addr,'reserved',p_subject,jsonb_build_object('campaign','one_weekly_invitation'),p_message);
 return jsonb_build_object('offer',token,'stop',stop_token);
end $$;
revoke all on function public.weekly_invitation_screen(uuid,text,integer),
 public.claim_weekly_invitation(uuid,text,integer,jsonb,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.weekly_invitation_screen(uuid,text,integer),
 public.claim_weekly_invitation(uuid,text,integer,jsonb,text,text,text,jsonb) to service_role;
commit;
