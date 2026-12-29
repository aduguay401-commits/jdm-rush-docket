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
await db.exec("set role authenticated");
await assert.rejects(
  one("select start_free_trial(null,null,null)"),
  /permission denied/,
);
await assert.rejects(one("select * from weekly_trials"), /permission denied/);
await db.exec("set role service_role");
async function seed(email) {
  const { id, token } = await one(
    "insert into dockets(customer_email,lead_source) values($1,'exact_quote') returning id,marketing_unsubscribe_token as token",
    [email],
  );
  const { sid, offer } = await one(
    "insert into lead_saved_searches(docket_id,email,offer_version,offer_token,offer_at) values($1,$2,'weekly-free-v1',gen_random_uuid(),now()) returning id sid,offer_token offer",
    [id, email],
  );
  const start = async () =>
    (await one("select start_free_trial($1,null,null) ok", [offer])).ok;
  const lease = async () =>
    (await one("select lease_free_trial($1) job", [sid])).job;
  const claim = async (job, n) =>
    (
      await one(
        "select claim_free_trial($1,$2,$3,$4,0,'[]',$5,'test',gen_random_uuid()::text) slot",
        [sid, job, email, id, JSON.stringify({ edition: n })],
      )
    ).slot;
  return { start, lease, claim, token, sid };
}
const a = await seed("buyer@example.test"),
  b = await seed(" BUYER@example.test ");
assert.equal(
  (await one("select start_free_trial($1,null,null) ok", [a.token])).ok,
  false,
);
assert.equal(await a.lease(), null);
assert(
  (
    await one(
      "select can_offer_free_trial(docket_id,email) ok from lead_saved_searches where id=$1",
      [a.sid],
    )
  ).ok,
);
assert(await a.start());
assert.equal(
  (
    await one(
      "select can_offer_free_trial(docket_id,email) ok from lead_saved_searches where id=$1",
      [b.sid],
    )
  ).ok,
  false,
);
assert(await a.start());
assert.equal(await b.start(), false);
for (let n = 1; n <= 3; n++) {
  const job = await a.lease();
  assert(job);
  assert.equal(await a.lease(), null);
  const slot = await a.claim(job, n);
  assert(slot);
  assert.equal(await a.claim(job, n), null);
  assert((await one("select finish_free_trial($1,true) ok", [slot])).ok);
  assert.equal(
    (await one("select finish_free_trial($1,true) ok", [slot])).ok,
    false,
  );
  assert.equal(await a.lease(), null);
  const trial = await one(
    "select *,extract(isodow from due_at at time zone 'America/Winnipeg') dow,extract(hour from due_at at time zone 'America/Winnipeg') hr,due_at>=now()+interval '71 hours 59 minutes' spaced from weekly_trials",
  );
  assert.equal(trial.delivered, n);
  if (n < 3) {
    assert.equal(+trial.dow, 5);
    assert.equal(+trial.hr, 9);
    assert(trial.spaced);
    await db.exec(
      "reset role;update weekly_trials set due_at=now();update outreach_slots set claimed_at=now()-interval '8 days';update nurture_email_sends set sent_at=now()-interval '8 days';set role service_role",
    );
  } else assert.equal(trial.state, "complete");
}
assert.equal(await a.start(), false);
assert.equal(
  (await one("select active from lead_saved_searches where id=$1", [a.sid]))
    .active,
  false,
);
const c = await seed("cancel@example.test"),
  d = await seed("Cancel@example.test");
assert(await c.start());
const lease = await c.lease();
await one("select weekly_permission($1,false,null,null,'test')", [d.token]);
assert.equal(await c.claim(lease, 1), null);
assert.equal(await c.start(), false);
// A confirmed complaint or permanent bounce can arrive while a search runs.
for (const reason of ["complaint","hard_bounce"]) {
  const email = reason + "@example.test";
  const original = await seed(email);
  assert(await original.start());
  const pending = await original.lease();
  assert(pending);
  await one("insert into weekly_suppressions(email,reason) values ($1,$2) returning email", [email,reason]);
  assert.equal(await original.claim(pending,1),null);
  assert.equal((await one("select state from weekly_trials where email=$1",[email])).state,"cancelled");
  assert.equal((await one("select active from lead_saved_searches where id=$1",[original.sid])).active,false);
  const repeat = await seed(email.toUpperCase());
  assert.equal(await repeat.start(),false);
}
const e = await seed("unknown@example.test");
assert(await e.start());
const pending = await e.claim(await e.lease(), 1);
assert((await one("select finish_free_trial($1,false) ok", [pending])).ok);
assert.equal(await e.lease(), null);
const retry = await seed("retry@example.test");
assert(await retry.start());
for (let i = 0; i < 3; i++) {
  assert(await retry.lease());
  await db.exec(
    "update weekly_trials set retry_at=now() where email='retry@example.test'",
  );
}
assert.equal(await retry.lease(), null);
assert.equal(
  (
    await one(
      "select state from weekly_trials where email='retry@example.test'",
    )
  ).state,
  "review",
);
const stop = await seed("stop@example.test");
assert(await stop.start());
await db.exec(`insert into pipeline_events(docket_id,revision,actor_role,action,baseline)
 select docket_id,1,'Relay','{"type":"inbound","optOut":"email","channel":"Email","providerId":"test-stop"}',
 '{"stage":0,"rush":true,"reviewed":false,"archived":null}' from weekly_trials where email='stop@example.test'`);
assert.equal(await stop.lease(), null);
console.log("Free trial SQL checks passed");

// A historical promotion must stop only its own free search, preserving consent.
const handoverSql = readFileSync("supabase/migrations/20261229023000_trial_handover.sql", "utf8");
await db.exec("reset role");
await db.exec(readFileSync("supabase/migrations/20261224154907_handover_alerts.sql", "utf8"));
await db.exec("set role service_role");
const event = async (sid, action) => one(
  "insert into pipeline_events(docket_id,revision,actor_id,actor_role,action,baseline) " +
  "select docket_id,1,case when $3 then null else gen_random_uuid() end, " +
  "case when $3 then 'Relay' else 'Adam' end,$2,'{}' from lead_saved_searches where id=$1",
  [sid, JSON.stringify(action), ["inbound","checkin","qualification"].includes(action.type)],
);
const trialStatus = (sid) => one(
  "select t.state, t.due_at, t.retry_at, t.lease, s.active, d.marketing_consent " +
  "from weekly_trials t join lead_saved_searches s on s.id=t.search_id " +
  "join dockets d on d.id=t.docket_id where t.search_id=$1", [sid],
);
const cancelled = {
  state: "cancelled", due_at: null, retry_at: null, lease: null,
  active: false, marketing_consent: true,
};
const earlier = await seed("earlier@example.test");
const ongoing = await seed("ongoing@example.test");
assert(await earlier.start());
assert(await ongoing.start());
await event(earlier.sid,{type:"qualification",origin:"confirmation",live:true,signal:"ready",promote:true});
await db.exec("reset role");
await db.exec(handoverSql);
await db.exec(handoverSql);
await db.exec("set role authenticated");
await assert.rejects(one("select check_trial_dispatch(null,null)"), /permission denied/);
await db.exec("set role service_role");
assert.deepEqual(await trialStatus(earlier.sid),cancelled);
assert.equal((await trialStatus(ongoing.sid)).state,"active");
await event(ongoing.sid,{type:"send",channel:"Note"});
assert.equal((await trialStatus(ongoing.sid)).active,true);

const expired = await seed("expired@example.test");
await event(expired.sid,{type:"take"});
assert.equal(await expired.start(),false);

for (const [i,action] of [
  {type:"take"}, {type:"archive"}, {type:"readiness",ready:true},
  {type:"inbound",assessment:{signal:"human"}},
  {type:"inbound",assessment:{promote:true}},
  {type:"checkin",status:"archive"}, {type:"dispatch",channel:"Email"},
].entries()) {
  const t = await seed("handover"+i+"@example.test");
  assert(await t.start());
  const lease = await t.lease();
  assert(lease);
  await event(t.sid,action);
  assert.deepEqual(await trialStatus(t.sid),cancelled);
  assert.equal(await t.claim(lease,1),null);
  assert.equal(await t.lease(),null);
}

{
const race = await seed("race@example.test");
assert(await race.start());
const lease = await race.lease();
const slot = await race.claim(lease,1);
const authorize = async () => (await one(
  "select check_trial_dispatch($1,$2) ok",[slot,lease],
)).ok;
assert(await authorize());
await event(race.sid,{type:"route",workspace:"sales"});
assert.equal(await authorize(),false);
assert.equal((await one("select status from nurture_email_sends where id=$1",[slot])).status,"failed");
assert.deepEqual(await trialStatus(race.sid),cancelled);
assert.equal((await one("select count(*) n from weekly_suppressions where email='race@example.test'")).n,0);
console.log("Free trial promotion, stale opt-in and pre-transport cancellation checks passed");
}

// Exercise the nightly report only inside this disposable in-memory database.
await db.exec(`reset role;
create table storage.objects(metadata jsonb);
alter table dockets add lost_reason text;
${["docket_invoices","shipments","docket_work_log","docket_deal_totals","customer_questions","marcus_questions","auction_research","private_dealer_options","auction_estimate","follow_up_sequences"].map(t=>"create table "+t+"(docket_id uuid);").join("\n")}
create table pipeline_history(docket_id uuid, direction text);
create table agreement_signatures(docket_id uuid);
grant usage on schema storage to service_role;
grant select on storage.objects, pipeline_history, agreement_signatures to service_role;
alter table dockets add created_at timestamptz default now(), add is_archived boolean default false,
  add is_paused boolean default false, add is_flagged boolean default false,
  add deposit_paid boolean default false, add agreement_sent_at timestamptz,
  add agreement_signed boolean default false;`);
const housekeeping = readFileSync("supabase/migrations/20261226220000_housekeeping_report.sql","utf8");
await db.exec(housekeeping);
await db.exec(housekeeping);
const cleanup = readFileSync("supabase/migrations/20261227010000_housekeeping.sql","utf8");
await db.exec(cleanup);
await db.exec(cleanup);
const privacy = readFileSync("supabase/migrations/20261227020000_agent_source_privacy.sql", "utf8");
await db.exec(privacy);
await db.exec(privacy);
await db.exec("set role service_role");
const legacy = await one(`
  select s.active, s.anchor_model, d.marketing_consent,
    s.offer_token is null as no_offer,
    not exists(select 1 from weekly_trials t where t.email=s.email) as no_trial,
    not exists(select 1 from nurture_email_sends m where m.saved_search_id=s.id) as no_mail
  from lead_saved_searches s join dockets d on d.id=s.docket_id
  where s.email='legacy@example.test'
`);
assert.deepEqual(legacy, {active:true,anchor_model:"Legacy search",marketing_consent:true,
  no_offer:true,no_trial:true,no_mail:true});
await db.exec("reset role");
console.log("Six-migration upgrade retained the existing search without a trial or message");
const run = () => one("select housekeeping_cleanup('2000-01-01') as r");
const report = async () => (await one("select weekly_housekeeping_report('2000-01-01') as r")).r;
for (const role of ["anon","authenticated"]) {
  await db.exec("set role " + role);
  await assert.rejects(run(),/permission denied/);
  await assert.rejects(report(), /permission denied/);
}
await db.exec(`reset role; begin;
insert into dockets(customer_email,lead_source,status,created_at)
select 'old'||n||'@example.test','exact_quote','new',now()-interval '12 months'+n*interval '1 second'
from generate_series(-1,1) n;
insert into lead_saved_searches(docket_id,email)
select id,customer_email from dockets where customer_email='old0@example.test';
insert into nurture_email_sends(saved_search_id,docket_id,recipient_email,inventory_refs,status,sent_at,message_id,match_config)
select id,docket_id,email,'[{"reference":"JRM-234","year":2001,"source":"asnet","ref":"test","make":"Toyota","model":"Chaser","deliveredCad":12500}]','sent',now()-interval '12 months','old-message','{"search":{}}'
from lead_saved_searches where email='old0@example.test';
set role service_role;`);
const first = await report();
assert.equal(first.agedDockets,2);
assert.equal(first.archiveReview,2);
assert.equal(first.snapshotReview,1);
assert(first.snapshotBytesUpperBound>0);
assert(!JSON.stringify(first).includes("example.test"));
assert.equal((await one("select weekly_housekeeping_report(null) as r")).r.archiveReview,0);
assert.equal((await report()).archiveReview,2);
for (const change of [
  "update dockets set deposit_paid=true",
  "update dockets set status='purchased'",
  "update dockets set agreement_signed=true",
  "update dockets set is_archived=true",
  "update dockets set is_flagged=null",
  "update nurture_email_sends set sent_at=now()",
  "update nurture_email_sends set inventory_refs='[{}]'",
  "update dockets set customer_phone='12045550100'",
  "insert into pipeline_events(docket_id,revision,actor_role,action,baseline) select id,1,'Relay','{\"type\":\"inbound\",\"channel\":\"Email\",\"providerId\":\"recent-test\"}','{\"stage\":0}' from dockets where customer_email='old0@example.test'",
  "update dockets set lead_source='other'",
  "insert into pipeline_history select id,'in' from dockets",
  "insert into docket_invoices select id from dockets",
  "insert into follow_up_sequences select id from dockets",
  "insert into agreement_signatures select id from dockets",
  "update lead_saved_searches set active=true",
  "insert into weekly_trials(email,docket_id) select customer_email,id from dockets where customer_email='old0@example.test'",
  "insert into dockets(customer_email) values('OLD0@example.test')",
  "update nurture_email_sends set status='unknown'",
]) {
  await db.exec("savepoint fixture; reset role; "+change+"; set role service_role");
  assert.equal((await report()).snapshotReview,0,change);
  await db.exec("rollback to fixture");
}
await db.exec("insert into housekeeping_runs default values; savepoint before_cleanup");
await db.exec("reset role; insert into pipeline_history select id,'in' from dockets where customer_email='old0@example.test'; set role service_role");
assert.equal((await run()).r.compacted,0);
await db.exec("rollback to before_cleanup");
assert.deepEqual((await run()).r,{archived:2,compacted:1,paused:false});
const compact = await one("select inventory_refs, match_config from nurture_email_sends where message_id='old-message'");
assert.equal(compact.inventory_refs[0].reference,"JRM-234");
assert.equal(compact.inventory_refs[0].deliveredCad,undefined);
assert.equal(compact.match_config.expired,true);
assert.equal((await report()).archiveReview,0);
await db.exec("savepoint retry_cleanup");
await assert.rejects(run(),/No active housekeeping run/);
await db.exec("rollback to before_cleanup");
assert.deepEqual({...await report(),databaseBytes:0},{...first,databaseBytes:0});
await db.exec("insert into dockets(customer_email,lead_source,status,created_at) select 'more'||n||'@example.test','exact_quote','new',now()-interval '13 months' from generate_series(1,100) n");
assert.equal((await run()).r.paused,true);
await db.exec("rollback to before_cleanup; insert into dockets(customer_email,lead_source,status,created_at) select 'batch'||n||'@example.test','exact_quote','new',now()-interval '13 months' from generate_series(1,25) n");
assert.equal((await run()).r.archived,20);
assert.equal((await report()).archiveReview,7);
await db.exec("rollback to before_cleanup; commit; reset role");
const backup = await db.dumpDataDir();
await db.exec("set role service_role");
assert.equal((await run()).r.compacted,1);
await db.close();
const recovered = new PGlite({loadDataDir:backup});
const restored = await recovered.query(`select s.inventory_refs,d.is_archived from nurture_email_sends s
  join dockets d on d.id=s.docket_id where s.message_id='old-message'`);
assert.equal(restored.rows[0].is_archived,false);
assert.equal(restored.rows[0].inventory_refs[0].deliveredCad,12500);
await recovered.close();
console.log("Housekeeping report, cleanup and backup restore passed");
