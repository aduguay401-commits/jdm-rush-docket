import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table public.dockets(id uuid primary key default gen_random_uuid(),status text, customer_first_name text,customer_phone text,lead_source text,lead_source_set_at timestamptz,lead_source_detail jsonb);
grant select,insert on public.dockets to service_role;`);
for (const file of [
  "021_pipeline_events",
  "022_pipeline_communications",
  "022_pipeline_communications",
])
  await db.exec(readFileSync("supabase/migrations/" + file + ".sql", "utf8"));
await db.exec(`create table customers(id uuid primary key);
alter table dockets add customer_id uuid, add customer_email text,add destination_city text,add vehicle_make text, add vehicle_model text, add vehicle_description text;
alter default privileges grant select,insert,update on tables to service_role;
grant update on dockets to service_role;`);
for (const file of [
  "011_nurture_phase2_consent",
  "012_nurture_phase3_matching",
])
  await db.exec(readFileSync("supabase/migrations/" + file + ".sql", "utf8"));

// Rehearse the existing catalog state before any of the weekly migrations.
// Only synthetic data belongs in this disposable database.
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql as $$select null::uuid$$;
  create table profiles(id uuid primary key, role text);
  with legacy as (
    insert into dockets(customer_email,lead_source,marketing_consent,marketing_consent_source,marketing_consent_granted_at)
    values ('legacy@example.test','exact_quote',true,'fixture',now()) returning id,customer_email
  )
  insert into lead_saved_searches(docket_id,email,active,anchor_model)
  select id,customer_email,true,'Legacy search' from legacy;
`);
for (const file of [
  "20261223193911_weekly_campaigns",
  "20261223193911_weekly_campaigns",
  "20261223194310_weekly_consent",
  "20261223194310_weekly_consent",
])
  await db.exec(readFileSync("supabase/migrations/" + file + ".sql", "utf8"));
const migration = readFileSync(
  "supabase/migrations/20261226190000_free_trials.sql",
  "utf8",
);
await db.exec(migration);
await db.exec(migration);
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
await db.exec(`
 alter table dockets add is_paused boolean,add deposit_paid boolean,add agreement_signed boolean,add agreement_sent_at timestamptz;
 create table email_log(docket_id uuid,email_type text,recipient_email text);
 create table premium_searches(recipient_email text);
 create table weekly_receipts(recipient_email text,kind text);
`);
await db.exec(
  readFileSync(
    "supabase/migrations/20261228170000_weekly_invitation.sql",
    "utf8",
  ),
);
const id = (
  await one(
    "insert into dockets(status,lead_source,customer_email) values ('new','exact_quote','test@example.test') returning id",
  )
).id;
await db.query(
  "insert into email_log values ($1,'quote_exact_estimate','test@example.test')",
  [id],
);
const screen = async () =>
  (
    await one(
      "select weekly_invitation_screen($1,'test@example.test',0) as decision",
      [id],
    )
  ).decision;
await db.exec("set role authenticated");
await assert.rejects(screen(), /permission denied/);
await db.exec("reset role");
assert.equal((await screen()).reason, "permission_unverified");
await db.query(
  `insert into weekly_invitation_permission(docket_id,email,person_id,scope,basis,granted_at,valid_until,verified_at,verified_by,evidence_sha256)
 values($1,'test@example.test',gen_random_uuid(),'one_weekly_invitation','express_permission',now()-interval '5 days',now()+interval '1 day',now(),gen_random_uuid(),repeat('a',64))`,
  [id],
);
const proof = await screen();
assert.equal(proof.reason, "eligible");
const claim = async (revision = 0) =>
  (
    await one(
      `select claim_weekly_invitation($1,'test@example.test',$2,$3,'<weekly-11111111-1111-4111-8111-111111111111@jdmrushimports.ca>','Test',repeat('b',64),'{"make":"Toyota","model":"Chaser","destination":"Winnipeg"}') as offer`,
      [id, revision, JSON.stringify(proof)],
    )
  ).offer;
assert.equal(await claim(1), null);
await db.exec("update weekly_invitation_permission set revoked_at=now()");
assert.equal(await claim(), null);
await db.exec(
  "update weekly_invitation_permission set revoked_at=null; insert into weekly_receipts values('test@example.test','permanent_bounce')",
);
assert.equal(await claim(), null);
await db.exec("delete from weekly_receipts; set role service_role");
assert.ok((await claim()).offer);
assert.equal(await claim(), null);
assert.equal((await one("select count(*)::int as n from weekly_trials")).n, 0);
assert.equal(
  (await one("select active from lead_saved_searches where docket_id=$1", [id]))
    .active,
  false,
);
await db.close();
console.log("Invitation SQL fixture passed.");
