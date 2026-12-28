import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create table profiles(id uuid primary key,role text);
create table agreement_signatures(docket_id uuid,signed_at timestamptz,agreement_type text,pdf_hash text,signed_by_email text,metadata jsonb);
create table docket_invoices(id uuid primary key default gen_random_uuid(),docket_id uuid,invoice_type text,label text,amount_cad numeric,status text,issued_at date,paid_at timestamptz);
grant all on profiles,agreement_signatures,docket_invoices to service_role;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
insert into auth.users values(gen_random_uuid(),'buyer@example.test',now());
insert into profiles select id,'customer' from auth.users;
create table customers(id uuid primary key,auth_user_id uuid default (null),email text,deleted_at timestamptz);
create table lead_consent_events(email text,event_type text);
grant select on auth.users,lead_consent_events to service_role;
grant usage on schema auth to service_role;
create table dockets(id uuid primary key default gen_random_uuid(),customer_id uuid,customer_email text,status text,vehicle_make text,vehicle_model text,destination_city text,lead_source_detail jsonb,agreement_signed boolean,deposit_paid boolean,marketing_unsubscribed_at timestamptz);
create table nurture_email_sends(message_id text,recipient_email text,status text,created_at timestamptz);
create table weekly_suppressions(email text primary key,reason text);
create table weekly_trials(email text, state text, due_at timestamptz);
grant all on weekly_trials to service_role;
grant all on customers,dockets,nurture_email_sends,weekly_suppressions to service_role;`);
await db.exec(
  readFileSync("supabase/migrations/021_pipeline_events.sql", "utf8"),
);
for (const file of [
  "100000_premium",
  "110000_weekly_receipts",
  "120000_premium_billing",
  "120000_premium_billing",
  "131000_premium_orders",
])
  await db.exec(
    readFileSync("supabase/migrations/20261228" + file + ".sql", "utf8"),
  );
const query = async (sql, ...params) =>
  Object.values((await db.query(sql, params)).rows[0] || {})[0];
await db.exec("set role authenticated");
await assert.rejects(query("select premium_close_period(gen_random_uuid())"));
await db.exec("set role service_role");
const id = await query(
  "insert into customers select gen_random_uuid(),id,email,null from auth.users returning id",
);
await query(
  "insert into premium_billing_accounts(customer_id,stripe_customer) values($1,'cus_test')",
  id,
);
const add = async () => {
  const search = await query(
    "insert into premium_searches(customer_id,criteria,recipient_email) values($1,'{}','buyer@example.test') returning id",
    id,
  );
  const attempt = await query(
    "insert into premium_setups(customer_id,search_id,consent_version) values($1,$2,'v1') returning id",
    id,
    search,
  );
  await query(
    "select premium_finish_setup($1,$2,'cus_test','pm_card')",
    attempt,
    attempt,
  );
  return search;
};
const close = (s) => query("select premium_close_period($1)", s);
const advance = (s) =>
  query(
    "update premium_searches set period_start=now()-interval '1 month' + revision*interval '1 second',revision=revision+1,period_end=now()-interval '1 minute',last_completed_at=now()-interval '2 hours' where id=$1",
    s,
  );
const status = (s) =>
  query("select status from premium_searches where id=$1", s);
const balance = () => query("select balance from premium_billing_accounts");
const deliver = async (s, n, proof = true) => {
  const msg = "<premium-" + n + ">";
  await query(
    "insert into premium_dispatches(customer_id,message_id,recipient_email,status,sections) values($1,$2,'buyer@example.test','accepted','[]')",
    id,
    msg,
  );
  await query(
    "insert into premium_presentations(search_id,message_id,recipient_email,accepted,qualified,snapshot,vehicle_id,reference,position,occurred_at) values($1,$2,'buyer@example.test',true,true,'{}',$2,$2,1,now()-interval '2 hours')",
    s,
    msg,
  );
  if (proof)
    assert.equal(
      await query(
        "select record_weekly_receipt($1,$1,'buyer@example.test','delivered',now())",
        msg,
      ),
      "recorded",
    );
};
const present = async (s, n, proof = true) => {
  await advance(s);
  await deliver(s, n, proof);
  return close(s);
};
const pay = (bill, n, ok = true) =>
  query(
    "select premium_payment($1,$2,'cus_test',$3,$4)",
    "evt" + n,
    bill.id,
    "pi" + bill.id,
    ok,
  );
assert.equal(
  await query(
    "select (premium_next_period(premium_next_period('2027-01-31 12:00 America/Winnipeg',31),31) at time zone 'America/Winnipeg')::text",
  ),
  "2027-03-31 12:00:00",
);
let first = await add();
assert.equal(await close(first), null);
assert.equal(await present(first, 0, false), null);
assert.equal(
  await query("select status from premium_settlements"),
  "unverified",
);
first = await add();
for (let i = 0; i < 2; i++) {
  await advance(first);
  await close(first);
}
assert.equal(await status(first), "paused");
assert.equal(await query("select premium_resume($1,$2)", id, first), true);
for (let n = 1; n <= 13; n++) {
  const s = await add(),
    bill = await present(s, n);
  assert.equal(await close(s), null);
  await pay(bill, n);
  await pay(bill, n);
  await pay(bill, "repeat" + n);
  assert.equal(await balance(), Math.min(n * 799, 10000));
}
const order = await query(
  "select docket_id from premium_searches where id=$1",
  first,
);
const secure = () =>
  query("select premium_secure_credit($1,$2,$3)", id, first, order);
assert.equal(await secure(), 0);
await query(
  "update dockets set agreement_signed=true,deposit_paid=true where id=$1",
  order,
);
assert.equal(await secure(), 0);
const admin = await query(
  "insert into profiles values(gen_random_uuid(),'admin') returning id",
);
const agent = await query(
  "insert into profiles values(gen_random_uuid(),'agent') returning id",
);
const event = async (rev, role, actor, action) =>
  query(
    "insert into pipeline_events(docket_id,revision,actor_id,actor_role,action,baseline) values($1,$2,$3,$4,$5,case when $2=1 then '{}'::jsonb end)",
    order,
    rev,
    actor,
    role,
    JSON.stringify(action),
  );
const dep = { type: "deposit", amount: "1000", date: "2026-10-12" },
  move = { type: "move", stage: 3 };
await event(1, "Marcus", agent, dep);
await event(2, "Adam", admin, move);
assert.equal(await balance(), 10000);
await event(3, "Adam", admin, dep);
await event(4, "Adam", admin, move);
assert.equal(await balance(), 10000);
await query(
  "insert into agreement_signatures values($1,now(),'universal',repeat('a',64),'buyer@example.test','{}')",
  order,
);
await event(5, "Adam", admin, move);
await event(6, "Adam", admin, move);
assert.equal(await secure(), 0);
assert.equal(await balance(), 0);
assert.equal(await status(first), "ended");
const fee = (actor, amount) =>
  query("select premium_issue_fee($1,$2,$3)", order, amount, actor);
assert.equal(await fee(agent, 20000), false);
assert.equal(await fee(admin, 100), false);
assert.equal(await fee(admin, 20000), true);
assert.equal(await fee(admin, 20000), false);
assert.equal(
  await query(
    "select count(*)::int from docket_invoices where amount_cad=100 and label like '%Weekly Matches credit%'",
  ),
  1,
);
await db.exec("update premium_searches set status='ended'");
const final = await add();
await query(
  "update premium_searches set cancel_at_end=true where id=$1",
  final,
);
const finalBill = await present(final, 14);
await pay(finalBill, 14);
assert.equal(await balance(), 0);
assert.equal(await status(final), "ended");
const paused = await add();
await pay(await present(paused, 16), 16);
assert.equal(await balance(), 799);
await query(
  "update premium_searches set status='paused',period_end=now()-interval '1 day' where id=$1",
  paused,
);
assert.equal(
  await query("select premium_cancel($1,$2,'wrong@example.test')", id, paused),
  false,
);
assert.equal(await balance(), 799);
assert.equal(
  await query("select premium_cancel($1,$2,'buyer@example.test')", id, paused),
  true,
);
assert.equal(await balance(), 0);
const negative = (n, kind = "failed") =>
  query(
    "select record_weekly_receipt($1,$2,'buyer@example.test',$3,now())",
    "late-" + n,
    "<premium-" + n + ">",
    kind,
  );
for (const paid of [false, true]) {
  await db.exec("begin");
  const search = await add();
  const bill = await present(search, 20);
  if (paid) await pay(bill, 20);
  assert.equal(await negative(20), "recorded");
  assert.equal(await negative(20), "duplicate");
  assert.equal(
    await query("select review from premium_billing_accounts"),
    true,
  );
  assert.equal(
    await query("select status from premium_settlements where id=$1", bill.id),
    "review",
  );
  assert.equal(await status(search), "attention");
  if (!paid) await pay(bill, 20);
  assert.equal(await balance(), paid ? 799 : 0);
  assert.equal(
    await query(
      "select premium_cancel($1,$2,'buyer@example.test')",
      id,
      search,
    ),
    true,
  );
  assert.equal(await status(search), "ended");
  await db.exec("rollback");
}
// A scheduled cancellation must not remain in attention forever after a late
// failure. Keep the balance frozen until the account is reconciled.
await db.exec("begin");
const ending = await add();
await pay(await present(ending, 24), 24);
await query("select premium_cancel($1,$2,'buyer@example.test')", id, ending);
await negative(24);
assert.equal(await status(ending), "ended");
assert.equal(await balance(), 799);
assert.equal(await query("select review from premium_billing_accounts"), true);
await db.exec("rollback");
// A separate eligible vehicle in the same period still earns one fee.
await db.exec("begin");
const covered = await add();
await advance(covered);
await deliver(covered, 21);
await deliver(covered, 23);
const coveredBill = await close(covered);
await negative(21);
assert.equal(await query("select review from premium_billing_accounts"), false);
await pay(coveredBill, 21);
assert.equal(await balance(), 799);
await db.exec("rollback");
// Suppression, unlike an explicit cancellation, cannot erase earned credit.
for (const voluntary of [true, false]) {
  await db.exec("begin");
  const active = await add();
  await pay(await present(active, 22), 22);
  if (voluntary) {
    assert.equal(
      await query(
        "select premium_unsubscribe(unsubscribe_token) from premium_searches where id=$1",
        active,
      ),
      true,
    );
  } else {
    await query(
      "insert into weekly_suppressions values('buyer@example.test','permanent_bounce')",
    );
  }
  await query(
    "update premium_searches set period_end=now() where id=$1",
    active,
  );
  await close(active);
  assert.equal(await status(active), voluntary ? "ended" : "paused");
  assert.equal(await balance(), voluntary ? 0 : 799);
  await db.exec("rollback");
}
const fail = await add();
await pay(await present(fail, 15), 15, false);
assert.equal(await status(fail), "attention");
assert.equal(await balance(), 0);
await db.close();
console.log("Premium SQL passed");
