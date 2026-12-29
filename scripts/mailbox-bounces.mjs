import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
const migration = readFileSync("supabase/migrations/20261229143400_mailbox_bounces.sql","utf8");
await db.exec(migration);
await db.exec(migration);
for (const role of ["anon","authenticated"]) {
  await db.exec("set role " + role);
  await assert.rejects(db.query("select * from pipeline_mailbox_bounces"), /permission denied/);
  await db.exec("reset role");
}
await db.exec("set role service_role");
const insert = "insert into pipeline_mailbox_bounces values (repeat('a',64),repeat('b',64),now())";
await db.exec(insert);
await assert.rejects(db.exec(insert), /duplicate key/);
await assert.rejects(db.exec("update pipeline_mailbox_bounces set failed_at=now()"), /permission denied/);
await db.exec("insert into pipeline_mailbox_bounces values (repeat('c',64),repeat('b',64),now()-interval '31 days')");
assert.equal((await db.query("delete from pipeline_mailbox_bounces where failed_at<now()-interval '30 days' returning evidence_hash")).rows.length,1);
assert.equal((await db.query("select * from pipeline_mailbox_bounces")).rows.length,1);
await db.close();
console.log("Mailbox permissions, migration replay, deduplication and expiry passed.");
