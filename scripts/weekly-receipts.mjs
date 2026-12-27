import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create table premium_dispatches(message_id text primary key, recipient_email text, status text, created_at timestamptz default now());
  create table nurture_email_sends(like premium_dispatches including all);
  create table weekly_suppressions(email text primary key,reason text);
  insert into premium_dispatches values('<premium-1>', 'Buyer@example.test','sending');
  insert into nurture_email_sends values('<weekly-1>', 'Buyer@example.test','sent');
  grant select, update on premium_dispatches,nurture_email_sends to service_role;
  grant select on weekly_suppressions to service_role;
`);
const migration = readFileSync(
  "supabase/migrations/20261228110000_weekly_receipts.sql",
  "utf8",
);
await db.exec(migration);
await db.exec(migration);
const query = async (sql, params = []) =>
  Object.values((await db.query(sql, params)).rows[0])[0];
const eventTime = new Date().toISOString();
const address = " buyer@example.test ";
const paid = "<premium-1>",
  free = "<weekly-1>";
const record = (id, kind, message = paid, to = address, time = eventTime) =>
  query("select record_weekly_receipt($1,$2,$3,$4,$5)", [
    id,
    message,
    to,
    kind,
    time,
  ]);
const proof = (message = paid, to = address) =>
  query("select weekly_delivery_proven($1,$2)", [message, to]);
for (const role of ["authenticated", "anon"]) {
  await db.exec("set role " + role);
  await assert.rejects(record("a", "delivered"), /permission denied/);
  await assert.rejects(proof(), /permission denied/);
  await assert.rejects(
    query("select * from weekly_receipts"),
    /permission denied/,
  );
}
await db.exec("set role service_role");
assert.equal(
  await record("a", "complaint", paid, "wrong@example.test"),
  "unmatched",
);
assert.equal(
  await record("a", "permanent_bounce", "<weekly-unrelated>"),
  "unmatched",
);
assert.equal(
  await record("a", "delivered", paid, address, "2001-01-01"),
  "unmatched",
);
assert.equal(await record("a", "delivered"), "recorded");
assert.equal(await record("a", "delivered"), "duplicate");
assert.equal(await record("a", "complaint"), "conflict");
assert.equal(await proof(), false);
await db.exec("update premium_dispatches set status='accepted'");
assert.equal(await proof(), true);
assert.equal(await proof(paid, "wrong@example.test"), false);
assert.equal(await proof(free), false);
assert.equal(await record("b", "failed", free), "recorded");
assert.equal(await record("c", "delivered", free), "recorded");
assert.equal(await proof(free), false);
assert.equal(
  await query("select count(*)::integer from weekly_suppressions"),
  0,
);
assert.equal(await record("d", "permanent_bounce"), "recorded");
assert.equal(await proof(), false);
assert.equal(await record("e", "complaint", free), "recorded");
assert.equal(await record("f", "delivered"), "recorded");
assert.equal(await proof(), false);
assert.equal(
  await query("select count(*)::integer from weekly_suppressions"),
  1,
);
assert.equal(
  await query("select email from weekly_suppressions"),
  address.trim(),
);
await db.close();
console.log(
  "Receipt SQL replay, role isolation, suppression and proof checks passed",
);
