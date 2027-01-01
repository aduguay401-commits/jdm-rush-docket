import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table public.dockets(id uuid primary key default gen_random_uuid(),status text, customer_first_name text,customer_phone text,lead_source text,lead_source_set_at timestamptz,lead_source_detail jsonb);
grant select,insert on public.dockets to service_role;`);
for (const file of ["021_pipeline_events", "022_pipeline_communications"])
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
await db.exec(`
create table docket_invoices(id uuid primary key);
create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz);
alter table customers add auth_user_id uuid,add email text,add deleted_at timestamptz;
grant all on customers,profiles,auth.users to service_role;
grant usage on schema auth to service_role;
`);
for (const file of [
  "100000_premium",
  "110000_weekly_receipts",
  "120000_premium_billing",
  "131000_premium_orders",
  "140000_premium_digest",
])
  await db.exec(
    readFileSync("supabase/migrations/20261228" + file + ".sql", "utf8"),
  );
for (const file of [
  "20261229023000_trial_handover",
  "20270101223517_weekly_digest_release",
])
  await db.exec(readFileSync("supabase/migrations/" + file + ".sql", "utf8"));
const q = async (sql, ...args) =>
  Object.values((await db.query(sql, args)).rows[0] || {})[0];
await db.exec("set role authenticated");
await assert.rejects(q("select * from premium_searches"));
await assert.rejects(q("select claim_digest(null,null,null,null,null)"));
await assert.rejects(q("select check_digest_dispatch(null,null)"), /permission denied/);
await db.exec("set role service_role");
const email = "buyer@example.test";
const auth = await q(
  "insert into auth.users(email) values($1) returning id",
  email,
);
await q("insert into profiles values($1,'customer')", auth);
const customer = await q(
  "insert into customers values(gen_random_uuid(),$1,$2) returning id",
  auth,
  email,
);
const add = () =>
  q(
    `insert into premium_searches(customer_id,recipient_email,criteria,status,next_run_at,period_start,period_end)
values($1,$2,'{}','active',date_trunc('second',now()-interval '1 second'),now(),now()+interval '1 month') returning id`,
    customer,
    email,
  );
await assert.rejects(add(), /Verified permission/);
await q("update auth.users set email_confirmed_at=now()");
const a = await add(),
  b = await add();
assert.notEqual(a, b);
const sections = async () =>
  (
    await db.query(
      "select id,criteria as search,revision,next_run_at::text as due from premium_searches order by created_at,id",
    )
  ).rows.map((row, i) => ({
    ...row,
    items: Array.from({ length: 5 }, (_, j) => ({
      reference: "JRM-" + String(i * 5 + j).padStart(12, "0"),
      vehicleId: "v" + i + j,
      qualified: true,
      gallery: "private",
    })),
  }));
const docket = await q(
  "insert into dockets(customer_email,lead_source,customer_id) values($1,'exact_quote',$2) returning id",
  email,
  customer,
);
const { sid, offer } = (
  await db.query(
    "insert into lead_saved_searches(docket_id,email,offer_version,offer_token,offer_at) values($1,$2,'weekly-free-v1',gen_random_uuid(),now()) returning id sid,offer_token offer",
    [docket, email],
  )
).rows[0];
assert.equal(await q("select start_free_trial($1,null,null)", offer), true);
const lease = await q("select lease_free_trial($1)", sid);
assert.ok(lease);
const trial = {
  search: sid,
  docket,
  revision: 0,
  lease,
  config: { edition: 1 },
  items: [1, 2, 3].map((i) => ({
    vehicleId: "free" + i,
    reference: "JRM-00000000001" + i,
  })),
  subject: "Test",
};
const claim = (rows, extra = trial, message = "<premium-A>") =>
  q(
    "select claim_digest($1,$2,$3,$4,$5)",
    customer,
    email,
    message,
    JSON.stringify(rows),
    extra ? JSON.stringify(extra) : null,
  );
const finish = () =>
  q("select finish_digest('<premium-A>',true,now()+interval '7 days')");
const old = await sections();
await q(
  'update premium_searches set criteria=\'{"make":"Toyota"}\' where id=$1',
  a,
);
assert.equal(await claim(old), false);
const rows = await sections();
assert.equal(await claim([rows[0], rows[0]]), false);
assert.equal(await claim(rows, { ...trial, items: [rows[0].items[0]] }), false);
await q("update weekly_trials set customer_id=null where search_id=$1", sid);
assert.equal(await claim(rows), false);
await q(
  "update weekly_trials set customer_id=$1 where search_id=$2",
  customer,
  sid,
);
await q("update auth.users set email='changed@example.test'");
assert.equal(await claim(rows), false);
await q("update auth.users set email=$1", email);
await assert.rejects(
  claim(rows, { ...trial, lease: a }),
  /Trial claim unavailable/,
);
assert.equal(await q("select count(*)::int from premium_dispatches"), 0);
const authorize = (key = lease) =>
  q("select check_digest_dispatch('<premium-A>', $1)", key);

// Replay a change after reservation but before transport. Each transaction
// starts with the same eligible paid searches and leased trial.
for (const change of ["take", "unsubscribe", "paid-only", "owner", "paused", "trial-owner", "criteria"]) {
  await db.exec("begin");
  const mixed = change !== "paid-only";
  assert.equal(await claim(rows, mixed ? trial : null), true);
  if (change === "take") {
    await q(`insert into pipeline_events(docket_id,revision,actor_id,actor_role,action,baseline)
      values($1,1,gen_random_uuid(),'Adam','{"type":"take"}','{}')`, docket);
  } else if (change === "owner") {
    await q("update auth.users set email='other@example.test'");
  } else if (change === "trial-owner") {
    await q("update weekly_trials set customer_id=null");
  } else if (change === "criteria") {
    await q("update premium_searches set criteria='{}' where id=$1", a);
  } else if (change === "paused") {
    await q("update premium_searches set status='paused' where id=$1", a);
  } else {
    await q("select premium_unsubscribe(unsubscribe_token) from premium_searches where id=$1", a);
  }
  assert.equal(await authorize(mixed ? lease : null), false, change);
  assert.equal(await q("select status from premium_dispatches"), "failed");
  if (mixed) assert.equal(await q("select status from nurture_email_sends"), "failed");
  assert.equal(await finish(), false);
  assert.equal(await q("select delivered from weekly_trials"), 0);
  assert.equal(await q("select count(*)::int from premium_presentations where accepted"), 0);
  if (change === "take") {
    assert.equal(await q("select state from weekly_trials"), "cancelled");
    assert.equal(await q("select count(*)::int from premium_searches where status='active' and not cancel_at_end"), 2);
    const fresh = rows.map(s => ({ ...s, items: [] }));
    assert.equal(await claim(fresh, null, "<premium-paid>"), true);
    assert.equal(await q("select check_digest_dispatch('<premium-paid>',null)"), true);
  }
  await db.exec("rollback");
}
await db.exec("begin");
assert.equal(await claim(rows, null), true);
assert.equal(await q("select premium_cancel($1,$2,$3)", customer, a, email), true);
assert.equal(await q("select cancel_at_end from premium_searches where id=$1", a), true);
assert.equal(await authorize(null), true);
assert.equal(await q("select finish_digest('<premium-A>',false,null)"), true);
assert.equal(await authorize(null), false);
assert.equal(await q("select status from premium_dispatches"), "uncertain");
await db.exec("rollback");
assert.equal(await claim(rows), true);
assert.equal(await authorize(), true);
assert.equal(await authorize(), false);
assert.equal(await q("select status from premium_dispatches"), "sending");
assert.equal(await claim(rows), false);
assert.equal(await claim(rows, null, "<premium-B>"), false);
assert.equal(await q("select count(*)::int from premium_dispatch_history"), 0);
assert.equal(await finish(), true);
assert.equal(
  await q("select sections->0 ? 'items' from premium_dispatches"),
  false,
);
const restored = await q("select sections from premium_dispatch_history");
assert.deepEqual(
  restored,
  rows.map((section) => ({
    ...section,
    items: section.items.map((item) => {
      const snapshot = { ...item };
      delete snapshot.gallery;
      return snapshot;
    }),
  })),
);
assert.equal(await finish(), false);
assert.equal(
  await q(
    "select count(*)::int from premium_presentations where accepted and gallery='private' and not snapshot ? 'gallery'",
  ),
  10,
);
assert.equal(
  await q("select sections::text like '%private%' from premium_dispatches"),
  false,
);
assert.equal(
  await q("select jsonb_array_length(inventory_refs) from nurture_email_sends"),
  3,
);
assert.equal(await q("select delivered from weekly_trials"), 1);
await q("update premium_searches set next_run_at=now()-interval '1 hour'");
assert.equal(await claim(await sections(), null, "<premium-C>"), false);
await q(
  "insert into lead_consent_events(docket_id,email,event_type,event_source) values($1,$2,'admin_suppress','test')",
  docket,
  email,
);
assert.equal(await q("select state from weekly_trials"), "cancelled");
assert.equal(
  await q(
    "select count(*)::int from premium_searches where next_run_at is null and not cancel_at_end",
  ),
  2,
);
assert.equal(await claim(rows, null, "<premium-D>"), false);
await assert.rejects(add(), /Verified permission/);
await db.close();
console.log("Mixed digest SQL passed");
